import crypto from 'crypto';
import os from 'os';
import type { NextFunction, Request, Response } from 'express';

export class AppError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = 'BAD_REQUEST') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function toNumber(val: unknown, fallback = 0): number {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function paramStr(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0] ?? '';
  return val ?? '';
}

export function generateShortId(prefix: string): string {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  const timePart = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}${timePart}${rand}`;
}

/**
 * Strips HTML tags and non-printable control chars to prevent stored XSS / injection.
 */
export function sanitizeText(value: string): string {
  const withoutTags = value.replace(/<[^>]*>/g, '');
  let cleaned = '';
  for (let i = 0; i < withoutTags.length; i++) {
    const code = withoutTags.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      cleaned += withoutTags[i];
    } else if (code === 9 || code === 10 || code === 13) {
      cleaned += withoutTags[i];
    }
  }
  return cleaned.trim();
}

/**
 * Validates that an image/media URL is either empty, a local /uploads/ path, or http/https URL.
 */
export function isValidSafeMediaUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/uploads/')) {
    return !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValid24HourTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}


export function getLanIpv4Addresses(): string[] {
  const interfaces = os.networkInterfaces();
  const candidates: string[] = [];
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        candidates.push(info.address);
      }
    }
  }
  // Prefer private Wi-Fi/LAN subnets (192.168.*, 10.*, 172.16-31.*) over link-local/virtual interfaces
  return candidates.sort((a, b) => {
    const score = (ip: string) =>
      ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3;
    return score(a) - score(b);
  });
}

export function isLoopbackUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    return (
      u.hostname === 'localhost' ||
      u.hostname === '127.0.0.1' ||
      u.hostname === '0.0.0.0' ||
      u.hostname === '::1'
    );
  } catch {
    return false;
  }
}

export function isPrivateNetworkIp(hostname: string): boolean {
  if (hostname === '127.0.0.1' || hostname.startsWith('127.')) return true;
  if (hostname.startsWith('10.') || hostname.startsWith('192.168.') || hostname.startsWith('169.254.')) {
    return true;
  }
  const m = /^172\.(\d+)\./.exec(hostname);
  if (m) {
    const second = Number(m[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

export function isPublicInternetUrl(urlStr?: string): boolean {
  if (!urlStr) return false;
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (isLoopbackUrl(urlStr)) return false;
    if (isPrivateNetworkIp(u.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the best frontend base URL for scannable QR codes:
 * 1. Explicit non-loopback baseUrl from request/UI
 * 2. Active public internet tunnel URL (Cloudflare Quick Tunnel)
 * 3. Saved custom public domain URL from Admin settings
 * 4. Request forwarded/origin URL (when opened from a public domain/proxy)
 * 5. Configured FRONTEND_URL (when non-loopback)
 * 6. Local LAN IPv4 address (for same Wi-Fi fallback)
 */
export function resolvePublicFrontendUrl(
  explicitBaseUrl?: string,
  configuredUrl = 'http://localhost:5173',
  extra?: {
    tunnelUrl?: string | null;
    savedPublicUrl?: string | null;
    requestBaseUrl?: string | null;
  }
): string {
  const fallback = configuredUrl.replace(/\/$/, '') || 'http://localhost:5173';
  const candidates = [
    explicitBaseUrl,
    extra?.savedPublicUrl,
    extra?.tunnelUrl,
    extra?.requestBaseUrl,
    configuredUrl,
  ];
  for (const candidate of candidates) {
    if (candidate && !isLoopbackUrl(candidate)) {
      return candidate.replace(/\/$/, '');
    }
  }
  const lanIps = getLanIpv4Addresses();
  if (lanIps.length > 0) {
    let port = '5173';
    try {
      const parsed = new URL(explicitBaseUrl || fallback);
      if (parsed.port) port = parsed.port;
    } catch {
      // keep default port
    }
    return `http://${lanIps[0]}:${port}`;
  }
  return (explicitBaseUrl || fallback).replace(/\/$/, '');
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
