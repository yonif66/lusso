import { sanitizeAuditPayload } from './sanitize.ts';

export type MonitoringSeverity = 'info' | 'warn' | 'error';

export interface SecurityEventInput {
  event: string;
  severity?: MonitoringSeverity;
  ip?: string | null;
  path?: string;
  method?: string;
  userId?: string | null;
  details?: Record<string, unknown>;
}

const SENSITIVE_TEXT_PATTERNS = [
  /Bearer\s+[A-Za-z0-9._-]+/gi,
  /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /(password|secret|service_role|apikey|token)=([^&\s]+)/gi,
];

export function redactSensitiveText(input: string): string {
  let out = input;
  for (const pattern of SENSITIVE_TEXT_PATTERNS) {
    out = out.replace(pattern, '[REDACTED]');
  }
  return out;
}

export function logSecurityEvent(input: SecurityEventInput): void {
  const payload = {
    timestampIso: new Date().toISOString(),
    channel: 'security',
    severity: input.severity || 'warn',
    event: input.event,
    method: input.method || null,
    path: input.path || null,
    ip: input.ip || null,
    userId: input.userId || null,
    details: sanitizeAuditPayload(input.details || {}) || {},
  };

  if (process.env.NODE_ENV === 'test') {
    return;
  }

  if (payload.severity === 'error') {
    console.error('[Lusso Security]', JSON.stringify(payload));
  } else {
    console.warn('[Lusso Security]', JSON.stringify(payload));
  }
}

export function captureServerException(
  err: unknown,
  context?: {
    method?: string;
    path?: string;
    requestId?: string;
    userId?: string | null;
  }
): void {
  const message =
    err instanceof Error ? redactSensitiveText(err.message) : redactSensitiveText(String(err));
  const name = err instanceof Error ? err.name : 'UnknownError';
  const entry = {
    timestampIso: new Date().toISOString(),
    channel: 'monitoring',
    severity: 'error',
    name,
    message,
    method: context?.method || null,
    path: context?.path || null,
    requestId: context?.requestId || null,
    userId: context?.userId || null,
  };

  if (process.env.NODE_ENV !== 'test') {
    console.error('[Lusso Monitoring]', JSON.stringify(entry));
  }
}
