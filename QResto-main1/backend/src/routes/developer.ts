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

function formatPlatformSettings(s: any) {
  return {
    siteBrandName: s?.site_brand_name || 'QResto',
    supportBanner: s?.support_banner || '',
    maintenanceMode: Boolean(s?.maintenance_mode),
    maintenanceMessage:
      s?.maintenance_message || 'Ordering is temporarily paused for scheduled maintenance.',
    allowCustomerRegistration: s?.allow_customer_registration ?? true,
    allowPublicDirectory: s?.allow_public_directory ?? true,
    razorpayGlobalEnabled: s?.razorpay_global_enabled ?? true,
    cashGlobalEnabled: s?.cash_global_enabled ?? true,
    defaultTaxRate: toNumber(s?.default_tax_rate, 5),
    defaultServiceChargeRate: toNumber(s?.default_service_charge_rate, 0),
    updatedAt: s?.updated_at,
  };
}

export const publicPlatformConfigHandler = asyncHandler(async (_req, res) => {
  const result = await query('SELECT * FROM platform_settings WHERE id = 1');
  res.json({ settings: formatPlatformSettings(result.rows[0]) });
});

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
    const [propsRes, usersRes, ordersSummaryRes, platformRes] = await Promise.all([
      query(`
        SELECT
          r.*,
          u.user_id AS manager_user_id,
          u.login_id AS manager_login_id,
          u.name AS manager_name,
          u.email AS manager_email,
          u.role AS manager_role,
          u.is_developer AS manager_is_developer,
          COALESCE(t.table_count, 0)::int AS table_count,
          COALESCE(rm.room_count, 0)::int AS room_count,
          COALESCE(d.dish_count, 0)::int AS dish_count,
          COALESCE(q.qr_count, 0)::int AS qr_count,
          COALESCE(ord.order_count, 0)::int AS order_count,
          COALESCE(ord.revenue, 0)::numeric AS revenue,
          (SELECT COUNT(*)::int FROM users mu WHERE mu.restaurant_id = r.restaurant_id AND mu.role = 'MANAGER' AND mu.is_active = TRUE) AS active_managers,
          (SELECT COUNT(*)::int FROM users cu WHERE cu.restaurant_id = r.restaurant_id AND cu.role = 'CHEF' AND cu.is_active = TRUE) AS active_chefs
        FROM restaurants r
        LEFT JOIN users u ON u.user_id = r.owner_id
        LEFT JOIN (
          SELECT restaurant_id, COUNT(*) AS table_count FROM tables GROUP BY restaurant_id
        ) t ON t.restaurant_id = r.restaurant_id
        LEFT JOIN (
          SELECT restaurant_id, COUNT(*) AS room_count FROM rooms GROUP BY restaurant_id
        ) rm ON rm.restaurant_id = r.restaurant_id
        LEFT JOIN (
          SELECT restaurant_id, COUNT(*) AS dish_count FROM dishes GROUP BY restaurant_id
        ) d ON d.restaurant_id = r.restaurant_id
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
      `),
      query(`
        SELECT role, COUNT(*)::int AS count,
               SUM(CASE WHEN is_active THEN 1 ELSE 0 END)::int AS active_count
        FROM users
        GROUP BY role
      `),
      query(`
        SELECT
          COUNT(*)::int AS total_orders,
          COALESCE(SUM(CASE WHEN status <> 'CANCELLED' THEN total_amount ELSE 0 END), 0)::numeric(12,2) AS total_revenue,
          COALESCE(SUM(CASE WHEN payment_status = 'PAID' AND status <> 'CANCELLED' THEN total_amount ELSE 0 END), 0)::numeric(12,2) AS paid_revenue,
          COALESCE(SUM(CASE WHEN created_at::date = CURRENT_DATE AND status <> 'CANCELLED' THEN total_amount ELSE 0 END), 0)::numeric(12,2) AS today_revenue
        FROM orders
      `),
      query('SELECT * FROM platform_settings WHERE id = 1'),
    ]);

    const roleCounts: Record<string, { total: number; active: number }> = {};
    for (const row of usersRes.rows) {
      roleCounts[row.role] = {
        total: Number(row.count),
        active: Number(row.active_count),
      };
    }

    const properties = propsRes.rows.map((r) => ({
      restaurantId: r.restaurant_id,
      name: r.name,
      type: r.type,
      address: r.address || '',
      phone: r.phone || '',
      isOpen: Boolean(r.is_open),
      platformActive: r.platform_active ?? true,
      openingTime: r.opening_time || '07:00',
      closingTime: r.closing_time || '23:00',
      managerAccessCode: r.manager_access_code || '',
      ownerId: r.owner_id || null,
      manager: r.manager_user_id
        ? {
            userId: r.manager_user_id,
            loginId: r.manager_login_id || null,
            name: r.manager_name,
            email: r.manager_email,
            isDeveloper: Boolean(r.manager_is_developer || r.manager_role === 'DEVELOPER'),
          }
        : null,
      tableCount: Number(r.table_count || 0),
      roomCount: Number(r.room_count || 0),
      dishCount: Number(r.dish_count || 0),
      qrCount: Number(r.qr_count || 0),
      orderCount: Number(r.order_count || 0),
      revenue: toNumber(r.revenue, 0),
      activeManagers: Number(r.active_managers || 0),
      activeChefs: Number(r.active_chefs || 0),
      createdAt: r.created_at,
    }));

    const typeBreakdown: Record<string, number> = {
      RESTAURANT: 0,
      HOTEL: 0,
      HOSTEL: 0,
      CAFETERIA: 0,
    };
    for (const p of properties) {
      typeBreakdown[p.type] = (typeBreakdown[p.type] || 0) + 1;
    }

    const os = ordersSummaryRes.rows[0];
    const totalRevenue = toNumber(os?.total_revenue, 0);
    const summary = {
      totalProperties: properties.length,
      activeProperties: properties.filter((p) => p.platformActive).length,
      openProperties: properties.filter((p) => p.isOpen && p.platformActive).length,
      claimedProperties: properties.filter((p) => p.manager && !p.manager.isDeveloper).length,
      typeBreakdown,
      managers: roleCounts['MANAGER'] || { total: 0, active: 0 },
      chefs: roleCounts['CHEF'] || { total: 0, active: 0 },
      customers: roleCounts['CUSTOMER'] || { total: 0, active: 0 },
      totalOrders: Number(os?.total_orders || 0),
      totalRevenue,
      paidRevenue: toNumber(os?.paid_revenue, 0),
      todayRevenue: toNumber(os?.today_revenue, 0),
    };

    res.json({
      summary,
      properties,
      platformSettings: formatPlatformSettings(platformRes.rows[0]),
    });
  })
);

// PUT /api/developer/platform-settings
router.put(
  '/platform-settings',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      siteBrandName: z.string().trim().min(2).max(100).optional(),
      supportBanner: z.string().trim().max(300).optional(),
      maintenanceMode: z.boolean().optional(),
      maintenanceMessage: z.string().trim().max(300).optional(),
      allowCustomerRegistration: z.boolean().optional(),
      allowPublicDirectory: z.boolean().optional(),
      razorpayGlobalEnabled: z.boolean().optional(),
      cashGlobalEnabled: z.boolean().optional(),
      defaultTaxRate: z.number().min(0).max(40).optional(),
      defaultServiceChargeRate: z.number().min(0).max(40).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid platform settings.', 400);
    }

    const curRes = await query('SELECT * FROM platform_settings WHERE id = 1');
    const cur = curRes.rows[0] || {};
    const d = parsed.data;

    const updated = await query(
      `INSERT INTO platform_settings (
         id, site_brand_name, support_banner, maintenance_mode, maintenance_message,
         allow_customer_registration, allow_public_directory, razorpay_global_enabled,
         cash_global_enabled, default_tax_rate, default_service_charge_rate, updated_at
       )
       VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
       ON CONFLICT (id) DO UPDATE SET
         site_brand_name = EXCLUDED.site_brand_name,
         support_banner = EXCLUDED.support_banner,
         maintenance_mode = EXCLUDED.maintenance_mode,
         maintenance_message = EXCLUDED.maintenance_message,
         allow_customer_registration = EXCLUDED.allow_customer_registration,
         allow_public_directory = EXCLUDED.allow_public_directory,
         razorpay_global_enabled = EXCLUDED.razorpay_global_enabled,
         cash_global_enabled = EXCLUDED.cash_global_enabled,
         default_tax_rate = EXCLUDED.default_tax_rate,
         default_service_charge_rate = EXCLUDED.default_service_charge_rate,
         updated_at = NOW()
       RETURNING *`,
      [
        d.siteBrandName !== undefined ? sanitizeText(d.siteBrandName) : cur.site_brand_name || 'QResto',
        d.supportBanner !== undefined ? sanitizeText(d.supportBanner) : cur.support_banner || '',
        d.maintenanceMode ?? cur.maintenance_mode ?? false,
        d.maintenanceMessage !== undefined
          ? sanitizeText(d.maintenanceMessage)
          : cur.maintenance_message || 'Ordering is temporarily paused for scheduled maintenance.',
        d.allowCustomerRegistration ?? cur.allow_customer_registration ?? true,
        d.allowPublicDirectory ?? cur.allow_public_directory ?? true,
        d.razorpayGlobalEnabled ?? cur.razorpay_global_enabled ?? true,
        d.cashGlobalEnabled ?? cur.cash_global_enabled ?? true,
        d.defaultTaxRate ?? toNumber(cur.default_tax_rate, 5),
        d.defaultServiceChargeRate ?? toNumber(cur.default_service_charge_rate, 0),
      ]
    );

    res.json({ settings: formatPlatformSettings(updated.rows[0]) });
  })
);

// GET /api/developer/managers
router.get(
  '/managers',
  asyncHandler(async (_req, res) => {
    const result = await query(`
      SELECT u.user_id, u.login_id, u.name, u.email, u.phone, u.restaurant_id, u.is_active, u.created_at,
             r.name AS property_name, r.type AS property_type, r.is_open AS property_is_open, r.platform_active AS property_platform_active
      FROM users u
      LEFT JOIN restaurants r ON r.restaurant_id = u.restaurant_id
      WHERE u.role = 'MANAGER'
      ORDER BY u.created_at DESC
    `);

    res.json({
      managers: result.rows.map((m) => ({
        userId: m.user_id,
        loginId: m.login_id,
        name: m.name,
        email: m.email,
        phone: m.phone,
        restaurantId: m.restaurant_id,
        propertyName: m.property_name || null,
        propertyType: m.property_type || null,
        propertyIsOpen: m.property_is_open ?? null,
        propertyPlatformActive: m.property_platform_active ?? null,
        isActive: m.is_active,
        createdAt: m.created_at,
      })),
    });
  })
);

// POST /api/developer/managers
// Developer creates a Manager login ID & assigns to an existing property OR creates a new Hotel/Hostel/Restaurant inline
router.post(
  '/managers',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(160),
      loginId: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_-]{3,32}$/, 'Manager Login ID must be 3-32 alphanumeric/dash/underscore chars')
        .optional(),
      password: z.string().min(6).max(100),
      phone: z.string().trim().max(30).optional().default(''),
      restaurantId: z.string().trim().min(2).max(32).optional(),
      newProperty: z
        .object({
          restaurantId: z
            .string()
            .trim()
            .regex(/^[A-Za-z0-9_-]{3,32}$/)
            .optional(),
          name: z.string().trim().min(2).max(150),
          type: z.enum(['RESTAURANT', 'HOTEL', 'HOSTEL', 'CAFETERIA']).default('HOTEL'),
          address: z.string().trim().max(300).optional().default(''),
          phone: z.string().trim().max(30).optional().default(''),
          description: z.string().trim().max(500).optional().default(''),
          upiId: z.string().trim().max(120).optional().default(''),
        })
        .optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid Manager provisioning payload.', 400);
    }

    const d = parsed.data;
    if (!d.restaurantId && !d.newProperty) {
      throw new AppError(
        'Please select an existing property or provide newProperty details for this Manager.',
        400
      );
    }

    const normalizedEmail = d.email.toLowerCase();
    const loginId = (d.loginId || generateShortId('MGR-')).toUpperCase();

    const dup = await query(
      'SELECT user_id FROM users WHERE LOWER(email) = $1 OR UPPER(login_id) = $2',
      [normalizedEmail, loginId]
    );
    if (dup.rows.length > 0) {
      throw new AppError('A user with this Email or Manager Login ID already exists.', 409);
    }

    const passwordHash = await bcrypt.hash(d.password, 10);
    const userId = generateShortId('USR_MGR_');

    const created = await withTransaction(async (tx) => {
      let targetPropertyId = d.restaurantId ? d.restaurantId.toUpperCase() : '';
      let propertyName: string;
      let propertyType: string;

      if (d.newProperty) {
        const prefix =
          d.newProperty.type === 'HOTEL'
            ? 'HOTEL'
            : d.newProperty.type === 'HOSTEL'
            ? 'HOSTEL'
            : 'REST';
        targetPropertyId = (d.newProperty.restaurantId || generateShortId(prefix)).toUpperCase();

        const propDup = await tx.query(
          'SELECT restaurant_id FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1)',
          [targetPropertyId]
        );
        if (propDup.rows.length > 0) {
          throw new AppError(`Property ID ${targetPropertyId} already exists.`, 409);
        }

        const platRes = await tx.query<{ default_tax_rate: any; default_service_charge_rate: any }>(
          'SELECT default_tax_rate, default_service_charge_rate FROM platform_settings WHERE id = 1'
        );
        const defTax = toNumber(platRes.rows[0]?.default_tax_rate, 5);
        const defSvc = toNumber(platRes.rows[0]?.default_service_charge_rate, 0);

        await tx.query(
          `INSERT INTO restaurants (restaurant_id, name, type, description, address, phone, owner_id, manager_access_code, platform_active, is_open)
           VALUES ($1, $2, $3, $4, $5, $6, $7, '', TRUE, TRUE)`,
          [
            targetPropertyId,
            sanitizeText(d.newProperty.name),
            d.newProperty.type,
            sanitizeText(d.newProperty.description),
            sanitizeText(d.newProperty.address),
            sanitizeText(d.newProperty.phone),
            userId,
          ]
        );
        await tx.query(
          `INSERT INTO restaurant_settings (restaurant_id, upi_id, tax_rate, service_charge_rate)
           VALUES ($1, $2, $3, $4)`,
          [targetPropertyId, sanitizeText(d.newProperty.upiId || ''), defTax, defSvc]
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
            [generateShortId('CAT'), targetPropertyId, catName, slug, order, icon]
          );
        }

        propertyName = sanitizeText(d.newProperty.name);
        propertyType = d.newProperty.type;
      } else {
        const propRes = await tx.query<{ restaurant_id: string; name: string; type: string }>(
          'SELECT restaurant_id, name, type FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1)',
          [targetPropertyId]
        );
        if (propRes.rows.length === 0) {
          throw new AppError(`Property ${targetPropertyId} not found.`, 404);
        }
        targetPropertyId = propRes.rows[0].restaurant_id;
        propertyName = propRes.rows[0].name;
        propertyType = propRes.rows[0].type;

        await tx.query(
          `UPDATE restaurants SET owner_id = $1, manager_access_code = '', updated_at = NOW() WHERE restaurant_id = $2`,
          [userId, targetPropertyId]
        );
      }

      const userRes = await tx.query(
        `INSERT INTO users (user_id, login_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active, approval_status, created_by)
         VALUES ($1, $2, $3, $4, $5, 'MANAGER', $6, $7, FALSE, TRUE, 'APPROVED', $8)
         RETURNING user_id, login_id, name, email, role, restaurant_id, phone, is_active, created_at`,
        [
          userId,
          loginId,
          sanitizeText(d.name),
          normalizedEmail,
          passwordHash,
          targetPropertyId,
          sanitizeText(d.phone),
          req.user!.userId,
        ]
      );

      const m = userRes.rows[0];
      return {
        userId: m.user_id,
        loginId: m.login_id,
        name: m.name,
        email: m.email,
        role: m.role,
        restaurantId: m.restaurant_id,
        propertyName,
        propertyType,
        phone: m.phone,
        isActive: m.is_active,
        createdAt: m.created_at,
      };
    });

    res.status(201).json({ manager: created });
  })
);

// PATCH /api/developer/managers/:userId
router.patch(
  '/managers/:userId',
  asyncHandler(async (req, res) => {
    const userId = paramStr(req.params.userId);
    const schema = z.object({
      name: z.string().trim().min(2).max(120).optional(),
      loginId: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_-]{3,32}$/)
        .optional(),
      restaurantId: z.string().trim().min(2).max(32).optional(),
      phone: z.string().trim().max(30).optional(),
      isActive: z.boolean().optional(),
      newPassword: z.string().min(6).max(100).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid manager update payload.', 400);
    }

    const curRes = await query("SELECT * FROM users WHERE user_id = $1 AND role = 'MANAGER'", [userId]);
    if (curRes.rows.length === 0) {
      throw new AppError('Manager account not found.', 404);
    }
    const cur = curRes.rows[0];
    const u = parsed.data;

    let canonicalRestId = cur.restaurant_id;
    if (u.restaurantId) {
      const propCheck = await query('SELECT restaurant_id FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1)', [
        u.restaurantId,
      ]);
      if (propCheck.rows.length === 0) {
        throw new AppError(`Property ${u.restaurantId} not found.`, 404);
      }
      canonicalRestId = propCheck.rows[0].restaurant_id;
    }

    const nextLoginId = u.loginId ? u.loginId.toUpperCase() : cur.login_id;
    if (nextLoginId && nextLoginId !== cur.login_id) {
      const dupLogin = await query(
        'SELECT user_id FROM users WHERE UPPER(login_id) = $1 AND user_id <> $2',
        [nextLoginId, userId]
      );
      if (dupLogin.rows.length > 0) {
        throw new AppError(`Login ID ${nextLoginId} is already in use.`, 409);
      }
    }

    const nextHash = u.newPassword ? await bcrypt.hash(u.newPassword, 10) : cur.password_hash;

    const updated = await query(
      `UPDATE users
       SET name = $1, login_id = $2, restaurant_id = $3, phone = $4, is_active = $5, password_hash = $6, updated_at = NOW()
       WHERE user_id = $7
       RETURNING user_id, login_id, name, email, role, restaurant_id, phone, is_active, created_at`,
      [
        u.name !== undefined ? sanitizeText(u.name) : cur.name,
        nextLoginId,
        canonicalRestId,
        u.phone !== undefined ? sanitizeText(u.phone) : cur.phone,
        u.isActive ?? cur.is_active,
        nextHash,
        userId,
      ]
    );

    const m = updated.rows[0];
    res.json({
      manager: {
        userId: m.user_id,
        loginId: m.login_id,
        name: m.name,
        email: m.email,
        role: m.role,
        restaurantId: m.restaurant_id,
        phone: m.phone,
        isActive: m.is_active,
        createdAt: m.created_at,
      },
    });
  })
);

// DELETE /api/developer/managers/:userId
router.delete(
  '/managers/:userId',
  asyncHandler(async (req, res) => {
    const userId = paramStr(req.params.userId);
    const deleted = await query(
      "DELETE FROM users WHERE user_id = $1 AND role = 'MANAGER' RETURNING user_id, login_id, name",
      [userId]
    );
    if (deleted.rows.length === 0) {
      throw new AppError('Manager account not found.', 404);
    }
    res.json({ success: true, manager: deleted.rows[0] });
  })
);

// POST /api/developer/restaurants (Issue a new Hotel / Hostel / Restaurant ID + Activation Key or direct Manager Login)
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
      managerLoginId: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_-]{3,32}$/)
        .optional(),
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
      throw new AppError(`Property ID ${restaurantId} already exists.`, 409);
    }

    let managerLoginId: string | null = null;
    if (d.managerEmail) {
      managerLoginId = (d.managerLoginId || generateShortId('MGR-')).toUpperCase();
      const dupMgr = await query(
        'SELECT user_id FROM users WHERE LOWER(email) = $1 OR UPPER(login_id) = $2',
        [d.managerEmail.toLowerCase(), managerLoginId]
      );
      if (dupMgr.rows.length > 0) {
        throw new AppError('Manager email or Login ID is already registered.', 409);
      }
    }

    const qrBase = await resolveQrBase();
    const accessCode = d.managerEmail ? '' : makeAccessCode();
    const managerHash = d.managerPassword ? await bcrypt.hash(d.managerPassword, 10) : null;

    const created = await withTransaction(async (tx) => {
      let ownerUserId = req.user!.userId;
      let managerInfo: { userId: string; loginId: string | null; name: string; email: string } | null = null;

      if (d.managerEmail && managerHash) {
        ownerUserId = generateShortId('USR_MGR_');
        const mgrName = sanitizeText(d.managerName || `${d.name} Manager`);
        await tx.query(
          `INSERT INTO users (user_id, login_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active, approval_status, created_by)
           VALUES ($1, $2, $3, $4, $5, 'MANAGER', $6, $7, FALSE, TRUE, 'APPROVED', $8)`,
          [
            ownerUserId,
            managerLoginId,
            mgrName,
            d.managerEmail.toLowerCase(),
            managerHash,
            restaurantId,
            sanitizeText(d.phone),
            req.user!.userId,
          ]
        );
        managerInfo = {
          userId: ownerUserId,
          loginId: managerLoginId,
          name: mgrName,
          email: d.managerEmail.toLowerCase(),
        };
      }

      const platRes = await tx.query<{ default_tax_rate: any; default_service_charge_rate: any }>(
        'SELECT default_tax_rate, default_service_charge_rate FROM platform_settings WHERE id = 1'
      );
      const defTax = toNumber(platRes.rows[0]?.default_tax_rate, 5);
      const defSvc = toNumber(platRes.rows[0]?.default_service_charge_rate, 0);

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
        `INSERT INTO restaurant_settings (restaurant_id, upi_id, tax_rate, service_charge_rate) VALUES ($1, $2, $3, $4)`,
        [restaurantId, sanitizeText(d.upiId), defTax, defSvc]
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
      loginId: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_-]{3,32}$/)
        .optional(),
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
    const loginId = (parsed.data.loginId || generateShortId('MGR-')).toUpperCase();

    const dup = await query(
      'SELECT user_id FROM users WHERE LOWER(email) = $1 OR UPPER(login_id) = $2',
      [email, loginId]
    );
    if (dup.rows.length > 0) {
      throw new AppError('Email or Manager Login ID already registered.', 409);
    }

    const hash = await bcrypt.hash(parsed.data.password, 10);
    const mgrId = generateShortId('USR_MGR_');
    await withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO users (user_id, login_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active, approval_status, created_by)
         VALUES ($1, $2, $3, $4, $5, 'MANAGER', $6, $7, FALSE, TRUE, 'APPROVED', $8)`,
        [
          mgrId,
          loginId,
          sanitizeText(parsed.data.name),
          email,
          hash,
          canonicalRestId,
          sanitizeText(parsed.data.phone),
          req.user!.userId,
        ]
      );
      await tx.query(
        `UPDATE restaurants SET owner_id = $1, manager_access_code = '', updated_at = NOW() WHERE restaurant_id = $2`,
        [mgrId, canonicalRestId]
      );
    });

    res.status(201).json({
      manager: {
        userId: mgrId,
        loginId,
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
    const parsed = z
      .object({
        platformActive: z.boolean().optional(),
        isOpen: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success || (parsed.data.platformActive === undefined && parsed.data.isOpen === undefined)) {
      throw new AppError('platformActive or isOpen boolean is required.', 400);
    }

    const curRes = await query('SELECT * FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1)', [
      restaurantId,
    ]);
    if (curRes.rows.length === 0) {
      throw new AppError(`Property ${restaurantId} not found.`, 404, 'NOT_FOUND');
    }
    const cur = curRes.rows[0];
    const nextPlatformActive = parsed.data.platformActive ?? cur.platform_active ?? true;
    const nextIsOpen =
      nextPlatformActive === false ? false : parsed.data.isOpen ?? cur.is_open;

    const updated = await query(
      `UPDATE restaurants
       SET platform_active = $1, is_open = $2, updated_at = NOW()
       WHERE restaurant_id = $3
       RETURNING restaurant_id, platform_active, is_open`,
      [nextPlatformActive, nextIsOpen, cur.restaurant_id]
    );

    res.json({
      restaurantId: updated.rows[0].restaurant_id,
      platformActive: updated.rows[0].platform_active,
      isOpen: updated.rows[0].is_open,
    });
  })
);

// DELETE /api/developer/restaurants/:restaurantId
router.delete(
  '/restaurants/:restaurantId',
  asyncHandler(async (req, res) => {
    const restaurantId = paramStr(req.params.restaurantId);
    const deleted = await query(
      'DELETE FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1) RETURNING restaurant_id, name',
      [restaurantId]
    );
    if (deleted.rows.length === 0) {
      throw new AppError('Property not found.', 404);
    }
    res.json({ success: true, property: deleted.rows[0] });
  })
);

export default router;
