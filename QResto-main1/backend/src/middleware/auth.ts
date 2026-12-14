import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { query } from "../db/index.js";
import { AppError } from "../utils/helpers.js";

export type UserRole = "DEVELOPER" | "MANAGER" | "CHEF" | "CUSTOMER";

export interface AuthUser {
  userId: string;
  loginId?: string | null;
  name: string;
  email: string;
  role: UserRole;
  restaurantId: string | null;
  isDeveloper?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function normalizeRole(rawRole: string, isDeveloper?: boolean): UserRole {
  if (rawRole === "ADMIN") {
    return isDeveloper ? "DEVELOPER" : "MANAGER";
  }
  if (rawRole === "DEVELOPER" || rawRole === "MANAGER" || rawRole === "CHEF" || rawRole === "CUSTOMER") {
    return rawRole;
  }
  return "CUSTOMER";
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    {
      userId: user.userId,
      loginId: user.loginId || null,
      email: user.email,
      role: user.role,
      restaurantId: user.restaurantId,
      isDeveloper: user.role === "DEVELOPER",
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"] }
  );
}

export async function verifyTokenAndLoadUser(token: string): Promise<AuthUser | null> {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as { userId: string };
    const result = await query<{
      user_id: string;
      login_id: string | null;
      name: string;
      email: string;
      role: string;
      restaurant_id: string | null;
      is_developer: boolean;
      is_active: boolean;
      approval_status: string;
    }>(
      "SELECT user_id, login_id, name, email, role, restaurant_id, is_developer, is_active, approval_status FROM users WHERE user_id = $1",
      [decoded.userId]
    );
    const row = result.rows[0];
    if (!row || !row.is_active || row.approval_status !== "APPROVED") return null;
    const role = normalizeRole(row.role, row.is_developer);
    return {
      userId: row.user_id,
      loginId: row.login_id,
      name: row.name,
      email: row.email,
      role,
      restaurantId: row.restaurant_id,
      isDeveloper: role === "DEVELOPER",
    };
  } catch {
    return null;
  }
}

function extractToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith("Bearer ")) {
    return auth.slice(7).trim();
  }
  return null;
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    return next(new AppError("Authentication required. Please log in.", 401, "UNAUTHORIZED"));
  }
  const user = await verifyTokenAndLoadUser(token);
  if (!user) {
    return next(new AppError("Invalid or expired authentication token.", 401, "UNAUTHORIZED"));
  }
  req.user = user;
  next();
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (token) {
    const user = await verifyTokenAndLoadUser(token);
    if (user) {
      req.user = user;
    }
  }
  next();
}

export function requireRoles(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError("Authentication required.", 401, "UNAUTHORIZED"));
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(`Access denied. Required role: ${roles.join(" or ")}.`, 403, "FORBIDDEN")
      );
    }
    next();
  };
}

export function requireDeveloper(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) {
    return next(new AppError("Authentication required.", 401, "UNAUTHORIZED"));
  }
  if (req.user.role !== "DEVELOPER") {
    return next(new AppError("Platform Developer access required for this action.", 403, "FORBIDDEN"));
  }
  next();
}

export async function getOwnedRestaurantIds(user: AuthUser): Promise<string[]> {
  if (user.role === "DEVELOPER") {
    const allRes = await query<{ restaurant_id: string }>(
      "SELECT restaurant_id FROM restaurants ORDER BY created_at ASC"
    );
    return allRes.rows.map((r) => r.restaurant_id);
  }
  if (user.role === "CHEF") {
    return user.restaurantId ? [user.restaurantId] : [];
  }
  if (user.role === "MANAGER") {
    const res = await query<{ restaurant_id: string }>(
      "SELECT restaurant_id FROM restaurants WHERE owner_id = $1 OR restaurant_id = $2 ORDER BY created_at ASC",
      [user.userId, user.restaurantId || ""]
    );
    return res.rows.map((r) => r.restaurant_id);
  }
  return [];
}

export async function assertRestaurantPermission(
  user: AuthUser,
  restaurantId: string
): Promise<void> {
  const canonicalRes = await query<{
    restaurant_id: string;
    owner_id: string | null;
    platform_active: boolean;
  }>(
    "SELECT restaurant_id, owner_id, platform_active FROM restaurants WHERE UPPER(restaurant_id) = UPPER($1) LIMIT 1",
    [restaurantId]
  );
  const rest = canonicalRes.rows[0];
  if (!rest) {
    throw new AppError(`Property ${restaurantId} not found.`, 404, "NOT_FOUND");
  }
  if (user.role === "DEVELOPER") {
    return;
  }
  if (rest.platform_active === false) {
    throw new AppError(
      "This hotel/restaurant property is currently paused by the Platform Developer.",
      403,
      "PROPERTY_PAUSED"
    );
  }
  if (user.role === "CHEF") {
    if ((user.restaurantId || "").toUpperCase() !== rest.restaurant_id.toUpperCase()) {
      throw new AppError("Chef cannot access another property.", 403, "FORBIDDEN");
    }
    return;
  }
  if (user.role === "MANAGER") {
    if (
      rest.owner_id !== user.userId &&
      (user.restaurantId || "").toUpperCase() !== rest.restaurant_id.toUpperCase()
    ) {
      throw new AppError("Managers can only control their own assigned property.", 403, "FORBIDDEN");
    }
    return;
  }
  throw new AppError("Insufficient permissions.", 403, "FORBIDDEN");
}
