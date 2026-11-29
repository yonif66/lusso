import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApiApp } from '../server.ts';
import { setStoreForTesting } from '../server/db/index.ts';
import { LocalDevelopmentStore } from '../server/db/localStore.ts';
import {
  clearRateLimitBucketsForTesting,
  setRateLimitTestingMultiplier,
} from '../server/middleware/rateLimit.ts';
import { resetLoginAttemptsForTesting } from '../server/services/authService.ts';

let server: http.Server;
let apiBaseUrl = '';
let originUrl = '';

async function rawRequest(
  path: string,
  options: {
    method?: string;
    token?: string;
    cookie?: string;
    origin?: string;
    body?: unknown;
    rawBody?: BodyInit;
    headers?: Record<string, string>;
  } = {}
): Promise<{
  status: number;
  headers: Headers;
  json: Record<string, any> | null;
}> {
  const headers: Record<string, string> = {
    ...(options.headers || {}),
  };

  if (!options.rawBody && options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.cookie) {
    headers.Cookie = options.cookie;
  }
  if (options.origin) {
    headers.Origin = options.origin;
  }

  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body:
      options.rawBody !== undefined
        ? options.rawBody
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
  });

  const contentType = response.headers.get('content-type') || '';
  const json = contentType.includes('application/json')
    ? ((await response.json()) as Record<string, any>)
    : null;
  return { status: response.status, headers: response.headers, json };
}

function extractSessionCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header on authentication response.');
  const match = /lusso_session=([^;]+)/.exec(setCookieHeader);
  assert.ok(match && match[1], 'Expected lusso_session cookie value in Set-Cookie header.');
  return `lusso_session=${match[1]}`;
}

describe('Security Hardening, Privacy Compliance & Edge Protection Suite', () => {
  let ownerToken = '';
  let cashierToken = '';

  before(async () => {
    clearRateLimitBucketsForTesting();
    setRateLimitTestingMultiplier(1);
    resetLoginAttemptsForTesting();

    const store = new LocalDevelopmentStore();
    setStoreForTesting(store);

    const app = createApiApp();
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind test HTTP server.');
    }
    originUrl = `http://127.0.0.1:${address.port}`;
    apiBaseUrl = `${originUrl}/api`;

    const [ownerLogin, cashierLogin] = await Promise.all([
      rawRequest('/auth/login', {
        method: 'POST',
        body: { email: 'owner@lussopastry.et', password: 'LussoOwner!2026' },
      }),
      rawRequest('/auth/login', {
        method: 'POST',
        body: { email: 'cashier@lussopastry.et', password: 'LussoCashier!2026' },
      }),
    ]);

    assert.equal(ownerLogin.status, 200);
    assert.equal(cashierLogin.status, 200);
    ownerToken = ownerLogin.json?.data.accessToken;
    cashierToken = cashierLogin.json?.data.accessToken;
  });

  after(async () => {
    clearRateLimitBucketsForTesting();
    resetLoginAttemptsForTesting();
    setStoreForTesting(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('emits hardened HTTP security headers and strips X-Powered-By', async () => {
    const res = await rawRequest('/health');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.ok(res.headers.get('permissions-policy')?.includes('camera=()'));
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.ok(res.headers.get('content-security-policy')?.includes("default-src 'none'"));
  });

  it('enforces strong password rules on registration', async () => {
    const weakRes = await rawRequest('/auth/register', {
      method: 'POST',
      body: {
        email: 'weak.guest@example.com',
        password: 'weakpass',
        fullName: 'Weak Guest',
      },
    });
    assert.equal(weakRes.status, 400);

    const strongRes = await rawRequest('/auth/register', {
      method: 'POST',
      body: {
        email: 'strong.guest@example.com',
        password: 'LussoGuest!2026',
        fullName: 'Strong Guest',
      },
    });
    assert.equal(strongRes.status, 201);
    assert.ok(strongRes.headers.get('set-cookie')?.includes('HttpOnly'));
  });

  it('locks out account logins after repeated failed password attempts', async () => {
    const testEmail = 'lockout.target@lussopastry.et';
    await rawRequest('/auth/register', {
      method: 'POST',
      body: {
        email: testEmail,
        password: 'LussoTarget!2026',
        fullName: 'Lockout User',
      },
    });

    for (let i = 0; i < 5; i += 1) {
      const attempt = await rawRequest('/auth/login', {
        method: 'POST',
        body: { email: testEmail, password: 'WrongPassword1!' },
      });
      assert.equal(attempt.status, 401);
    }

    const lockedAttempt = await rawRequest('/auth/login', {
      method: 'POST',
      body: { email: testEmail, password: 'LussoTarget!2026' },
    });
    assert.equal(lockedAttempt.status, 429);
    assert.equal(lockedAttempt.json?.error.code, 'ACCOUNT_TEMPORARILY_LOCKED');

    resetLoginAttemptsForTesting();
    const unlockedAttempt = await rawRequest('/auth/login', {
      method: 'POST',
      body: { email: testEmail, password: 'LussoTarget!2026' },
    });
    assert.equal(unlockedAttempt.status, 200);
  });

  it('enforces API rate limits with Retry-After headers', async () => {
    clearRateLimitBucketsForTesting();
    // authWriteLimiter allows 20 requests / 15 min
    for (let i = 0; i < 20; i += 1) {
      const ok = await rawRequest('/auth/reset-password', {
        method: 'POST',
        body: { email: 'guest@example.com' },
      });
      assert.equal(ok.status, 200);
    }

    const throttled = await rawRequest('/auth/reset-password', {
      method: 'POST',
      body: { email: 'guest@example.com' },
    });
    assert.equal(throttled.status, 429);
    assert.equal(throttled.json?.error.code, 'RATE_LIMIT_EXCEEDED');
    assert.ok(Number(throttled.headers.get('retry-after')) >= 1);

    clearRateLimitBucketsForTesting();
  });

  it('authenticates via HttpOnly cookie, enforces CSRF Origin check, and revokes on logout', async () => {
    const anonSession = await rawRequest('/auth/session');
    assert.equal(anonSession.status, 200);
    assert.equal(anonSession.json?.data.authenticated, false);
    assert.equal(anonSession.json?.data.user, null);

    const loginRes = await rawRequest('/auth/login', {
      method: 'POST',
      body: { email: 'owner@lussopastry.et', password: 'LussoOwner!2026' },
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie?.includes('HttpOnly'));
    const sessionCookie = extractSessionCookie(setCookie);

    const cookieSession = await rawRequest('/auth/session', {
      cookie: sessionCookie,
    });
    assert.equal(cookieSession.status, 200);
    assert.equal(cookieSession.json?.data.authenticated, true);
    assert.ok(Array.isArray(cookieSession.json?.data.user.roles));
    assert.ok(cookieSession.json?.data.user.roles.includes('owner_super_admin'));

    const profileViaCookie = await rawRequest('/profile', {
      cookie: sessionCookie,
    });
    assert.equal(profileViaCookie.status, 200);

    const crossOriginMutation = await rawRequest('/profile', {
      method: 'PUT',
      cookie: sessionCookie,
      origin: 'https://evil.example',
      body: { fullName: 'CSRF Attacker' },
    });
    assert.equal(crossOriginMutation.status, 403);
    assert.equal(crossOriginMutation.json?.error.code, 'ORIGIN_FORBIDDEN');

    const sameOriginMutation = await rawRequest('/profile', {
      method: 'PUT',
      cookie: sessionCookie,
      origin: originUrl,
      body: { fullName: 'Lusso Owner Verified' },
    });
    assert.equal(sameOriginMutation.status, 200);

    const logoutRes = await rawRequest('/auth/logout', {
      method: 'POST',
      cookie: sessionCookie,
      origin: originUrl,
    });
    assert.equal(logoutRes.status, 200);

    const postLogoutProfile = await rawRequest('/profile', {
      cookie: sessionCookie,
    });
    assert.equal(postLogoutProfile.status, 401);
  });

  it('validates image upload file magic bytes and rejects spoofed MIME files', async () => {
    const productsRes = await rawRequest('/products');
    const productId = productsRes.json?.data[0].id as string;

    const spoofedForm = new FormData();
    spoofedForm.append(
      'image',
      new Blob(['<svg onload="alert(1)"><script>bad()</script></svg>'], {
        type: 'image/jpeg',
      }),
      'malicious.jpg'
    );

    const rejectedSpoof = await rawRequest(`/products/${productId}/image`, {
      method: 'POST',
      token: ownerToken,
      rawBody: spoofedForm,
    });
    assert.equal(rejectedSpoof.status, 400);
    assert.equal(rejectedSpoof.json?.error.code, 'INVALID_IMAGE_SIGNATURE');

    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const validForm = new FormData();
    validForm.append('image', new Blob([jpegBytes], { type: 'image/jpeg' }), 'pastry.jpg');

    const acceptedJpeg = await rawRequest(`/products/${productId}/image`, {
      method: 'POST',
      token: ownerToken,
      rawBody: validForm,
    });
    assert.equal(acceptedJpeg.status, 201);
    assert.ok(String(acceptedJpeg.json?.data.storagePath).endsWith('.jpg'));
    assert.ok(String(acceptedJpeg.json?.data.publicUrl).includes('data:image/jpeg;base64,'));
  });

  it('supports newsletter unsubscribe, anti-spam honeypots, contact inquiries, and legal settings', async () => {
    const honeypotNewsletter = await rawRequest('/newsletter/subscribe', {
      method: 'POST',
      body: {
        email: 'bot@example.com',
        consentGiven: true,
        website: 'http://bot-link.example',
      },
    });
    assert.equal(honeypotNewsletter.status, 400);

    const sub = await rawRequest('/newsletter/subscribe', {
      method: 'POST',
      body: {
        email: 'reader@example.com',
        consentGiven: true,
        source: 'footer',
      },
    });
    assert.equal(sub.status, 201);

    const unsub = await rawRequest('/newsletter/unsubscribe', {
      method: 'POST',
      body: { email: 'reader@example.com', reason: 'Too frequent' },
    });
    assert.equal(unsub.status, 200);
    assert.equal(unsub.json?.data.unsubscribed, true);

    const subscribersRes = await rawRequest('/admin/newsletter/subscribers', {
      token: ownerToken,
    });
    assert.equal(subscribersRes.status, 200);
    const readerSub = subscribersRes.json?.data.find((s: any) => s.email === 'reader@example.com');
    assert.equal(readerSub?.status, 'unsubscribed');

    const neutralUnknownUnsub = await rawRequest('/newsletter/unsubscribe', {
      method: 'POST',
      body: { email: 'never.subscribed@example.com' },
    });
    assert.equal(neutralUnknownUnsub.status, 200);
    assert.equal(neutralUnknownUnsub.json?.data.unsubscribed, true);

    const honeypotContact = await rawRequest('/contact', {
      method: 'POST',
      body: {
        fullName: 'Spam Bot',
        email: 'spam@example.com',
        subject: 'Buy links',
        message: 'Spam message content over ten chars.',
        website: 'http://spam.example',
      },
    });
    assert.equal(honeypotContact.status, 400);

    const validContact = await rawRequest('/contact', {
      method: 'POST',
      body: {
        fullName: 'Selamawit Tadesse',
        email: 'selam@example.com',
        subject: 'Wedding Dessert Table Inquiry',
        message: 'Could we reserve 30 Classic Tiramisu portions for next Friday?',
      },
    });
    assert.equal(validContact.status, 201);

    const cashierDenied = await rawRequest('/admin/inquiries', {
      token: cashierToken,
    });
    assert.equal(cashierDenied.status, 403);

    const ownerInquiries = await rawRequest('/admin/inquiries', {
      token: ownerToken,
    });
    assert.equal(ownerInquiries.status, 200);
    assert.ok(
      ownerInquiries.json?.data.some((entry: any) => entry.fullName === 'Selamawit Tadesse')
    );

    const updateLegal = await rawRequest('/admin/settings', {
      method: 'PUT',
      token: ownerToken,
      body: {
        settingKey: 'legal_settings',
        isPublic: true,
        settingValue: {
          legalEntityName: 'Lusso Pastry Pasticceria PLC',
          registeredAddress: 'Summit Fiyel Bet, Addis Ababa, Ethiopia',
          privacyContactEmail: 'privacy@lussopastry.et',
          privacyReviewStatus: 'confirmed',
          orderDataRetentionNote: '7 years or per Ethiopian commercial tax regulations.',
          inquiryRetentionNote: 'Retained for customer service resolution.',
          cancellationAndRefundNotice: 'Contact Summit Fiyel Bet counter before preparation begins.',
          deliveryCoordinationNotice: 'Delivery across Addis Ababa subject to café schedule.',
        },
      },
    });
    assert.equal(updateLegal.status, 200);

    const publicSettings = await rawRequest('/settings/public');
    assert.equal(publicSettings.status, 200);
    assert.equal(
      publicSettings.json?.data.legal_settings.legalEntityName,
      'Lusso Pastry Pasticceria PLC'
    );
    assert.equal(publicSettings.json?.data.legal_settings.privacyReviewStatus, 'confirmed');
  });
});
