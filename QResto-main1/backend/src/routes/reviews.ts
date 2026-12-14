import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/index.js';
import { optionalAuth } from '../middleware/auth.js';
import { AppError, asyncHandler, generateShortId, paramStr, sanitizeText, toNumber } from '../utils/helpers.js';

const router = Router();

// GET /api/reviews/restaurant/:restaurantId
router.get(
  '/restaurant/:restaurantId',
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    const result = await query(
      `SELECT r.*, d.dish_id, d.name AS dish_name
       FROM reviews r
       LEFT JOIN dishes d ON d.id = r.dish_db_id
       WHERE r.restaurant_id = $1
       ORDER BY r.created_at DESC
       LIMIT 100`,
      [restaurantId]
    );

    const avgRes = await query<{ avg_rating: string | null; count: string }>(
      `SELECT ROUND(AVG(rating)::numeric, 1)::text AS avg_rating, COUNT(*)::text AS count
       FROM reviews WHERE restaurant_id = $1`,
      [restaurantId]
    );

    res.json({
      summary: {
        averageRating: avgRes.rows[0]?.avg_rating ? toNumber(avgRes.rows[0].avg_rating) : null,
        totalReviews: Number(avgRes.rows[0]?.count || 0),
      },
      reviews: result.rows.map((r) => ({
        reviewId: r.review_id,
        restaurantId: r.restaurant_id,
        orderId: r.order_id,
        dishId: r.dish_id || null,
        dishName: r.dish_name || null,
        customerName: r.customer_name,
        rating: Number(r.rating),
        comment: r.comment,
        createdAt: r.created_at,
      })),
    });
  })
);

// POST /api/reviews
router.post(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      restaurantId: z.string().trim().min(2).max(32),
      dishId: z.string().trim().min(2).max(32).optional(),
      orderId: z.string().trim().min(2).max(32).optional(),
      customerName: z.string().trim().max(120).optional().default('Guest'),
      rating: z.number().int().min(1).max(5),
      comment: z.string().trim().max(500).optional().default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid review payload.', 400);
    }

    const d = parsed.data;
    const restCheck = await query('SELECT restaurant_id FROM restaurants WHERE restaurant_id = $1', [
      d.restaurantId,
    ]);
    if (restCheck.rows.length === 0) {
      throw new AppError(`Restaurant ${d.restaurantId} not found.`, 404);
    }

    let dishDbId: number | null = null;
    let dishName: string | null = null;
    if (d.dishId) {
      const dishRes = await query(
        'SELECT id, name FROM dishes WHERE dish_id = $1 AND restaurant_id = $2',
        [d.dishId, d.restaurantId]
      );
      if (dishRes.rows.length === 0) {
        throw new AppError(`Dish ${d.dishId} not found in this restaurant.`, 404);
      }
      dishDbId = Number(dishRes.rows[0].id);
      dishName = dishRes.rows[0].name;
    }

    if (d.orderId) {
      const ordRes = await query(
        'SELECT order_id FROM orders WHERE order_id = $1 AND restaurant_id = $2',
        [d.orderId, d.restaurantId]
      );
      if (ordRes.rows.length === 0) {
        throw new AppError(`Order ${d.orderId} not found in this restaurant.`, 404);
      }
    }

    const reviewId = generateShortId('REV-');
    const inserted = await query(
      `INSERT INTO reviews (review_id, restaurant_id, order_id, dish_db_id, customer_id, customer_name, rating, comment)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        reviewId,
        d.restaurantId,
        d.orderId || null,
        dishDbId,
        req.user?.userId || null,
        sanitizeText(d.customerName || req.user?.name || 'Guest') || 'Guest',
        d.rating,
        sanitizeText(d.comment),
      ]
    );

    const r = inserted.rows[0];
    res.status(201).json({
      review: {
        reviewId: r.review_id,
        restaurantId: r.restaurant_id,
        orderId: r.order_id,
        dishId: d.dishId || null,
        dishName,
        customerName: r.customer_name,
        rating: Number(r.rating),
        comment: r.comment,
        createdAt: r.created_at,
      },
    });
  })
);

export default router;
