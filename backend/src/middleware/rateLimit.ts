import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

const isTest = env.NODE_ENV === 'test';

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 500 : 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'Too many authentication attempts. Please wait 15 minutes and try again.',
    code: 'RATE_LIMITED',
  },
});

export const orderRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: isTest ? 500 : 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'Too many order requests from this device. Please wait a moment.',
    code: 'RATE_LIMITED',
  },
});

export const assistanceRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: isTest ? 500 : 25,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'Too many assistance requests. Staff has already been notified.',
    code: 'RATE_LIMITED',
  },
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: isTest ? 2000 : 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'Too many requests. Please slow down.',
    code: 'RATE_LIMITED',
  },
});
