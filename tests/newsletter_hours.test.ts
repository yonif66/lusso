import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApiApp } from '../server.ts';
import { setStoreForTesting } from '../server/db/index.ts';
import { LocalDevelopmentStore } from '../server/db/localStore.ts';

let server: http.Server;
let baseUrl = '';

async function requestJson(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; json: Record<string, any> }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const json = (await response.json()) as Record<string, any>;
  return { status: response.status, json };
}

describe('Newsletter Signup & Opening Hours Configuration', () => {
  let ownerToken = '';
  let cashierToken = '';

  before(async () => {
    const store = new LocalDevelopmentStore();
    setStoreForTesting(store);

    const app = createApiApp();
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind test HTTP server.');
    }
    baseUrl = `http://127.0.0.1:${address.port}/api`;

    const [ownerRes, cashierRes] = await Promise.all([
      requestJson('/auth/login', {
        method: 'POST',
        body: { email: 'owner@lussopastry.et', password: 'LussoOwner!2026' },
      }),
      requestJson('/auth/login', {
        method: 'POST',
        body: { email: 'cashier@lussopastry.et', password: 'LussoCashier!2026' },
      }),
    ]);

    ownerToken = ownerRes.json.data.accessToken;
    cashierToken = cashierRes.json.data.accessToken;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('exposes unconfirmed opening hours neutrally by default without invented times', async () => {
    const res = await requestJson('/settings/public');
    assert.equal(res.status, 200);
    assert.equal(res.json.success, true);

    const openingHours = res.json.data.opening_hours;
    assert.ok(openingHours);
    assert.equal(openingHours.isConfirmed, false);
    assert.equal(openingHours.timezone, 'Africa/Addis_Ababa');
    assert.equal(openingHours.note, 'Opening hours coming soon');
    assert.equal(openingHours.days.length, 7);
    for (const day of openingHours.days) {
      assert.equal(day.openTime, null);
      assert.equal(day.closeTime, null);
    }
  });

  it('validates email and explicit consent before creating a newsletter subscription', async () => {
    const emptyEmail = await requestJson('/newsletter/subscribe', {
      method: 'POST',
      body: { email: '', consentGiven: true },
    });
    assert.equal(emptyEmail.status, 400);

    const invalidEmail = await requestJson('/newsletter/subscribe', {
      method: 'POST',
      body: { email: 'not-an-email', consentGiven: true },
    });
    assert.equal(invalidEmail.status, 400);

    const noConsent = await requestJson('/newsletter/subscribe', {
      method: 'POST',
      body: { email: 'guest@example.com', consentGiven: false },
    });
    assert.equal(noConsent.status, 400);

    const created = await requestJson('/newsletter/subscribe', {
      method: 'POST',
      body: {
        email: '  Guest.Patron@Example.COM ',
        consentGiven: true,
        source: 'footer',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.data.email, 'guest.patron@example.com');
    assert.equal(created.json.data.status, 'subscribed');

    const duplicate = await requestJson('/newsletter/subscribe', {
      method: 'POST',
      body: {
        email: 'guest.patron@example.com',
        consentGiven: true,
        source: 'footer',
      },
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.json.error.code, 'ALREADY_SUBSCRIBED');
  });

  it('restricts newsletter subscriber listing to authorized admin roles', async () => {
    const unauth = await requestJson('/admin/newsletter/subscribers');
    assert.equal(unauth.status, 401);

    const cashierDenied = await requestJson('/admin/newsletter/subscribers', {
      token: cashierToken,
    });
    assert.equal(cashierDenied.status, 403);

    const ownerAllowed = await requestJson('/admin/newsletter/subscribers', {
      token: ownerToken,
    });
    assert.equal(ownerAllowed.status, 200);
    assert.ok(Array.isArray(ownerAllowed.json.data));
    assert.equal(ownerAllowed.json.data.length, 1);
    assert.equal(ownerAllowed.json.data[0].email, 'guest.patron@example.com');
  });

  it('validates and publishes admin-configured opening hours to public settings', async () => {
    const invalidPublish = await requestJson('/admin/settings', {
      method: 'PUT',
      token: ownerToken,
      body: {
        settingKey: 'opening_hours',
        isPublic: true,
        settingValue: {
          isConfirmed: true,
          timezone: 'Africa/Addis_Ababa',
          days: [
            { day: 'monday', label: 'Monday', isClosed: false, openTime: null, closeTime: null },
            { day: 'tuesday', label: 'Tuesday', isClosed: false, openTime: '08:00', closeTime: '20:00' },
            { day: 'wednesday', label: 'Wednesday', isClosed: false, openTime: '08:00', closeTime: '20:00' },
            { day: 'thursday', label: 'Thursday', isClosed: false, openTime: '08:00', closeTime: '20:00' },
            { day: 'friday', label: 'Friday', isClosed: false, openTime: '08:00', closeTime: '20:00' },
            { day: 'saturday', label: 'Saturday', isClosed: false, openTime: '08:00', closeTime: '20:00' },
            { day: 'sunday', label: 'Sunday', isClosed: true, openTime: null, closeTime: null },
          ],
        },
      },
    });
    assert.equal(invalidPublish.status, 400);

    const validPublish = await requestJson('/admin/settings', {
      method: 'PUT',
      token: ownerToken,
      body: {
        settingKey: 'opening_hours',
        isPublic: true,
        settingValue: {
          isConfirmed: true,
          timezone: 'Africa/Addis_Ababa',
          days: [
            { day: 'monday', label: 'Monday', isClosed: false, openTime: '08:00', closeTime: '20:00' },
            { day: 'tuesday', label: 'Tuesday', isClosed: false, openTime: '08:00', closeTime: '20:00' },
            { day: 'wednesday', label: 'Wednesday', isClosed: false, openTime: '08:00', closeTime: '20:00' },
            { day: 'thursday', label: 'Thursday', isClosed: false, openTime: '08:00', closeTime: '20:00' },
            { day: 'friday', label: 'Friday', isClosed: false, openTime: '08:00', closeTime: '20:00' },
            { day: 'saturday', label: 'Saturday', isClosed: false, openTime: '09:00', closeTime: '21:00' },
            { day: 'sunday', label: 'Sunday', isClosed: true, openTime: null, closeTime: null },
          ],
        },
      },
    });
    assert.equal(validPublish.status, 200);

    const publicRes = await requestJson('/settings/public');
    assert.equal(publicRes.status, 200);
    assert.equal(publicRes.json.data.opening_hours.isConfirmed, true);
    assert.equal(publicRes.json.data.opening_hours.days[6].isClosed, true);
    assert.equal(publicRes.json.data.opening_hours.days[0].openTime, '08:00');
  });
});
