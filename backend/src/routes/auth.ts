import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/index.js';
import {
  assertRestaurantPermission,
  authenticate,
  getOwnedRestaurantIds,
  optionalAuth,
  requireRoles,
  signToken,
  type UserRole,
} from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { AppError, asyncHandler, generateShortId, paramStr, sanitizeText } from '../utils/helpers.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(100),
  role: z.enum(['ADMIN', 'CHEF', 'CUSTOMER']).optional().default('CUSTOMER'),
  phone: z.string().trim().max(30).optional().default(''),
  restaurantId: z.string().trim().max(32).optional(),
  restaurantName: z.string().trim().min(2).max(150).optional(),
  restaurantType: z.enum(['RESTAURANT', 'HOTEL', 'HOSTEL', 'CAFETERIA']).optional().default('RESTAURANT'),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  role: z.enum(['ADMIN', 'CHEF', 'CUSTOMER']).optional(),
});

// POST /api/auth/register
router.post(
  '/register',
  authRateLimiter,
  optionalAuth,
  asyncHandler(async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid registration data.', 400);
    }

    const raw = parsed.data;
    const name = sanitizeText(raw.name);
    const phone = sanitizeText(raw.phone);
    const restaurantName = raw.restaurantName ? sanitizeText(raw.restaurantName) : undefined;
    const { email, password, role, restaurantId, restaurantType } = raw;

    if (name.length < 2) {
      throw new AppError('Please provide a valid name.', 400);
    }

    if (role === 'CHEF') {
      if (!req.user || req.user.role !== 'ADMIN') {
        throw new AppError(
          'Only a restaurant Admin can create Chef accounts.',
          403,
          'FORBIDDEN'
        );
      }
      if (!restaurantId) {
        throw new AppError('restaurantId is required when creating a Chef account.', 400);
      }
      await assertRestaurantPermission(req.user, restaurantId);
    }

    // Prevent privilege escalation: public registration cannot attach an ADMIN account to an existing restaurant
    if (role === 'ADMIN' && restaurantId) {
      if (!req.user || req.user.role !== 'ADMIN') {
        throw new AppError(
          'Cannot register as Admin for an existing restaurant. Provide a new restaurantName instead.',
          403,
          'FORBIDDEN'
        );
      }
      await assertRestaurantPermission(req.user, restaurantId);
    }

    const normalizedEmail = email.toLowerCase();
    const existing = await query('SELECT user_id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = generateShortId('USR_');

    const created = await withTransaction(async (tx) => {
      let assignedRestaurantId: string | null = restaurantId || null;

      if (role === 'ADMIN' && restaurantName && !assignedRestaurantId) {
        const newRestId = generateShortId('REST');
        await tx.query(
          `INSERT INTO restaurants (restaurant_id, name, type, owner_id)
           VALUES ($1, $2, $3, $4)`,
          [newRestId, restaurantName, restaurantType, userId]
        );
        await tx.query(
          `INSERT INTO restaurant_settings (restaurant_id) VALUES ($1)`,
          [newRestId]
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
            [generateShortId('CAT'), newRestId, catName, slug, order, icon]
          );
        }
        assignedRestaurantId = newRestId;
      } else if (assignedRestaurantId) {
        const restCheck = await tx.query(
          'SELECT restaurant_id FROM restaurants WHERE restaurant_id = $1',
          [assignedRestaurantId]
        );
        if (restCheck.rows.length === 0) {
          throw new AppError(`Restaurant ${assignedRestaurantId} not found.`, 404);
        }
      }

      const userRes = await tx.query<{
        user_id: string;
        name: string;
        email: string;
        role: UserRole;
        restaurant_id: string | null;
        phone: string;
        is_developer: boolean;
      }>(
        `INSERT INTO users (user_id, name, email, password_hash, role, restaurant_id, phone, is_developer)
         VALUES ($1, $2, $3, $4, $5, $6, $7, false)
         RETURNING user_id, name, email, role, restaurant_id, phone, is_developer`,
        [userId, name, normalizedEmail, passwordHash, role, assignedRestaurantId, phone]
      );
      return userRes.rows[0];
    });

    const authUser = {
      userId: created.user_id,
      name: created.name,
      email: created.email,
      role: created.role,
      restaurantId: created.restaurant_id,
      isDeveloper: Boolean(created.is_developer),
    };

    const token = signToken(authUser);
    res.status(201).json({
      token,
      user: { ...authUser, phone: created.phone },
    });
  })
);

// POST /api/auth/login
router.post(
  '/login',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('Valid email and password are required.', 400);
    }

    const { email, password, role } = parsed.data;
    const result = await query<{
      user_id: string;
      name: string;
      email: string;
      password_hash: string;
      role: UserRole;
      restaurant_id: string | null;
      phone: string;
      is_developer: boolean;
      is_active: boolean;
    }>(
      `SELECT user_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active
       FROM users WHERE email = $1`,
      [email.toLowerCase()]
    );

    const user = result.rows[0];
    if (!user) {
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }
    if (!user.is_active) {
      throw new AppError('This account has been deactivated.', 403, 'ACCOUNT_INACTIVE');
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    if (role && user.role !== role) {
      throw new AppError(
        `Please sign in using the ${user.role} portal (account role is ${user.role}).`,
        403,
        'ROLE_MISMATCH'
      );
    }

    const authUser = {
      userId: user.user_id,
      name: user.name,
      email: user.email,
      role: user.role,
      restaurantId: user.restaurant_id,
      isDeveloper: Boolean(user.is_developer),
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


// POST /api/auth/activate-property (Hotel/Restaurant Manager claims a Developer-issued Property ID + Activation Code)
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

    const dupEmail = await query('SELECT user_id FROM users WHERE email = $1', [normalizedEmail]);
    if (dupEmail.rows.length > 0) {
      throw new AppError('An account with this email already exists. Please Sign In instead.', 409, 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const userId = generateShortId('USR_MGR_');

    const createdUser = await withTransaction(async (tx) => {
      const userRes = await tx.query<{
        user_id: string;
        name: string;
        email: string;
        role: UserRole;
        restaurant_id: string | null;
        phone: string;
        is_developer: boolean;
      }>(
        `INSERT INTO users (user_id, name, email, password_hash, role, restaurant_id, phone, is_developer)
         VALUES ($1, $2, $3, $4, 'ADMIN', $5, $6, false)
         RETURNING user_id, name, email, role, restaurant_id, phone, is_developer`,
        [userId, name, normalizedEmail, passwordHash, rest.restaurant_id, phone]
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
      name: createdUser.name,
      email: createdUser.email,
      role: createdUser.role,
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

// GET /api/auth/me
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  })
);

// GET /api/auth/users (Admin only, strictly restaurant-isolated)
router.get(
  '/users',
  authenticate,
  requireRoles('ADMIN'),
  asyncHandler(async (req, res) => {
    const requestedRestId = req.query.restaurantId as string | undefined;
    const roleFilter = req.query.role as string | undefined;

    let scopedIds: string[];
    if (requestedRestId) {
      await assertRestaurantPermission(req.user!, requestedRestId);
      scopedIds = [requestedRestId];
    } else {
      scopedIds = await getOwnedRestaurantIds(req.user!);
    }

    if (scopedIds.length === 0) {
      return res.json({ users: [] });
    }

    let sql = `
      SELECT DISTINCT u.user_id, u.name, u.email, u.role, u.restaurant_id, u.phone, u.is_active, u.created_at
      FROM users u
      WHERE (
        u.restaurant_id = ANY($1)
        OR u.user_id = $2
        OR (
          u.role = 'CUSTOMER'
          AND EXISTS (
            SELECT 1 FROM orders o WHERE o.customer_id = u.user_id AND o.restaurant_id = ANY($1)
          )
        )
      )
    `;
    const params: any[] = [scopedIds, req.user!.userId];

    if (roleFilter && ['ADMIN', 'CHEF', 'CUSTOMER'].includes(roleFilter)) {
      params.push(roleFilter);
      sql += ` AND u.role = $${params.length}`;
    }
    sql += ' ORDER BY u.created_at DESC';

    const result = await query(sql, params);
    res.json({
      users: result.rows.map((r) => ({
        userId: r.user_id,
        name: r.name,
        email: r.email,
        role: r.role,
        restaurantId: r.restaurant_id,
        phone: r.phone,
        isActive: r.is_active,
        createdAt: r.created_at,
      })),
    });
  })
);

// POST /api/auth/chefs (Admin creates chef account for an owned restaurant)
router.post(
  '/chefs',
  authenticate,
  requireRoles('ADMIN'),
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

    const dup = await query('SELECT user_id FROM users WHERE email = $1', [normalizedEmail]);
    if (dup.rows.length > 0) {
      throw new AppError('Email already registered.', 409);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = generateShortId('USR_CHEF_');
    const inserted = await query(
      `INSERT INTO users (user_id, name, email, password_hash, role, restaurant_id, phone)
       VALUES ($1, $2, $3, $4, 'CHEF', $5, $6)
       RETURNING user_id, name, email, role, restaurant_id, phone, is_active, created_at`,
      [userId, name, normalizedEmail, passwordHash, restaurantId, phone]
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
        createdAt: r.created_at,
      },
    });
  })
);

async function assertCanManageTargetUser(adminUser: Express.Request['user'], targetUserId: string) {
  const targetRes = await query<{
    user_id: string;
    role: UserRole;
    restaurant_id: string | null;
    is_developer: boolean;
  }>('SELECT user_id, role, restaurant_id, is_developer FROM users WHERE user_id = $1', [targetUserId]);

  const target = targetRes.rows[0];
  if (!target) {
    throw new AppError('User not found.', 404);
  }
  if (target.user_id === adminUser!.userId) {
    return target;
  }
  if (target.role === 'ADMIN' || target.is_developer) {
    throw new AppError('Cannot modify another Manager or Developer account.', 403, 'FORBIDDEN');
  }
  const ownedIds = await getOwnedRestaurantIds(adminUser!);
  const belongsToOwnedRest = target.restaurant_id && ownedIds.includes(target.restaurant_id);

  if (!belongsToOwnedRest && target.role === 'CUSTOMER') {
    const orderCheck = await query(
      'SELECT 1 FROM orders WHERE customer_id = $1 AND restaurant_id = ANY($2) LIMIT 1',
      [targetUserId, ownedIds]
    );
    if (orderCheck.rows.length > 0) {
      return target;
    }
  }

  if (!belongsToOwnedRest) {
    throw new AppError('You do not have permission to manage this user.', 403, 'FORBIDDEN');
  }
  return target;
}

// PATCH /api/auth/users/:userId/status
router.patch(
  '/users/:userId/status',
  authenticate,
  requireRoles('ADMIN'),
  asyncHandler(async (req, res) => {
    const userId = paramStr(req.params.userId);
    const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('isActive boolean is required.', 400);
    }
    const { isActive } = parsed.data;
    if (userId === req.user?.userId && !isActive) {
      throw new AppError('Cannot deactivate your own admin account.', 400);
    }

    await assertCanManageTargetUser(req.user, userId);

    const result = await query(
      `UPDATE users SET is_active = $1, updated_at = NOW() WHERE user_id = $2
       RETURNING user_id, name, email, role, restaurant_id, is_active`,
      [isActive, userId]
    );
    const r = result.rows[0];
    res.json({
      user: {
        userId: r.user_id,
        name: r.name,
        email: r.email,
        role: r.role,
        restaurantId: r.restaurant_id,
        isActive: r.is_active,
      },
    });
  })
);

// PATCH /api/auth/users/:userId/role (Admin User Role Management)
router.patch(
  '/users/:userId/role',
  authenticate,
  requireRoles('ADMIN'),
  asyncHandler(async (req, res) => {
    const userId = paramStr(req.params.userId);
    const parsed = z
      .object({
        role: z.enum(['CHEF', 'CUSTOMER']),
        restaurantId: z.string().trim().min(2).max(32).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid role payload.', 400);
    }

    if (userId === req.user?.userId) {
      throw new AppError('Cannot change your own Admin role.', 400);
    }

    const target = await assertCanManageTargetUser(req.user, userId);
    const nextRestId = parsed.data.restaurantId || target.restaurant_id;
    if (parsed.data.role === 'CHEF') {
      if (!nextRestId) {
        throw new AppError('restaurantId is required when assigning CHEF role.', 400);
      }
      await assertRestaurantPermission(req.user!, nextRestId);
    }

    const result = await query(
      `UPDATE users SET role = $1, restaurant_id = $2, updated_at = NOW() WHERE user_id = $3
       RETURNING user_id, name, email, role, restaurant_id, is_active`,
      [parsed.data.role, nextRestId, userId]
    );
    const r = result.rows[0];
    res.json({
      user: {
        userId: r.user_id,
        name: r.name,
        email: r.email,
        role: r.role,
        restaurantId: r.restaurant_id,
        isActive: r.is_active,
      },
    });
  })
);

// DELETE /api/auth/users/:userId (Admin removes a Chef or Customer account)
router.delete(
  '/users/:userId',
  authenticate,
  requireRoles('ADMIN'),
  asyncHandler(async (req, res) => {
    const userId = paramStr(req.params.userId);
    if (userId === req.user?.userId) {
      throw new AppError('Cannot delete your own Admin account.', 400);
    }

    const target = await assertCanManageTargetUser(req.user, userId);
    if (target.role === 'ADMIN') {
      throw new AppError('Cannot remove an Admin account.', 403, 'FORBIDDEN');
    }

    const deleted = await query(
      `DELETE FROM users WHERE user_id = $1
       RETURNING user_id, name, email, role, restaurant_id`,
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
        name: r.name,
        email: r.email,
        role: r.role,
        restaurantId: r.restaurant_id,
      },
    });
  })
);

export default router;
