import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Router } from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { env } from '../config/env.js';
import { query, withTransaction } from '../db/index.js';
import { authenticate, requireDeveloper } from '../middleware/auth.js';
import { getTunnelState } from '../services/tunnel.js';
import {
  AppError,
  asyncHandler,
  generateShortId,
  paramStr,
  resolvePublicFrontendUrl,
  sanitizeText,
  toNumber,
} from '../utils/helpers.js';

const router = Router();
router.use(authenticate, requireDeveloper);

function makeAccessCode(): string {
  return `KEY-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function resolveQrBase(): Promise<string> {
  let savedPublicUrl = '';
  try {
    const cfg = await query('SELECT value FROM app_config WHERE key = $1 LIMIT 1', ['public_qr_base_url']);
    savedPublicUrl = (cfg.rows[0]?.value || '').trim();
  } catch {
    // ignore
  }
  const tunnel = getTunnelState();
  return resolvePublicFrontendUrl(undefined, env.FRONTEND_URL, {
    tunnelUrl: tunnel.publicUrl,
    savedPublicUrl: savedPublicUrl || null,
  });
}

// GET /api/developer/overview
router.get(
  '/overview',
  asyncHandler(async (_req, res) => {
    const propsRes = await query(`
      SELECT
        r.*,
        u.user_id AS manager_user_id,
        u.name AS manager_name,
        u.email AS manager_email,
        u.is_developer AS manager_is_developer,
        COALESCE(t.table_count, 0)::int AS table_count,
        COALESCE(rm.room_count, 0)::int AS room_count,
        COALESCE(q.qr_count, 0)::int AS qr_count,
        COALESCE(ord.order_count, 0)::int AS order_count,
        COALESCE(ord.revenue, 0)::numeric AS revenue
      FROM restaurants r
      LEFT JOIN users u ON u.user_id = r.owner_id
      LEFT JOIN (
        SELECT restaurant_id, COUNT(*) AS table_count FROM tables GROUP BY restaurant_id
      ) t ON t.restaurant_id = r.restaurant_id
      LEFT JOIN (
        SELECT restaurant_id, COUNT(*) AS room_count FROM rooms GROUP BY restaurant_id
      ) rm ON rm.restaurant_id = r.restaurant_id
      LEFT JOIN (
        SELECT restaurant_id, COUNT(*) AS qr_count FROM qr_codes GROUP BY restaurant_id
      ) q ON q.restaurant_id = r.restaurant_id
      LEFT JOIN (
        SELECT restaurant_id,
               COUNT(*) AS order_count,
               COALESCE(SUM(total_amount) FILTER (WHERE status != 'CANCELLED'), 0) AS revenue
        FROM orders
        GROUP BY restaurant_id
      ) ord ON ord.restaurant_id = r.restaurant_id
      ORDER BY r.created_at DESC
    `);

    const properties = propsRes.rows.map((r) => ({
      restaurantId: r.restaurant_id,
      name: r.name,
      type: r.type,
      address: r.address || '',
      phone: r.phone || '',
      isOpen: Boolean(r.is_open),
      platformActive: r.platform_active ?? true,
      managerAccessCode: r.manager_access_code || '',
      ownerId: r.owner_id || null,
      manager: r.manager_user_id
        ? {
            userId: r.manager_user_id,
            name: r.manager_name,
            email: r.manager_email,
            isDeveloper: Boolean(r.manager_is_developer),
          }
        : null,
      tableCount: Number(r.table_count || 0),
      roomCount: Number(r.room_count || 0),
      qrCount: Number(r.qr_count || 0),
      orderCount: Number(r.order_count || 0),
      revenue: toNumber(r.revenue, 0),
      createdAt: r.created_at,
    }));

    const summary = {
      totalProperties: properties.length,
      activeProperties: properties.filter((p) => p.platformActive).length,
      claimedProperties: properties.filter((p) => p.manager && !p.manager.isDeveloper).length,
      totalOrders: properties.reduce((acc, p) => acc + p.orderCount, 0),
      totalRevenue: Number(properties.reduce((acc, p) => acc + p.revenue, 0).toFixed(2)),
    };

    res.json({ summary, properties });
  })
);

// POST /api/developer/restaurants (Issue a new Hotel / Restaurant ID + Activation Key or Manager Login)
router.post(
  '/restaurants',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      restaurantId: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_-]{3,32}$/, 'Property ID must be 3-32 alphanumeric characters')
        .optional(),
      name: z.string().trim().min(2).max(150),
      type: z.enum(['RESTAURANT', 'HOTEL', 'HOSTEL', 'CAFETERIA']).default('HOTEL'),
      address: z.string().trim().max(300).optional().default(''),
      phone: z.string().trim().max(30).optional().default(''),
      upiId: z.string().trim().max(120).optional().default(''),
      tablesCount: z.number().int().min(0).max(50).optional().default(4),
      roomsCount: z.number().int().min(0).max(50).optional().default(0),
      managerName: z.string().trim().max(120).optional().default(''),
      managerEmail: z.string().trim().email().max(160).optional(),
      managerPassword: z.string().min(6).max(100).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid property payload.', 400);
    }

    const d = parsed.data;
    if ((d.managerEmail && !d.managerPassword) || (!d.managerEmail && d.managerPassword)) {
      throw new AppError('Provide both Manager Email and Password to create manager login directly.', 400);
    }

    const prefix = d.type === 'HOTEL' ? 'HOTEL' : d.type === 'HOSTEL' ? 'HOSTEL' : 'REST';
    const restaurantId = (d.restaurantId || generateShortId(prefix)).toUpperCase();

    const dupRest = await query(
      'SELECT restaurant_id FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1)',
      [restaurantId]
    );
    if (dupRest.rows.length > 0) {
      throw new AppError(`Property ID "${restaurantId}" already exists.`, 409);
    }

    if (d.managerEmail) {
      const dupEmail = await query('SELECT user_id FROM users WHERE email = $1', [
        d.managerEmail.toLowerCase(),
      ]);
      if (dupEmail.rows.length > 0) {
        throw new AppError('Manager email is already registered.', 409);
      }
    }

    const qrBase = await resolveQrBase();
    const accessCode = d.managerEmail ? '' : makeAccessCode();
    const managerHash = d.managerPassword ? await bcrypt.hash(d.managerPassword, 10) : null;

    const created = await withTransaction(async (tx) => {
      let ownerUserId = req.user!.userId;
      let managerInfo: { userId: string; name: string; email: string } | null = null;

      if (d.managerEmail && managerHash) {
        ownerUserId = generateShortId('USR_MGR_');
        const mgrName = sanitizeText(d.managerName || `${d.name} Manager`);
        await tx.query(
          `INSERT INTO users (user_id, name, email, password_hash, role, restaurant_id, phone, is_developer)
           VALUES ($1, $2, $3, $4, 'ADMIN', $5, $6, false)`,
          [ownerUserId, mgrName, d.managerEmail.toLowerCase(), managerHash, restaurantId, sanitizeText(d.phone)]
        );
        managerInfo = { userId: ownerUserId, name: mgrName, email: d.managerEmail.toLowerCase() };
      }

      const restRes = await tx.query(
        `INSERT INTO restaurants (restaurant_id, name, type, address, phone, owner_id, manager_access_code, platform_active, is_open)
         VALUES ($1, $2, $3, $4, $5, $6, $7, true, true)
         RETURNING *`,
        [
          restaurantId,
          sanitizeText(d.name),
          d.type,
          sanitizeText(d.address),
          sanitizeText(d.phone),
          ownerUserId,
          accessCode,
        ]
      );

      await tx.query(
        `INSERT INTO restaurant_settings (restaurant_id, upi_id) VALUES ($1, $2)`,
        [restaurantId, sanitizeText(d.upiId)]
      );

      const defaultCats = [
        ['Breakfast', 'breakfast', 1, 'sunrise'],
        ['Lunch', 'lunch', 2, 'sun'],
        ['Dinner', 'dinner', 3, 'moon'],
        ['Snacks', 'snacks', 4, 'cookie'],
        ['Drinks', 'drinks', 5, 'coffee'],
        ['Special Items', 'special-items', 6, 'sparkles'],
      ] as const;
      for (const [catName, slug, order, icon] of defaultCats) {
        await tx.query(
          `INSERT INTO categories (category_id, restaurant_id, name, slug, display_order, icon)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [generateShortId('CAT'), restaurantId, catName, slug, order, icon]
        );
      }

      let qrCount = 0;
      for (let i = 1; i <= d.tablesCount; i++) {
        const num = String(i).padStart(2, '0');
        const tableId = `${restaurantId}_TABLE${num}`;
        const label = `Table ${num}`;
        await tx.query(
          `INSERT INTO tables (table_id, restaurant_id, table_number, label, capacity, zone)
           VALUES ($1, $2, $3, $4, 4, 'Main Dining')`,
          [tableId, restaurantId, num, label]
        );
        const relUrl = `/menu/${restaurantId}/${tableId}`;
        const qrDataUrl = await QRCode.toDataURL(`${qrBase}${relUrl}`, { width: 360, margin: 2 });
        await tx.query(
          `INSERT INTO qr_codes (qr_id, restaurant_id, target_type, target_id, target_label, target_url, qr_data_url)
           VALUES ($1, $2, 'TABLE', $3, $4, $5, $6)`,
          [`QR_${restaurantId}_${tableId}`, restaurantId, tableId, label, relUrl, qrDataUrl]
        );
        qrCount++;
      }

      for (let i = 1; i <= d.roomsCount; i++) {
        const num = String(100 + i);
        const roomId = `${restaurantId}_ROOM${num}`;
        const label = `Room ${num}`;
        await tx.query(
          `INSERT INTO rooms (room_id, restaurant_id, room_number, label, floor, hostel_block)
           VALUES ($1, $2, $3, $4, '1st Floor', 'Main Wing')`,
          [roomId, restaurantId, num, label]
        );
        const relUrl = `/menu/${restaurantId}/${roomId}`;
        const qrDataUrl = await QRCode.toDataURL(`${qrBase}${relUrl}`, { width: 360, margin: 2 });
        await tx.query(
          `INSERT INTO qr_codes (qr_id, restaurant_id, target_type, target_id, target_label, target_url, qr_data_url)
           VALUES ($1, $2, 'ROOM', $3, $4, $5, $6)`,
          [`QR_${restaurantId}_${roomId}`, restaurantId, roomId, label, relUrl, qrDataUrl]
        );
        qrCount++;
      }

      return {
        restaurant: restRes.rows[0],
        accessCode,
        manager: managerInfo,
        qrCount,
      };
    });

    res.status(201).json({
      restaurant: {
        restaurantId: created.restaurant.restaurant_id,
        name: created.restaurant.name,
        type: created.restaurant.type,
        platformActive: created.restaurant.platform_active,
      },
      accessCode: created.accessCode,
      manager: created.manager,
      qrCount: created.qrCount,
    });
  })
);

// POST /api/developer/restaurants/:restaurantId/regenerate-code
router.post(
  '/restaurants/:restaurantId/regenerate-code',
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    const nextCode = makeAccessCode();
    const updated = await query(
      `UPDATE restaurants SET manager_access_code = $1, updated_at = NOW()
       WHERE UPPER(restaurant_id) = UPPER($2)
       RETURNING restaurant_id, name, manager_access_code`,
      [nextCode, restaurantId]
    );
    if (updated.rows.length === 0) {
      throw new AppError(`Property ${restaurantId} not found.`, 404, 'NOT_FOUND');
    }
    res.json({
      restaurantId: updated.rows[0].restaurant_id,
      accessCode: updated.rows[0].manager_access_code,
    });
  })
);

// POST /api/developer/restaurants/:restaurantId/assign-manager
router.post(
  '/restaurants/:restaurantId/assign-manager',
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(160),
      password: z.string().min(6).max(100),
      phone: z.string().trim().max(30).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid manager details.', 400);
    }

    const restRes = await query(
      'SELECT restaurant_id, name FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1)',
      [restaurantId]
    );
    if (restRes.rows.length === 0) {
      throw new AppError(`Property ${restaurantId} not found.`, 404, 'NOT_FOUND');
    }
    const canonicalRestId = restRes.rows[0].restaurant_id;
    const email = parsed.data.email.toLowerCase();

    const dup = await query('SELECT user_id FROM users WHERE email = $1', [email]);
    if (dup.rows.length > 0) {
      throw new AppError('Email already registered.', 409);
    }

    const hash = await bcrypt.hash(parsed.data.password, 10);
    const mgrId = generateShortId('USR_MGR_');

    await withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO users (user_id, name, email, password_hash, role, restaurant_id, phone, is_developer)
         VALUES ($1, $2, $3, $4, 'ADMIN', $5, $6, false)`,
        [mgrId, sanitizeText(parsed.data.name), email, hash, canonicalRestId, sanitizeText(parsed.data.phone)]
      );
      await tx.query(
        `UPDATE restaurants SET owner_id = $1, manager_access_code = '', updated_at = NOW() WHERE restaurant_id = $2`,
        [mgrId, canonicalRestId]
      );
    });

    res.status(201).json({
      manager: {
        userId: mgrId,
        name: sanitizeText(parsed.data.name),
        email,
        restaurantId: canonicalRestId,
      },
    });
  })
);

// PATCH /api/developer/restaurants/:restaurantId/status
router.patch(
  '/restaurants/:restaurantId/status',
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    const parsed = z.object({ platformActive: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('platformActive boolean is required.', 400);
    }
    const updated = await query(
      `UPDATE restaurants
       SET platform_active = $1,
           is_open = CASE WHEN $1 = false THEN false ELSE is_open END,
           updated_at = NOW()
       WHERE UPPER(restaurant_id) = UPPER($2)
       RETURNING restaurant_id, platform_active, is_open`,
      [parsed.data.platformActive, restaurantId]
    );
    if (updated.rows.length === 0) {
      throw new AppError(`Property ${restaurantId} not found.`, 404, 'NOT_FOUND');
    }
    res.json({
      restaurantId: updated.rows[0].restaurant_id,
      platformActive: updated.rows[0].platform_active,
      isOpen: updated.rows[0].is_open,
    });
  })
);

export default router;
