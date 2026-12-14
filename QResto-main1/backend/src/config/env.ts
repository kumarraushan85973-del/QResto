import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const configuredJwtSecret = (process.env.JWT_SECRET || '').trim();
const PLACEHOLDER_SECRETS = new Set([
  'change_this_to_a_long_random_secret_in_production',
  'replace_with_a_64_char_random_secret',
]);

if (nodeEnv === 'production' && (!configuredJwtSecret || PLACEHOLDER_SECRETS.has(configuredJwtSecret) || configuredJwtSecret.length < 16)) {
  throw new Error('JWT_SECRET must be set to a strong secret (>= 16 chars) in production.');
}

const resolvedJwtSecret =
  configuredJwtSecret && !PLACEHOLDER_SECRETS.has(configuredJwtSecret)
    ? configuredJwtSecret
    : crypto.randomBytes(32).toString('hex');

export const env = {
  NODE_ENV: nodeEnv,
  PORT: Number(process.env.PORT || 5000),
  DATABASE_URL: process.env.DATABASE_URL || '',
  PGLITE_DATA_DIR:
    process.env.PGLITE_DATA_DIR ||
    (process.env.VITEST === 'true' || nodeEnv === 'test'
      ? 'memory://'
      : path.resolve(__dirname, '../../data/pgdata')),
  JWT_SECRET: resolvedJwtSecret,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',
  PUBLIC_TUNNEL: process.env.PUBLIC_TUNNEL !== 'false',
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME || '',
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY || '',
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET || '',
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || '',
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET || '',
  DEVELOPER_EMAIL: process.env.DEVELOPER_EMAIL || 'developer@qresto.app',
  DEVELOPER_PASSWORD: process.env.DEVELOPER_PASSWORD || '',
};
