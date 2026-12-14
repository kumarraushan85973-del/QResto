import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/index.js';
import {
  assertRestaurantPermission,
  authenticate,
  optionalAuth,
  requireRoles,
} from '../middleware/auth.js';
import { emitMenuEvent } from '../services/socket.js';
import {
  AppError,
  asyncHandler,
  generateShortId,
  isValid24HourTime,
  isValidSafeMediaUrl,
  paramStr,
  sanitizeText,
  toNumber,
} from '../utils/helpers.js';

const router = Router();

const createRestaurantSchema = z.object({
  restaurantId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{3,32}$/, 'Restaurant ID must be 3-32 alphanumeric characters')
    .optional(),
  name: z.string().trim().min(2).max(150),
  type: z.enum(['RESTAURANT', 'HOTEL', 'HOSTEL', 'CAFETERIA']).default('RESTAURANT'),
  description: z.string().trim().max(500).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  openingTime: z.string().trim().refine(isValid24HourTime, 'Opening time must be HH:MM (00:00–23:59)').default('07:00'),
  closingTime: z.string().trim().refine(isValid24HourTime, 'Closing time must be HH:MM (00:00–23:59)').default('23:00'),
  isOpen: z.boolean().optional().default(true),
});

function formatRestaurant(r: any) {
  return {
    restaurantId: r.restaurant_id,
    name: r.name,
    type: r.type,
    description: r.description,
    address: r.address,
    phone: r.phone,
    ownerId: r.owner_id,
    openingTime: r.opening_time,
    closingTime: r.closing_time,
    isOpen: r.is_open,
    currency: r.currency,
    logoUrl: r.logo_url || '',
    platformActive: r.platform_active ?? true,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

// GET /api/restaurants
router.get(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) {
      const platRes = await query<{ allow_public_directory: boolean }>(
        'SELECT allow_public_directory FROM platform_settings WHERE id = 1'
      );
      if (platRes.rows[0] && !platRes.rows[0].allow_public_directory) {
        return res.json({ restaurants: [] });
      }
    }
    const mineRequested = req.query.mine === 'true';
    const isManagerScope = req.user?.role === 'MANAGER' && mineRequested;
    const isChefScope = req.user?.role === 'CHEF' && mineRequested;
    let sql = 'SELECT * FROM restaurants ORDER BY created_at ASC';
    let params: any[] = [];
    if (isManagerScope) {
      sql = 'SELECT * FROM restaurants WHERE owner_id = $1 OR restaurant_id = $2 ORDER BY created_at ASC';
      params = [req.user!.userId, req.user!.restaurantId || ''];
    } else if (isChefScope) {
      sql = 'SELECT * FROM restaurants WHERE restaurant_id = $1 ORDER BY created_at ASC';
      params = [req.user!.restaurantId || ''];
    }
    const result = await query(sql, params);
    res.json({ restaurants: result.rows.map(formatRestaurant) });
  })
);

// GET /api/restaurants/:restaurantId
router.get(
  '/:restaurantId',
  asyncHandler(async (req, res) => {
    const { restaurantId } = req.params;
    const restRes = await query('SELECT * FROM restaurants WHERE restaurant_id = $1', [
      restaurantId,
    ]);
    if (restRes.rows.length === 0) {
      throw new AppError(`Restaurant ${restaurantId} not found.`, 404, 'NOT_FOUND');
    }

    const [settingsRes, catRes, tableRes, roomRes] = await Promise.all([
      query(
        `SELECT restaurant_id, razorpay_enabled, razorpay_key_id, cash_enabled, upi_id, tax_rate, service_charge_rate, auto_accept_orders
         FROM restaurant_settings WHERE restaurant_id = $1`,
        [restaurantId]
      ),
      query(
        'SELECT category_id, name, slug, display_order, icon FROM categories WHERE restaurant_id = $1 ORDER BY display_order ASC, name ASC',
        [restaurantId]
      ),
      query(
        'SELECT table_id, table_number, label, capacity, zone, is_active FROM tables WHERE restaurant_id = $1 ORDER BY table_number ASC',
        [restaurantId]
      ),
      query(
        'SELECT room_id, room_number, label, floor, hostel_block, is_active FROM rooms WHERE restaurant_id = $1 ORDER BY room_number ASC',
        [restaurantId]
      ),
    ]);

    const s = settingsRes.rows[0];
    res.json({
      restaurant: formatRestaurant(restRes.rows[0]),
      settings: s
        ? {
            razorpayEnabled: s.razorpay_enabled,
            razorpayKeyId: s.razorpay_key_id,
            cashEnabled: s.cash_enabled,
            upiId: s.upi_id || '',
            taxRate: toNumber(s.tax_rate, 5),
            serviceChargeRate: toNumber(s.service_charge_rate, 0),
            autoAcceptOrders: s.auto_accept_orders,
          }
        : null,
      categories: catRes.rows.map((c) => ({
        categoryId: c.category_id,
        name: c.name,
        slug: c.slug,
        displayOrder: c.display_order,
        icon: c.icon,
      })),
      tables: tableRes.rows.map((t) => ({
        tableId: t.table_id,
        tableNumber: t.table_number,
        label: t.label,
        capacity: t.capacity,
        zone: t.zone,
        isActive: t.is_active,
      })),
      rooms: roomRes.rows.map((r) => ({
        roomId: r.room_id,
        roomNumber: r.room_number,
        label: r.label,
        floor: r.floor,
        hostelBlock: r.hostel_block,
        isActive: r.is_active,
      })),
    });
  })
);

// POST /api/restaurants (Developer creates properties)
router.post(
  '/',
  authenticate,
  requireRoles('DEVELOPER'),
  asyncHandler(async (req, res) => {
    const parsed = createRestaurantSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid restaurant payload.', 400);
    }

    const d = parsed.data;
    const restaurantId = (d.restaurantId || generateShortId('REST')).toUpperCase();

    const dup = await query('SELECT restaurant_id FROM restaurants WHERE restaurant_id = $1', [
      restaurantId,
    ]);
    if (dup.rows.length > 0) {
      throw new AppError(`Restaurant ID ${restaurantId} already exists.`, 409);
    }

    const created = await withTransaction(async (tx) => {
      const restRes = await tx.query(
        `INSERT INTO restaurants (restaurant_id, name, type, description, address, phone, owner_id, opening_time, closing_time, is_open)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          restaurantId,
          sanitizeText(d.name),
          d.type,
          sanitizeText(d.description),
          sanitizeText(d.address),
          sanitizeText(d.phone),
          req.user!.userId,
          d.openingTime,
          d.closingTime,
          d.isOpen,
        ]
      );

      await tx.query('INSERT INTO restaurant_settings (restaurant_id) VALUES ($1)', [
        restaurantId,
      ]);

      const defaultCats = [
        ['Breakfast', 'breakfast', 1, 'sunrise'],
        ['Lunch', 'lunch', 2, 'sun'],
        ['Dinner', 'dinner', 3, 'moon'],
        ['Snacks', 'snacks', 4, 'cookie'],
        ['Drinks', 'drinks', 5, 'coffee'],
        ['Special Items', 'special-items', 6, 'sparkles'],
      ] as const;

      for (const [name, slug, order, icon] of defaultCats) {
        await tx.query(
          `INSERT INTO categories (category_id, restaurant_id, name, slug, display_order, icon)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [generateShortId('CAT'), restaurantId, name, slug, order, icon]
        );
      }

      return restRes.rows[0];
    });

    res.status(201).json({ restaurant: formatRestaurant(created) });
  })
);

// PUT /api/restaurants/:restaurantId
router.put(
  '/:restaurantId',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    await assertRestaurantPermission(req.user!, restaurantId);

    const schema = z.object({
      name: z.string().trim().min(2).max(150).optional(),
      type: z.enum(['RESTAURANT', 'HOTEL', 'HOSTEL', 'CAFETERIA']).optional(),
      description: z.string().trim().max(500).optional(),
      address: z.string().trim().max(300).optional(),
      phone: z.string().trim().max(30).optional(),
      openingTime: z.string().trim().refine(isValid24HourTime, 'Opening time must be HH:MM (00:00–23:59)').optional(),
      closingTime: z.string().trim().refine(isValid24HourTime, 'Closing time must be HH:MM (00:00–23:59)').optional(),
      isOpen: z.boolean().optional(),
      logoUrl: z.string().trim().max(1000).refine(isValidSafeMediaUrl, 'Logo URL must be an http(s) URL or /uploads/ path.').optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid restaurant update.', 400);
    }

    const existing = await query('SELECT * FROM restaurants WHERE restaurant_id = $1', [
      restaurantId,
    ]);
    if (existing.rows.length === 0) {
      throw new AppError(`Restaurant ${restaurantId} not found.`, 404);
    }
    const cur = existing.rows[0];
    const u = parsed.data;

    const updated = await query(
      `UPDATE restaurants
       SET name = $1, type = $2, description = $3, address = $4, phone = $5,
           opening_time = $6, closing_time = $7, is_open = $8, logo_url = $9, updated_at = NOW()
       WHERE restaurant_id = $10
       RETURNING *`,
      [
        u.name !== undefined ? sanitizeText(u.name) : cur.name,
        u.type ?? cur.type,
        u.description !== undefined ? sanitizeText(u.description) : cur.description,
        u.address !== undefined ? sanitizeText(u.address) : cur.address,
        u.phone !== undefined ? sanitizeText(u.phone) : cur.phone,
        u.openingTime ?? cur.opening_time,
        u.closingTime ?? cur.closing_time,
        u.isOpen ?? cur.is_open,
        u.logoUrl ?? cur.logo_url ?? '',
        restaurantId,
      ]
    );

    const formatted = formatRestaurant(updated.rows[0]);
    emitMenuEvent(restaurantId, 'restaurant:updated', formatted);
    res.json({ restaurant: formatted });
  })
);

// PUT /api/restaurants/:restaurantId/settings
router.put(
  '/:restaurantId/settings',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    await assertRestaurantPermission(req.user!, restaurantId);

    const schema = z.object({
      razorpayEnabled: z.boolean().optional(),
      razorpayKeyId: z.string().trim().max(120).optional(),
      razorpayKeySecret: z.string().trim().max(160).optional(),
      cashEnabled: z.boolean().optional(),
      upiId: z.string().trim().max(120).optional(),
      taxRate: z.number().min(0).max(30).optional(),
      serviceChargeRate: z.number().min(0).max(30).optional(),
      autoAcceptOrders: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid settings payload.', 400);
    }

    const curRes = await query('SELECT * FROM restaurant_settings WHERE restaurant_id = $1', [
      restaurantId,
    ]);
    const cur = curRes.rows[0];
    if (!cur) {
      await query('INSERT INTO restaurant_settings (restaurant_id) VALUES ($1)', [restaurantId]);
    }

    const u = parsed.data;
    const updated = await query(
      `UPDATE restaurant_settings
       SET razorpay_enabled = $1,
           razorpay_key_id = $2,
           razorpay_key_secret = $3,
           cash_enabled = $4,
           upi_id = $5,
           tax_rate = $6,
           service_charge_rate = $7,
           auto_accept_orders = $8,
           updated_at = NOW()
       WHERE restaurant_id = $9
       RETURNING restaurant_id, razorpay_enabled, razorpay_key_id, cash_enabled, upi_id, tax_rate, service_charge_rate, auto_accept_orders`,
      [
        u.razorpayEnabled ?? cur?.razorpay_enabled ?? true,
        u.razorpayKeyId ?? cur?.razorpay_key_id ?? '',
        u.razorpayKeySecret !== undefined && u.razorpayKeySecret !== ''
          ? u.razorpayKeySecret
          : cur?.razorpay_key_secret ?? '',
        u.cashEnabled ?? cur?.cash_enabled ?? true,
        u.upiId !== undefined ? sanitizeText(u.upiId) : cur?.upi_id ?? '',
        u.taxRate ?? toNumber(cur?.tax_rate, 5),
        u.serviceChargeRate ?? toNumber(cur?.service_charge_rate, 0),
        u.autoAcceptOrders ?? cur?.auto_accept_orders ?? false,
        restaurantId,
      ]
    );

    const s = updated.rows[0];
    const formattedSettings = {
      razorpayEnabled: s.razorpay_enabled,
      razorpayKeyId: s.razorpay_key_id,
      cashEnabled: s.cash_enabled,
      upiId: s.upi_id || '',
      taxRate: toNumber(s.tax_rate, 5),
      serviceChargeRate: toNumber(s.service_charge_rate, 0),
      autoAcceptOrders: s.auto_accept_orders,
    };
    emitMenuEvent(restaurantId, 'restaurant:updated', { settings: formattedSettings });
    res.json({ settings: formattedSettings });
  })
);

// Categories management
router.post(
  '/:restaurantId/categories',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER', 'CHEF'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    await assertRestaurantPermission(req.user!, restaurantId);

    const schema = z.object({
      name: z.string().trim().min(2).max(80),
      displayOrder: z.number().int().min(0).optional().default(10),
      icon: z.string().trim().max(40).optional().default('utensils'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid category.', 400);
    }

    const name = sanitizeText(parsed.data.name);
    const { displayOrder, icon } = parsed.data;
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const categoryId = generateShortId('CAT');

    const inserted = await query(
      `INSERT INTO categories (category_id, restaurant_id, name, slug, display_order, icon)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING category_id, name, slug, display_order, icon`,
      [categoryId, restaurantId, name, slug, displayOrder, icon]
    );
    const c = inserted.rows[0];
    emitMenuEvent(restaurantId, 'menu:updated', { type: 'category:created' });
    res.status(201).json({
      category: {
        categoryId: c.category_id,
        name: c.name,
        slug: c.slug,
        displayOrder: c.display_order,
        icon: c.icon,
      },
    });
  })
);

router.delete(
  '/:restaurantId/categories/:categoryId',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    const categoryId = paramStr(req.params.categoryId);
    await assertRestaurantPermission(req.user!, restaurantId);

    const dishesUsing = await query(
      'SELECT COUNT(*)::text AS count FROM dishes WHERE category_id = $1 AND restaurant_id = $2',
      [categoryId, restaurantId]
    );
    if (Number(dishesUsing.rows[0]?.count || 0) > 0) {
      throw new AppError('Cannot delete a category that still contains dishes.', 400);
    }
    await query('DELETE FROM categories WHERE category_id = $1 AND restaurant_id = $2', [
      categoryId,
      restaurantId,
    ]);
    emitMenuEvent(restaurantId, 'menu:updated', { type: 'category:deleted' });
    res.json({ success: true });
  })
);

// Tables management
router.post(
  '/:restaurantId/tables',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    await assertRestaurantPermission(req.user!, restaurantId);

    const schema = z.object({
      tableId: z.string().trim().min(2).max(32).optional(),
      tableNumber: z.string().trim().min(1).max(32),
      label: z.string().trim().min(1).max(80).optional(),
      capacity: z.number().int().min(1).max(30).default(4),
      zone: z.string().trim().max(60).default('Main Dining'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid table payload.', 400);
    }

    const d = parsed.data;
    const tableId = (
      d.tableId || `${restaurantId}_TABLE${d.tableNumber.replace(/[^A-Za-z0-9]/g, '')}`
    ).toUpperCase();

    const inserted = await query(
      `INSERT INTO tables (table_id, restaurant_id, table_number, label, capacity, zone)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING table_id, table_number, label, capacity, zone, is_active`,
      [
        tableId,
        restaurantId,
        sanitizeText(d.tableNumber),
        sanitizeText(d.label || `Table ${d.tableNumber}`),
        d.capacity,
        sanitizeText(d.zone),
      ]
    );
    const t = inserted.rows[0];
    res.status(201).json({
      table: {
        tableId: t.table_id,
        tableNumber: t.table_number,
        label: t.label,
        capacity: t.capacity,
        zone: t.zone,
        isActive: t.is_active,
      },
    });
  })
);

router.put(
  '/:restaurantId/tables/:tableId',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    const tableId = paramStr(req.params.tableId);
    await assertRestaurantPermission(req.user!, restaurantId);

    const parsed = z
      .object({
        label: z.string().trim().min(1).max(80).optional(),
        capacity: z.number().int().min(1).max(30).optional(),
        zone: z.string().trim().max(60).optional(),
        isActive: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid table update.', 400);
    }

    const curRes = await query(
      'SELECT * FROM tables WHERE table_id = $1 AND restaurant_id = $2',
      [tableId, restaurantId]
    );
    if (curRes.rows.length === 0) {
      throw new AppError('Table not found.', 404);
    }
    const cur = curRes.rows[0];
    const u = parsed.data;
    const updated = await query(
      `UPDATE tables SET label = $1, capacity = $2, zone = $3, is_active = $4
       WHERE table_id = $5 AND restaurant_id = $6
       RETURNING table_id, table_number, label, capacity, zone, is_active`,
      [
        u.label !== undefined ? sanitizeText(u.label) : cur.label,
        u.capacity ?? cur.capacity,
        u.zone !== undefined ? sanitizeText(u.zone) : cur.zone,
        u.isActive ?? cur.is_active,
        tableId,
        restaurantId,
      ]
    );
    const t = updated.rows[0];
    res.json({
      table: {
        tableId: t.table_id,
        tableNumber: t.table_number,
        label: t.label,
        capacity: t.capacity,
        zone: t.zone,
        isActive: t.is_active,
      },
    });
  })
);

router.delete(
  '/:restaurantId/tables/:tableId',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    const tableId = paramStr(req.params.tableId);
    await assertRestaurantPermission(req.user!, restaurantId);
    await query('DELETE FROM tables WHERE table_id = $1 AND restaurant_id = $2', [
      tableId,
      restaurantId,
    ]);
    await query('DELETE FROM qr_codes WHERE target_id = $1 AND restaurant_id = $2', [
      tableId,
      restaurantId,
    ]);
    res.json({ success: true });
  })
);

// Rooms management
router.post(
  '/:restaurantId/rooms',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    await assertRestaurantPermission(req.user!, restaurantId);

    const schema = z.object({
      roomId: z.string().trim().min(2).max(32).optional(),
      roomNumber: z.string().trim().min(1).max(32),
      label: z.string().trim().min(1).max(80).optional(),
      floor: z.string().trim().max(30).default('1st Floor'),
      hostelBlock: z.string().trim().max(60).default('Block A'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid room payload.', 400);
    }

    const d = parsed.data;
    const roomId = (
      d.roomId || `${restaurantId}_ROOM${d.roomNumber.replace(/[^A-Za-z0-9]/g, '')}`
    ).toUpperCase();

    const inserted = await query(
      `INSERT INTO rooms (room_id, restaurant_id, room_number, label, floor, hostel_block)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING room_id, room_number, label, floor, hostel_block, is_active`,
      [
        roomId,
        restaurantId,
        sanitizeText(d.roomNumber),
        sanitizeText(d.label || `Room ${d.roomNumber}`),
        sanitizeText(d.floor),
        sanitizeText(d.hostelBlock),
      ]
    );
    const r = inserted.rows[0];
    res.status(201).json({
      room: {
        roomId: r.room_id,
        roomNumber: r.room_number,
        label: r.label,
        floor: r.floor,
        hostelBlock: r.hostel_block,
        isActive: r.is_active,
      },
    });
  })
);

router.put(
  '/:restaurantId/rooms/:roomId',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    const roomId = paramStr(req.params.roomId);
    await assertRestaurantPermission(req.user!, restaurantId);

    const parsed = z
      .object({
        label: z.string().trim().min(1).max(80).optional(),
        floor: z.string().trim().max(30).optional(),
        hostelBlock: z.string().trim().max(60).optional(),
        isActive: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid room update.', 400);
    }

    const curRes = await query(
      'SELECT * FROM rooms WHERE room_id = $1 AND restaurant_id = $2',
      [roomId, restaurantId]
    );
    if (curRes.rows.length === 0) {
      throw new AppError('Room not found.', 404);
    }
    const cur = curRes.rows[0];
    const u = parsed.data;
    const updated = await query(
      `UPDATE rooms SET label = $1, floor = $2, hostel_block = $3, is_active = $4
       WHERE room_id = $5 AND restaurant_id = $6
       RETURNING room_id, room_number, label, floor, hostel_block, is_active`,
      [
        u.label !== undefined ? sanitizeText(u.label) : cur.label,
        u.floor !== undefined ? sanitizeText(u.floor) : cur.floor,
        u.hostelBlock !== undefined ? sanitizeText(u.hostelBlock) : cur.hostel_block,
        u.isActive ?? cur.is_active,
        roomId,
        restaurantId,
      ]
    );
    const r = updated.rows[0];
    res.json({
      room: {
        roomId: r.room_id,
        roomNumber: r.room_number,
        label: r.label,
        floor: r.floor,
        hostelBlock: r.hostel_block,
        isActive: r.is_active,
      },
    });
  })
);

router.delete(
  '/:restaurantId/rooms/:roomId',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    const roomId = paramStr(req.params.roomId);
    await assertRestaurantPermission(req.user!, restaurantId);
    await query('DELETE FROM rooms WHERE room_id = $1 AND restaurant_id = $2', [
      roomId,
      restaurantId,
    ]);
    await query('DELETE FROM qr_codes WHERE target_id = $1 AND restaurant_id = $2', [
      roomId,
      restaurantId,
    ]);
    res.json({ success: true });
  })
);

export default router;
