import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction, type DbClient } from '../db/index.js';
import {
  assertRestaurantPermission,
  authenticate,
  optionalAuth,
  requireRoles,
} from '../middleware/auth.js';
import { orderRateLimiter } from '../middleware/rateLimit.js';
import { ALL_PAYMENT_METHODS, createRazorpayOrder, verifyRazorpaySignature, type PaymentMethod } from '../services/payment.js';
import {
  emitMenuEvent,
  emitOrderCreated,
  emitOrderStatusUpdated,
} from '../services/socket.js';
import {
  AppError,
  asyncHandler,
  generateShortId,
  paramStr,
  sanitizeText,
  toNumber,
} from '../utils/helpers.js';

const router = Router();

const ORDER_STATUSES = [
  'ORDER_PLACED',
  'ACCEPTED',
  'PREPARING',
  'READY_TO_SERVE',
  'SERVED',
  'CANCELLED',
] as const;

type OrderStatus = (typeof ORDER_STATUSES)[number];

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  ORDER_PLACED: ['ACCEPTED', 'PREPARING', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'READY_TO_SERVE', 'CANCELLED'],
  PREPARING: ['READY_TO_SERVE', 'CANCELLED'],
  READY_TO_SERVE: ['SERVED', 'CANCELLED'],
  SERVED: [],
  CANCELLED: [],
};

const createOrderSchema = z.object({
  restaurantId: z.string().trim().min(2).max(32),
  tableOrRoomId: z.string().trim().min(2).max(32),
  customerName: z.string().trim().max(120).optional().default('Guest'),
  customerPhone: z.string().trim().max(30).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
  paymentMethod: z.enum(ALL_PAYMENT_METHODS).default('CASH'),
  idempotencyKey: z.string().trim().max(120).optional(),
  items: z
    .array(
      z.object({
        dishId: z.string().trim().min(2).max(32),
        quantity: z.number().int().min(1).max(50),
      })
    )
    .min(1, 'Order must contain at least one dish.'),
});

function formatOrder(row: any, items: any[], payment?: any, includePhone = true) {
  return {
    orderId: row.order_id,
    restaurantId: row.restaurant_id,
    tableOrRoomId: row.table_or_room_id,
    locationType: row.location_type,
    locationLabel: row.location_label || row.table_or_room_id,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerPhone: includePhone ? row.customer_phone : '',
    notes: row.notes,
    subtotal: toNumber(row.subtotal),
    taxAmount: toNumber(row.tax_amount),
    serviceChargeAmount: toNumber(row.service_charge_amount),
    totalAmount: toNumber(row.total_amount),
    estimatedPrepMinutes: Number(row.estimated_prep_minutes),
    prepNote: 'Estimated time depends on kitchen workload and may adjust slightly.',
    status: row.status,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: items.map((it) => ({
      dishDbId: it.dish_db_id ? Number(it.dish_db_id) : null,
      dishId: it.dish_id,
      dishName: it.dish_name,
      unitPrice: toNumber(it.unit_price),
      quantity: Number(it.quantity),
      lineTotal: toNumber(it.line_total),
      prepTimeMinutes: Number(it.prep_time_minutes),
    })),
    payment: payment
      ? {
          paymentId: payment.payment_id,
          method: payment.method,
          amount: toNumber(payment.amount),
          status: payment.status,
          razorpayOrderId: payment.razorpay_order_id,
          razorpayPaymentId: payment.razorpay_payment_id,
        }
      : undefined,
  };
}

async function fetchFullOrder(orderId: string, includePhone = true) {
  const orderRes = await query('SELECT * FROM orders WHERE order_id = $1', [orderId]);
  if (orderRes.rows.length === 0) return null;
  const [itemsRes, payRes] = await Promise.all([
    query('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC', [orderId]),
    query('SELECT * FROM payments WHERE order_id = $1 ORDER BY id DESC LIMIT 1', [orderId]),
  ]);
  return formatOrder(orderRes.rows[0], itemsRes.rows, payRes.rows[0], includePhone);
}

/**
 * Restores dish and inventory stock inside an active DB transaction when an order is cancelled.
 */
async function restoreOrderStockInTx(
  tx: DbClient,
  orderId: string,
  restaurantId: string
): Promise<any[]> {
  const restoredDishes: any[] = [];
  const orderItemsRes = await tx.query(
    'SELECT dish_db_id, dish_id, quantity FROM order_items WHERE order_id = $1',
    [orderId]
  );

  for (const item of orderItemsRes.rows) {
    const dishQuery = item.dish_db_id
      ? await tx.query(
          `SELECT d.*, c.name AS category_name, COALESCE(i.low_stock_threshold, 5) AS low_stock_threshold
           FROM dishes d
           LEFT JOIN categories c ON c.category_id = d.category_id
           LEFT JOIN inventory i ON i.dish_db_id = d.id
           WHERE d.id = $1`,
          [item.dish_db_id]
        )
      : await tx.query(
          `SELECT d.*, c.name AS category_name, COALESCE(i.low_stock_threshold, 5) AS low_stock_threshold
           FROM dishes d
           LEFT JOIN categories c ON c.category_id = d.category_id
           LEFT JOIN inventory i ON i.dish_db_id = d.id
           WHERE d.dish_id = $1 AND d.restaurant_id = $2`,
          [item.dish_id, restaurantId]
        );
    const dish = dishQuery.rows[0];
    if (!dish) continue;

    const restoredStock = Number(dish.stock_quantity) + Number(item.quantity);
    const threshold = Number(dish.low_stock_threshold ?? 5);
    const restoredAvailability =
      restoredStock === 0
        ? 'UNAVAILABLE'
        : restoredStock <= threshold
        ? 'LIMITED_STOCK'
        : 'AVAILABLE';

    const upd = await tx.query(
      `UPDATE dishes SET stock_quantity = $1, availability = $2, updated_at = NOW()
       WHERE id = $3 RETURNING *`,
      [restoredStock, restoredAvailability, dish.id]
    );
    await tx.query(
      `UPDATE inventory SET quantity = $1, updated_at = NOW() WHERE dish_db_id = $2`,
      [restoredStock, dish.id]
    );

    const ud = upd.rows[0];
    restoredDishes.push({
      id: Number(ud.id),
      dishId: ud.dish_id,
      dishCode: ud.dish_id,
      restaurantId: ud.restaurant_id,
      categoryId: ud.category_id,
      categoryName: dish.category_name || '',
      name: ud.name,
      description: ud.description,
      price: toNumber(ud.price),
      prepTimeMinutes: Number(ud.prep_time_minutes),
      imageUrl: ud.image_url,
      availability: ud.availability,
      stockQuantity: Number(ud.stock_quantity),
      lowStockThreshold: threshold,
      isVeg: Boolean(ud.is_veg),
      isSpecial: Boolean(ud.is_special),
      updatedAt: ud.updated_at,
    });
  }

  return restoredDishes;
}

// POST /api/orders
router.post(
  '/',
  orderRateLimiter,
  optionalAuth,
  asyncHandler(async (req, res) => {
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid order payload.', 400);
    }

    const d = parsed.data;
    const updatedDishNotifications: any[] = [];

    type CreateOrderTxResult =
      | { kind: 'duplicate'; duplicateOrderId: string }
      | { kind: 'created'; order: ReturnType<typeof formatOrder>; razorpay: any };

    const result = await withTransaction<CreateOrderTxResult>(async (tx) => {
      // 1. Check duplicate submission via idempotency key
      if (d.idempotencyKey) {
        const dupOrder = await tx.query(
          'SELECT order_id FROM orders WHERE restaurant_id = $1 AND idempotency_key = $2',
          [d.restaurantId, d.idempotencyKey]
        );
        if (dupOrder.rows.length > 0) {
          return { kind: 'duplicate', duplicateOrderId: dupOrder.rows[0].order_id as string };
        }
      }

      // 1b. Check global platform maintenance & payment policy
      const platRes = await tx.query('SELECT * FROM platform_settings WHERE id = 1');
      const plat = platRes.rows[0];
      if (plat?.maintenance_mode) {
        throw new AppError(
          plat.maintenance_message || 'Ordering is temporarily paused for maintenance.',
          503,
          'MAINTENANCE_MODE'
        );
      }
      if (d.paymentMethod !== 'CASH' && plat && plat.razorpay_global_enabled === false) {
        throw new AppError('Online payments are currently paused platform-wide.', 400);
      }
      if (d.paymentMethod === 'CASH' && plat && plat.cash_global_enabled === false) {
        throw new AppError('Cash payments are currently disabled platform-wide.', 400);
      }

      // 2. Verify restaurant & open status (case-insensitive ID support)
      const restRes = await tx.query(
        'SELECT restaurant_id, name, is_open, platform_active FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1) LIMIT 1',
        [d.restaurantId]
      );
      if (restRes.rows.length === 0) {
        throw new AppError(`Restaurant ${d.restaurantId} not found.`, 404, 'NOT_FOUND');
      }
      if (restRes.rows[0].platform_active === false) {
        throw new AppError('This property is currently paused for ordering.', 403, 'PROPERTY_PAUSED');
      }
      if (!restRes.rows[0].is_open) {
        throw new AppError('This restaurant is currently closed for online orders.', 400, 'RESTAURANT_CLOSED');
      }
      const canonicalRestId: string = restRes.rows[0].restaurant_id;
      const restaurantName: string = restRes.rows[0].name;

      // 3. Verify table or room ID belongs to this restaurant
      let locationType: 'TABLE' | 'ROOM';
      let canonicalTableOrRoomId: string;
      let locationLabel: string;
      const tableRes = await tx.query(
        'SELECT table_id, label FROM tables WHERE restaurant_id = $1 AND UPPER(table_id) = UPPER($2) AND is_active = true LIMIT 1',
        [canonicalRestId, d.tableOrRoomId]
      );
      if (tableRes.rows.length > 0) {
        locationType = 'TABLE';
        canonicalTableOrRoomId = tableRes.rows[0].table_id;
        locationLabel = tableRes.rows[0].label;
      } else {
        const roomRes = await tx.query(
          'SELECT room_id, label FROM rooms WHERE restaurant_id = $1 AND UPPER(room_id) = UPPER($2) AND is_active = true LIMIT 1',
          [canonicalRestId, d.tableOrRoomId]
        );
        if (roomRes.rows.length === 0) {
          throw new AppError(
            `Table or room "${d.tableOrRoomId}" is not valid for restaurant ${canonicalRestId}.`,
            400,
            'INVALID_LOCATION'
          );
        }
        locationType = 'ROOM';
        canonicalTableOrRoomId = roomRes.rows[0].room_id;
        locationLabel = roomRes.rows[0].label;
      }

      // 4. Load restaurant settings
      const settingsRes = await tx.query(
        'SELECT * FROM restaurant_settings WHERE restaurant_id = $1',
        [canonicalRestId]
      );
      const settings = settingsRes.rows[0];
      if (d.paymentMethod !== 'CASH' && settings && !settings.razorpay_enabled) {
        throw new AppError('Online UPI & card payments are currently disabled.', 400);
      }
      if (d.paymentMethod === 'CASH' && settings && !settings.cash_enabled) {
        throw new AppError('Cash payment is currently disabled.', 400);
      }

      // Merge duplicate dishIds in payload if any
      const mergedQty = new Map<string, number>();
      for (const item of d.items) {
        mergedQty.set(item.dishId, (mergedQty.get(item.dishId) || 0) + item.quantity);
      }

      // 5. Verify dishes, availability, stock, and compute server-side prices
      let subtotal = 0;
      let maxPrep = 10;
      const lineItems: Array<{
        dishDbId: number;
        dishId: string;
        dishName: string;
        unitPrice: number;
        quantity: number;
        lineTotal: number;
        prepTimeMinutes: number;
      }> = [];

      for (const [dishId, qty] of mergedQty.entries()) {
        const dishRes = await tx.query(
          `SELECT d.*, c.name AS category_name, COALESCE(i.low_stock_threshold, 5) AS low_stock_threshold
           FROM dishes d
           LEFT JOIN categories c ON c.category_id = d.category_id
           LEFT JOIN inventory i ON i.dish_db_id = d.id
           WHERE d.dish_id = $1 AND d.restaurant_id = $2`,
          [dishId, canonicalRestId]
        );
        if (dishRes.rows.length === 0) {
          throw new AppError(`Dish ${dishId} does not belong to this restaurant.`, 400, 'INVALID_DISH');
        }
        const dish = dishRes.rows[0];

        if (dish.availability === 'UNAVAILABLE') {
          throw new AppError(
            `${dish.name} is currently unavailable and cannot be ordered.`,
            400,
            'DISH_UNAVAILABLE'
          );
        }

        const currentStock = Number(dish.stock_quantity);
        if (currentStock < qty) {
          throw new AppError(
            `Only ${currentStock} serving(s) left for ${dish.name}.`,
            400,
            'INSUFFICIENT_STOCK'
          );
        }

        const unitPrice = toNumber(dish.price);
        const lineTotal = Number((unitPrice * qty).toFixed(2));
        const prepMinutes = Number(dish.prep_time_minutes);

        subtotal += lineTotal;
        if (prepMinutes > maxPrep) maxPrep = prepMinutes;

        lineItems.push({
          dishDbId: Number(dish.id),
          dishId: dish.dish_id,
          dishName: dish.name,
          unitPrice,
          quantity: qty,
          lineTotal,
          prepTimeMinutes: prepMinutes,
        });

        const threshold = Number(dish.low_stock_threshold ?? 5);
        const updatedDishRes = await tx.query(
          `UPDATE dishes
           SET stock_quantity = stock_quantity - $1,
               availability = CASE
                 WHEN stock_quantity - $1 = 0 THEN 'UNAVAILABLE'
                 WHEN stock_quantity - $1 <= $2 AND availability = 'AVAILABLE' THEN 'LIMITED_STOCK'
                 ELSE availability
               END,
               updated_at = NOW()
           WHERE id = $3 AND stock_quantity >= $1 AND availability <> 'UNAVAILABLE'
           RETURNING *`,
          [qty, threshold, dish.id]
        );
        if (updatedDishRes.rows.length === 0) {
          throw new AppError(
            `Only ${currentStock} serving(s) left for ${dish.name}.`,
            400,
            'INSUFFICIENT_STOCK'
          );
        }
        const remainingStock = Number(updatedDishRes.rows[0].stock_quantity);
        await tx.query(
          `UPDATE inventory SET quantity = $1, updated_at = NOW() WHERE dish_db_id = $2`,
          [remainingStock, dish.id]
        );

        const ud = updatedDishRes.rows[0];
        updatedDishNotifications.push({
          id: Number(ud.id),
          dishId: ud.dish_id,
          dishCode: ud.dish_id,
          restaurantId: ud.restaurant_id,
          categoryId: ud.category_id,
          categoryName: dish.category_name || '',
          name: ud.name,
          description: ud.description,
          price: toNumber(ud.price),
          prepTimeMinutes: Number(ud.prep_time_minutes),
          imageUrl: ud.image_url,
          availability: ud.availability,
          stockQuantity: Number(ud.stock_quantity),
          lowStockThreshold: threshold,
          isVeg: Boolean(ud.is_veg),
          isSpecial: Boolean(ud.is_special),
          updatedAt: ud.updated_at,
        });
      }

      const taxRate = settings ? toNumber(settings.tax_rate, 5) : 5;
      const serviceChargeRate = settings ? toNumber(settings.service_charge_rate, 0) : 0;
      const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
      const serviceChargeAmount = Number(((subtotal * serviceChargeRate) / 100).toFixed(2));
      const totalAmount = Number((subtotal + taxAmount + serviceChargeAmount).toFixed(2));

      // Workload estimate
      const activeOrdersRes = await tx.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM orders
         WHERE restaurant_id = $1 AND status IN ('ORDER_PLACED', 'ACCEPTED', 'PREPARING')`,
        [canonicalRestId]
      );
      const activeCount = Number(activeOrdersRes.rows[0]?.count || 0);
      const estimatedPrepMinutes = maxPrep + Math.min(25, activeCount * 3);

      const initialStatus = settings?.auto_accept_orders ? 'ACCEPTED' : 'ORDER_PLACED';
      const orderId = generateShortId('ORD-');

      const orderRes = await tx.query(
        `INSERT INTO orders (
           order_id, restaurant_id, table_or_room_id, location_type, location_label,
           customer_id, customer_name, customer_phone, notes,
           subtotal, tax_amount, service_charge_amount, total_amount, estimated_prep_minutes,
           status, payment_method, payment_status, idempotency_key
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'PENDING', $17)
         RETURNING *`,
        [
          orderId,
          canonicalRestId,
          canonicalTableOrRoomId,
          locationType,
          locationLabel,
          req.user?.userId || null,
          sanitizeText(d.customerName || req.user?.name || 'Guest') || 'Guest',
          sanitizeText(d.customerPhone || ''),
          sanitizeText(d.notes || ''),
          subtotal,
          taxAmount,
          serviceChargeAmount,
          totalAmount,
          estimatedPrepMinutes,
          initialStatus,
          d.paymentMethod,
          d.idempotencyKey || null,
        ]
      );

      const insertedItems: any[] = [];
      for (const li of lineItems) {
        const itRes = await tx.query(
          `INSERT INTO order_items (order_id, dish_db_id, dish_id, dish_name, unit_price, quantity, line_total, prep_time_minutes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING *`,
          [
            orderId,
            li.dishDbId,
            li.dishId,
            li.dishName,
            li.unitPrice,
            li.quantity,
            li.lineTotal,
            li.prepTimeMinutes,
          ]
        );
        insertedItems.push(itRes.rows[0]);
      }

      let razorpayData: any = null;
      if (d.paymentMethod !== 'CASH') {
        razorpayData = await createRazorpayOrder({
          amountInr: totalAmount,
          receipt: orderId,
          keyId: settings?.razorpay_key_id || undefined,
          keySecret: settings?.razorpay_key_secret || undefined,
          paymentMethod: d.paymentMethod,
          upiId: settings?.upi_id || undefined,
          merchantName: restaurantName,
        });
      }

      const paymentId = generateShortId('PAY-');
      const payRes = await tx.query(
        `INSERT INTO payments (payment_id, order_id, restaurant_id, method, amount, currency, status, razorpay_order_id)
         VALUES ($1, $2, $3, $4, $5, 'INR', 'PENDING', $6)
         RETURNING *`,
        [
          paymentId,
          orderId,
          canonicalRestId,
          d.paymentMethod,
          totalAmount,
          razorpayData?.razorpayOrderId || null,
        ]
      );

      return {
        kind: 'created',
        order: formatOrder(orderRes.rows[0], insertedItems, payRes.rows[0]),
        razorpay: razorpayData,
      };
    });

    const isStaffCaller = Boolean(req.user && ((req.user.role === 'DEVELOPER' || req.user.role === 'MANAGER') || req.user.role === 'CHEF'));

    if (result.kind === 'duplicate') {
      const existingOrder = await fetchFullOrder(result.duplicateOrderId, isStaffCaller);
      return res.status(200).json({ order: existingOrder, deduplicated: true });
    }

    for (const dish of updatedDishNotifications) {
      emitMenuEvent(result.order.restaurantId, 'dish:availability', dish);
      emitMenuEvent(result.order.restaurantId, 'menu:updated', { type: 'dish:availability', dish });
    }

    emitOrderCreated(result.order.restaurantId, result.order.tableOrRoomId, result.order);

    res.status(201).json({
      order: result.order,
      razorpay: result.razorpay,
    });
  })
);

// POST /api/orders/:orderId/verify-payment
router.post(
  '/:orderId/verify-payment',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const orderId = paramStr(req.params.orderId);
    const schema = z.object({
      razorpayOrderId: z.string().min(1),
      razorpayPaymentId: z.string().min(1),
      razorpaySignature: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('Invalid payment verification payload.', 400);
    }

    const orderRes = await query('SELECT * FROM orders WHERE order_id = $1', [orderId]);
    if (orderRes.rows.length === 0) {
      throw new AppError(`Order ${orderId} not found.`, 404, 'NOT_FOUND');
    }
    const order = orderRes.rows[0];

    if (order.payment_status === 'PAID') {
      const existingOrder = await fetchFullOrder(orderId, false);
      return res.json({ success: true, order: existingOrder, alreadyPaid: true });
    }

    if (order.payment_method === 'CASH') {
      throw new AppError('This order is set to Cash payment and does not use online verification.', 400);
    }

    const payRes = await query(
      'SELECT * FROM payments WHERE order_id = $1 ORDER BY id DESC LIMIT 1',
      [orderId]
    );
    const payment = payRes.rows[0];
    if (!payment || !payment.razorpay_order_id) {
      throw new AppError('No Razorpay payment session found for this order.', 400);
    }

    if (payment.razorpay_order_id !== parsed.data.razorpayOrderId) {
      throw new AppError(
        'Razorpay order ID mismatch. Payment verification rejected.',
        400,
        'PAYMENT_ORDER_MISMATCH'
      );
    }

    const settingsRes = await query(
      'SELECT razorpay_key_secret FROM restaurant_settings WHERE restaurant_id = $1',
      [order.restaurant_id]
    );

    const isValid = verifyRazorpaySignature({
      razorpayOrderId: parsed.data.razorpayOrderId,
      razorpayPaymentId: parsed.data.razorpayPaymentId,
      razorpaySignature: parsed.data.razorpaySignature,
      keySecret: settingsRes.rows[0]?.razorpay_key_secret || undefined,
    });

    if (!isValid) {
      throw new AppError('Razorpay payment signature verification failed.', 400, 'PAYMENT_INVALID');
    }

    await withTransaction(async (tx) => {
      await tx.query(
        `UPDATE payments
         SET status = 'PAID', razorpay_payment_id = $1, razorpay_signature = $2, updated_at = NOW()
         WHERE payment_id = $3`,
        [parsed.data.razorpayPaymentId, parsed.data.razorpaySignature, payment.payment_id]
      );
      await tx.query(
        `UPDATE orders SET payment_status = 'PAID', updated_at = NOW() WHERE order_id = $1`,
        [orderId]
      );
    });

    const fullOrder = await fetchFullOrder(orderId, true);
    if (fullOrder) {
      emitOrderStatusUpdated(fullOrder.restaurantId, fullOrder.tableOrRoomId, orderId, fullOrder);
    }
    const isStaff = Boolean(req.user && ((req.user.role === 'DEVELOPER' || req.user.role === 'MANAGER') || req.user.role === 'CHEF'));
    const safeResponseOrder = isStaff ? fullOrder : await fetchFullOrder(orderId, false);
    res.json({ success: true, order: safeResponseOrder });
  })
);

// POST /api/orders/:orderId/payment-session (Re-open UPI/Razorpay checkout for a pending online order)
router.post(
  '/:orderId/payment-session',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const orderId = paramStr(req.params.orderId);
    const schema = z.object({
      restaurantId: z.string().min(1).optional(),
      tableOrRoomId: z.string().min(1).optional(),
      paymentMethod: z.enum(ALL_PAYMENT_METHODS).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      throw new AppError('Invalid payment session request.', 400);
    }

    const orderRes = await query('SELECT * FROM orders WHERE order_id = $1', [orderId]);
    if (orderRes.rows.length === 0) {
      throw new AppError(`Order ${orderId} not found.`, 404, 'NOT_FOUND');
    }
    const order = orderRes.rows[0];
    if (order.status === 'CANCELLED') {
      throw new AppError('Cancelled orders cannot be paid.', 400);
    }
    if (order.payment_status === 'PAID') {
      throw new AppError('This order has already been paid.', 400);
    }

    const isStaff = Boolean(req.user && ((req.user.role === 'DEVELOPER' || req.user.role === 'MANAGER') || req.user.role === 'CHEF'));
    const isOwner = Boolean(req.user && order.customer_id && req.user.userId === order.customer_id);
    const matchesTable = Boolean(
      parsed.data.restaurantId &&
        parsed.data.tableOrRoomId &&
        order.restaurant_id.toUpperCase() === parsed.data.restaurantId.trim().toUpperCase() &&
        order.table_or_room_id.toUpperCase() === parsed.data.tableOrRoomId.trim().toUpperCase()
    );
    if (!isStaff && !isOwner && !matchesTable) {
      throw new AppError('Provide matching table/room QR details to resume payment.', 403, 'FORBIDDEN');
    }

    const chosenMethod =
      parsed.data.paymentMethod && parsed.data.paymentMethod !== 'CASH'
        ? parsed.data.paymentMethod
        : order.payment_method !== 'CASH'
          ? (order.payment_method as PaymentMethod)
          : 'UPI';

    const restRes = await query(
      `SELECT r.name, s.razorpay_key_id, s.razorpay_key_secret, s.upi_id
       FROM restaurants r
       LEFT JOIN restaurant_settings s ON s.restaurant_id = r.restaurant_id
       WHERE r.restaurant_id = $1`,
      [order.restaurant_id]
    );
    const cfg = restRes.rows[0] || {};

    const session = await createRazorpayOrder({
      amountInr: Number(order.total_amount),
      receipt: orderId,
      keyId: cfg.razorpay_key_id || undefined,
      keySecret: cfg.razorpay_key_secret || undefined,
      paymentMethod: chosenMethod,
      upiId: cfg.upi_id || undefined,
      merchantName: cfg.name || 'SmartServe AI',
    });

    await withTransaction(async (tx) => {
      await tx.query(
        `UPDATE orders SET payment_method = $1, updated_at = NOW() WHERE order_id = $2`,
        [chosenMethod, orderId]
      );
      const existingPay = await tx.query(
        'SELECT payment_id FROM payments WHERE order_id = $1 ORDER BY id DESC LIMIT 1',
        [orderId]
      );
      if (existingPay.rows.length > 0) {
        await tx.query(
          `UPDATE payments SET method = $1, razorpay_order_id = $2, updated_at = NOW() WHERE payment_id = $3`,
          [chosenMethod, session.razorpayOrderId, existingPay.rows[0].payment_id]
        );
      }
    });

    const fullOrder = await fetchFullOrder(orderId, isStaff);
    res.json({ order: fullOrder, razorpay: session });
  })
);

// GET /api/orders/my (Authenticated customer's own order history - MUST be before /:orderId)
router.get(
  '/my',
  authenticate,
  asyncHandler(async (req, res) => {
    const ordersRes = await query(
      `SELECT * FROM orders WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [req.user!.userId]
    );
    const orderIds = ordersRes.rows.map((o) => o.order_id);
    const itemsByOrder = new Map<string, any[]>();
    if (orderIds.length > 0) {
      const itemsRes = await query(
        'SELECT * FROM order_items WHERE order_id = ANY($1) ORDER BY id ASC',
        [orderIds]
      );
      for (const it of itemsRes.rows) {
        const list = itemsByOrder.get(it.order_id) || [];
        list.push(it);
        itemsByOrder.set(it.order_id, list);
      }
    }
    res.json({
      orders: ordersRes.rows.map((o) => formatOrder(o, itemsByOrder.get(o.order_id) || [])),
    });
  })
);

// GET /api/orders/restaurant/:restaurantId (Chef or Admin - placed BEFORE /:orderId)
router.get(
  '/restaurant/:restaurantId',
  authenticate,
  requireRoles('CHEF', 'DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    await assertRestaurantPermission(req.user!, restaurantId);

    const statusFilter = req.query.status as string | undefined;
    let sql = 'SELECT * FROM orders WHERE restaurant_id = $1';
    const params: any[] = [restaurantId];

    if (statusFilter && ORDER_STATUSES.includes(statusFilter as any)) {
      params.push(statusFilter);
      sql += ` AND status = $${params.length}`;
    }
    sql += ' ORDER BY created_at DESC LIMIT 200';

    const ordersRes = await query(sql, params);
    const orderIds = ordersRes.rows.map((o) => o.order_id);

    const itemsByOrder = new Map<string, any[]>();
    if (orderIds.length > 0) {
      const itemsRes = await query(
        'SELECT * FROM order_items WHERE order_id = ANY($1) ORDER BY id ASC',
        [orderIds]
      );
      for (const it of itemsRes.rows) {
        const list = itemsByOrder.get(it.order_id) || [];
        list.push(it);
        itemsByOrder.set(it.order_id, list);
      }
    }

    res.json({
      orders: ordersRes.rows.map((o) => formatOrder(o, itemsByOrder.get(o.order_id) || [])),
    });
  })
);

// GET /api/orders/table/:restaurantId/:tableId (Public table/room order history, phone masked)
router.get(
  '/table/:restaurantId/:tableId',
  asyncHandler(async (req, res) => {
    const { restaurantId, tableId } = req.params;
    const ordersRes = await query(
      `SELECT * FROM orders
       WHERE UPPER(restaurant_id) = UPPER($1) AND UPPER(table_or_room_id) = UPPER($2)
       ORDER BY created_at DESC LIMIT 30`,
      [restaurantId, tableId]
    );
    const orderIds = ordersRes.rows.map((o) => o.order_id);
    const itemsByOrder = new Map<string, any[]>();
    if (orderIds.length > 0) {
      const itemsRes = await query(
        'SELECT * FROM order_items WHERE order_id = ANY($1) ORDER BY id ASC',
        [orderIds]
      );
      for (const it of itemsRes.rows) {
        const list = itemsByOrder.get(it.order_id) || [];
        list.push(it);
        itemsByOrder.set(it.order_id, list);
      }
    }
    res.json({
      orders: ordersRes.rows.map((o) => formatOrder(o, itemsByOrder.get(o.order_id) || [], undefined, false)),
    });
  })
);

// GET /api/orders/:orderId
router.get(
  '/:orderId',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const orderId = paramStr(req.params.orderId);
    const isStaff = req.user && ((req.user.role === 'DEVELOPER' || req.user.role === 'MANAGER') || req.user.role === 'CHEF');
    const fullOrder = await fetchFullOrder(orderId, Boolean(isStaff));
    if (!fullOrder) {
      throw new AppError(`Order ${orderId} not found.`, 404, 'NOT_FOUND');
    }
    res.json({ order: fullOrder });
  })
);

// PUT /api/orders/:orderId/status (Chef or Admin)
router.put(
  '/:orderId/status',
  authenticate,
  requireRoles('CHEF', 'DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const orderId = paramStr(req.params.orderId);
    const schema = z.object({
      status: z.enum(ORDER_STATUSES),
      estimatedPrepMinutes: z.number().int().min(1).max(180).optional(),
      markPaid: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid status update.', 400);
    }

    const existingRes = await query('SELECT * FROM orders WHERE order_id = $1', [orderId]);
    if (existingRes.rows.length === 0) {
      throw new AppError(`Order ${orderId} not found.`, 404, 'NOT_FOUND');
    }
    const existing = existingRes.rows[0];
    await assertRestaurantPermission(req.user!, existing.restaurant_id);

    const { status, estimatedPrepMinutes, markPaid } = parsed.data;
    const currentStatus = existing.status as OrderStatus;

    if (status !== currentStatus && !VALID_TRANSITIONS[currentStatus].includes(status)) {
      throw new AppError(
        `Invalid order status transition from ${currentStatus} to ${status}.`,
        400,
        'INVALID_STATUS_TRANSITION'
      );
    }

    const nextPaymentStatus =
      markPaid || (status === 'SERVED' && existing.payment_method === 'CASH')
        ? 'PAID'
        : existing.payment_status;

    let restoredDishes: any[] = [];

    await withTransaction(async (tx) => {
      await tx.query(
        `UPDATE orders
         SET status = $1,
             estimated_prep_minutes = COALESCE($2, estimated_prep_minutes),
             payment_status = $3,
             updated_at = NOW()
         WHERE order_id = $4`,
        [status, estimatedPrepMinutes ?? null, nextPaymentStatus, orderId]
      );

      if (nextPaymentStatus === 'PAID' && existing.payment_status !== 'PAID') {
        await tx.query(
          `UPDATE payments SET status = 'PAID', updated_at = NOW() WHERE order_id = $1`,
          [orderId]
        );
      }

      if (status === 'CANCELLED' && currentStatus !== 'CANCELLED') {
        restoredDishes = await restoreOrderStockInTx(tx, orderId, existing.restaurant_id);
      }
    });

    for (const dish of restoredDishes) {
      emitMenuEvent(existing.restaurant_id, 'dish:availability', dish);
      emitMenuEvent(existing.restaurant_id, 'menu:updated', { type: 'dish:availability', dish });
    }

    const fullOrder = await fetchFullOrder(orderId);
    if (fullOrder) {
      emitOrderStatusUpdated(fullOrder.restaurantId, fullOrder.tableOrRoomId, orderId, fullOrder);
    }

    res.json({ order: fullOrder });
  })
);

// POST /api/orders/:orderId/cancel (Customer/Guest can cancel before PREPARING)
router.post(
  '/:orderId/cancel',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const orderId = paramStr(req.params.orderId);
    const parsed = z
      .object({
        restaurantId: z.string().trim().min(2).max(32).optional(),
        tableOrRoomId: z.string().trim().min(2).max(32).optional(),
        reason: z.string().trim().max(250).optional(),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      throw new AppError('Invalid cancellation request.', 400);
    }

    const existingRes = await query('SELECT * FROM orders WHERE order_id = $1', [orderId]);
    if (existingRes.rows.length === 0) {
      throw new AppError(`Order ${orderId} not found.`, 404, 'NOT_FOUND');
    }
    const existing = existingRes.rows[0];

    // Authorization: staff owning restaurant, owning customer, or matching table/room QR session
    if (req.user && ((req.user.role === 'DEVELOPER' || req.user.role === 'MANAGER') || req.user.role === 'CHEF')) {
      await assertRestaurantPermission(req.user, existing.restaurant_id);
    } else {
      const isOwner = Boolean(req.user && existing.customer_id && req.user.userId === existing.customer_id);
      const { restaurantId, tableOrRoomId } = parsed.data;
      const matchesTableSession =
        Boolean(restaurantId && tableOrRoomId) &&
        restaurantId!.toUpperCase() === existing.restaurant_id.toUpperCase() &&
        tableOrRoomId!.toUpperCase() === existing.table_or_room_id.toUpperCase();
      if (!isOwner && !matchesTableSession) {
        throw new AppError(
          'Table/room verification or account login is required to cancel this order.',
          403,
          'FORBIDDEN'
        );
      }
    }

    const currentStatus = existing.status as OrderStatus;
    if (!['ORDER_PLACED', 'ACCEPTED'].includes(currentStatus)) {
      throw new AppError(
        `Order cannot be cancelled once preparation has started (current status: ${currentStatus}).`,
        400,
        'CANNOT_CANCEL_AFTER_PREPARING'
      );
    }

    const nextPaymentStatus =
      existing.payment_status === 'PAID'
        ? 'REFUNDED'
        : existing.payment_status === 'PENDING'
        ? 'FAILED'
        : existing.payment_status;

    const cancelReason = parsed.data.reason ? sanitizeText(parsed.data.reason) : '';
    const updatedNotes = cancelReason
      ? `${existing.notes ? `${existing.notes} | ` : ''}Cancelled by customer: ${cancelReason}`
      : existing.notes;

    let restoredDishes: any[] = [];
    await withTransaction(async (tx) => {
      await tx.query(
        `UPDATE orders
         SET status = 'CANCELLED',
             payment_status = $1,
             notes = $2,
             updated_at = NOW()
         WHERE order_id = $3`,
        [nextPaymentStatus, updatedNotes, orderId]
      );

      await tx.query(
        `UPDATE payments SET status = $1, updated_at = NOW() WHERE order_id = $2`,
        [nextPaymentStatus, orderId]
      );

      restoredDishes = await restoreOrderStockInTx(tx, orderId, existing.restaurant_id);
    });

    for (const dish of restoredDishes) {
      emitMenuEvent(existing.restaurant_id, 'dish:availability', dish);
      emitMenuEvent(existing.restaurant_id, 'menu:updated', { type: 'dish:availability', dish });
    }

    const fullOrder = await fetchFullOrder(orderId, false);
    if (fullOrder) {
      emitOrderStatusUpdated(fullOrder.restaurantId, fullOrder.tableOrRoomId, orderId, fullOrder);
    }

    res.json({ order: fullOrder });
  })
);

export default router;
