import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApiApp } from '../server.ts';
import { getStore, setStoreForTesting } from '../server/db/index.ts';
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

describe('Lusso Pastry REST API Integration Suite', () => {
  let customerToken = '';
  let customerUserId = '';
  let cashierToken = '';
  let ownerToken = '';
  let kitchenToken = '';
  let createdOrderId = '';
  let createdTrackingToken = '';
  let createdOrderTotalEtb = 0;
  let createdPaymentId = '';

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
  });

  after(async () => {
    setStoreForTesting(null);
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  });

  it('returns health status and seeded public catalogue', async () => {
    const health = await requestJson('/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.data.status, 'ok');

    const categories = await requestJson('/categories');
    assert.equal(categories.status, 200);
    assert.equal(categories.json.data.length, 5);
    assert.deepEqual(
      categories.json.data.map((c: any) => c.slug),
      ['tiramisu', 'cakes', 'pastries', 'ice-cream', 'cookies-and-ladyfingers']
    );

    const products = await requestJson('/products');
    assert.equal(products.status, 200);
    assert.equal(products.json.data.length, 26);

    const tiramisuCategory = await requestJson('/products/category/tiramisu');
    assert.equal(tiramisuCategory.status, 200);
    assert.equal(tiramisuCategory.json.data.length, 9);

    const tiramisuLegacyCategory = await requestJson('/products/category/tiramisu-and-desserts');
    assert.equal(tiramisuLegacyCategory.status, 200);
    assert.equal(tiramisuLegacyCategory.json.data.length, 9);

    const iceCreamCategory = await requestJson('/products/category/ice-cream');
    assert.equal(iceCreamCategory.status, 200);
    assert.equal(iceCreamCategory.json.data.length, 5);
    assert.ok(iceCreamCategory.json.data.every((p: any) => p.priceEtb === 250));

    const cookiesCategory = await requestJson('/products/category/cookies-and-ladyfingers');
    assert.equal(cookiesCategory.status, 200);
    assert.equal(cookiesCategory.json.data.length, 3);
    assert.ok(cookiesCategory.json.data.every((p: any) => p.isPriceConfirmed === false));

    const byCategory = await requestJson('/products/category/cakes');
    assert.equal(byCategory.status, 200);
    assert.equal(byCategory.json.data.length, 4);
    assert.ok(byCategory.json.data.every((p: any) => p.categorySlug === 'cakes'));

    const single = await requestJson('/products/classic-tiramisu');
    assert.equal(single.status, 200);
    assert.equal(single.json.data.name, 'Lusso Classic Tiramisu');
    assert.equal(single.json.data.priceEtb, 430);
    assert.equal(single.json.data.ingredients, null);
    assert.equal(single.json.data.nutritionalInfo, null);
    assert.deepEqual(single.json.data.allergens, []);

    const redVelvetAlias = await requestJson('/products/red-velvet-tiramisu');
    assert.equal(redVelvetAlias.status, 200);
    assert.equal(redVelvetAlias.json.data.slug, 'red-velvet');
    assert.equal(redVelvetAlias.json.data.priceEtb, 520);

    const legacyAlias = await requestJson('/products/signature-espresso-tiramisu');
    assert.equal(legacyAlias.status, 200);
    assert.equal(legacyAlias.json.data.slug, 'classic-tiramisu');

    const defaultSettings = await requestJson('/settings/public');
    assert.equal(defaultSettings.status, 200);
    assert.equal(
      defaultSettings.json.data.contact_info.phoneLabel,
      '0911153845 · 0920654828'
    );
  });

  it('registers, authenticates, enforces protected profile route, and updates profile', async () => {
    const unauthProfile = await requestJson('/profile');
    assert.equal(unauthProfile.status, 401);

    const registerRes = await requestJson('/auth/register', {
      method: 'POST',
      body: {
        email: 'selam.guest@example.com',
        password: 'PastryPassword!2026',
        fullName: 'Selamawit Tadesse',
        phone: '0911223344',
        roles: ['owner_super_admin'], // Must be ignored on self-registration
      },
    });
    assert.equal(registerRes.status, 201);
    assert.deepEqual(registerRes.json.data.user.roles, ['customer']);
    customerUserId = registerRes.json.data.user.id;

    const loginRes = await requestJson('/auth/login', {
      method: 'POST',
      body: {
        email: 'selam.guest@example.com',
        password: 'PastryPassword!2026',
      },
    });
    assert.equal(loginRes.status, 200);
    customerToken = loginRes.json.data.accessToken;
    assert.ok(customerToken.length > 20);

    const profileRes = await requestJson('/profile', { token: customerToken });
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.json.data.email, 'selam.guest@example.com');

    const updateRes = await requestJson('/profile', {
      method: 'PUT',
      token: customerToken,
      body: {
        fullName: 'Selamawit T.',
        phone: '0911998877',
      },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.json.data.fullName, 'Selamawit T.');
  });

  it('authenticates staff roles and enforces RBAC boundaries', async () => {
    const cashierLogin = await requestJson('/auth/login', {
      method: 'POST',
      body: { email: 'cashier@lussopastry.et', password: 'LussoCashier!2026' },
    });
    assert.equal(cashierLogin.status, 200);
    cashierToken = cashierLogin.json.data.accessToken;

    const ownerLogin = await requestJson('/auth/login', {
      method: 'POST',
      body: { email: 'owner@lussopastry.et', password: 'LussoOwner!2026' },
    });
    assert.equal(ownerLogin.status, 200);
    ownerToken = ownerLogin.json.data.accessToken;

    // Create kitchen user and elevate role in test store
    const kitchenReg = await requestJson('/auth/register', {
      method: 'POST',
      body: {
        email: 'kitchen@lussopastry.et',
        password: 'KitchenPassword!2026',
        fullName: 'Pastry Chef Dawit',
      },
    });
    kitchenToken = kitchenReg.json.data.accessToken;
    await getStore().assignRoleForTesting?.(kitchenReg.json.data.user.id, 'kitchen_staff');

    // Customer must be blocked from listing all café orders
    const customerListOrders = await requestJson('/orders', { token: customerToken });
    assert.equal(customerListOrders.status, 403);
  });

  it('validates guest checkout, rejects unavailable items, ignores client prices, and prevents duplicates', async () => {
    // 1. Invalid phone & empty delivery address -> 400
    const badOrder = await requestJson('/orders', {
      method: 'POST',
      body: {
        customerName: 'Abebe',
        phoneNumber: '12345',
        fulfillmentMethod: 'delivery',
        items: [{ productId: '22222222-2222-4222-8222-222222222201', quantity: 1 }],
      },
    });
    assert.equal(badOrder.status, 400);

    // 2. Unavailable product -> 409 (temporarily toggle Opera Cake unavailable, order, then restore)
    await requestJson('/admin/products/22222222-2222-4222-8222-222222222209', {
      method: 'PUT',
      token: ownerToken,
      body: { isAvailable: false },
    });
    const unavailableRes = await requestJson('/orders', {
      method: 'POST',
      body: {
        customerName: 'Abebe Bikila',
        phoneNumber: '0911445566',
        fulfillmentMethod: 'pickup',
        items: [{ productId: '22222222-2222-4222-8222-222222222209', quantity: 1 }],
      },
    });
    assert.equal(unavailableRes.status, 409);
    await requestJson('/admin/products/22222222-2222-4222-8222-222222222209', {
      method: 'PUT',
      token: ownerToken,
      body: { isAvailable: true },
    });

    // 3. Authoritative pricing & idempotency
    const idempotencyKey = 'test-idemp-order-0001';
    const guestOrderPayload = {
      idempotencyKey,
      customerName: 'Mekdes Alemu',
      phoneNumber: '+251911334455',
      email: 'mekdes@example.com',
      fulfillmentMethod: 'delivery',
      deliveryAddress: 'Summit Fiyel Bet, near Safari Academy',
      preferredTime: 'Today 17:00',
      customerNotes: 'Include greeting card',
      // Attempted client-side tampering fields (must be ignored/rejected from total calculation)
      unitPriceEtb: 1,
      totalEtb: 1,
      items: [
        {
          productId: '22222222-2222-4222-8222-222222222201', // Red Velvet = 520 ETB
          quantity: 2,
        },
        {
          productId: '22222222-2222-4222-8222-222222222202', // Lusso Classic Tiramisu = 430 ETB
          quantity: 1,
        },
      ],
    };

    const createdRes = await requestJson('/orders', {
      method: 'POST',
      body: guestOrderPayload,
    });
    assert.equal(createdRes.status, 201);
    assert.equal(createdRes.json.data.deduplicated, false);
    assert.equal(createdRes.json.data.totalEtb, 2 * 520 + 430); // 1470 ETB authoritative
    assert.equal(createdRes.json.data.status, 'pending');
    assert.equal(createdRes.json.data.paymentStatus, 'unpaid');
    assert.ok(createdRes.json.data.trackingToken.length >= 32);

    createdOrderId = createdRes.json.data.id;
    createdTrackingToken = createdRes.json.data.trackingToken;
    createdOrderTotalEtb = createdRes.json.data.totalEtb;

    // Duplicate retry with identical idempotency key -> 200, deduplicated: true, same orderReference
    const retryRes = await requestJson('/orders', {
      method: 'POST',
      body: guestOrderPayload,
    });
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.json.data.deduplicated, true);
    assert.equal(retryRes.json.data.orderReference, createdRes.json.data.orderReference);
  });

  it('tracks order via secure tracking token without exposing guest PII', async () => {
    // Enumeration via order reference must fail
    const enumRes = await requestJson('/orders/track/LSO-2026-1051');
    assert.equal(enumRes.status, 404);

    const trackRes = await requestJson(`/orders/track/${createdTrackingToken}`);
    assert.equal(trackRes.status, 200);
    assert.equal(trackRes.json.data.totalEtb, createdOrderTotalEtb);
    assert.equal(trackRes.json.data.guestPhone, undefined);
    assert.equal(trackRes.json.data.guestEmail, undefined);
    assert.equal(trackRes.json.data.deliveryAddress, undefined);
    assert.equal(trackRes.json.data.customerNotes, undefined);
  });

  it('handles manual payment recording/verification separately from order status transitions', async () => {
    // Customer cannot record or verify payments
    const custPayRes = await requestJson('/payments', {
      method: 'POST',
      token: customerToken,
      body: {
        orderId: createdOrderId,
        paymentMethod: 'Telebirr',
        amountPaidEtb: 1000,
        paymentReference: 'TB-1001',
      },
    });
    assert.equal(custPayRes.status, 403);

    // Cashier records partial manual payment (1000 ETB of 2120 ETB)
    const recPayRes = await requestJson('/payments', {
      method: 'POST',
      token: cashierToken,
      body: {
        orderId: createdOrderId,
        paymentMethod: 'Telebirr',
        amountPaidEtb: 1000,
        paymentReference: 'TB-1001',
      },
    });
    assert.equal(recPayRes.status, 201);
    createdPaymentId = recPayRes.json.data.id;

    // Kitchen staff cannot verify payments -> 403
    const kitchenVerify = await requestJson(`/payments/${createdPaymentId}/verify`, {
      method: 'PATCH',
      token: kitchenToken,
      body: { verificationStatus: 'verified' },
    });
    assert.equal(kitchenVerify.status, 403);

    // Cashier cannot verify electronic Telebirr payment unless Owner enables setting -> 403
    const cashierBlockedElectronic = await requestJson(`/payments/${createdPaymentId}/verify`, {
      method: 'PATCH',
      token: cashierToken,
      body: { verificationStatus: 'verified', verificationNotes: 'Attempted cashier verify' },
    });
    assert.equal(cashierBlockedElectronic.status, 403);

    // Owner verifies partial Telebirr payment -> order.paymentStatus = 'partially_paid', order.status still 'pending'
    const verifyPartial = await requestJson(`/payments/${createdPaymentId}/verify`, {
      method: 'PATCH',
      token: ownerToken,
      body: { verificationStatus: 'verified', verificationNotes: 'Verified Telebirr SMS' },
    });
    assert.equal(verifyPartial.status, 200);
    assert.equal(verifyPartial.json.data.verification.verificationStatus, 'verified');

    const orderAfterPartial = await requestJson(`/orders/${createdOrderId}`, {
      token: cashierToken,
    });
    assert.equal(orderAfterPartial.status, 200);
    assert.equal(orderAfterPartial.json.data.paymentStatus, 'partially_paid');
    assert.equal(orderAfterPartial.json.data.status, 'pending');

    // Kitchen updates fulfillment status independently
    const statusUpdate = await requestJson(`/orders/${createdOrderId}/status`, {
      method: 'PATCH',
      token: kitchenToken,
      body: { status: 'preparing', note: 'Assembling tiramisu layers' },
    });
    assert.equal(statusUpdate.status, 200);
    assert.equal(statusUpdate.json.data.status, 'preparing');
    assert.equal(statusUpdate.json.data.paymentStatus, 'partially_paid');
    assert.equal(statusUpdate.json.data.statusHistory.length, 2);
  });

  it('supports product image upload for managers/owners and token revocation on logout', async () => {
    const formData = new FormData();
    const tinyPng = new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], {
      type: 'image/png',
    });
    formData.append('image', tinyPng, 'tiramisu-test.png');
    formData.append('altText', 'Fresh Red Velvet Tiramisu');

    // Customer blocked from uploading product images
    const custUpload = await fetch(
      `${baseUrl}/products/22222222-2222-4222-8222-222222222201/image`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${customerToken}` },
        body: formData,
      }
    );
    assert.equal(custUpload.status, 403);

    // Owner allowed to upload product image
    const ownerUpload = await fetch(
      `${baseUrl}/products/22222222-2222-4222-8222-222222222201/image`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${ownerToken}` },
        body: formData,
      }
    );
    assert.equal(ownerUpload.status, 201);

    // Logout revokes token
    const logoutRes = await requestJson('/auth/logout', {
      method: 'POST',
      token: customerToken,
    });
    assert.equal(logoutRes.status, 200);

    const postLogoutProfile = await requestJson('/profile', { token: customerToken });
    assert.equal(postLogoutProfile.status, 401);

    // Password reset request returns generic 200
    const resetRes = await requestJson('/auth/reset-password', {
      method: 'POST',
      body: { email: 'selam.guest@example.com' },
    });
    assert.equal(resetRes.status, 200);
    assert.ok(customerUserId.length > 0);
  });
});

describe('Build 3 Admin Dashboard & RBAC Integration Suite', () => {
  let ownerToken = '';
  let managerToken = '';
  let cashierToken = '';
  let kitchenToken = '';
  let inventoryToken = '';
  let customerToken = '';

  before(async () => {
    const store = new LocalDevelopmentStore();
    setStoreForTesting(store);

    const app = createApiApp();
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind Build 3 test HTTP server.');
    }
    baseUrl = `http://127.0.0.1:${address.port}/api`;

    const [ownerRes, managerRes, cashierRes, kitchenRes, inventoryRes, customerReg] =
      await Promise.all([
        requestJson('/auth/login', {
          method: 'POST',
          body: { email: 'owner@lussopastry.et', password: 'LussoOwner!2026' },
        }),
        requestJson('/auth/login', {
          method: 'POST',
          body: { email: 'manager@lussopastry.et', password: 'LussoManager!2026' },
        }),
        requestJson('/auth/login', {
          method: 'POST',
          body: { email: 'cashier@lussopastry.et', password: 'LussoCashier!2026' },
        }),
        requestJson('/auth/login', {
          method: 'POST',
          body: { email: 'prep@lussopastry.et', password: 'LussoKitchen!2026' },
        }),
        requestJson('/auth/login', {
          method: 'POST',
          body: { email: 'inventory@lussopastry.et', password: 'LussoInventory!2026' },
        }),
        requestJson('/auth/register', {
          method: 'POST',
          body: {
            email: 'customer.audit@example.com',
            password: 'CustomerPassword!2026',
            fullName: 'Audit Customer',
          },
        }),
      ]);

    ownerToken = ownerRes.json.data.accessToken;
    managerToken = managerRes.json.data.accessToken;
    cashierToken = cashierRes.json.data.accessToken;
    kitchenToken = kitchenRes.json.data.accessToken;
    inventoryToken = inventoryRes.json.data.accessToken;
    customerToken = customerReg.json.data.accessToken;
  });

  after(async () => {
    setStoreForTesting(null);
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  });

  it('starts with honest empty order/payment metrics on fresh dashboard and blocks customers', async () => {
    const custDash = await requestJson('/admin/dashboard', { token: customerToken });
    assert.equal(custDash.status, 403);

    const ownerDash = await requestJson('/admin/dashboard', { token: ownerToken });
    assert.equal(ownerDash.status, 200);
    assert.equal(ownerDash.json.data.stats.totalOrders, 0);
    assert.equal(ownerDash.json.data.stats.verifiedRevenueEtb, 0);
    assert.equal(ownerDash.json.data.charts.hasOrderData, false);
    assert.ok(ownerDash.json.data.stats.lowStockIngredientsCount >= 1);
  });

  it('enforces backend RBAC boundaries across all 5 staff roles', async () => {
    // Only owner_super_admin can create staff
    const mgrCreateStaff = await requestJson('/admin/staff', {
      method: 'POST',
      token: managerToken,
      body: {
        email: 'blocked@lussopastry.et',
        password: 'StaffPassword!2026',
        fullName: 'Blocked Staff',
        roles: ['cashier'],
      },
    });
    assert.equal(mgrCreateStaff.status, 403);

    // Manager can read staff list, cashier cannot
    const mgrListStaff = await requestJson('/admin/staff', { token: managerToken });
    assert.equal(mgrListStaff.status, 200);
    const cashierListStaff = await requestJson('/admin/staff', { token: cashierToken });
    assert.equal(cashierListStaff.status, 403);

    // Kitchen can view recipes, cannot view reports or payments or inventory adjustments
    const kitchenRecipes = await requestJson('/admin/recipes', { token: kitchenToken });
    assert.equal(kitchenRecipes.status, 200);
    const kitchenReports = await requestJson('/admin/reports', { token: kitchenToken });
    assert.equal(kitchenReports.status, 403);
    const kitchenPayments = await requestJson('/admin/payments', { token: kitchenToken });
    assert.equal(kitchenPayments.status, 403);

    // Inventory staff can view ingredients & reports, cannot manage products or orders
    const invIngredients = await requestJson('/admin/inventory/ingredients', {
      token: inventoryToken,
    });
    assert.equal(invIngredients.status, 200);
    const invReports = await requestJson('/admin/reports', { token: inventoryToken });
    assert.equal(invReports.status, 200);
    const invProducts = await requestJson('/admin/products', { token: inventoryToken });
    assert.equal(invProducts.status, 403);
  });

  it('supports Category & Product CRUD with delete protection on populated categories and ordered products', async () => {
    // Category create
    const catRes = await requestJson('/admin/categories', {
      method: 'POST',
      token: managerToken,
      body: {
        name: 'Seasonal Croissants',
        description: 'Small-batch laminated seasonal bakes.',
        displayOrder: 6,
      },
    });
    assert.equal(catRes.status, 201);
    const newCategoryId = catRes.json.data.id;

    // Product create under new category
    const prodRes = await requestJson('/admin/products', {
      method: 'POST',
      token: managerToken,
      body: {
        categoryId: newCategoryId,
        name: 'Pistachio Cornetto',
        shortDescription: 'Flaky Italian-style cornetto with Bronte pistachio cream.',
        description: 'Hand-laminated pastry filled to order with whipped pistachio crema.',
        priceEtb: 490,
        isAvailable: true,
        isFeatured: true,
        variants: [
          { label: 'Single Pastry', priceEtb: 490, isAvailable: true },
          { label: 'Box of 4', priceEtb: 1850, isAvailable: true },
        ],
      },
    });
    assert.equal(prodRes.status, 201);
    const createdProdId = prodRes.json.data.id;
    assert.equal(prodRes.json.data.variants.length, 2);

    // Deleting category that has products must fail with 409 CATEGORY_HAS_PRODUCTS
    const delNonEmptyCat = await requestJson(`/admin/categories/${newCategoryId}`, {
      method: 'DELETE',
      token: managerToken,
    });
    assert.equal(delNonEmptyCat.status, 409);

    // Update product
    const updProd = await requestJson(`/admin/products/${createdProdId}`, {
      method: 'PUT',
      token: managerToken,
      body: { priceEtb: 510 },
    });
    assert.equal(updProd.status, 200);
    assert.equal(updProd.json.data.priceEtb, 510);

    // Delete unused product directly, then delete empty category
    const delProd = await requestJson(`/admin/products/${createdProdId}?mode=delete`, {
      method: 'DELETE',
      token: managerToken,
    });
    assert.equal(delProd.status, 200);
    assert.equal(delProd.json.data.deleted, true);

    const delCat = await requestJson(`/admin/categories/${newCategoryId}`, {
      method: 'DELETE',
      token: managerToken,
    });
    assert.equal(delCat.status, 200);
  });

  it('validates promotions at checkout, enforces strict order transitions & reports/payments sync', async () => {
    const promoRes = await requestJson('/admin/promotions', {
      method: 'POST',
      token: managerToken,
      body: {
        code: 'LUSSO10',
        name: '10% Italian Dolce Offer',
        discountType: 'percentage',
        discountValue: 10,
        minOrderEtb: 500,
        maxUses: 20,
        isActive: true,
      },
    });
    assert.equal(promoRes.status, 201);

    const orderRes = await requestJson('/orders', {
      method: 'POST',
      body: {
        customerName: 'Yonas Kebede',
        phoneNumber: '0911776655',
        email: 'yonas@example.com',
        fulfillmentMethod: 'pickup',
        promotionCode: 'LUSSO10',
        items: [
          {
            productId: '22222222-2222-4222-8222-222222222201', // Red Velvet = 520 ETB
            quantity: 2, // subtotal 1040 -> 10% = 104 discount -> total 936 ETB
          },
        ],
      },
    });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.json.data.subtotalEtb, 1040);
    assert.equal(orderRes.json.data.discountEtb, 104);
    assert.equal(orderRes.json.data.totalEtb, 936);
    const orderId = orderRes.json.data.id;

    // Cashier confirms order, kitchen prepares and marks ready, cashier completes
    const confirmRes = await requestJson(`/orders/${orderId}/status`, {
      method: 'PATCH',
      token: cashierToken,
      body: { status: 'confirmed' },
    });
    assert.equal(confirmRes.status, 200);

    // Cashier cannot set 'preparing'
    const cashierPrepRes = await requestJson(`/orders/${orderId}/status`, {
      method: 'PATCH',
      token: cashierToken,
      body: { status: 'preparing' },
    });
    assert.equal(cashierPrepRes.status, 403);

    const prepRes = await requestJson(`/orders/${orderId}/status`, {
      method: 'PATCH',
      token: kitchenToken,
      body: { status: 'preparing' },
    });
    assert.equal(prepRes.status, 200);

    // Kitchen cannot mark completed directly from preparing (invalid transition + forbidden role)
    const kitchenCompleteRes = await requestJson(`/orders/${orderId}/status`, {
      method: 'PATCH',
      token: kitchenToken,
      body: { status: 'completed' },
    });
    assert.equal(kitchenCompleteRes.status, 403);

    await requestJson(`/orders/${orderId}/status`, {
      method: 'PATCH',
      token: kitchenToken,
      body: { status: 'ready' },
    });

    const completeRes = await requestJson(`/orders/${orderId}/status`, {
      method: 'PATCH',
      token: cashierToken,
      body: { status: 'completed' },
    });
    assert.equal(completeRes.status, 200);

    // Record & verify full payment
    const payRes = await requestJson('/payments', {
      method: 'POST',
      token: cashierToken,
      body: {
        orderId,
        paymentMethod: 'CBE',
        amountPaidEtb: 936,
        paymentReference: 'CBE-998877',
      },
    });
    assert.equal(payRes.status, 201);

    const verifyCbeRes = await requestJson(`/payments/${payRes.json.data.id}/verify`, {
      method: 'PATCH',
      token: ownerToken,
      body: { verificationStatus: 'verified' },
    });
    assert.equal(verifyCbeRes.status, 200);

    // Customer listing & reports accuracy
    const customersRes = await requestJson('/admin/customers?search=Yonas', {
      token: cashierToken,
    });
    assert.equal(customersRes.status, 200);
    assert.equal(customersRes.json.data.length, 1);
    assert.equal(customersRes.json.data[0].totalSpendingEtb, 936);

    const reportsRes = await requestJson('/admin/reports?groupBy=daily', {
      token: managerToken,
    });
    assert.equal(reportsRes.status, 200);
    assert.equal(reportsRes.json.data.salesReport.summary.totalOrderValueEtb, 936);
    assert.equal(reportsRes.json.data.salesReport.summary.verifiedRevenueEtb, 936);
  });

  it('manages inventory ingredients, stock transactions, recipes, staff, CMS, settings & immutable logs', async () => {
    const ingRes = await requestJson('/admin/inventory/ingredients', {
      method: 'POST',
      token: inventoryToken,
      body: {
        sku: 'ING-VAN-099',
        name: 'Madagascar Vanilla Bean Paste',
        unit: 'kg',
        currentStock: 4,
        reorderLevel: 2,
        unitCostEtb: 4200,
      },
    });
    assert.equal(ingRes.status, 201);
    const ingId = ingRes.json.data.id;

    // Usage reducing stock below reorderLevel triggers low-stock notification
    const txRes = await requestJson('/admin/inventory/transactions', {
      method: 'POST',
      token: inventoryToken,
      body: {
        ingredientId: ingId,
        transactionType: 'usage',
        quantityDelta: -3,
        notes: 'Weekend tiramisu batch',
      },
    });
    assert.equal(txRes.status, 201);
    assert.equal(txRes.json.data.ingredient.currentStock, 1);
    assert.equal(txRes.json.data.ingredient.status, 'low_stock');

    const notifsRes = await requestJson('/admin/notifications', { token: inventoryToken });
    assert.equal(notifsRes.status, 200);
    assert.ok(notifsRes.json.data.some((n: any) => n.title.includes('Low Stock Alert')));

    // Recipe linking
    const recipeRes = await requestJson('/admin/recipes', {
      method: 'POST',
      token: inventoryToken,
      body: {
        productId: '22222222-2222-4222-8222-222222222201',
        ingredientId: ingId,
        quantityRequired: 0.05,
      },
    });
    assert.equal(recipeRes.status, 201);

    // Owner creates new staff member
    const staffCreate = await requestJson('/admin/staff', {
      method: 'POST',
      token: ownerToken,
      body: {
        email: 'new.cashier@lussopastry.et',
        password: 'StaffPassword!2026',
        fullName: 'Tigist Haile',
        phone: '0911554433',
        roles: ['cashier'],
      },
    });
    assert.equal(staffCreate.status, 201);

    // CMS update reflects directly in /api/settings/public
    const cmsUpdate = await requestJson('/admin/cms', {
      method: 'PUT',
      token: managerToken,
      body: {
        cmsContent: {
          announcementEnabled: true,
          announcementText: 'Fresh Pistachio Tiramisu baked daily at Summit Fiyel Bet.',
        },
        contactInfo: {
          phoneLabel: '+251 11 000 1234',
        },
      },
    });
    assert.equal(cmsUpdate.status, 200);

    const publicSettings = await requestJson('/settings/public');
    assert.equal(publicSettings.status, 200);
    assert.equal(publicSettings.json.data.cms_content.announcementEnabled, true);
    assert.equal(publicSettings.json.data.contact_info.phoneLabel, '+251 11 000 1234');

    // Activity logs returned immutably for manager/owner
    const logsRes = await requestJson('/admin/activity-logs', { token: ownerToken });
    assert.equal(logsRes.status, 200);
    assert.ok(logsRes.json.data.length >= 5);
  });
});

