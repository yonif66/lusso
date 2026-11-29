import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.ts';
import { AppError } from '../types/domain.ts';
import { logSecurityEvent } from '../utils/monitoring.ts';

function buildCspHeaderValue(isApiRoute: boolean): string {
  if (isApiRoute) {
    return "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";
  }

  const isProd = env.nodeEnv === 'production';
  const connectSources = ["'self'"];
  if (env.supabaseUrl) {
    try {
      connectSources.push(new URL(env.supabaseUrl).origin);
    } catch {
      // Ignore malformed optional URL
    }
  }
  if (env.analyticsMeasurementId) {
    connectSources.push('https://www.google-analytics.com', 'https://region1.google-analytics.com');
  }
  if (!isProd) {
    connectSources.push('ws:', 'wss:', 'http:', 'https:');
  }

  const scriptSources = ["'self'"];
  if (!isProd) {
    // Vite dev preamble uses inline module bootstrap
    scriptSources.push("'unsafe-inline'");
  }
  if (env.analyticsMeasurementId) {
    scriptSources.push('https://www.googletagmanager.com');
  }

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    `script-src ${scriptSources.join(' ')}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "object-src 'none'",
    `connect-src ${connectSources.join(' ')}`,
    'upgrade-insecure-requests',
  ];

  // Enforce strict anti-clickjacking in production; avoid breaking AI Studio preview iframe in dev
  if (isProd) {
    directives.push("frame-ancestors 'none'");
  }

  return directives.join('; ');
}

export function securityHeadersMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const isApiRoute = req.path.startsWith('/api');
  const isProd = env.nodeEnv === 'production';
  const isHttps =
    req.secure || String(req.headers['x-forwarded-proto'] || '').toLowerCase().includes('https');

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');

  if (isProd || isApiRoute) {
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  }

  if (isProd && isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  res.setHeader('Content-Security-Policy', buildCspHeaderValue(isApiRoute));
  next();
}

export function enforceHttpsInProduction(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (env.nodeEnv !== 'production' || !env.enforceHttps) {
    next();
    return;
  }

  const host = String(req.headers.host || '').toLowerCase();
  if (host.startsWith('localhost') || host.startsWith('127.0.0.1')) {
    next();
    return;
  }

  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (!req.secure && proto && !proto.includes('https')) {
    res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    return;
  }

  next();
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  const parts = header.split(';');
  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }
  return result;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function verifyCookieOriginForMutation(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  // Only enforce Origin matching when authentication relies on cookie instead of explicit Bearer header
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (hasBearer) {
    next();
    return;
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  if (!cookies.lusso_session) {
    next();
    return;
  }

  const originHeader = req.headers.origin;
  if (!originHeader) {
    // Allow non-browser or same-origin calls that omit Origin when Sec-Fetch-Site isn't cross-site
    const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (fetchSite === 'cross-site') {
      logSecurityEvent({
        event: 'csrf_cross_site_blocked',
        severity: 'warn',
        ip: req.ip,
        method: req.method,
        path: req.originalUrl,
      });
      next(new AppError(403, 'ORIGIN_FORBIDDEN', 'Cross-site request rejected.'));
      return;
    }
    next();
    return;
  }

  const allowedOrigins = env.allowedFrontendOrigins;
  const requestHostOrigin = req.headers.host
    ? `${req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https') ? 'https' : 'http'}://${req.headers.host}`
    : null;

  const isAllowed =
    originHeader === requestHostOrigin ||
    (allowedOrigins.length > 0 && allowedOrigins.includes(originHeader)) ||
    (env.nodeEnv !== 'production' &&
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(originHeader));

  if (!isAllowed) {
    logSecurityEvent({
      event: 'csrf_origin_mismatch',
      severity: 'warn',
      ip: req.ip,
      method: req.method,
      path: req.originalUrl,
      details: { origin: originHeader },
    });
    next(new AppError(403, 'ORIGIN_FORBIDDEN', 'Request origin is not permitted.'));
    return;
  }

  next();
}
