import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { query, withTransaction } from '../db/index.js';
import { seedSampleStaffWithPassword } from '../db/seed.js';
import {
  assertRestaurantPermission,
  authenticate,
  getOwnedRestaurantIds,
  normalizeRole,
  requireRoles,
  signToken,
  type UserRole,
} from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { AppError, asyncHandler, generateShortId, paramStr, sanitizeText } from '../utils/helpers.js';

const router = Router();

async function isDeveloperSetupRequired(): Promise<boolean> {
  if (env.DEVELOPER_PASSWORD && env.DEVELOPER_PASSWORD.trim().length >= 6) {
    return false;
  }
  const res = await query<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM users WHERE role = 'DEVELOPER'"
  );
  return (res.rows[0]?.count || 0) === 0;
}

// GET /api/auth/setup-status
router.get(
  '/setup-status',
  asyncHandler(async (_req, res) => {
    const developerSetupRequired = await isDeveloperSetupRequired();
    res.json({ developerSetupRequired });
  })
);

// POST /api/auth/setup-developer (One-time bootstrap when no Developer exists & DEVELOPER_PASSWORD env is unset)
router.post(
  '/setup-developer',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const needed = await isDeveloperSetupRequired();
    if (!needed) {
      throw new AppError(
        'Developer console is already initialized. Please sign in.',
        403,
        'SETUP_LOCKED'
      );
    }

    const schema = z.object({
      name: z.string().trim().min(2).max(120).default('Platform Developer'),
      email: z.string().trim().email().max(160).default('developer@qresto.app'),
      loginId: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_-]{3,32}$/)
        .default('DEV-MASTER'),
      password: z.string().min(6).max(100),
      initializeDemoStaff: z.boolean().optional().default(true),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid setup payload.', 400);
    }

    const { password, initializeDemoStaff } = parsed.data;
    const name = sanitizeText(parsed.data.name) || 'Platform Developer';
    const email = parsed.data.email.toLowerCase();
    const loginId = parsed.data.loginId.toUpperCase();

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = 'USR_DEV_01';

    await withTransaction(async (tx) => {
      const check = await tx.query<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM users WHERE role = 'DEVELOPER'"
      );
      if ((check.rows[0]?.count || 0) > 0) {
        throw new AppError('Developer account already exists.', 403, 'SETUP_LOCKED');
      }

      await tx.query(
        `INSERT INTO users (user_id, login_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active, approval_status)
         VALUES ($1, $2, $3, $4, $5, 'DEVELOPER', NULL, '', TRUE, TRUE, 'APPROVED')
         ON CONFLICT (user_id) DO UPDATE SET
           login_id = EXCLUDED.login_id,
           name = EXCLUDED.name,
           email = EXCLUDED.email,
           password_hash = EXCLUDED.password_hash,
           role = 'DEVELOPER',
           is_developer = TRUE,
           is_active = TRUE,
           approval_status = 'APPROVED',
           updated_at = NOW()`,
        [userId, loginId, name, email, passwordHash]
      );
    });

    if (initializeDemoStaff) {
      await seedSampleStaffWithPassword(password, userId);
    }

    const authUser = {
      userId,
      loginId,
      name,
      email,
      role: 'DEVELOPER' as UserRole,
      restaurantId: null,
      isDeveloper: true,
    };
    const token = signToken(authUser);

    res.status(201).json({
      token,
      user: authUser,
      seededSampleStaff: initializeDemoStaff,
    });
  })
);

// POST /api/auth/register (Public registration is strictly for CUSTOMER accounts; Managers use Developer-issued IDs or Activation Keys)
router.post(
  '/register',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const platRes = await query<{ allow_customer_registration: boolean }>(
      'SELECT allow_customer_registration FROM platform_settings WHERE id = 1'
    );
    if (platRes.rows[0] && !platRes.rows[0].allow_customer_registration) {
      throw new AppError(
        'Public customer registration is currently disabled by the Platform Developer.',
        403,
        'REGISTRATION_DISABLED'
      );
    }

    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(160),
      password: z.string().min(6).max(100),
      role: z.enum(['CUSTOMER']).optional().default('CUSTOMER'),
      phone: z.string().trim().max(30).optional().default(''),
      restaurantId: z.string().trim().max(32).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message ||
          'Only Customer accounts can self-register. Property Managers must use an ID or Activation Key issued by the Developer.',
        400
      );
    }

    const name = sanitizeText(parsed.data.name);
    const phone = sanitizeText(parsed.data.phone);
    if (name.length < 2) {
      throw new AppError('Please provide a valid name.', 400);
    }

    const { email, password, restaurantId } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    const existing = await query('SELECT user_id FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    let assignedRestId: string | null = null;
    if (restaurantId) {
      const restCheck = await query<{ restaurant_id: string }>(
        'SELECT restaurant_id FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1) LIMIT 1',
        [restaurantId]
      );
      if (restCheck.rows.length === 0) {
        throw new AppError(`Property ${restaurantId} not found.`, 404);
      }
      assignedRestId = restCheck.rows[0].restaurant_id;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = generateShortId('USR_');
    const loginId = generateShortId('CUST-');

    const inserted = await query<{
      user_id: string;
      login_id: string | null;
      name: string;
      email: string;
      role: UserRole;
      restaurant_id: string | null;
      phone: string;
    }>(
      `INSERT INTO users (user_id, login_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active, approval_status)
       VALUES ($1, $2, $3, $4, $5, 'CUSTOMER', $6, $7, FALSE, TRUE, 'APPROVED')
       RETURNING user_id, login_id, name, email, role, restaurant_id, phone`,
      [userId, loginId, name, normalizedEmail, passwordHash, assignedRestId, phone]
    );

    const created = inserted.rows[0];
    const authUser = {
      userId: created.user_id,
      loginId: created.login_id,
      name: created.name,
      email: created.email,
      role: 'CUSTOMER' as UserRole,
      restaurantId: created.restaurant_id,
      isDeveloper: false,
    };
    const token = signToken(authUser);

    res.status(201).json({
      token,
      user: { ...authUser, phone: created.phone },
    });
  })
);

// POST /api/auth/chef-request (Chef submits request to join a property; Manager accepts or declines)
router.post(
  '/chef-request',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(160),
      password: z.string().min(6).max(100),
      phone: z.string().trim().max(30).optional().default(''),
      restaurantId: z.string().trim().min(2).max(32),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid Chef request details.', 400);
    }

    const name = sanitizeText(parsed.data.name);
    const phone = sanitizeText(parsed.data.phone);
    const normalizedEmail = parsed.data.email.toLowerCase();
    const { password, restaurantId } = parsed.data;

    const restCheck = await query<{ restaurant_id: string; name: string; platform_active: boolean }>(
      'SELECT restaurant_id, name, platform_active FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1) LIMIT 1',
      [restaurantId]
    );
    if (restCheck.rows.length === 0 || restCheck.rows[0].platform_active === false) {
      throw new AppError('Selected property was not found or is currently paused.', 404);
    }
    const canonicalRestId = restCheck.rows[0].restaurant_id;

    const existing = await query('SELECT user_id FROM users WHERE LOWER(email) = $1', [
      normalizedEmail,
    ]);
    if (existing.rows.length > 0) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = generateShortId('USR_CHEF_');

    await query(
      `INSERT INTO users (user_id, login_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active, approval_status)
       VALUES ($1, NULL, $2, $3, $4, 'CHEF', $5, $6, FALSE, FALSE, 'PENDING')`,
      [userId, name, normalizedEmail, passwordHash, canonicalRestId, phone]
    );

    res.status(201).json({
      success: true,
      message: `Your Chef request has been sent to the Manager of ${restCheck.rows[0].name}. Once accepted, sign in with your email and password.`,
    });
  })
);

// POST /api/auth/activate-property (Manager claims a Developer-issued Property ID + Activation Key)
router.post(
  '/activate-property',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      restaurantId: z.string().trim().min(2).max(32),
      accessCode: z.string().trim().min(4).max(32),
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(160),
      password: z.string().min(6).max(100),
      phone: z.string().trim().max(30).optional().default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid property activation data.', 400);
    }

    const name = sanitizeText(parsed.data.name);
    const phone = sanitizeText(parsed.data.phone);
    if (name.length < 2) {
      throw new AppError('Please provide a valid manager name.', 400);
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const restRes = await query<{
      restaurant_id: string;
      name: string;
      type: string;
      manager_access_code: string | null;
      platform_active: boolean;
    }>(
      `SELECT restaurant_id, name, type, manager_access_code, platform_active
       FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1) LIMIT 1`,
      [parsed.data.restaurantId]
    );

    const rest = restRes.rows[0];
    if (!rest) {
      throw new AppError(`Hotel / Restaurant ID "${parsed.data.restaurantId}" not found.`, 404, 'NOT_FOUND');
    }
    if (rest.platform_active === false) {
      throw new AppError(
        'This property ID is currently paused. Please contact the platform developer.',
        403,
        'PROPERTY_PAUSED'
      );
    }

    const storedCode = (rest.manager_access_code || '').trim().toUpperCase();
    const providedCode = parsed.data.accessCode.trim().toUpperCase();
    if (!storedCode) {
      throw new AppError(
        'This property ID has already been claimed or has no active activation code. Ask the developer to generate a new key.',
        403,
        'NO_ACTIVE_CODE'
      );
    }

    const storedHash = crypto.createHash('sha256').update(storedCode).digest();
    const providedHash = crypto.createHash('sha256').update(providedCode).digest();
    if (!crypto.timingSafeEqual(storedHash, providedHash)) {
      throw new AppError('Invalid Activation Key for this Hotel / Restaurant ID.', 403, 'INVALID_ACCESS_CODE');
    }

    const dupEmail = await query('SELECT user_id FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
    if (dupEmail.rows.length > 0) {
      throw new AppError('An account with this email already exists. Please Sign In instead.', 409, 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const userId = generateShortId('USR_MGR_');
    const loginId = generateShortId('MGR-').toUpperCase();

    const createdUser = await withTransaction(async (tx) => {
      const userRes = await tx.query<{
        user_id: string;
        login_id: string | null;
        name: string;
        email: string;
        role: string;
        restaurant_id: string | null;
        phone: string;
        is_developer: boolean;
      }>(
        `INSERT INTO users (user_id, login_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active, approval_status)
         VALUES ($1, $2, $3, $4, $5, 'MANAGER', $6, $7, FALSE, TRUE, 'APPROVED')
         RETURNING user_id, login_id, name, email, role, restaurant_id, phone, is_developer`,
        [userId, loginId, name, normalizedEmail, passwordHash, rest.restaurant_id, phone]
      );

      await tx.query(
        `UPDATE restaurants
         SET owner_id = $1, manager_access_code = '', updated_at = NOW()
         WHERE restaurant_id = $2`,
        [userId, rest.restaurant_id]
      );

      return userRes.rows[0];
    });

    const authUser = {
      userId: createdUser.user_id,
      loginId: createdUser.login_id,
      name: createdUser.name,
      email: createdUser.email,
      role: 'MANAGER' as UserRole,
      restaurantId: createdUser.restaurant_id,
      isDeveloper: false,
    };
    const token = signToken(authUser);

    res.status(201).json({
      token,
      user: { ...authUser, phone: createdUser.phone },
      restaurant: {
        restaurantId: rest.restaurant_id,
        name: rest.name,
        type: rest.type,
      },
    });
  })
);

// POST /api/auth/login (Supports Email OR Login ID such as MGR-HOTEL01 / DEV-MASTER)
router.post(
  '/login',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const rawIdentifier = String(req.body?.identifier || req.body?.email || '').trim();
    const schema = z.object({
      identifier: z.string().trim().min(2).max(160),
      password: z.string().min(1),
      role: z.enum(['DEVELOPER', 'MANAGER', 'CHEF', 'CUSTOMER', 'ADMIN']).optional(),
    });

    const parsed = schema.safeParse({
      identifier: rawIdentifier,
      password: req.body?.password,
      role: req.body?.role,
    });
    if (!parsed.success) {
      throw new AppError('Please provide your Login ID / Email and password.', 400);
    }

    const { identifier, password } = parsed.data;
    const requestedRole = parsed.data.role === 'ADMIN' ? 'MANAGER' : parsed.data.role;
    const normalizedEmail = identifier.toLowerCase();
    const normalizedLoginId = identifier.toUpperCase();

    const result = await query<{
      user_id: string;
      login_id: string | null;
      name: string;
      email: string;
      password_hash: string;
      role: string;
      restaurant_id: string | null;
      phone: string;
      is_developer: boolean;
      is_active: boolean;
      approval_status: string;
    }>(
      `SELECT user_id, login_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active, approval_status
       FROM users
       WHERE LOWER(email) = $1 OR UPPER(login_id) = $2
       LIMIT 1`,
      [normalizedEmail, normalizedLoginId]
    );

    const user = result.rows[0];
    if (!user) {
      throw new AppError('Invalid credentials. Please check and try again.', 401, 'INVALID_CREDENTIALS');
    }

    const userRole = normalizeRole(user.role, user.is_developer);

    if (user.approval_status === 'PENDING') {
      throw new AppError(
        'Your Chef access request is awaiting approval by your Property Manager.',
        403,
        'PENDING_APPROVAL'
      );
    }
    if (user.approval_status === 'REJECTED') {
      throw new AppError(
        'Your Chef access request was declined by the Property Manager.',
        403,
        'REQUEST_REJECTED'
      );
    }
    if (!user.is_active) {
      throw new AppError(
        'This account is disabled. Contact your Property Manager or administrator.',
        403,
        'ACCOUNT_DISABLED'
      );
    }
    if (requestedRole && userRole !== requestedRole) {
      throw new AppError(
        `This account is registered as ${userRole}, not ${requestedRole}. Please use the ${userRole} portal.`,
        403,
        'ROLE_MISMATCH'
      );
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      throw new AppError('Invalid Login ID / email or password.', 401, 'INVALID_CREDENTIALS');
    }

    if (userRole === 'MANAGER' && user.restaurant_id) {
      const propRes = await query<{ platform_active: boolean; name: string }>(
        'SELECT platform_active, name FROM restaurants WHERE restaurant_id = $1',
        [user.restaurant_id]
      );
      if (propRes.rows[0] && propRes.rows[0].platform_active === false) {
        throw new AppError(
          `Your property "${propRes.rows[0].name}" is currently paused by the Platform Developer.`,
          403,
          'PROPERTY_PAUSED'
        );
      }
    }

    const authUser = {
      userId: user.user_id,
      loginId: user.login_id,
      name: user.name,
      email: user.email,
      role: userRole,
      restaurantId: user.restaurant_id,
      isDeveloper: userRole === 'DEVELOPER',
    };

    const token = signToken(authUser);
    res.json({
      token,
      user: { ...authUser, phone: user.phone },
    });
  })
);

// POST /api/auth/logout
router.post('/logout', (_req, res) => {
  res.json({ success: true, message: 'Logged out successfully.' });
});

// GET /api/auth/me
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    let property = null;
    if (req.user?.restaurantId) {
      const propRes = await query(
        'SELECT restaurant_id, name, type, is_open, platform_active FROM restaurants WHERE restaurant_id = $1',
        [req.user.restaurantId]
      );
      if (propRes.rows[0]) {
        const p = propRes.rows[0];
        property = {
          restaurantId: p.restaurant_id,
          name: p.name,
          type: p.type,
          isOpen: p.is_open,
          platformActive: p.platform_active ?? true,
        };
      }
    }
    res.json({ user: req.user, property });
  })
);

// GET /api/auth/users
// - DEVELOPER sees all users (filterable by restaurantId / role)
// - MANAGER sees strictly CHEF & CUSTOMER accounts belonging to their own assigned property
router.get(
  '/users',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const requestedRestId = req.query.restaurantId as string | undefined;
    const roleFilter = req.query.role as string | undefined;

    if (req.user!.role === 'DEVELOPER') {
      let sql = `
        SELECT u.user_id, u.login_id, u.name, u.email, u.role, u.restaurant_id, u.phone, u.is_active, u.approval_status, u.created_at,
               r.name AS restaurant_name, r.type AS restaurant_type
        FROM users u
        LEFT JOIN restaurants r ON r.restaurant_id = u.restaurant_id
        WHERE 1=1
      `;
      const params: any[] = [];
      if (requestedRestId) {
        params.push(requestedRestId);
        sql += ` AND UPPER(u.restaurant_id) = UPPER($${params.length})`;
      }
      if (roleFilter && ['DEVELOPER', 'MANAGER', 'CHEF', 'CUSTOMER'].includes(roleFilter)) {
        params.push(roleFilter);
        sql += ` AND u.role = $${params.length}`;
      }
      sql += ' ORDER BY u.created_at DESC';
      const result = await query(sql, params);
      return res.json({
        users: result.rows.map((r) => ({
          userId: r.user_id,
          loginId: r.login_id,
          name: r.name,
          email: r.email,
          role: normalizeRole(r.role),
          restaurantId: r.restaurant_id,
          restaurantName: r.restaurant_name,
          restaurantType: r.restaurant_type,
          phone: r.phone,
          isActive: r.is_active,
          approvalStatus: r.approval_status || 'APPROVED',
          createdAt: r.created_at,
        })),
      });
    }

    const ownedIds = await getOwnedRestaurantIds(req.user!);
    if (ownedIds.length === 0) {
      return res.json({ users: [] });
    }
    let scopedIds = ownedIds;
    if (requestedRestId) {
      await assertRestaurantPermission(req.user!, requestedRestId);
      scopedIds = [requestedRestId.toUpperCase()];
    }

    let sql = `
      SELECT u.user_id, u.name, u.email, u.role, u.restaurant_id, u.phone, u.is_active, u.approval_status, u.created_at
      FROM users u
      WHERE u.role IN ('CHEF', 'CUSTOMER')
        AND (
          UPPER(u.restaurant_id) = ANY($1)
          OR (
            u.role = 'CUSTOMER'
            AND EXISTS (
              SELECT 1 FROM orders o WHERE o.customer_id = u.user_id AND UPPER(o.restaurant_id) = ANY($1)
            )
          )
        )
    `;
    const params: any[] = [scopedIds.map((id) => id.toUpperCase())];
    if (roleFilter && ['CHEF', 'CUSTOMER'].includes(roleFilter)) {
      params.push(roleFilter);
      sql += ` AND u.role = $${params.length}`;
    }
    sql += ` ORDER BY CASE WHEN u.approval_status = 'PENDING' THEN 0 ELSE 1 END, u.created_at DESC`;

    const result = await query(sql, params);
    res.json({
      users: result.rows.map((r) => ({
        userId: r.user_id,
        name: r.name,
        email: r.email,
        role: normalizeRole(r.role),
        restaurantId: r.restaurant_id,
        phone: r.phone,
        isActive: r.is_active,
        approvalStatus: r.approval_status || 'APPROVED',
        createdAt: r.created_at,
      })),
    });
  })
);

// POST /api/auth/chefs (Manager creates Chef account with Email & Password for their own property)
router.post(
  '/chefs',
  authenticate,
  requireRoles('MANAGER'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(160),
      password: z.string().min(6).max(100),
      restaurantId: z.string().trim().min(2).max(32),
      phone: z.string().trim().max(30).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid chef details.', 400);
    }

    const name = sanitizeText(parsed.data.name);
    const phone = sanitizeText(parsed.data.phone);
    const { email, password, restaurantId } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    await assertRestaurantPermission(req.user!, restaurantId);

    const restRow = await query<{ restaurant_id: string }>(
      'SELECT restaurant_id FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1) LIMIT 1',
      [restaurantId]
    );
    const canonicalRestId = restRow.rows[0]?.restaurant_id || restaurantId;

    const dup = await query('SELECT user_id FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
    if (dup.rows.length > 0) {
      throw new AppError('This email is already registered.', 409);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = generateShortId('USR_CHEF_');
    const inserted = await query(
      `INSERT INTO users (user_id, login_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active, approval_status, created_by)
       VALUES ($1, NULL, $2, $3, $4, 'CHEF', $5, $6, FALSE, TRUE, 'APPROVED', $7)
       RETURNING user_id, name, email, role, restaurant_id, phone, is_active, approval_status, created_at`,
      [userId, name, normalizedEmail, passwordHash, canonicalRestId, phone, req.user!.userId]
    );

    const r = inserted.rows[0];
    res.status(201).json({
      user: {
        userId: r.user_id,
        name: r.name,
        email: r.email,
        role: r.role,
        restaurantId: r.restaurant_id,
        phone: r.phone,
        isActive: r.is_active,
        approvalStatus: r.approval_status,
        createdAt: r.created_at,
      },
    });
  })
);

// PATCH /api/auth/chefs/:userId/decision (Manager accepts or declines a pending Chef request)
router.patch(
  '/chefs/:userId/decision',
  authenticate,
  requireRoles('MANAGER'),
  asyncHandler(async (req, res) => {
    const userId = paramStr(req.params.userId);
    const parsed = z.object({ decision: z.enum(['APPROVE', 'REJECT']) }).safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('Decision must be APPROVE or REJECT.', 400);
    }

    const target = await assertCanManageTargetUser(req.user, userId);
    if (target.role !== 'CHEF') {
      throw new AppError('Approval applies to Chef accounts only.', 400);
    }

    const isApprove = parsed.data.decision === 'APPROVE';
    const updated = await query(
      `UPDATE users
       SET approval_status = $1, is_active = $2, updated_at = NOW()
       WHERE user_id = $3
       RETURNING user_id, name, email, role, restaurant_id, phone, is_active, approval_status`,
      [isApprove ? 'APPROVED' : 'REJECTED', isApprove, userId]
    );

    const r = updated.rows[0];
    res.json({
      user: {
        userId: r.user_id,
        name: r.name,
        email: r.email,
        role: r.role,
        restaurantId: r.restaurant_id,
        phone: r.phone,
        isActive: r.is_active,
        approvalStatus: r.approval_status,
      },
    });
  })
);

// PATCH /api/auth/chefs/:userId/password (Manager updates Chef password to share)
router.patch(
  '/chefs/:userId/password',
  authenticate,
  requireRoles('MANAGER'),
  asyncHandler(async (req, res) => {
    const userId = paramStr(req.params.userId);
    const parsed = z.object({ newPassword: z.string().min(6).max(100) }).safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('Password must be at least 6 characters.', 400);
    }

    const target = await assertCanManageTargetUser(req.user, userId);
    if (target.role !== 'CHEF') {
      throw new AppError('Password reset here is for Chef accounts only.', 400);
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE user_id = $2', [
      passwordHash,
      userId,
    ]);

    res.json({ success: true });
  })
);

async function assertCanManageTargetUser(actor: Express.Request['user'], targetUserId: string) {
  const targetRes = await query<{
    user_id: string;
    role: string;
    restaurant_id: string | null;
    is_developer: boolean;
  }>('SELECT user_id, role, restaurant_id, is_developer FROM users WHERE user_id = $1', [targetUserId]);
  const target = targetRes.rows[0];
  if (!target) {
    throw new AppError('User not found.', 404);
  }
  const targetRole = normalizeRole(target.role, target.is_developer);
  if (actor!.role === 'DEVELOPER') {
    return { ...target, role: targetRole };
  }
  if (targetRole === 'DEVELOPER' || targetRole === 'MANAGER') {
    throw new AppError('Managers cannot modify Developer or Manager accounts.', 403, 'FORBIDDEN');
  }
  const ownedIds = await getOwnedRestaurantIds(actor!);
  const belongsToOwnedRest =
    target.restaurant_id && ownedIds.some((id) => id.toUpperCase() === target.restaurant_id!.toUpperCase());
  if (!belongsToOwnedRest && targetRole === 'CUSTOMER') {
    const orderCheck = await query(
      'SELECT 1 FROM orders WHERE customer_id = $1 AND restaurant_id = ANY($2) LIMIT 1',
      [targetUserId, ownedIds]
    );
    if (orderCheck.rows.length > 0) {
      return { ...target, role: targetRole };
    }
  }
  if (!belongsToOwnedRest) {
    throw new AppError('You do not have permission to manage this user.', 403, 'FORBIDDEN');
  }
  return { ...target, role: targetRole };
}

// PATCH /api/auth/users/:userId/status
router.patch(
  '/users/:userId/status',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const userId = paramStr(req.params.userId);
    const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('isActive boolean is required.', 400);
    }

    const { isActive } = parsed.data;
    if (userId === req.user?.userId && !isActive) {
      throw new AppError('Cannot deactivate your own account.', 400);
    }

    await assertCanManageTargetUser(req.user, userId);

    const result = await query(
      `UPDATE users SET is_active = $1, updated_at = NOW() WHERE user_id = $2
       RETURNING user_id, login_id, name, email, role, restaurant_id, is_active`,
      [isActive, userId]
    );
    const r = result.rows[0];
    res.json({
      user: {
        userId: r.user_id,
        loginId: r.login_id,
        name: r.name,
        email: r.email,
        role: normalizeRole(r.role),
        restaurantId: r.restaurant_id,
        isActive: r.is_active,
      },
    });
  })
);

// PATCH /api/auth/users/:userId/role
router.patch(
  '/users/:userId/role',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const userId = paramStr(req.params.userId);
    const allowedRoles =
      req.user!.role === 'DEVELOPER'
        ? (['MANAGER', 'CHEF', 'CUSTOMER'] as const)
        : (['CHEF', 'CUSTOMER'] as const);

    const parsed = z
      .object({
        role: z.enum(allowedRoles as unknown as [string, ...string[]]),
        restaurantId: z.string().trim().min(2).max(32).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid role payload.', 400);
    }

    if (userId === req.user?.userId) {
      throw new AppError('Cannot change your own role.', 400);
    }

    const target = await assertCanManageTargetUser(req.user, userId);
    const nextRestId = parsed.data.restaurantId || target.restaurant_id;

    if (parsed.data.role === 'CHEF' || parsed.data.role === 'MANAGER') {
      if (!nextRestId) {
        throw new AppError('restaurantId is required when assigning MANAGER or CHEF role.', 400);
      }
      await assertRestaurantPermission(req.user!, nextRestId);
    }

    const result = await query(
      `UPDATE users SET role = $1, restaurant_id = $2, updated_at = NOW() WHERE user_id = $3
       RETURNING user_id, login_id, name, email, role, restaurant_id, is_active`,
      [parsed.data.role, nextRestId, userId]
    );
    const r = result.rows[0];
    res.json({
      user: {
        userId: r.user_id,
        loginId: r.login_id,
        name: r.name,
        email: r.email,
        role: normalizeRole(r.role),
        restaurantId: r.restaurant_id,
        isActive: r.is_active,
      },
    });
  })
);

// DELETE /api/auth/users/:userId
router.delete(
  '/users/:userId',
  authenticate,
  requireRoles('DEVELOPER', 'MANAGER'),
  asyncHandler(async (req, res) => {
    const userId = paramStr(req.params.userId);
    if (userId === req.user?.userId) {
      throw new AppError('Cannot delete your own account.', 400);
    }

    const target = await assertCanManageTargetUser(req.user, userId);
    if (target.role === 'DEVELOPER') {
      throw new AppError('Cannot delete a Developer account.', 403, 'FORBIDDEN');
    }

    const deleted = await query(
      `DELETE FROM users WHERE user_id = $1
       RETURNING user_id, login_id, name, email, role, restaurant_id`,
      [userId]
    );
    if (deleted.rows.length === 0) {
      throw new AppError('User not found.', 404);
    }

    const r = deleted.rows[0];
    res.json({
      success: true,
      user: {
        userId: r.user_id,
        loginId: r.login_id,
        name: r.name,
        email: r.email,
        role: normalizeRole(r.role),
        restaurantId: r.restaurant_id,
      },
    });
  })
);

// POST /api/auth/change-password (Authenticated user reviews and updates their own password)
router.post(
  '/change-password',
  authenticate,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      currentPassword: z.string().min(1, 'Current password is required.'),
      newPassword: z.string().min(6, 'New password must be at least 6 characters.').max(100),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid password payload.', 400);
    }
    const { currentPassword, newPassword } = parsed.data;
    const userRes = await query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE user_id = $1',
      [req.user!.userId]
    );
    const userRow = userRes.rows[0];
    if (!userRow) {
      throw new AppError('User not found.', 404);
    }
    const match = await bcrypt.compare(currentPassword, userRow.password_hash);
    if (!match) {
      throw new AppError('Current password is incorrect.', 401, 'INVALID_CREDENTIALS');
    }
    const newHash = await bcrypt.hash(newPassword, 10);
    await query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE user_id = $2', [
      newHash,
      req.user!.userId,
    ]);
    res.json({ success: true, message: 'Password updated successfully.' });
  })
);

export default router;
