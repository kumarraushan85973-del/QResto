import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/index.js';
import { assertRestaurantPermission, authenticate, requireRoles } from '../middleware/auth.js';
import { emitMenuEvent } from '../services/socket.js';
import {
  AppError,
  asyncHandler,
  generateShortId,
  isValidSafeMediaUrl,
  paramStr,
  sanitizeText,
  toNumber,
} from '../utils/helpers.js';

const router = Router();

function formatDish(d: any) {
  return {
    id: Number(d.id),
    dishId: d.dish_id,
    dishCode: d.dish_id,
    restaurantId: d.restaurant_id,
    categoryId: d.category_id,
    categoryName: d.category_name || '',
    name: d.name,
    description: d.description,
    price: toNumber(d.price),
    prepTimeMinutes: Number(d.prep_time_minutes),
    imageUrl: d.image_url,
    availability: d.availability,
    stockQuantity: Number(d.stock_quantity),
    lowStockThreshold: d.low_stock_threshold !== undefined ? Number(d.low_stock_threshold) : 5,
    avgRating: d.avg_rating !== undefined && d.avg_rating !== null ? toNumber(d.avg_rating) : null,
    reviewCount: d.review_count !== undefined ? Number(d.review_count) : 0,
    isVeg: Boolean(d.is_veg),
    isSpecial: Boolean(d.is_special),
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

const DISH_CODE_REGEX = /^[A-Za-z0-9_-]{3,32}$/;

const createDishSchema = z.object({
  dishId: z.string().trim().regex(DISH_CODE_REGEX).optional(),
  dishCode: z.string().trim().regex(DISH_CODE_REGEX).optional(),
  restaurantId: z.string().trim().min(2).max(32),
  categoryId: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(800).optional().default(''),
  price: z.number().min(0).max(100000),
  prepTimeMinutes: z.number().int().min(1).max(240),
  imageUrl: z.string().trim().max(1000).refine(isValidSafeMediaUrl, 'Image URL must be an http(s) URL or /uploads/ path.').optional().default(''),
  availability: z.enum(['AVAILABLE', 'UNAVAILABLE', 'LIMITED_STOCK']).optional().default('AVAILABLE'),
  stockQuantity: z.number().int().min(0).max(10000).optional().default(50),
  lowStockThreshold: z.number().int().min(0).max(500).optional().default(5),
  isVeg: z.boolean().optional().default(true),
  isSpecial: z.boolean().optional().default(false),
});

const updateDishSchema = z.object({
  dishId: z.string().trim().regex(DISH_CODE_REGEX).optional(),
  dishCode: z.string().trim().regex(DISH_CODE_REGEX).optional(),
  categoryId: z.string().trim().min(2).max(32).optional(),
  name: z.string().trim().min(2).max(150).optional(),
  description: z.string().trim().max(800).optional(),
  price: z.number().min(0).max(100000).optional(),
  prepTimeMinutes: z.number().int().min(1).max(240).optional(),
  imageUrl: z.string().trim().max(1000).refine(isValidSafeMediaUrl, 'Image URL must be an http(s) URL or /uploads/ path.').optional(),
  availability: z.enum(['AVAILABLE', 'UNAVAILABLE', 'LIMITED_STOCK']).optional(),
  stockQuantity: z.number().int().min(0).max(10000).optional(),
  lowStockThreshold: z.number().int().min(0).max(500).optional(),
  isVeg: z.boolean().optional(),
  isSpecial: z.boolean().optional(),
});

async function findDishByCodeOrId(identifier: string) {
  const isNumericId = /^\d+$/.test(identifier);
  const res = await query(
    `SELECT d.*, c.name AS category_name,
            COALESCE(i.low_stock_threshold, 5) AS low_stock_threshold,
            rv.avg_rating, COALESCE(rv.review_count, 0) AS review_count
     FROM dishes d
     LEFT JOIN categories c ON c.category_id = d.category_id
     LEFT JOIN inventory i ON i.dish_db_id = d.id
     LEFT JOIN (
       SELECT dish_db_id, ROUND(AVG(rating)::numeric, 1) AS avg_rating, COUNT(*)::int AS review_count
       FROM reviews WHERE dish_db_id IS NOT NULL GROUP BY dish_db_id
     ) rv ON rv.dish_db_id = d.id
     WHERE d.dish_id = $1 ${isNumericId ? 'OR d.id = $2' : ''}
     LIMIT 1`,
    isNumericId ? [identifier, Number(identifier)] : [identifier]
  );
  return res.rows[0] || null;
}

// GET /api/menu/dish/:dishId (must be registered BEFORE /:restaurantId!)
router.get(
  '/dish/:dishId',
  asyncHandler(async (req, res) => {
    const dishId = paramStr(req.params.dishId);
    const found = await findDishByCodeOrId(dishId);
    if (!found) {
      throw new AppError(`Dish ${dishId} not found.`, 404, 'NOT_FOUND');
    }
    res.json({ dish: formatDish(found) });
  })
);

// GET /api/menu/:restaurantId/availability
router.get(
  '/:restaurantId/availability',
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    const result = await query(
      `SELECT id, dish_id, name, price, prep_time_minutes, availability, stock_quantity, updated_at
       FROM dishes WHERE restaurant_id = $1 ORDER BY dish_id ASC`,
      [restaurantId]
    );
    res.json({
      restaurantId,
      items: result.rows.map((r) => ({
        id: Number(r.id),
        dishId: r.dish_id,
        dishCode: r.dish_id,
        name: r.name,
        price: toNumber(r.price),
        prepTimeMinutes: Number(r.prep_time_minutes),
        availability: r.availability,
        stockQuantity: Number(r.stock_quantity),
        updatedAt: r.updated_at,
      })),
    });
  })
);

// GET /api/menu/:restaurantId
router.get(
  '/:restaurantId',
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    const tableId = req.query.tableId as string | undefined;
    const isScan = req.query.scan === '1';

    const restRes = await query(
      'SELECT * FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1) LIMIT 1',
      [restaurantId]
    );
    if (restRes.rows.length === 0) {
      throw new AppError(`Restaurant ${restaurantId} not found.`, 404, 'NOT_FOUND');
    }
    const r = restRes.rows[0];
    if (r.platform_active === false) {
      throw new AppError(
        'This hotel/restaurant site is currently paused. Please contact the manager or platform administrator.',
        403,
        'PROPERTY_PAUSED'
      );
    }
    const canonicalRestId: string = r.restaurant_id;

    const [settingsRes, catRes, dishRes, activeOrdersRes] = await Promise.all([
      query(
        `SELECT razorpay_enabled, razorpay_key_id, cash_enabled, upi_id, tax_rate, service_charge_rate
         FROM restaurant_settings WHERE restaurant_id = $1`,
        [canonicalRestId]
      ),
      query(
        `SELECT category_id, name, slug, display_order, icon
         FROM categories WHERE restaurant_id = $1 ORDER BY display_order ASC, name ASC`,
        [canonicalRestId]
      ),
      query(
        `SELECT d.*, c.name AS category_name,
                COALESCE(i.low_stock_threshold, 5) AS low_stock_threshold,
                rv.avg_rating, COALESCE(rv.review_count, 0) AS review_count
         FROM dishes d
         LEFT JOIN categories c ON c.category_id = d.category_id
         LEFT JOIN inventory i ON i.dish_db_id = d.id
         LEFT JOIN (
           SELECT dish_db_id, ROUND(AVG(rating)::numeric, 1) AS avg_rating, COUNT(*)::int AS review_count
           FROM reviews WHERE dish_db_id IS NOT NULL GROUP BY dish_db_id
         ) rv ON rv.dish_db_id = d.id
         WHERE d.restaurant_id = $1
         ORDER BY c.display_order ASC NULLS LAST, d.is_special DESC, d.name ASC`,
        [canonicalRestId]
      ),
      query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM orders
         WHERE restaurant_id = $1 AND status IN ('ORDER_PLACED', 'ACCEPTED', 'PREPARING')`,
        [canonicalRestId]
      ),
    ]);

    let location: {
      verified: boolean;
      type: 'TABLE' | 'ROOM';
      id: string;
      label: string;
      detail: string;
    } | null = null;

    if (tableId) {
      const tRes = await query(
        'SELECT table_id, label, zone, capacity FROM tables WHERE restaurant_id = $1 AND UPPER(table_id) = UPPER($2) AND is_active = true LIMIT 1',
        [canonicalRestId, tableId]
      );
      if (tRes.rows.length > 0) {
        const t = tRes.rows[0];
        location = {
          verified: true,
          type: 'TABLE',
          id: t.table_id,
          label: t.label,
          detail: `${t.zone} · Seats ${t.capacity}`,
        };
      } else {
        const rRes = await query(
          'SELECT room_id, label, floor, hostel_block FROM rooms WHERE restaurant_id = $1 AND UPPER(room_id) = UPPER($2) AND is_active = true LIMIT 1',
          [canonicalRestId, tableId]
        );
        if (rRes.rows.length > 0) {
          const rm = rRes.rows[0];
          location = {
            verified: true,
            type: 'ROOM',
            id: rm.room_id,
            label: rm.label,
            detail: `${rm.hostel_block} · ${rm.floor}`,
          };
        }
      }

      if (location && isScan) {
        await query(
          'UPDATE qr_codes SET scan_count = scan_count + 1 WHERE restaurant_id = $1 AND target_id = $2',
          [canonicalRestId, location.id]
        );
      }
    }

    const activeOrdersCount = Number(activeOrdersRes.rows[0]?.count || 0);
    const workloadDelayMinutes = Math.min(25, activeOrdersCount * 3);
    const s = settingsRes.rows[0];

    res.json({
      restaurant: {
        restaurantId: r.restaurant_id,
        name: r.name,
        type: r.type,
        description: r.description,
        address: r.address,
        phone: r.phone,
        openingTime: r.opening_time,
        closingTime: r.closing_time,
        isOpen: r.is_open,
        currency: r.currency,
      },
      settings: s
        ? {
            razorpayEnabled: s.razorpay_enabled,
            razorpayKeyId: s.razorpay_key_id,
            cashEnabled: s.cash_enabled,
            upiId: s.upi_id || '',
            taxRate: toNumber(s.tax_rate, 5),
            serviceChargeRate: toNumber(s.service_charge_rate, 0),
          }
        : {
            razorpayEnabled: true,
            razorpayKeyId: '',
            cashEnabled: true,
            upiId: '',
            taxRate: 5,
            serviceChargeRate: 0,
          },
      location,
      kitchenWorkload: {
        activeOrders: activeOrdersCount,
        extraMinutes: workloadDelayMinutes,
        note: 'Estimated time depends on active kitchen queue and may vary slightly.',
      },
      categories: catRes.rows.map((c) => ({
        categoryId: c.category_id,
        name: c.name,
        slug: c.slug,
        displayOrder: c.display_order,
        icon: c.icon,
      })),
      dishes: dishRes.rows.map(formatDish),
    });
  })
);

// POST /api/menu/dish (Chef or Admin)
router.post(
  '/dish',
  authenticate,
  requireRoles('CHEF', 'DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const parsed = createDishSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid dish data.', 400);
    }

    const d = parsed.data;
    await assertRestaurantPermission(req.user!, d.restaurantId);

    const catCheck = await query(
      'SELECT category_id, name FROM categories WHERE category_id = $1 AND restaurant_id = $2',
      [d.categoryId, d.restaurantId]
    );
    if (catCheck.rows.length === 0) {
      throw new AppError(`Category ${d.categoryId} not found for restaurant ${d.restaurantId}.`, 400);
    }

    let dishCode = (d.dishCode || d.dishId)?.toUpperCase();
    if (!dishCode) {
      const countRes = await query<{ max_id: string }>(
        'SELECT COALESCE(MAX(id), 100)::text AS max_id FROM dishes'
      );
      const nextNum = Number(countRes.rows[0]?.max_id || 100) + 101;
      dishCode = `FOOD${nextNum}`;
      const checkDup = await query('SELECT dish_id FROM dishes WHERE dish_id = $1', [dishCode]);
      if (checkDup.rows.length > 0) {
        dishCode = `FOOD${Date.now().toString().slice(-5)}`;
      }
    } else {
      const dup = await query('SELECT dish_id FROM dishes WHERE dish_id = $1', [dishCode]);
      if (dup.rows.length > 0) {
        throw new AppError(
          `Dish Code ${dishCode} already exists. Use PUT /api/menu/dish/${dishCode} to update it.`,
          409,
          'DUPLICATE_DISH_ID'
        );
      }
    }

    const availability = d.stockQuantity === 0 ? 'UNAVAILABLE' : d.availability;

    const insertedRow = await withTransaction(async (tx) => {
      const inserted = await tx.query(
        `INSERT INTO dishes (dish_id, restaurant_id, category_id, name, description, price, prep_time_minutes, image_url, availability, stock_quantity, is_veg, is_special)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING *`,
        [
          dishCode,
          d.restaurantId,
          d.categoryId,
          sanitizeText(d.name),
          sanitizeText(d.description),
          d.price,
          d.prepTimeMinutes,
          d.imageUrl,
          availability,
          d.stockQuantity,
          d.isVeg,
          d.isSpecial,
        ]
      );
      const dish = inserted.rows[0];
      await tx.query(
        `INSERT INTO inventory (inventory_id, restaurant_id, dish_db_id, quantity, low_stock_threshold, unit)
         VALUES ($1, $2, $3, $4, $5, 'servings')`,
        [generateShortId('INV_'), d.restaurantId, dish.id, d.stockQuantity, d.lowStockThreshold]
      );
      return dish;
    });

    const formatted = formatDish({
      ...insertedRow,
      category_name: catCheck.rows[0].name,
      low_stock_threshold: d.lowStockThreshold,
      avg_rating: null,
      review_count: 0,
    });

    emitMenuEvent(d.restaurantId, 'dish:created', formatted);
    emitMenuEvent(d.restaurantId, 'menu:updated', { type: 'dish:created', dish: formatted });

    res.status(201).json({ dish: formatted });
  })
);

// PUT /api/menu/dish/:dishId (Chef or Admin - updates existing record, supports editable dishCode without duplicates)
router.put(
  '/dish/:dishId',
  authenticate,
  requireRoles('CHEF', 'DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const identifier = paramStr(req.params.dishId);
    const parsed = updateDishSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid dish update data.', 400);
    }

    const cur = await findDishByCodeOrId(identifier);
    if (!cur) {
      throw new AppError(`Dish ${identifier} not found.`, 404, 'NOT_FOUND');
    }
    await assertRestaurantPermission(req.user!, cur.restaurant_id);

    const u = parsed.data;
    const nextCategoryId = u.categoryId ?? cur.category_id;
    const catRes = await query(
      'SELECT category_id, name FROM categories WHERE category_id = $1 AND restaurant_id = $2',
      [nextCategoryId, cur.restaurant_id]
    );
    if (catRes.rows.length === 0) {
      throw new AppError('Invalid categoryId for this restaurant.', 400);
    }

    const requestedCode = (u.dishCode || u.dishId)?.toUpperCase();
    const nextDishCode = requestedCode || cur.dish_id;
    if (nextDishCode !== cur.dish_id) {
      const dup = await query('SELECT id FROM dishes WHERE dish_id = $1 AND id <> $2', [
        nextDishCode,
        cur.id,
      ]);
      if (dup.rows.length > 0) {
        throw new AppError(
          `Dish Code ${nextDishCode} is already assigned to another dish.`,
          409,
          'DUPLICATE_DISH_ID'
        );
      }
    }

    const nextStock = u.stockQuantity ?? Number(cur.stock_quantity);
    let nextAvailability = u.availability ?? cur.availability;
    if (u.stockQuantity !== undefined && u.stockQuantity === 0 && u.availability === undefined) {
      nextAvailability = 'UNAVAILABLE';
    } else if (
      u.stockQuantity !== undefined &&
      u.stockQuantity > 0 &&
      cur.availability === 'UNAVAILABLE' &&
      u.availability === undefined
    ) {
      nextAvailability = u.stockQuantity <= 5 ? 'LIMITED_STOCK' : 'AVAILABLE';
    }

    const nextThreshold = u.lowStockThreshold ?? Number(cur.low_stock_threshold ?? 5);

    const updatedRow = await withTransaction(async (tx) => {
      const updated = await tx.query(
        `UPDATE dishes
         SET dish_id = $1,
             category_id = $2,
             name = $3,
             description = $4,
             price = $5,
             prep_time_minutes = $6,
             image_url = $7,
             availability = $8,
             stock_quantity = $9,
             is_veg = $10,
             is_special = $11,
             updated_at = NOW()
         WHERE id = $12
         RETURNING *`,
        [
          nextDishCode,
          nextCategoryId,
          u.name !== undefined ? sanitizeText(u.name) : cur.name,
          u.description !== undefined ? sanitizeText(u.description) : cur.description,
          u.price ?? toNumber(cur.price),
          u.prepTimeMinutes ?? Number(cur.prep_time_minutes),
          u.imageUrl ?? cur.image_url,
          nextAvailability,
          nextStock,
          u.isVeg ?? cur.is_veg,
          u.isSpecial ?? cur.is_special,
          cur.id,
        ]
      );

      await tx.query(
        `INSERT INTO inventory (inventory_id, restaurant_id, dish_db_id, quantity, low_stock_threshold, unit)
         VALUES ($1, $2, $3, $4, $5, 'servings')
         ON CONFLICT (dish_db_id)
         DO UPDATE SET quantity = EXCLUDED.quantity,
                       low_stock_threshold = EXCLUDED.low_stock_threshold,
                       last_restocked_at = CASE WHEN EXCLUDED.quantity > inventory.quantity THEN NOW() ELSE inventory.last_restocked_at END,
                       updated_at = NOW()`,
        [generateShortId('INV_'), cur.restaurant_id, cur.id, nextStock, nextThreshold]
      );

      return updated.rows[0];
    });

    const formatted = formatDish({
      ...updatedRow,
      category_name: catRes.rows[0].name,
      low_stock_threshold: nextThreshold,
      avg_rating: cur.avg_rating,
      review_count: cur.review_count,
    });

    emitMenuEvent(cur.restaurant_id, 'dish:updated', formatted);
    emitMenuEvent(cur.restaurant_id, 'menu:updated', { type: 'dish:updated', dish: formatted });

    res.json({ dish: formatted });
  })
);

// PUT /api/menu/dish/:dishId/availability (Chef or Admin)
router.put(
  '/dish/:dishId/availability',
  authenticate,
  requireRoles('CHEF', 'DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const identifier = paramStr(req.params.dishId);
    const schema = z.object({
      availability: z.enum(['AVAILABLE', 'UNAVAILABLE', 'LIMITED_STOCK']),
      stockQuantity: z.number().int().min(0).max(10000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid availability payload.', 400);
    }

    const cur = await findDishByCodeOrId(identifier);
    if (!cur) {
      throw new AppError(`Dish ${identifier} not found.`, 404, 'NOT_FOUND');
    }
    await assertRestaurantPermission(req.user!, cur.restaurant_id);

    const { availability, stockQuantity } = parsed.data;
    const nextStock =
      stockQuantity !== undefined
        ? stockQuantity
        : availability === 'UNAVAILABLE'
        ? 0
        : availability === 'LIMITED_STOCK' && Number(cur.stock_quantity) > 10
        ? 5
        : availability === 'AVAILABLE' && Number(cur.stock_quantity) === 0
        ? 25
        : Number(cur.stock_quantity);

    const updatedRow = await withTransaction(async (tx) => {
      const updated = await tx.query(
        `UPDATE dishes
         SET availability = $1, stock_quantity = $2, updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [availability, nextStock, cur.id]
      );

      await tx.query(
        `INSERT INTO inventory (inventory_id, restaurant_id, dish_db_id, quantity, low_stock_threshold, unit)
         VALUES ($1, $2, $3, $4, 5, 'servings')
         ON CONFLICT (dish_db_id)
         DO UPDATE SET quantity = EXCLUDED.quantity,
                       last_restocked_at = CASE WHEN EXCLUDED.quantity > inventory.quantity THEN NOW() ELSE inventory.last_restocked_at END,
                       updated_at = NOW()`,
        [generateShortId('INV_'), cur.restaurant_id, cur.id, nextStock]
      );

      return updated.rows[0];
    });

    const formatted = formatDish({
      ...updatedRow,
      category_name: cur.category_name || '',
      low_stock_threshold: cur.low_stock_threshold ?? 5,
      avg_rating: cur.avg_rating,
      review_count: cur.review_count,
    });

    emitMenuEvent(cur.restaurant_id, 'dish:availability', formatted);
    emitMenuEvent(cur.restaurant_id, 'menu:updated', { type: 'dish:availability', dish: formatted });

    res.json({ dish: formatted });
  })
);

// DELETE /api/menu/dish/:dishId (Chef or Admin)
router.delete(
  '/dish/:dishId',
  authenticate,
  requireRoles('CHEF', 'DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const identifier = paramStr(req.params.dishId);
    const cur = await findDishByCodeOrId(identifier);
    if (!cur) {
      throw new AppError(`Dish ${identifier} not found.`, 404, 'NOT_FOUND');
    }
    const restaurantId = cur.restaurant_id;
    await assertRestaurantPermission(req.user!, restaurantId);

    await query('DELETE FROM dishes WHERE id = $1', [cur.id]);

    emitMenuEvent(restaurantId, 'dish:deleted', { dishId: cur.dish_id, id: cur.id, restaurantId });
    emitMenuEvent(restaurantId, 'menu:updated', { type: 'dish:deleted', dishId: cur.dish_id });

    res.json({ success: true, dishId: cur.dish_id, id: Number(cur.id) });
  })
);

export default router;
