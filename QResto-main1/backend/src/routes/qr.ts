import { Router, type Request } from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { env } from '../config/env.js';
import { query } from '../db/index.js';
import { assertRestaurantPermission, authenticate, requireRoles } from '../middleware/auth.js';
import { getTunnelState, startPublicTunnel, stopPublicTunnel } from '../services/tunnel.js';
import {
  AppError,
  asyncHandler,
  getLanIpv4Addresses,
  isLoopbackUrl,
  isPublicInternetUrl,
  paramStr,
  resolvePublicFrontendUrl,
  sanitizeText,
} from '../utils/helpers.js';

const router = Router();
const PUBLIC_BASE_CONFIG_KEY = 'public_qr_base_url';

function getFrontendPort(): string {
  try {
    const u = new URL(env.FRONTEND_URL);
    if (u.port) return u.port;
  } catch {
    // ignore
  }
  return '5173';
}

async function getSavedPublicBaseUrl(): Promise<string> {
  try {
    const res = await query('SELECT value FROM app_config WHERE key = $1 LIMIT 1', [
      PUBLIC_BASE_CONFIG_KEY,
    ]);
    return (res.rows[0]?.value || '').trim();
  } catch {
    return '';
  }
}

async function savePublicBaseUrl(url: string): Promise<void> {
  await query(
    `INSERT INTO app_config (key, value, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (key)
     DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [PUBLIC_BASE_CONFIG_KEY, url]
  );
}

function getRequestPublicOrigin(req?: Request): string | null {
  if (!req) return null;
  const xfHost = req.get('x-forwarded-host')?.split(',')[0]?.trim();
  const xfProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (xfHost) {
    const candidate = `${xfProto}://${xfHost}`;
    if (isPublicInternetUrl(candidate)) return candidate;
  }

  const origin = req.get('origin')?.trim();
  if (origin && isPublicInternetUrl(origin)) {
    return origin;
  }

  const host = req.get('host')?.trim();
  if (host) {
    const proto = req.protocol || 'http';
    const candidate = `${proto}://${host}`;
    if (isPublicInternetUrl(candidate)) return candidate;
  }
  return null;
}

async function getNetworkInfo(requestedBaseUrl?: string, req?: Request) {
  const port = getFrontendPort();
  const lanIps = getLanIpv4Addresses();
  const lanUrls = lanIps.map((ip) => `http://${ip}:${port}`);
  const tunnel = getTunnelState();
  const savedPublicBaseUrl = await getSavedPublicBaseUrl();
  const requestBaseUrl = getRequestPublicOrigin(req);

  const recommendedBaseUrl = resolvePublicFrontendUrl(requestedBaseUrl, env.FRONTEND_URL, {
    tunnelUrl: tunnel.publicUrl,
    savedPublicUrl: savedPublicBaseUrl || null,
    requestBaseUrl,
  });

  return {
    recommendedBaseUrl,
    lanUrls,
    hasLanAccess: lanUrls.length > 0,
    isPublicInternetReachable: isPublicInternetUrl(recommendedBaseUrl),
    savedPublicBaseUrl,
    tunnel,
    configuredFrontendUrl: env.FRONTEND_URL,
  };
}

function formatQr(q: any, baseUrl: string) {
  const cleanBase = baseUrl.replace(/\/$/, '');
  return {
    qrId: q.qr_id,
    restaurantId: q.restaurant_id,
    targetType: q.target_type,
    targetId: q.target_id,
    targetLabel: q.target_label,
    targetUrl: q.target_url,
    fullUrl: `${cleanBase}${q.target_url}`,
    qrDataUrl: q.qr_data_url,
    scanCount: Number(q.scan_count || 0),
    createdAt: q.created_at,
  };
}

async function renderQrDataUrl(fullUrl: string): Promise<string> {
  return QRCode.toDataURL(fullUrl, {
    width: 360,
    margin: 2,
    color: { dark: '#0f172a', light: '#ffffff' },
  });
}

async function upsertQrRecord(params: {
  restaurantId: string;
  targetType: 'TABLE' | 'ROOM';
  targetId: string;
  targetLabel: string;
  baseUrl?: string;
  req?: Request;
}) {
  const networkInfo = await getNetworkInfo(params.baseUrl, params.req);
  const effectiveBaseUrl = networkInfo.recommendedBaseUrl;
  const relativeUrl = `/menu/${params.restaurantId}/${params.targetId}`;
  const qrFullUrl = `${effectiveBaseUrl.replace(/\/$/, '')}${relativeUrl}`;
  const qrDataUrl = await renderQrDataUrl(qrFullUrl);
  const qrId = `QR_${params.restaurantId}_${params.targetId}`;

  const upserted = await query(
    `INSERT INTO qr_codes (qr_id, restaurant_id, target_type, target_id, target_label, target_url, qr_data_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (restaurant_id, target_id)
     DO UPDATE SET target_type = EXCLUDED.target_type,
                   target_label = EXCLUDED.target_label,
                   target_url = EXCLUDED.target_url,
                   qr_data_url = EXCLUDED.qr_data_url
     RETURNING *`,
    [
      qrId,
      params.restaurantId,
      params.targetType,
      params.targetId,
      params.targetLabel,
      relativeUrl,
      qrDataUrl,
    ]
  );

  return { qrCode: formatQr(upserted.rows[0], effectiveBaseUrl), fullUrl: qrFullUrl };
}

// GET /api/qr/network-info (before /:tableId)
router.get(
  '/network-info',
  asyncHandler(async (req, res) => {
    const requestedBaseUrl = typeof req.query.baseUrl === 'string' ? req.query.baseUrl : undefined;
    res.json(await getNetworkInfo(requestedBaseUrl, req));
  })
);

// POST /api/qr/tunnel/start (Admin: start public cross-network HTTPS tunnel)
router.post(
  '/tunnel/start',
  authenticate,
  requireRoles('DEVELOPER'),
  asyncHandler(async (req, res) => {
    const tunnel = await startPublicTunnel();
    const networkInfo = await getNetworkInfo(undefined, req);
    res.json({ tunnel, networkInfo });
  })
);

// POST /api/qr/tunnel/stop (Admin: stop public cross-network HTTPS tunnel)
router.post(
  '/tunnel/stop',
  authenticate,
  requireRoles('DEVELOPER'),
  asyncHandler(async (req, res) => {
    const tunnel = await stopPublicTunnel();
    const networkInfo = await getNetworkInfo(undefined, req);
    res.json({ tunnel, networkInfo });
  })
);

// PUT /api/qr/public-base-url (Admin: persist custom public domain / ngrok / deployed URL)
router.put(
  '/public-base-url',
  authenticate,
  requireRoles('DEVELOPER'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      baseUrl: z.string().trim().max(300),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('Invalid baseUrl payload.', 400);
    }
    const raw = parsed.data.baseUrl.replace(/\/$/, '');
    if (raw) {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(raw);
      } catch {
        throw new AppError('Enter a valid URL starting with https:// or http://', 400);
      }
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new AppError('URL must use https:// or http://', 400);
      }
      if (isLoopbackUrl(raw)) {
        throw new AppError('Loopback localhost URLs cannot be scanned by other devices.', 400);
      }
    }
    await savePublicBaseUrl(raw);
    const networkInfo = await getNetworkInfo(undefined, req);
    res.json({ success: true, networkInfo });
  })
);

// POST /api/qr/generate
router.post(
  '/generate',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      restaurantId: z.string().trim().min(2).max(32),
      targetType: z.enum(['TABLE', 'ROOM']).default('TABLE'),
      targetId: z.string().trim().min(2).max(32),
      targetLabel: z.string().trim().max(80).optional(),
      baseUrl: z.string().trim().url().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid QR request.', 400);
    }

    const { restaurantId, targetType, targetId, targetLabel, baseUrl } = parsed.data;
    await assertRestaurantPermission(req.user!, restaurantId);

    const normalizedTargetId = targetId.toUpperCase();
    let label = targetLabel ? sanitizeText(targetLabel) : undefined;

    if (targetType === 'TABLE') {
      const existingTable = await query(
        'SELECT table_id, label FROM tables WHERE restaurant_id = $1 AND table_id = $2',
        [restaurantId, normalizedTargetId]
      );
      if (existingTable.rows.length === 0) {
        const num = normalizedTargetId.replace(/^.*TABLE/, '') || normalizedTargetId;
        label = label || `Table ${num}`;
        await query(
          `INSERT INTO tables (table_id, restaurant_id, table_number, label, capacity, zone)
           VALUES ($1, $2, $3, $4, 4, 'Main Dining')
           ON CONFLICT (table_id) DO NOTHING`,
          [normalizedTargetId, restaurantId, num, label]
        );
      } else {
        label = label || existingTable.rows[0].label;
      }
    } else {
      const existingRoom = await query(
        'SELECT room_id, label FROM rooms WHERE restaurant_id = $1 AND room_id = $2',
        [restaurantId, normalizedTargetId]
      );
      if (existingRoom.rows.length === 0) {
        const num = normalizedTargetId.replace(/^.*ROOM/, '') || normalizedTargetId;
        label = label || `Room ${num}`;
        await query(
          `INSERT INTO rooms (room_id, restaurant_id, room_number, label, floor, hostel_block)
           VALUES ($1, $2, $3, $4, '1st Floor', 'Block A')
           ON CONFLICT (room_id) DO NOTHING`,
          [normalizedTargetId, restaurantId, num, label]
        );
      } else {
        label = label || existingRoom.rows[0].label;
      }
    }

    const generated = await upsertQrRecord({
      restaurantId,
      targetType,
      targetId: normalizedTargetId,
      targetLabel: label || normalizedTargetId,
      baseUrl,
      req,
    });

    res.status(201).json(generated);
  })
);

// POST /api/qr/generate-all (Bulk-generate QRs for all active tables & rooms)
router.post(
  '/generate-all',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      restaurantId: z.string().trim().min(2).max(32),
      baseUrl: z.string().trim().url().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid bulk QR request.', 400);
    }

    const { restaurantId, baseUrl } = parsed.data;
    await assertRestaurantPermission(req.user!, restaurantId);

    const [tablesRes, roomsRes] = await Promise.all([
      query('SELECT table_id, label FROM tables WHERE restaurant_id = $1 AND is_active = true', [
        restaurantId,
      ]),
      query('SELECT room_id, label FROM rooms WHERE restaurant_id = $1 AND is_active = true', [
        restaurantId,
      ]),
    ]);

    const generated: any[] = [];
    for (const t of tablesRes.rows) {
      const item = await upsertQrRecord({
        restaurantId,
        targetType: 'TABLE',
        targetId: t.table_id,
        targetLabel: t.label,
        baseUrl,
        req,
      });
      generated.push(item.qrCode);
    }
    for (const r of roomsRes.rows) {
      const item = await upsertQrRecord({
        restaurantId,
        targetType: 'ROOM',
        targetId: r.room_id,
        targetLabel: r.label,
        baseUrl,
        req,
      });
      generated.push(item.qrCode);
    }

    res.status(201).json({
      count: generated.length,
      qrCodes: generated,
      networkInfo: await getNetworkInfo(baseUrl, req),
    });
  })
);

// GET /api/qr/restaurant/:restaurantId
router.get(
  '/restaurant/:restaurantId',
  asyncHandler(async (req, res) => {
    const { restaurantId } = req.params;
    const requestedBaseUrl = typeof req.query.baseUrl === 'string' ? req.query.baseUrl : undefined;
    const networkInfo = await getNetworkInfo(requestedBaseUrl, req);
    const result = await query(
      'SELECT * FROM qr_codes WHERE restaurant_id = $1 ORDER BY target_type ASC, target_id ASC',
      [restaurantId]
    );

    const qrCodes = await Promise.all(
      result.rows.map(async (q) => {
        const formatted = formatQr(q, networkInfo.recommendedBaseUrl);
        if (requestedBaseUrl || !isLoopbackUrl(networkInfo.recommendedBaseUrl)) {
          formatted.qrDataUrl = await renderQrDataUrl(formatted.fullUrl);
        }
        return formatted;
      })
    );

    res.json({ qrCodes, networkInfo });
  })
);

// DELETE /api/qr/:qrId
router.delete(
  '/:qrId',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const qrId = paramStr(req.params.qrId);
    const existing = await query('SELECT restaurant_id FROM qr_codes WHERE qr_id = $1', [qrId]);
    if (existing.rows.length === 0) {
      throw new AppError('QR code not found.', 404);
    }
    await assertRestaurantPermission(req.user!, existing.rows[0].restaurant_id);
    await query('DELETE FROM qr_codes WHERE qr_id = $1', [qrId]);
    res.json({ success: true, qrId });
  })
);

// GET /api/qr/:tableId
router.get(
  '/:tableId',
  asyncHandler(async (req, res) => {
    const { tableId } = req.params;
    const restaurantId = req.query.restaurantId as string | undefined;
    const result = restaurantId
      ? await query('SELECT * FROM qr_codes WHERE target_id = $1 AND restaurant_id = $2', [
          tableId,
          restaurantId,
        ])
      : await query('SELECT * FROM qr_codes WHERE target_id = $1 OR qr_id = $1 LIMIT 1', [tableId]);

    if (result.rows.length === 0) {
      throw new AppError(`QR code for ${tableId} not found.`, 404, 'NOT_FOUND');
    }
    const networkInfo = await getNetworkInfo(undefined, req);
    const formatted = formatQr(result.rows[0], networkInfo.recommendedBaseUrl);
    if (!isLoopbackUrl(networkInfo.recommendedBaseUrl)) {
      formatted.qrDataUrl = await renderQrDataUrl(formatted.fullUrl);
    }
    res.json({ qrCode: formatted, networkInfo });
  })
);

export default router;
