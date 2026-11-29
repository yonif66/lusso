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

describe('Build 4 Complete Operational Management Suite', () => {
  let ownerToken = '';
  let managerToken = '';
  let cashierToken = '';
  let kitchenToken = '';
  let inventoryToken = '';
  let store: LocalDevelopmentStore;

  before(async () => {
    store = new LocalDevelopmentStore();
    setStoreForTesting(store);

    const app = createApiApp();
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind Build 4 test HTTP server.');
    }
    baseUrl = `http://127.0.0.1:${address.port}/api`;

    const [ownerRes, managerRes, cashierRes, kitchenRes, inventoryRes] = await Promise.all([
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
    ]);

    ownerToken = ownerRes.json.data.accessToken;
    managerToken = managerRes.json.data.accessToken;
    cashierToken = cashierRes.json.data.accessToken;
    kitchenToken = kitchenRes.json.data.accessToken;
    inventoryToken = inventoryRes.json.data.accessToken;
  });

  after(async () => {
    setStoreForTesting(null);
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  });

  it('1. manages ingredient categories, suppliers CRUD/archive, unit conversions, movement types & stock safety', async () => {
    const catRes = await requestJson('/admin/inventory/categories', {
      method: 'POST',
      token: inventoryToken,
      body: {
        name: 'Artisan Sweeteners',
        description: 'Specialty organic honey and refined pastry sugars.',
      },
    });
    assert.equal(catRes.status, 201);
    const categoryId = catRes.json.data.id;

    const supRes = await requestJson('/admin/inventory/suppliers', {
      method: 'POST',
      token: inventoryToken,
      body: {
        name: 'Bole Creamery Imports',
        contactPerson: 'Hanna Tesfaye',
        phone: '0911223344',
        email: 'orders@bolecreamery.et',
        address: 'Bole Sub-City, Addis Ababa',
      },
    });
    assert.equal(supRes.status, 201);
    const supplierId = supRes.json.data.id;

    // Create ingredient stored in kg
    const ingRes = await requestJson('/admin/inventory/ingredients', {
      method: 'POST',
      token: inventoryToken,
      body: {
        sku: 'ING-COCOA-B4',
        name: 'Valrhona Pastry Cocoa',
        categoryId,
        supplierId,
        unit: 'kg',
        currentStock: 2,
        reorderLevel: 1,
        reorderQuantity: 5,
        unitCostEtb: 1800,
        storageInfo: 'Dry Pantry Shelf B2',
      },
    });
    assert.equal(ingRes.status, 201);
    const ingredientId = ingRes.json.data.id;
    assert.equal(ingRes.json.data.categoryName, 'Artisan Sweeteners');
    assert.equal(ingRes.json.data.supplierName, 'Bole Creamery Imports');

    // Unit conversion: receive 500 g -> +0.5 kg => 2.5 kg
    const receivedTx = await requestJson('/admin/inventory/transactions', {
      method: 'POST',
      token: inventoryToken,
      body: {
        ingredientId,
        transactionType: 'received',
        quantityDelta: 500,
        unit: 'g',
        referenceNumber: 'PO-2026-88',
        idempotencyKey: 'tx-idemp-b4-001',
        notes: 'Delivered afternoon batch',
      },
    });
    assert.equal(receivedTx.status, 201);
    assert.equal(receivedTx.json.data.transaction.quantityDelta, 0.5);
    assert.equal(receivedTx.json.data.transaction.previousStock, 2);
    assert.equal(receivedTx.json.data.transaction.newStock, 2.5);
    assert.equal(receivedTx.json.data.ingredient.currentStock, 2.5);

    // Duplicate idempotency key does NOT re-apply stock delta
    const retryTx = await requestJson('/admin/inventory/transactions', {
      method: 'POST',
      token: inventoryToken,
      body: {
        ingredientId,
        transactionType: 'received',
        quantityDelta: 500,
        unit: 'g',
        referenceNumber: 'PO-2026-88',
        idempotencyKey: 'tx-idemp-b4-001',
      },
    });
    assert.equal(retryTx.status, 201);
    assert.equal(retryTx.json.data.ingredient.currentStock, 2.5);

    // Incompatible unit (ml on kg ingredient) -> 400
    const badUnitTx = await requestJson('/admin/inventory/transactions', {
      method: 'POST',
      token: inventoryToken,
      body: {
        ingredientId,
        transactionType: 'damaged',
        quantityDelta: -100,
        unit: 'ml',
      },
    });
    assert.equal(badUnitTx.status, 400);
    assert.equal(badUnitTx.json.error.code, 'INCOMPATIBLE_UNITS');

    // Damaged & expired movements reduce stock and appear in filtered transactions
    const damagedTx = await requestJson('/admin/inventory/transactions', {
      method: 'POST',
      token: inventoryToken,
      body: {
        ingredientId,
        transactionType: 'damaged',
        quantityDelta: -250,
        unit: 'g',
        notes: 'Torn inner foil',
      },
    });
    assert.equal(damagedTx.status, 201);
    assert.equal(damagedTx.json.data.ingredient.currentStock, 2.25);

    // Prevent negative stock when allowNegativeStockOnManualAdjustment is false -> 409
    const negativeTx = await requestJson('/admin/inventory/transactions', {
      method: 'POST',
      token: inventoryToken,
      body: {
        ingredientId,
        transactionType: 'expired',
        quantityDelta: -10,
        unit: 'kg',
      },
    });
    assert.equal(negativeTx.status, 409);

    // Archive ingredient & supplier cleanly
    const archiveIng = await requestJson(`/admin/inventory/ingredients/${ingredientId}`, {
      method: 'PUT',
      token: inventoryToken,
      body: { isActive: false },
    });
    assert.equal(archiveIng.status, 200);
    assert.equal(archiveIng.json.data.status, 'archived');

    const archiveSup = await requestJson(`/admin/inventory/suppliers/${supplierId}`, {
      method: 'PUT',
      token: inventoryToken,
      body: { isActive: false },
    });
    assert.equal(archiveSup.status, 200);
    assert.equal(archiveSup.json.data.isActive, false);
  });

  it('2. supports versioned recipes, unit-aware incomplete cost handling, and configurable order consumption + cancel reversal', async () => {
    // Ingredient A has cost, Ingredient B lacks unitCostEtb
    const flourRes = await requestJson('/admin/inventory/ingredients', {
      method: 'POST',
      token: inventoryToken,
      body: {
        sku: 'ING-MAS-B4',
        name: 'Mascarpone Cheese Test',
        unit: 'kg',
        currentStock: 10,
        reorderLevel: 2,
        unitCostEtb: 2000,
      },
    });
    assert.equal(flourRes.status, 201);
    const mascarponeId = flourRes.json.data.id;

    const unpricedRes = await requestJson('/admin/inventory/ingredients', {
      method: 'POST',
      token: inventoryToken,
      body: {
        sku: 'ING-UNPRICED-B4',
        name: 'Organic Coffee Liqueur Note',
        unit: 'L',
        currentStock: 5,
        reorderLevel: 1,
        unitCostEtb: null,
      },
    });
    assert.equal(unpricedRes.status, 201);
    const unpricedId = unpricedRes.json.data.id;

    // Create recipe v1 with unpriced ingredient -> costSummary.isCostComplete === false & null margin
    const productId = '22222222-2222-4222-8222-222222222202'; // Lusso Classic Tiramisu (430 ETB)
    const createRecipe = await requestJson('/admin/recipes/detailed', {
      method: 'POST',
      token: inventoryToken,
      body: {
        name: 'Lusso Classic Tiramisu Batch',
        productId,
        preparationInstructions: 'Whip mascarpone gently and layer dipped ladyfingers.',
        yieldQuantity: 2,
        yieldUnit: 'portion',
        estimatedPrepMinutes: 35,
        status: 'draft',
        ingredients: [
          { ingredientId: mascarponeId, quantity: 500, unit: 'g' }, // 0.5 kg * 2000 = 1000 ETB
          { ingredientId: unpricedId, quantity: 100, unit: 'ml' }, // unpriced
        ],
      },
    });
    assert.equal(createRecipe.status, 201);
    const recipeId = createRecipe.json.data.id;
    const v1 = createRecipe.json.data.versions[0];
    assert.equal(v1.versionNumber, 1);
    assert.equal(v1.costSummary.isCostComplete, false);
    assert.equal(v1.costSummary.costPerUnitEtb, null);
    assert.equal(v1.costSummary.estimatedGrossMarginEtb, null);
    assert.deepEqual(v1.costSummary.missingCostIngredientNames, ['Organic Coffee Liqueur Note']);

    // Kitchen staff can read detailed recipes but cannot mutate them
    const kitchenRead = await requestJson('/admin/recipes/detailed', { token: kitchenToken });
    assert.equal(kitchenRead.status, 200);
    const kitchenWrite = await requestJson(`/admin/recipes/detailed/${recipeId}/versions`, {
      method: 'POST',
      token: kitchenToken,
      body: {
        preparationInstructions: 'Unauthorized edit',
        yieldQuantity: 1,
        yieldUnit: 'portion',
        ingredients: [{ ingredientId: mascarponeId, quantity: 200, unit: 'g' }],
      },
    });
    assert.equal(kitchenWrite.status, 403);

    // Create approved v2 with full pricing and activate it (v1 history stays preserved!)
    const v2Res = await requestJson(`/admin/recipes/detailed/${recipeId}/versions`, {
      method: 'POST',
      token: inventoryToken,
      body: {
        preparationInstructions: 'Approved v2: 200 g mascarpone yields 2 portions (200 ETB/portion).',
        yieldQuantity: 2,
        yieldUnit: 'portion',
        status: 'approved',
        activate: true,
        ingredients: [{ ingredientId: mascarponeId, quantity: 200, unit: 'g' }], // 0.2 kg * 2000 = 400 ETB total / 2 = 200 ETB per portion
      },
    });
    assert.equal(v2Res.status, 201);
    assert.equal(v2Res.json.data.versions.length, 2);
    const v2 = v2Res.json.data.versions.find((v: any) => v.versionNumber === 2);
    assert.equal(v2.isActive, true);
    assert.equal(v2.costSummary.isCostComplete, true);
    assert.equal(v2.costSummary.totalKnownCostEtb, 400);
    assert.equal(v2.costSummary.costPerUnitEtb, 200);
    assert.equal(v2.costSummary.estimatedGrossMarginEtb, 230); // 430 - 200

    // Mark recipe approved
    await requestJson(`/admin/recipes/detailed/${recipeId}`, {
      method: 'PATCH',
      token: inventoryToken,
      body: { status: 'approved' },
    });

    // Enable automatic stock consumption on order_confirmed
    const setTrigger = await requestJson('/admin/settings', {
      method: 'PUT',
      token: managerToken,
      body: {
        settingKey: 'inventory_settings',
        settingValue: {
          stockDeductionTrigger: 'order_confirmed',
          reverseStockOnOrderCancel: true,
          allowNegativeStockOnManualAdjustment: false,
          lowStockAlertThresholdMode: 'per_ingredient_reorder_level',
        },
        isPublic: false,
      },
    });
    assert.equal(setTrigger.status, 200);

    // Place order for 3 Classic Tiramisu -> recipe uses 0.2 kg per 2 portions => 0.1 kg/portion * 3 = 0.3 kg
    const orderRes = await requestJson('/orders', {
      method: 'POST',
      body: {
        customerName: 'Dawit Bekele',
        phoneNumber: '0911887766',
        fulfillmentMethod: 'pickup',
        items: [{ productId, quantity: 3 }],
      },
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.json.data.id;

    // Confirming order deducts 0.3 kg (10 -> 9.7)
    const confirmRes = await requestJson(`/orders/${orderId}/status`, {
      method: 'PATCH',
      token: cashierToken,
      body: { status: 'confirmed' },
    });
    assert.equal(confirmRes.status, 200);

    let listIng = await requestJson('/admin/inventory/ingredients', { token: inventoryToken });
    let mascAfterConfirm = listIng.json.data.find((i: any) => i.id === mascarponeId);
    assert.equal(mascAfterConfirm.currentStock, 9.7);

    // Cancelling order reverses the deduction back to 10 kg via 'return' movement
    const cancelRes = await requestJson(`/orders/${orderId}/status`, {
      method: 'PATCH',
      token: cashierToken,
      body: { status: 'cancelled' },
    });
    assert.equal(cancelRes.status, 200);

    listIng = await requestJson('/admin/inventory/ingredients', { token: inventoryToken });
    mascAfterConfirm = listIng.json.data.find((i: any) => i.id === mascarponeId);
    assert.equal(mascAfterConfirm.currentStock, 10);

    // Duplicate recipe -> creates draft clone
    const dupRes = await requestJson(`/admin/recipes/detailed/${recipeId}/duplicate`, {
      method: 'POST',
      token: inventoryToken,
      body: { name: 'Lusso Classic Tiramisu Holiday Edition' },
    });
    assert.equal(dupRes.status, 201);
    assert.equal(dupRes.json.data.status, 'draft');

    // Reset trigger back to disabled
    await requestJson('/admin/settings', {
      method: 'PUT',
      token: managerToken,
      body: {
        settingKey: 'inventory_settings',
        settingValue: {
          stockDeductionTrigger: 'disabled',
          reverseStockOnOrderCancel: true,
          allowNegativeStockOnManualAdjustment: false,
          lowStockAlertThresholdMode: 'per_ingredient_reorder_level',
        },
        isPublic: false,
      },
    });
  });

  it('3. verifies customer segmentation, preference updates, and verified guest-to-registered association', async () => {
    // Register target customer account & create their customer record (0 orders -> 'no_orders' segment)
    const reg = await requestJson('/auth/register', {
      method: 'POST',
      body: {
        email: 'alazar.reg@example.com',
        password: 'PastryUser!2026',
        fullName: 'Alazar Mekonnen',
        phone: '0911550011',
      },
    });
    assert.equal(reg.status, 201);
    const regCustCreate = await requestJson('/customers', {
      method: 'POST',
      token: reg.json.data.accessToken,
      body: {
        fullName: 'Alazar Mekonnen',
        phone: '0911550011',
        email: 'alazar.reg@example.com',
      },
    });
    assert.equal(regCustCreate.status, 201);

    // Guest places an order with a different phone number
    const guestOrder = await requestJson('/orders', {
      method: 'POST',
      body: {
        customerName: 'Alazar Guest Phone',
        phoneNumber: '0922550099',
        fulfillmentMethod: 'delivery',
        deliveryAddress: 'Bole Medhanialem, House 12',
        items: [{ productId: '22222222-2222-4222-8222-222222222201', quantity: 1 }],
      },
    });
    assert.equal(guestOrder.status, 201);

    const customersRes = await requestJson('/admin/customers', { token: cashierToken });
    assert.equal(customersRes.status, 200);
    const registeredCust = customersRes.json.data.find((c: any) => c.email === 'alazar.reg@example.com');
    const guestCust = customersRes.json.data.find((c: any) => c.phone.includes('922550099'));
    assert.ok(registeredCust);
    assert.ok(guestCust);
    assert.equal(registeredCust.isRegistered, true);
    assert.equal(registeredCust.customerSegment, 'no_orders');
    assert.equal(guestCust.isRegistered, false);
    assert.equal(guestCust.customerSegment, 'new');

    // Update customer contact preferences and status
    const updCust = await requestJson(`/customers/${registeredCust.id}`, {
      method: 'PUT',
      token: cashierToken,
      body: {
        status: 'active',
        contactPreferences: { allowPhoneContact: true, allowEmailContact: true },
      },
    });
    assert.equal(updCust.status, 200);
    assert.equal(updCust.json.data.contactPreferences.allowEmailContact, true);

    // Block registered-to-registered merge (SOURCE_IS_REGISTERED) -> 409
    const blockedMerge = await requestJson('/admin/customers/associate', {
      method: 'POST',
      token: cashierToken,
      body: {
        guestCustomerId: registeredCust.id,
        targetCustomerId: guestCust.id,
        verificationNote: 'Invalid direction test',
      },
    });
    assert.equal(blockedMerge.status, 409);

    // Associate guest record into registered customer
    const assocRes = await requestJson('/admin/customers/associate', {
      method: 'POST',
      token: cashierToken,
      body: {
        guestCustomerId: guestCust.id,
        targetCustomerId: registeredCust.id,
        verificationNote: 'Verified secondary phone in-person at pickup counter.',
      },
    });
    assert.equal(assocRes.status, 200);
    assert.equal(assocRes.json.data.reassignedOrdersCount, 1);
    assert.equal(assocRes.json.data.targetCustomer.totalOrders, 1);
  });

  it('4. enforces scoped promotions, maxDiscountEtb cap, maxUsesPerCustomer, storefront validation & immutable snapshot', async () => {
    // Category-scoped promotion on Cakes ('11111111-1111-4111-8111-111111111102') capped at 100 ETB, 1 use per customer
    const cakesCategoryId = '11111111-1111-4111-8111-111111111102';
    const operaCakeId = '22222222-2222-4222-8222-222222222209'; // Opera Cake = 450 ETB (Cakes)
    const classicTiramisuId = '22222222-2222-4222-8222-222222222202'; // Tiramisu = 430 ETB (Tiramisu)

    const createPromo = await requestJson('/admin/promotions', {
      method: 'POST',
      token: managerToken,
      body: {
        code: 'CAKECAP25',
        name: '25% Off Cakes (Max 100 ETB)',
        promotionType: 'category_specific',
        discountType: 'percentage',
        discountValue: 25,
        minOrderEtb: 400,
        maxDiscountEtb: 100,
        maxUses: 50,
        maxUsesPerCustomer: 1,
        applicableCategoryIds: [cakesCategoryId],
        isActive: true,
      },
    });
    assert.equal(createPromo.status, 201);
    assert.equal(createPromo.json.data.computedStatus, 'active');

    // Non-matching category item should fail validation cleanly
    const nonMatchingVal = await requestJson('/promotions/validate', {
      method: 'POST',
      body: {
        code: 'CAKECAP25',
        fulfillmentMethod: 'pickup',
        items: [{ productId: classicTiramisuId, quantity: 2 }],
      },
    });
    assert.equal(nonMatchingVal.status, 200);
    assert.equal(nonMatchingVal.json.data.valid, false);

    // Matching Cake x 2 (900 ETB) -> 25% = 225 ETB, capped to 100 ETB!
    const validVal = await requestJson('/promotions/validate', {
      method: 'POST',
      body: {
        code: 'CAKECAP25',
        fulfillmentMethod: 'pickup',
        phoneNumber: '0911665544',
        items: [{ productId: operaCakeId, quantity: 2 }],
      },
    });
    assert.equal(validVal.status, 200);
    assert.equal(validVal.json.data.valid, true);
    assert.equal(validVal.json.data.discountEtb, 100);
    assert.equal(validVal.json.data.estimatedTotalEtb, 800);

    // Submit order -> stores immutable promotionSnapshot
    const promoOrder = await requestJson('/orders', {
      method: 'POST',
      body: {
        customerName: 'Selam Promo Test',
        phoneNumber: '0911665544',
        fulfillmentMethod: 'pickup',
        promotionCode: 'CAKECAP25',
        items: [{ productId: operaCakeId, quantity: 2 }],
      },
    });
    assert.equal(promoOrder.status, 201);
    assert.equal(promoOrder.json.data.discountEtb, 100);
    assert.equal(promoOrder.json.data.totalEtb, 800);
    assert.equal(promoOrder.json.data.promotionSnapshot.code, 'CAKECAP25');
    assert.equal(promoOrder.json.data.promotionSnapshot.discountAppliedEtb, 100);

    // Second order by same customer exceeds maxUsesPerCustomer -> 400
    const repeatOrder = await requestJson('/orders', {
      method: 'POST',
      body: {
        customerName: 'Selam Promo Test',
        phoneNumber: '0911665544',
        fulfillmentMethod: 'pickup',
        promotionCode: 'CAKECAP25',
        items: [{ productId: operaCakeId, quantity: 2 }],
      },
    });
    assert.equal(repeatOrder.status, 400);
  });

  it('5. scopes reports by RBAC, audits settings diffs, redacts secrets, and paginates activity logs', async () => {
    // inventory_staff receives inventory + recipes reports ONLY; financial tabs are null
    const invReports = await requestJson('/admin/reports', { token: inventoryToken });
    assert.equal(invReports.status, 200);
    assert.equal(invReports.json.data.timezone, 'Africa/Addis_Ababa');
    assert.equal(invReports.json.data.currency, 'ETB');
    assert.equal(invReports.json.data.restrictedToInventoryScope, true);
    assert.equal(invReports.json.data.salesReport, null);
    assert.equal(invReports.json.data.promotionsReport, null);
    assert.ok(invReports.json.data.inventoryReport);
    assert.ok(invReports.json.data.inventoryReport.damagedExpiredSummary.damagedEvents >= 1);
    assert.ok(invReports.json.data.recipesReport);
    assert.ok(invReports.json.data.recipesReport.items.length >= 1);

    // Manager receives full reports including promotionsReport, recipesReport, refunded metrics
    const mgrReports = await requestJson('/admin/reports', { token: managerToken });
    assert.equal(mgrReports.status, 200);
    assert.equal(mgrReports.json.data.restrictedToInventoryScope, false);
    assert.ok(mgrReports.json.data.promotionsReport);
    assert.ok(mgrReports.json.data.promotionsReport.totalDiscountGrantedInRangeEtb >= 100);
    assert.equal(typeof mgrReports.json.data.salesReport.summary.refundedAmountEtb, 'number');

    // Update notification_settings & audit before/after diff + secret sanitization
    const updateNotifSettings = await requestJson('/admin/settings', {
      method: 'PUT',
      token: ownerToken,
      body: {
        settingKey: 'notification_settings',
        settingValue: {
          inAppNotificationsEnabled: true,
          smsNotificationsEnabled: false,
          emailNotificationsEnabled: false,
          smsIntegrationStatus: 'inactive_credentials_required',
          emailIntegrationStatus: 'inactive_credentials_required',
          webhookSecret: 'super-secret-value-should-be-redacted',
        },
        isPublic: false,
      },
    });
    assert.equal(updateNotifSettings.status, 200);

    // Verify paginated + filtered activity logs with diff & redacted secret
    const logsRes = await requestJson('/admin/activity-logs?module=settings&limit=5&offset=0', {
      token: ownerToken,
    });
    assert.equal(logsRes.status, 200);
    assert.ok(logsRes.json.meta);
    assert.equal(logsRes.json.meta.limit, 5);
    assert.ok(logsRes.json.data.length >= 1);
    const settingsLog = logsRes.json.data.find((l: any) => l.entityId === 'notification_settings');
    assert.ok(settingsLog);
    assert.ok(settingsLog.previousValue);
    assert.equal(settingsLog.newValue.webhookSecret, '[REDACTED]');
  });
});
