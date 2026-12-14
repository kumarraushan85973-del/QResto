import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/index.js';
import { assertRestaurantPermission, authenticate, requireRoles } from '../middleware/auth.js';
import { assistanceRateLimiter } from '../middleware/rateLimit.js';
import { emitAssistanceEvent } from '../services/socket.js';
import { AppError, asyncHandler, generateShortId, paramStr, sanitizeText } from '../utils/helpers.js';

const router = Router();

function formatRequest(r: any) {
  return {
    requestId: r.request_id,
    restaurantId: r.restaurant_id,
    tableOrRoomId: r.table_or_room_id,
    requestType: r.request_type,
    message: r.message,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

// POST /api/assistance (Customer calls waiter/staff)
router.post(
  '/',
  assistanceRateLimiter,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      restaurantId: z.string().trim().min(2).max(32),
      tableOrRoomId: z.string().trim().min(2).max(32),
      requestType: z
        .enum(['WAITER_ASSISTANCE', 'WATER_REFILL', 'BILL_REQUEST', 'CLEANING', 'OTHER'])
        .optional()
        .default('WAITER_ASSISTANCE'),
      message: z.string().trim().max(300).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid assistance request.', 400);
    }

    const { restaurantId, tableOrRoomId, requestType } = parsed.data;
    const message = sanitizeText(parsed.data.message);

    // Verify location belongs to the restaurant
    const [tRes, rRes] = await Promise.all([
      query('SELECT 1 FROM tables WHERE restaurant_id = $1 AND table_id = $2', [
        restaurantId,
        tableOrRoomId,
      ]),
      query('SELECT 1 FROM rooms WHERE restaurant_id = $1 AND room_id = $2', [
        restaurantId,
        tableOrRoomId,
      ]),
    ]);
    if (tRes.rows.length === 0 && rRes.rows.length === 0) {
      throw new AppError('Invalid restaurant or table/room location.', 400, 'INVALID_LOCATION');
    }

    const requestId = generateShortId('AST-');
    const inserted = await query(
      `INSERT INTO assistance_requests (request_id, restaurant_id, table_or_room_id, request_type, message)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [requestId, restaurantId, tableOrRoomId, requestType, message]
    );

    const formatted = formatRequest(inserted.rows[0]);
    emitAssistanceEvent(restaurantId, tableOrRoomId, 'assistance:new', formatted);
    res.status(201).json({ request: formatted });
  })
);

// GET /api/assistance/restaurant/:restaurantId
router.get(
  '/restaurant/:restaurantId',
  authenticate,
  requireRoles('CHEF', 'DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    await assertRestaurantPermission(req.user!, restaurantId);

    const result = await query(
      `SELECT * FROM assistance_requests
       WHERE restaurant_id = $1
       ORDER BY CASE status WHEN 'OPEN' THEN 0 WHEN 'ACKNOWLEDGED' THEN 1 ELSE 2 END, created_at DESC
       LIMIT 50`,
      [restaurantId]
    );
    res.json({ requests: result.rows.map(formatRequest) });
  })
);

// PUT /api/assistance/:requestId/status
router.put(
  '/:requestId/status',
  authenticate,
  requireRoles('CHEF', 'DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const requestId = paramStr(req.params.requestId);
    const parsed = z
      .object({ status: z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']) })
      .safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('Valid status is required.', 400);
    }

    const existing = await query('SELECT * FROM assistance_requests WHERE request_id = $1', [
      requestId,
    ]);
    if (existing.rows.length === 0) {
      throw new AppError('Assistance request not found.', 404);
    }
    await assertRestaurantPermission(req.user!, existing.rows[0].restaurant_id);

    const updated = await query(
      `UPDATE assistance_requests SET status = $1, updated_at = NOW() WHERE request_id = $2 RETURNING *`,
      [parsed.data.status, requestId]
    );
    const formatted = formatRequest(updated.rows[0]);
    emitAssistanceEvent(
      formatted.restaurantId,
      formatted.tableOrRoomId,
      'assistance:updated',
      formatted
    );
    res.json({ request: formatted });
  })
);

export default router;
