import { Router } from 'express';
import { query } from '../db/index.js';
import {
  assertRestaurantPermission,
  authenticate,
  getOwnedRestaurantIds,
  requireRoles,
} from '../middleware/auth.js';
import { AppError, asyncHandler, toNumber } from '../utils/helpers.js';

const router = Router();

async function resolveScope(user: Express.Request['user'], restaurantId?: string): Promise<string[]> {
  if (restaurantId) {
    await assertRestaurantPermission(user!, restaurantId);
    return [restaurantId];
  }
  const ownedIds = await getOwnedRestaurantIds(user!);
  if (ownedIds.length === 0) {
    throw new AppError('No restaurant found for your account.', 404, 'NOT_FOUND');
  }
  return ownedIds;
}

// GET /api/analytics/sales
router.get(
  '/sales',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const scopedIds = await resolveScope(
      req.user,
      req.query.restaurantId as string | undefined
    );

    const where = `WHERE restaurant_id = ANY($1) AND status <> 'CANCELLED'`;
    const params = [scopedIds];

    const [summaryRes, dailyRes, paymentMethodRes] = await Promise.all([
      query(
        `SELECT
           COUNT(*)::int AS total_orders,
           COALESCE(SUM(total_amount), 0)::numeric(12,2) AS total_revenue,
           COALESCE(SUM(CASE WHEN payment_status = 'PAID' THEN total_amount ELSE 0 END), 0)::numeric(12,2) AS paid_revenue,
           COALESCE(SUM(CASE WHEN created_at::date = CURRENT_DATE THEN total_amount ELSE 0 END), 0)::numeric(12,2) AS today_revenue,
           COALESCE(AVG(total_amount), 0)::numeric(10,2) AS avg_order_value
         FROM orders ${where}`,
        params
      ),
      query(
        `SELECT
           TO_CHAR(created_at::date, 'YYYY-MM-DD') AS day,
           COUNT(*)::int AS orders,
           COALESCE(SUM(total_amount), 0)::numeric(12,2) AS revenue
         FROM orders ${where}
         GROUP BY created_at::date
         ORDER BY created_at::date ASC
         LIMIT 14`,
        params
      ),
      query(
        `SELECT payment_method, COUNT(*)::int AS count, COALESCE(SUM(total_amount), 0)::numeric(12,2) AS revenue
         FROM orders ${where}
         GROUP BY payment_method`,
        params
      ),
    ]);

    const s = summaryRes.rows[0];
    res.json({
      summary: {
        totalOrders: Number(s?.total_orders || 0),
        totalRevenue: toNumber(s?.total_revenue),
        paidRevenue: toNumber(s?.paid_revenue),
        todayRevenue: toNumber(s?.today_revenue),
        avgOrderValue: toNumber(s?.avg_order_value),
      },
      dailyRevenue: dailyRes.rows.map((r) => ({
        day: r.day,
        orders: Number(r.orders),
        revenue: toNumber(r.revenue),
      })),
      paymentMethods: paymentMethodRes.rows.map((r) => ({
        method: r.payment_method,
        count: Number(r.count),
        revenue: toNumber(r.revenue),
      })),
    });
  })
);

// GET /api/analytics/orders
router.get(
  '/orders',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER', 'CHEF'),
  asyncHandler(async (req, res) => {
    const scopedIds = await resolveScope(
      req.user,
      req.query.restaurantId as string | undefined
    );
    const where = 'WHERE restaurant_id = ANY($1)';
    const params = [scopedIds];

    const [byStatusRes, byLocationRes, avgPrepRes] = await Promise.all([
      query(
        `SELECT status, COUNT(*)::int AS count FROM orders ${where} GROUP BY status`,
        params
      ),
      query(
        `SELECT location_type, COUNT(*)::int AS count FROM orders ${where} GROUP BY location_type`,
        params
      ),
      query(
        `SELECT COALESCE(AVG(estimated_prep_minutes), 0)::numeric(10,1) AS avg_prep
         FROM orders ${where}`,
        params
      ),
    ]);

    res.json({
      byStatus: byStatusRes.rows.map((r) => ({
        status: r.status,
        count: Number(r.count),
      })),
      byLocationType: byLocationRes.rows.map((r) => ({
        locationType: r.location_type,
        count: Number(r.count),
      })),
      avgEstimatedPrepMinutes: toNumber(avgPrepRes.rows[0]?.avg_prep),
    });
  })
);

// GET /api/analytics/menu
router.get(
  '/menu',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER', 'CHEF'),
  asyncHandler(async (req, res) => {
    const scopedIds = await resolveScope(
      req.user,
      req.query.restaurantId as string | undefined
    );
    const params = [scopedIds];

    const [topDishesRes, availabilityRes] = await Promise.all([
      query(
        `SELECT oi.dish_id, oi.dish_name, SUM(oi.quantity)::int AS total_qty, SUM(oi.line_total)::numeric(12,2) AS total_revenue
         FROM order_items oi
         JOIN orders o ON o.order_id = oi.order_id
         WHERE o.restaurant_id = ANY($1) AND o.status <> 'CANCELLED'
         GROUP BY oi.dish_id, oi.dish_name
         ORDER BY total_qty DESC
         LIMIT 10`,
        params
      ),
      query(
        `SELECT availability, COUNT(*)::int AS count
         FROM dishes d WHERE d.restaurant_id = ANY($1)
         GROUP BY availability`,
        params
      ),
    ]);

    res.json({
      topDishes: topDishesRes.rows.map((r) => ({
        dishId: r.dish_id,
        dishName: r.dish_name,
        totalQuantity: Number(r.total_qty),
        totalRevenue: toNumber(r.total_revenue),
      })),
      availabilityBreakdown: availabilityRes.rows.map((r) => ({
        availability: r.availability,
        count: Number(r.count),
      })),
    });
  })
);

export default router;
