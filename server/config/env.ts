import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import 'dotenv/config';

export interface ServerEnv {
  nodeEnv: string;
  port: number;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  databaseUrl: string;
  authJwtSecret: string;
  frontendOrigin: string;
  allowedFrontendOrigins: string[];
  trustProxy: boolean;
  enforceHttps: boolean;
  analyticsMeasurementId: string;
  storageProductBucket: string;
}

const EPHEMERAL_RUNTIME_JWT_SECRET = crypto.randomBytes(32).toString('hex');

function resolveServerPort(): number {
  const portFlagIndex = process.argv.indexOf('--port');
  if (portFlagIndex !== -1 && process.argv[portFlagIndex + 1]) {
    const cliPort = Number(process.argv[portFlagIndex + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) {
      return cliPort;
    }
  }

  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT || 3000);
  const envPort = process.env.PORT ? Number(process.env.PORT) : defaultAppPort;
  const nginxPort = process.env.NGINX_PORT ? Number(process.env.NGINX_PORT) : null;

  // Never collide with the reverse-proxy nginx port (e.g. 8080) when PORT is inherited from Cloud Run
  if (nginxPort !== null && envPort === nginxPort) {
    return Number.isFinite(defaultAppPort) && defaultAppPort > 0 ? defaultAppPort : 3000;
  }

  if (process.env.NODE_ENV !== 'production' && !process.env.PORT) {
    return Number.isFinite(defaultAppPort) && defaultAppPort > 0 ? defaultAppPort : 3000;
  }

  return Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;
}

function loadOrCreateRuntimeJwtSecret(): string {
  const candidatePaths = [
    path.resolve(process.cwd(), '.lusso-jwt-secret'),
    path.join(os.tmpdir(), '.lusso-jwt-secret'),
  ];

  for (const secretPath of candidatePaths) {
    try {
      if (fs.existsSync(secretPath)) {
        const existing = fs.readFileSync(secretPath, 'utf8').trim();
        if (existing.length >= 32) {
          return existing;
        }
      }

      const generated = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
      return generated;
    } catch {
      // Directory may be read-only; try next location or fall back to in-memory secret
    }
  }

  return EPHEMERAL_RUNTIME_JWT_SECRET;
}

function resolveJwtSecret(nodeEnv: string): string {
  const configured = (process.env.AUTH_JWT_SECRET || '').trim();
  if (configured.length >= 32) {
    return configured;
  }

  if (nodeEnv !== 'test') {
    console.warn(
      configured.length > 0
        ? '[Lusso Security] AUTH_JWT_SECRET is shorter than 32 characters; using a generated cryptographically random runtime secret instead.'
        : '[Lusso Security] AUTH_JWT_SECRET is not configured; using a generated cryptographically random runtime secret. Set AUTH_JWT_SECRET (>= 32 chars) in production for multi-instance session persistence.'
    );
  }

  if (nodeEnv === 'test') {
    return EPHEMERAL_RUNTIME_JWT_SECRET;
  }

  return loadOrCreateRuntimeJwtSecret();
}

function parseAllowedOrigins(rawOrigin: string): string[] {
  const trimmed = rawOrigin.trim();
  if (!trimmed || trimmed === '*') return [];
  return trimmed
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => {
      try {
        const parsed = new URL(entry);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    })
    .map((entry) => new URL(entry).origin);
}

const nodeEnv = (process.env.NODE_ENV || 'development').trim();
const frontendOrigin = (process.env.FRONTEND_ORIGIN || '*').trim();

export const env: ServerEnv = {
  nodeEnv,
  port: resolveServerPort(),
  supabaseUrl: (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim(),
  supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  authJwtSecret: resolveJwtSecret(nodeEnv),
  frontendOrigin,
  allowedFrontendOrigins: parseAllowedOrigins(frontendOrigin),
  trustProxy: process.env.TRUST_PROXY === 'true' || nodeEnv === 'production',
  enforceHttps: process.env.ENFORCE_HTTPS === 'true' || nodeEnv === 'production',
  analyticsMeasurementId: (process.env.VITE_GA_MEASUREMENT_ID || '').trim(),
  storageProductBucket: (process.env.SUPABASE_PRODUCT_BUCKET || 'product-images').trim(),
};

export const IS_SUPABASE_CONFIGURED = Boolean(
  env.supabaseUrl && env.supabaseServiceRoleKey
);

export function assertProductionConfig(): void {
  if (env.nodeEnv !== 'production') {
    return;
  }

  if (!IS_SUPABASE_CONFIGURED) {
    throw new Error(
      '[Lusso Security] Production startup aborted: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured. LocalDevelopmentStore is disabled in production.'
    );
  }

  if (env.allowedFrontendOrigins.length === 0) {
    throw new Error(
      "[Lusso Security] Production startup aborted: FRONTEND_ORIGIN must be explicitly set to one or more valid http(s) origin(s) in production (wildcard '*' is not permitted)."
    );
  }
}
