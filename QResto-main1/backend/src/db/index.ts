import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Pool } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { env } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface QueryResult<T = Record<string, any>> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T = Record<string, any>>(sql: string, params?: any[]): Promise<QueryResult<T>>;
}

let pgPool: Pool | null = null;
let pgliteInstance: PGlite | null = null;
let prismaClient: PrismaClient | null = null;
let initialized = false;

let externalPgDisabled = false;

function isExternalPostgres(): boolean {
  if (externalPgDisabled) return false;
  const url = env.DATABASE_URL.trim();
  return url.startsWith('postgres://') || url.startsWith('postgresql://');
}

async function ensurePglite(): Promise<PGlite> {
  if (!pgliteInstance) {
    const dataDir = env.PGLITE_DATA_DIR;
    if (dataDir !== 'memory://' && !dataDir.startsWith('memory://')) {
      fs.mkdirSync(path.dirname(dataDir), { recursive: true });
    }
    pgliteInstance = new PGlite(dataDir);
    await pgliteInstance.waitReady;
  }
  return pgliteInstance;
}

function ensurePgPool(): Pool {
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: env.DATABASE_URL,
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    });
  }
  return pgPool;
}

/**
 * Returns a singleton PrismaClient backed by either the PostgreSQL pool
 * (when DATABASE_URL is configured) or the embedded PGlite adapter.
 */
export async function getPrisma(): Promise<PrismaClient> {
  if (!prismaClient) {
    if (isExternalPostgres()) {
      const adapter = new PrismaPg({
        connectionString: env.DATABASE_URL,
        ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
      });
      prismaClient = new PrismaClient({ adapter });
    } else {
      const db = await ensurePglite();
      const adapter = new PrismaPGlite(db);
      prismaClient = new PrismaClient({ adapter });
    }
  }
  return prismaClient;
}

export async function query<T = Record<string, any>>(
  sql: string,
  params: any[] = []
): Promise<QueryResult<T>> {
  if (isExternalPostgres()) {
    const pool = ensurePgPool();
    const res = await pool.query(sql, params);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
  }
  const db = await ensurePglite();
  const res = await db.query<T>(sql, params);
  return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
}

export async function withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
  if (isExternalPostgres()) {
    const pool = ensurePgPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const wrapped: DbClient = {
        async query<R = Record<string, any>>(sql: string, params: any[] = []) {
          const res = await client.query(sql, params);
          return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
        },
      };
      const result = await fn(wrapped);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const db = await ensurePglite();
  return db.transaction(async (tx) => {
    const wrapped: DbClient = {
      async query<R = Record<string, any>>(sql: string, params: any[] = []) {
        const res = await tx.query<R>(sql, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      },
    };
    return fn(wrapped);
  });
}

export async function initDatabase(): Promise<void> {
  if (initialized) return;
  const schemaPath = path.resolve(__dirname, '../../sql/schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');

  if (isExternalPostgres() && !externalPgDisabled) {
    try {
      const pool = ensurePgPool();
      await pool.query(schemaSql);
      initialized = true;
      return;
    } catch (err: any) {
      if (env.NODE_ENV !== 'production') {
        console.warn(
          `[DB] Could not connect to DATABASE_URL (${err?.code || err?.message || 'error'}). Falling back to embedded PGlite.`
        );
        externalPgDisabled = true;
        if (pgPool) {
          await pgPool.end().catch(() => {});
          pgPool = null;
        }
      } else {
        throw err;
      }
    }
  }

  const db = await ensurePglite();
  await db.exec(schemaSql);
  initialized = true;
}

export async function closeDatabase(): Promise<void> {
  if (prismaClient) {
    await prismaClient.$disconnect();
    prismaClient = null;
  }
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (pgliteInstance) {
    await pgliteInstance.close();
    pgliteInstance = null;
  }
  initialized = false;
}

export function getDbEngineName(): string {
  return isExternalPostgres() ? 'PostgreSQL (pg + Prisma)' : 'PostgreSQL (PGlite + Prisma)';
}
