import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../types/domain.ts';
import { logSecurityEvent } from '../utils/monitoring.ts';

interface RateLimitBucket {
  timestamps: number[];
}

export interface RateLimiterOptions {
  name: string;
  windowMs: number;
  maxRequests: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
}

const storesByName = new Map<string, Map<string, RateLimitBucket>>();
let testingMaxMultiplier = 1;

export function clearRateLimitBucketsForTesting(): void {
  for (const bucketMap of storesByName.values()) {
    bucketMap.clear();
  }
}

export function setRateLimitTestingMultiplier(multiplier: number): void {
  testingMaxMultiplier = Math.max(1, multiplier);
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function createRateLimiter(options: RateLimiterOptions) {
  const store = new Map<string, RateLimitBucket>();
  storesByName.set(options.name, store);

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const effectiveMax =
      process.env.NODE_ENV === 'test'
        ? options.maxRequests * testingMaxMultiplier
        : options.maxRequests;

    const customKey = options.keyGenerator ? options.keyGenerator(req) : getClientIp(req);
    const key = `${options.name}:${customKey}`;

    const entry = store.get(key) || { timestamps: [] };
    const windowStart = now - options.windowMs;
    entry.timestamps = entry.timestamps.filter((ts) => ts > windowStart);

    if (entry.timestamps.length >= effectiveMax) {
      const oldestTs = entry.timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldestTs + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('RateLimit-Limit', String(effectiveMax));
      res.setHeader('RateLimit-Remaining', '0');

      logSecurityEvent({
        event: 'rate_limit_exceeded',
        severity: 'warn',
        ip: getClientIp(req),
        method: req.method,
        path: req.originalUrl,
        details: { limiter: options.name, retryAfterSec },
      });

      next(
        new AppError(
          429,
          'RATE_LIMIT_EXCEEDED',
          options.message || 'Too many requests. Please wait briefly and try again.'
        )
      );
      return;
    }

    entry.timestamps.push(now);
    store.set(key, entry);

    // Opportunistic cleanup so map cannot grow unbounded
    if (store.size > 5000) {
      for (const [bucketKey, bucketVal] of store.entries()) {
        if (bucketVal.timestamps.every((ts) => ts <= windowStart)) {
          store.delete(bucketKey);
        }
      }
    }

    res.setHeader('RateLimit-Limit', String(effectiveMax));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, effectiveMax - entry.timestamps.length)));
    next();
  };
}
