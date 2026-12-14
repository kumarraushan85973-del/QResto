import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/index.js';
import { assertRestaurantPermission, authenticate, requireRoles } from '../middleware/auth.js';
import { emitOrderStatusUpdated } from '../services/socket.js';
import { AppError, asyncHandler, paramStr, toNumber } from '../utils/helpers.js';

const router = Router();

// GET /api/payments/restaurant/:restaurantId (Admin only)
router.get(
  '/restaurant/:restaurantId',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    await assertRestaurantPermission(req.user!, restaurantId);

    const result = await query(
      `SELECT p.*, o.customer_name, o.location_label, o.table_or_room_id, o.status AS order_status
       FROM payments p
       JOIN orders o ON o.order_id = p.order_id
       WHERE p.restaurant_id = $1
       ORDER BY p.created_at DESC
       LIMIT 200`,
      [restaurantId]
    );

    res.json({
      payments: result.rows.map((p) => ({
        paymentId: p.payment_id,
        orderId: p.order_id,
        restaurantId: p.restaurant_id,
        method: p.method,
        amount: toNumber(p.amount),
        currency: p.currency,
        status: p.status,
        razorpayOrderId: p.razorpay_order_id,
        razorpayPaymentId: p.razorpay_payment_id,
        customerName: p.customer_name,
        locationLabel: p.location_label || p.table_or_room_id,
        orderStatus: p.order_status,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
      })),
    });
  })
);

// PUT /api/payments/:paymentId/status (Admin marks Cash paid or records Refund)
router.put(
  '/:paymentId/status',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const paymentId = paramStr(req.params.paymentId);
    const parsed = z
      .object({
        status: z.enum(['PENDING', 'PAID', 'FAILED', 'REFUNDED']),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('Valid payment status is required.', 400);
    }

    const existingRes = await query('SELECT * FROM payments WHERE payment_id = $1', [paymentId]);
    if (existingRes.rows.length === 0) {
      throw new AppError(`Payment ${paymentId} not found.`, 404, 'NOT_FOUND');
    }
    const existing = existingRes.rows[0];
    await assertRestaurantPermission(req.user!, existing.restaurant_id);

    const { status } = parsed.data;
    await withTransaction(async (tx) => {
      await tx.query(
        'UPDATE payments SET status = $1, updated_at = NOW() WHERE payment_id = $2',
        [status, paymentId]
      );
      await tx.query(
        'UPDATE orders SET payment_status = $1, updated_at = NOW() WHERE order_id = $2',
        [status, existing.order_id]
      );
    });

    const updatedOrderRes = await query('SELECT * FROM orders WHERE order_id = $1', [
      existing.order_id,
    ]);
    const ord = updatedOrderRes.rows[0];
    if (ord) {
      emitOrderStatusUpdated(ord.restaurant_id, ord.table_or_room_id, ord.order_id, {
        orderId: ord.order_id,
        paymentStatus: status,
        status: ord.status,
      });
    }

    res.json({
      payment: {
        paymentId,
        orderId: existing.order_id,
        status,
      },
    });
  })
);

export default router;
