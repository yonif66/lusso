import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApiApp } from '../server.ts';
import { setStoreForTesting } from '../server/db/index.ts';
import { LocalDevelopmentStore } from '../server/db/localStore.ts';
import { getTodayAddisDateKey } from '../server/services/closingMath.ts';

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

async function login(email: string, password: string): Promise<string> {
  const res = await requestJson('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.json)}`);
  return res.json.data.accessToken;
}

describe('Ethiopian Multi-Provider Payments, Financial Reporting & Daily Cash Closing Suite', () => {
  let ownerToken = '';
  let managerToken = '';
  let cashierToken = '';
  let kitchenToken = '';
  let classicTiramisuId = '';
  let cashProviderId = '';
  let cbeProviderId = '';
  let awashProviderId = '';
  let telebirrProviderId = '';
  let customDashenId = '';

  const todayAddis = getTodayAddisDateKey();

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

    ownerToken = await login('owner@lussopastry.et', 'LussoOwner!2026');
    managerToken = await login('manager@lussopastry.et', 'LussoManager!2026');
    cashierToken = await login('cashier@lussopastry.et', 'LussoCashier!2026');
    kitchenToken = await login('prep@lussopastry.et', 'LussoKitchen!2026');

    const prodRes = await requestJson('/products/classic-tiramisu');
    assert.equal(prodRes.status, 200);
    classicTiramisuId = prodRes.json.data.id;

    const provRes = await requestJson('/admin/payment-providers', { token: ownerToken });
    assert.equal(provRes.status, 200);
    const providers = provRes.json.data as Array<Record<string, any>>;
    cashProviderId = providers.find((p) => p.code === 'cash')!.id;
    cbeProviderId = providers.find((p) => p.code === 'cbe')!.id;
    awashProviderId = providers.find((p) => p.code === 'awash_bank')!.id;
    telebirrProviderId = providers.find((p) => p.code === 'telebirr')!.id;
    assert.ok(cashProviderId && cbeProviderId && awashProviderId && telebirrProviderId);
  });

  after(async () => {
    setStoreForTesting(null);
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  });

  async function createOrder(quantity = 2): Promise<{ id: string; totalEtb: number; orderReference: string }> {
    const res = await requestJson('/orders', {
      method: 'POST',
      body: {
        customerName: 'Abebe Bikila',
        phoneNumber: '+251911223344',
        fulfillmentMethod: 'pickup',
        items: [{ productId: classicTiramisuId, quantity }],
      },
    });
    assert.equal(res.status, 201);
    return {
      id: res.json.data.id,
      totalEtb: res.json.data.totalEtb,
      orderReference: res.json.data.orderReference,
    };
  }

  it('Scenario 1 & 2: Physical Cash auto-confirms at counter while CBE/Awash/Telebirr enter pending verification', async () => {
    const cashOrder = await createOrder(1); // 430 ETB
    const cashPay = await requestJson('/payments', {
      method: 'POST',
      token: cashierToken,
      body: {
        orderId: cashOrder.id,
        providerId: cashProviderId,
        amountPaidEtb: cashOrder.totalEtb,
      },
    });
    assert.equal(cashPay.status, 201);
    assert.equal(cashPay.json.data.paymentCategory, 'cash');
    assert.equal(cashPay.json.data.verification.verificationStatus, 'verified');

    const cashOrderCheck = await requestJson(`/orders/${cashOrder.id}`, { token: cashierToken });
    assert.equal(cashOrderCheck.json.data.paymentStatus, 'paid');

    // Electronic CBE order starts pending verification
    const cbeOrder = await createOrder(2); // 860 ETB
    const cbePay = await requestJson('/payments', {
      method: 'POST',
      token: cashierToken,
      body: {
        orderId: cbeOrder.id,
        providerId: cbeProviderId,
        amountPaidEtb: cbeOrder.totalEtb,
        paymentReference: 'FT26324CBE001',
      },
    });
    assert.equal(cbePay.status, 201);
    assert.equal(cbePay.json.data.paymentCategory, 'bank_transfer');
    assert.equal(cbePay.json.data.verification.verificationStatus, 'pending');

    const cbeOrderCheck = await requestJson(`/orders/${cbeOrder.id}`, { token: cashierToken });
    assert.equal(cbeOrderCheck.json.data.paymentStatus, 'pending');
  });

  it('Scenario 3 & 4: RBAC blocks Cashiers from electronic verify, Managers verify electronic, Cashiers blocked from closing approval', async () => {
    const awashOrder = await createOrder(2); // 860 ETB
    const awashPay = await requestJson('/payments', {
      method: 'POST',
      token: cashierToken,
      body: {
        orderId: awashOrder.id,
        providerId: awashProviderId,
        amountPaidEtb: awashOrder.totalEtb,
        paymentReference: 'AWASH-771122',
      },
    });
    assert.equal(awashPay.status, 201);
    const awashPayId = awashPay.json.data.id;

    // Cashier blocked -> 403
    const cashierAttempt = await requestJson(`/payments/${awashPayId}/verify`, {
      method: 'PATCH',
      token: cashierToken,
      body: { verificationStatus: 'verified' },
    });
    assert.equal(cashierAttempt.status, 403);

    // Kitchen blocked -> 403
    const kitchenAttempt = await requestJson(`/payments/${awashPayId}/verify`, {
      method: 'PATCH',
      token: kitchenToken,
      body: { verificationStatus: 'verified' },
    });
    assert.equal(kitchenAttempt.status, 403);

    // Manager succeeds -> 200
    const managerVerify = await requestJson(`/payments/${awashPayId}/verify`, {
      method: 'PATCH',
      token: managerToken,
      body: { verificationStatus: 'verified', verificationNotes: 'Awash statement matched' },
    });
    assert.equal(managerVerify.status, 200);
    assert.equal(managerVerify.json.data.verification.verificationStatus, 'verified');
  });

  it('Scenario 5: Owner creates custom bank provider (Dashen Bank), processes payment & sees it dynamically in reports', async () => {
    // Cashier cannot create provider
    const cashierCreateProv = await requestJson('/admin/payment-providers', {
      method: 'POST',
      token: cashierToken,
      body: {
        code: 'dashen_bank',
        name: 'Dashen Bank',
        category: 'bank_transfer',
      },
    });
    assert.equal(cashierCreateProv.status, 403);

    // Owner creates Dashen Bank
    const createProv = await requestJson('/admin/payment-providers', {
      method: 'POST',
      token: ownerToken,
      body: {
        code: 'dashen_bank',
        name: 'Dashen Bank',
        category: 'bank_transfer',
        requiresReference: true,
        requiresVerification: true,
        instructions: 'Account 0192837465',
      },
    });
    assert.equal(createProv.status, 201);
    customDashenId = createProv.json.data.id;

    const order = await createOrder(1); // 430 ETB
    const payRes = await requestJson('/payments', {
      method: 'POST',
      token: cashierToken,
      body: {
        orderId: order.id,
        providerId: customDashenId,
        amountPaidEtb: 430,
        paymentReference: 'DASHEN-889900',
      },
    });
    assert.equal(payRes.status, 201);

    const verifyRes = await requestJson(`/payments/${payRes.json.data.id}/verify`, {
      method: 'PATCH',
      token: ownerToken,
      body: { verificationStatus: 'verified' },
    });
    assert.equal(verifyRes.status, 200);

    const reportsRes = await requestJson(`/admin/reports?reportDate=${todayAddis}`, {
      token: managerToken,
    });
    assert.equal(reportsRes.status, 200);
    const dashenRow = reportsRes.json.data.dailyReport.providerBreakdown.find(
      (p: any) => p.providerCode === 'dashen_bank'
    );
    assert.ok(dashenRow, 'Dashen Bank should appear dynamically in dailyReport.providerBreakdown');
    assert.equal(dashenRow.netVerifiedEtb, 430);
  });

  it('Scenario 6, 7 & 8: Split multi-provider payments, partial payment balances & overpayment 409 rejection', async () => {
    const order = await createOrder(3); // 1290 ETB

    // Pay 500 ETB via Cash (auto-confirmed)
    const split1 = await requestJson('/payments', {
      method: 'POST',
      token: cashierToken,
      body: {
        orderId: order.id,
        providerId: cashProviderId,
        amountPaidEtb: 500,
      },
    });
    assert.equal(split1.status, 201);

    const afterSplit1 = await requestJson(`/orders/${order.id}`, { token: cashierToken });
    assert.equal(afterSplit1.json.data.paymentStatus, 'partially_paid');

    // Attempting overpayment (remaining is 790 ETB, try 850 ETB) -> 409
    const overpay = await requestJson('/payments', {
      method: 'POST',
      token: cashierToken,
      body: {
        orderId: order.id,
        providerId: telebirrProviderId,
        amountPaidEtb: 850,
        paymentReference: 'TB-OVER-1',
      },
    });
    assert.equal(overpay.status, 409);

    // Pay remaining 790 ETB via Telebirr & Owner verifies -> paid
    const split2 = await requestJson('/payments', {
      method: 'POST',
      token: cashierToken,
      body: {
        orderId: order.id,
        providerId: telebirrProviderId,
        amountPaidEtb: 790,
        paymentReference: 'TB-SPLIT-790',
      },
    });
    assert.equal(split2.status, 201);

    const verifySplit2 = await requestJson(`/payments/${split2.json.data.id}/verify`, {
      method: 'PATCH',
      token: ownerToken,
      body: { verificationStatus: 'verified' },
    });
    assert.equal(verifySplit2.status, 200);

    const afterSplit2 = await requestJson(`/orders/${order.id}`, { token: cashierToken });
    assert.equal(afterSplit2.json.data.paymentStatus, 'paid');
  });

  it('Scenario 9: Full & partial refunds update order status, provider net collections, and cash drawer', async () => {
    const order = await createOrder(2); // 860 ETB
    const cashPay = await requestJson('/payments', {
      method: 'POST',
      token: cashierToken,
      body: {
        orderId: order.id,
        providerId: cashProviderId,
        amountPaidEtb: 860,
      },
    });
    assert.equal(cashPay.status, 201);
    const payId = cashPay.json.data.id;

    // Cashier cannot refund -> 403
    const cashierRefund = await requestJson(`/payments/${payId}/refund`, {
      method: 'POST',
      token: cashierToken,
      body: { amountEtb: 200, refundType: 'partial_refund', reason: 'Test' },
    });
    assert.equal(cashierRefund.status, 403);

    // Manager partial refund 260 ETB -> order partially_refunded
    const partRefund = await requestJson(`/payments/${payId}/refund`, {
      method: 'POST',
      token: managerToken,
      body: { amountEtb: 260, refundType: 'partial_refund', reason: 'Missing pastry item' },
    });
    assert.equal(partRefund.status, 201);
    assert.equal(partRefund.json.data.payment.paymentStatus, 'partially_refunded');

    const ordAfterPart = await requestJson(`/orders/${order.id}`, { token: managerToken });
    assert.equal(ordAfterPart.json.data.paymentStatus, 'partially_refunded');

    // Remaining 600 ETB refund -> order refunded
    const fullRefund = await requestJson(`/payments/${payId}/refund`, {
      method: 'POST',
      token: ownerToken,
      body: { amountEtb: 600, refundType: 'refund', reason: 'Full customer cancellation' },
    });
    assert.equal(fullRefund.status, 201);
    assert.equal(fullRefund.json.data.payment.paymentStatus, 'refunded');

    const ordAfterFull = await requestJson(`/orders/${order.id}`, { token: ownerToken });
    assert.equal(ordAfterFull.json.data.paymentStatus, 'refunded');
  });

  it('Scenario 10, 11, 12 & 13: Register session, cash vs electronic expenses, cash drop, closing math, Owner approval lock & adjustments', async () => {
    // Open cashier register session with 1000 ETB float
    const openSessionRes = await requestJson('/admin/closing/sessions', {
      method: 'POST',
      token: cashierToken,
      body: {
        businessDate: todayAddis,
        openingFloatEtb: 1000,
        notes: 'Morning drawer float',
      },
    });
    assert.equal(openSessionRes.status, 201);
    const sessionId = openSessionRes.json.data.id;

    // Record Cash Expense (150 ETB) and CBE Electronic Expense (500 ETB - must NOT affect physical cash drawer)
    const cashExp = await requestJson('/admin/expenses', {
      method: 'POST',
      token: cashierToken,
      body: {
        expenseDate: todayAddis,
        category: 'ingredients',
        description: 'Fresh milk from counter drawer',
        amountEtb: 150,
        providerId: cashProviderId,
      },
    });
    assert.equal(cashExp.status, 201);
    assert.equal(cashExp.json.data.paymentCategory, 'cash');

    const cbeExp = await requestJson('/admin/expenses', {
      method: 'POST',
      token: managerToken,
      body: {
        expenseDate: todayAddis,
        category: 'utilities',
        description: 'Electricity bill via CBE transfer',
        amountEtb: 500,
        providerId: cbeProviderId,
        referenceNumber: 'CBE-UTIL-500',
      },
    });
    assert.equal(cbeExp.status, 201);
    assert.equal(cbeExp.json.data.paymentCategory, 'bank_transfer');

    // Record Cash Drop (200 ETB)
    const cashDrop = await requestJson('/admin/closing/cash-movements', {
      method: 'POST',
      token: cashierToken,
      body: {
        sessionId,
        movementType: 'cash_drop',
        amountEtb: 200,
        reason: 'Safe drop',
      },
    });
    assert.equal(cashDrop.status, 201);

    // Check live calculation formula:
    // OpeningFloat (1000) + VerifiedCashSales (430 + 500 + 860 = 1790) + OtherCashIn (0)
    // - CashRefunds (860) - CashExpenses (150) - CashDrops (200) = 1580
    const liveRes = await requestJson(`/admin/closing/live?businessDate=${todayAddis}&dataScope=real`, {
      token: cashierToken,
    });
    assert.equal(liveRes.status, 200);
    const calc = liveRes.json.data.calculations;
    assert.equal(calc.openingFloatEtb, 1000);
    assert.equal(calc.verifiedCashSalesEtb, 1790);
    assert.equal(calc.cashRefundsEtb, 860);
    assert.equal(calc.cashExpensesEtb, 150);
    assert.equal(calc.cashDropsWithdrawalsEtb, 200);
    assert.equal(calc.expectedClosingCashEtb, 1580);

    // Cashier generates closing draft & submits with counted cash 1550 ETB (-30 ETB variance)
    const draftRes = await requestJson('/admin/closing/reports/generate', {
      method: 'POST',
      token: cashierToken,
      body: { businessDate: todayAddis, sessionId, dataScope: 'real' },
    });
    assert.equal(draftRes.status, 201);
    const closingId = draftRes.json.data.id;

    const submitRes = await requestJson(`/admin/closing/reports/${closingId}/submit`, {
      method: 'POST',
      token: cashierToken,
      body: { actualCountedCashEtb: 1550, cashierNotes: '30 ETB small change shortage' },
    });
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.json.data.status, 'submitted');
    assert.equal(submitRes.json.data.cashDifferenceEtb, -30);

    // Cashier blocked from approving -> 403
    const cashierApprove = await requestJson(`/admin/closing/reports/${closingId}/review`, {
      method: 'PATCH',
      token: cashierToken,
      body: { decision: 'approved' },
    });
    assert.equal(cashierApprove.status, 403);

    // Manager blocked from final approve -> 403 (Manager can only request correction)
    const managerApprove = await requestJson(`/admin/closing/reports/${closingId}/review`, {
      method: 'PATCH',
      token: managerToken,
      body: { decision: 'approved' },
    });
    assert.equal(managerApprove.status, 403);

    // Owner authorizes +30 ETB adjustment before locking -> expected becomes 1610 or documented adjustment
    const adjRes = await requestJson(`/admin/closing/reports/${closingId}/adjustments`, {
      method: 'POST',
      token: ownerToken,
      body: {
        adjustmentType: 'cash_correction',
        amountEtb: 30,
        reason: 'Receipt drawer coin reconciliation',
      },
    });
    assert.equal(adjRes.status, 201);
    assert.equal(adjRes.json.data.adjustments.length, 1);

    // Owner approves closing report -> locks snapshot
    const approveRes = await requestJson(`/admin/closing/reports/${closingId}/review`, {
      method: 'PATCH',
      token: ownerToken,
      body: { decision: 'approved', reviewNotes: 'Verified and locked' },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.json.data.status, 'approved');
    assert.ok(approveRes.json.data.snapshotLockedAtIso);

    // Re-submitting locked closing returns 409 CLOSING_LOCKED
    const resubmitLocked = await requestJson(`/admin/closing/reports/${closingId}/submit`, {
      method: 'POST',
      token: cashierToken,
      body: { actualCountedCashEtb: 1580 },
    });
    assert.equal(resubmitLocked.status, 409);
  });

  it('Scenario 13B: Second closing shift on same businessDate opens unlocked without inheriting first approved report', async () => {
    // Open Shift #2 on todayAddis now that Shift #1 is approved & locked
    const shift2Res = await requestJson('/admin/closing/sessions', {
      method: 'POST',
      token: cashierToken,
      body: {
        businessDate: todayAddis,
        openingFloatEtb: 2000,
        notes: 'Afternoon shift drawer float',
      },
    });
    assert.equal(shift2Res.status, 201);
    const shift2Id = shift2Res.json.data.id;
    assert.equal(shift2Res.json.data.status, 'open');

    // Live closing preview without sessionId must pick the open Shift #2 with existingReport === null
    const liveShift2 = await requestJson(`/admin/closing/live?businessDate=${todayAddis}&dataScope=real`, {
      token: cashierToken,
    });
    assert.equal(liveShift2.status, 200);
    assert.equal(liveShift2.json.data.session.id, shift2Id);
    assert.equal(liveShift2.json.data.existingReport, null);
    assert.equal(liveShift2.json.data.calculations.openingFloatEtb, 2000);
    assert.ok(liveShift2.json.data.sessionsForDate.length >= 2);

    // Generating draft for Shift #2 succeeds (not blocked with 409 CLOSING_LOCKED)
    const draft2Res = await requestJson('/admin/closing/reports/generate', {
      method: 'POST',
      token: cashierToken,
      body: { businessDate: todayAddis, sessionId: shift2Id, dataScope: 'real' },
    });
    assert.equal(draft2Res.status, 201);
    assert.equal(draft2Res.json.data.sessionId, shift2Id);

    const submit2Res = await requestJson(`/admin/closing/reports/${draft2Res.json.data.id}/submit`, {
      method: 'POST',
      token: cashierToken,
      body: {
        actualCountedCashEtb: draft2Res.json.data.expectedClosingCashEtb,
        cashierNotes: 'Afternoon shift balanced',
      },
    });
    assert.equal(submit2Res.status, 200);
    assert.equal(submit2Res.json.data.status, 'submitted');

    const approve2Res = await requestJson(`/admin/closing/reports/${draft2Res.json.data.id}/review`, {
      method: 'PATCH',
      token: ownerToken,
      body: { decision: 'approved', reviewNotes: 'Shift 2 verified & locked' },
    });
    assert.equal(approve2Res.status, 200);
    assert.equal(approve2Res.json.data.status, 'approved');
    assert.ok(approve2Res.json.data.snapshotLockedAtIso);

    // Selecting Shift #1 by sessionId returns Shift #1's locked snapshot
    const shift1Id = liveShift2.json.data.sessionsForDate.find((s: any) => s.id !== shift2Id)!.id;
    const liveShift1 = await requestJson(
      `/admin/closing/live?businessDate=${todayAddis}&sessionId=${shift1Id}&dataScope=real`,
      { token: ownerToken }
    );
    assert.equal(liveShift1.status, 200);
    assert.equal(liveShift1.json.data.session.id, shift1Id);
    assert.equal(liveShift1.json.data.existingReport.sessionId, shift1Id);
    assert.equal(liveShift1.json.data.existingReport.status, 'approved');
  });

  it('Scenario 14 & 15: Demo data generation is idempotent, populates reports, and demo-only reset preserves real business records', async () => {
    const beforeRealRes = await requestJson('/admin/demo-data/status', { token: ownerToken });
    assert.equal(beforeRealRes.status, 200);
    const realOrdersBefore = beforeRealRes.json.data.realCounts.orders;
    assert.ok(realOrdersBefore >= 5);

    // Cashier blocked from generating demo data -> 403
    const cashierDemo = await requestJson('/admin/demo-data/generate', {
      method: 'POST',
      token: cashierToken,
      body: { days: 90 },
    });
    assert.equal(cashierDemo.status, 403);

    // Owner generates 90-day demo data (default 720 orders, 210 customers)
    const gen1 = await requestJson('/admin/demo-data/generate', {
      method: 'POST',
      token: ownerToken,
      body: { days: 90, targetOrders: 720, targetCustomers: 210 },
    });
    assert.equal(gen1.status, 201);
    assert.equal(gen1.json.data.hasDemoData, true);
    assert.equal(gen1.json.data.demoCounts.orders, 720);
    assert.ok(gen1.json.data.demoCounts.payments >= 550);
    assert.ok(gen1.json.data.demoCounts.closingReports >= 60);
    assert.equal(gen1.json.data.demoCounts.suppliers, 5);
    assert.equal(gen1.json.data.demoCounts.ingredients, 9);
    assert.equal(gen1.json.data.demoCounts.recipes, 8);

    // Idempotent second call without forceRegenerate keeps exact same count
    const gen2 = await requestJson('/admin/demo-data/generate', {
      method: 'POST',
      token: ownerToken,
      body: { days: 90, targetOrders: 720, targetCustomers: 210 },
    });
    assert.equal(gen2.status, 201);
    assert.equal(gen2.json.data.demoCounts.orders, 720);

    // Dashboard and Financial report honor dataScope filtering (demo vs real)
    const demoDashboard = await requestJson('/admin/dashboard?dataScope=demo', {
      token: ownerToken,
    });
    assert.equal(demoDashboard.status, 200);
    assert.equal(demoDashboard.json.data.stats.totalOrders, 720);
    assert.ok(demoDashboard.json.data.stats.averageOrderValueEtb > 0);
    assert.ok(demoDashboard.json.data.stats.newCustomersToday >= 3);
    assert.ok(demoDashboard.json.data.stats.newCustomers30d > 0);
    assert.ok(demoDashboard.json.data.stats.verifiedPaymentsCount > 0);
    assert.ok(demoDashboard.json.data.recentTransactions.length > 0);

    // Orders expose paymentMethodsSummary
    const ordersRes = await requestJson('/orders?dataScope=demo&limit=20', {
      token: ownerToken,
    });
    assert.equal(ordersRes.status, 200);
    assert.ok(
      ordersRes.json.data.some(
        (o: any) => Array.isArray(o.paymentMethodsSummary) && o.paymentMethodsSummary.length > 0
      )
    );

    // Demo customers use @example.com emails
    const custRes = await requestJson('/admin/customers', { token: ownerToken });
    assert.equal(custRes.status, 200);
    const demoCusts = custRes.json.data.filter((c: any) => c.isDemo);
    assert.ok(demoCusts.length >= 210);
    assert.ok(
      demoCusts.every((c: any) => !c.email || c.email.endsWith('@example.com')),
      'All demo customer emails must use @example.com'
    );

    // Inventory & Recipes: 9 priced demo ingredients with 0-start reconciled stock trails & 8 costed recipes
    const [ingRes, txRes, recRes] = await Promise.all([
      requestJson('/admin/inventory/ingredients', { token: ownerToken }),
      requestJson('/admin/inventory/transactions', { token: ownerToken }),
      requestJson('/admin/recipes/detailed', { token: ownerToken }),
    ]);
    assert.equal(ingRes.status, 200);
    assert.equal(txRes.status, 200);
    assert.equal(recRes.status, 200);

    const demoIngredients = ingRes.json.data.filter((i: any) => i.isDemo);
    assert.equal(demoIngredients.length, 9);
    for (const ing of demoIngredients) {
      assert.ok(ing.unitCostEtb !== null && ing.unitCostEtb > 0);
      const txs = txRes.json.data.filter((t: any) => t.ingredientId === ing.id);
      assert.ok(txs.length >= 1);
      const deltaSum =
        Math.round(txs.reduce((s: number, t: any) => s + Number(t.quantityDelta), 0) * 1000) /
        1000;
      assert.equal(deltaSum, ing.currentStock, `Reconciled stock mismatch for ${ing.sku}`);
    }

    const demoRecipes = recRes.json.data.filter((r: any) => r.isDemo);
    assert.equal(demoRecipes.length, 8);
    assert.ok(
      demoRecipes.every((r: any) => {
        const ver = r.versions.find((v: any) => v.id === r.activeVersionId) || r.versions[0];
        return ver?.costSummary?.isCostComplete === true;
      })
    );

    // Reports expose COGS, Expenses Ledger, Stock Valuation, Stock Movements, and New Customers
    const reportsRes = await requestJson('/admin/reports?dataScope=demo', {
      token: ownerToken,
    });
    assert.equal(reportsRes.status, 200);
    assert.ok(reportsRes.json.data.financialReport.estimatedCogsEtb > 0);
    assert.ok(reportsRes.json.data.financialReport.expensesLedger.length > 0);
    assert.ok(reportsRes.json.data.customersReport.newCustomersInRangeCount > 0);
    assert.ok(reportsRes.json.data.inventoryReport.totalEstimatedStockValueEtb > 0);
    assert.ok(reportsRes.json.data.inventoryReport.stockMovements.length > 0);

    const realDashboard = await requestJson('/admin/dashboard?dataScope=real', {
      token: ownerToken,
    });
    assert.equal(realDashboard.status, 200);
    assert.equal(realDashboard.json.data.stats.totalOrders, realOrdersBefore);

    // Reset Demo Data Only -> removes demo records while preserving all real orders/payments/closings
    const resetRes = await requestJson('/admin/demo-data/reset', {
      method: 'POST',
      token: ownerToken,
    });
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.json.data.hasDemoData, false);
    assert.equal(resetRes.json.data.demoCounts.orders, 0);
    assert.equal(resetRes.json.data.demoCounts.payments, 0);
    assert.equal(resetRes.json.data.demoCounts.suppliers, 0);
    assert.equal(resetRes.json.data.demoCounts.ingredients, 0);
    assert.equal(resetRes.json.data.demoCounts.recipes, 0);
    assert.equal(resetRes.json.data.realCounts.orders, realOrdersBefore);
  });

  it('Scenario 16: LocalDevelopmentStore persists snapshots across restarts and respects demoAutoSeedDisabled', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lusso-store-test-'));
    const snapshotPath = path.join(tmpDir, 'store.json');

    try {
      const store1 = new LocalDevelopmentStore({
        autoSeedDemo: true,
        persistenceFilePath: snapshotPath,
      });
      const status1 = await store1.getDemoDataStatus();
      assert.equal(status1.hasDemoData, true);
      assert.ok(status1.demoCounts.orders >= 360);
      assert.equal(status1.demoCounts.suppliers, 5);
      assert.equal(status1.demoCounts.ingredients, 9);
      assert.equal(status1.demoCounts.recipes, 8);
      assert.ok(fs.existsSync(snapshotPath), 'Snapshot file should exist after auto-seed');

      await store1.createCustomer({
        fullName: 'Real Persistent Walk-In',
        phone: '+251911223344',
        email: 'persistent.real@example.com',
      });

      // Reload into fresh store instance -> both demo and real records survive restart
      const store2 = new LocalDevelopmentStore({
        autoSeedDemo: true,
        persistenceFilePath: snapshotPath,
      });
      const status2 = await store2.getDemoDataStatus();
      assert.equal(status2.hasDemoData, true);
      assert.equal(status2.demoCounts.orders, status1.demoCounts.orders);
      const persistedCustomers = await store2.listCustomerSummaries('Real Persistent Walk-In');
      assert.equal(persistedCustomers.length, 1);

      // Reset demo data -> restart must NOT resurrect deleted demo data, while keeping real customer
      await store2.resetDemoData('system-test-owner');
      const store3 = new LocalDevelopmentStore({
        autoSeedDemo: true,
        persistenceFilePath: snapshotPath,
      });
      const status3 = await store3.getDemoDataStatus();
      assert.equal(status3.hasDemoData, false);
      assert.equal(status3.demoCounts.orders, 0);
      const survivedCustomers = await store3.listCustomerSummaries('Real Persistent Walk-In');
      assert.equal(survivedCustomers.length, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
