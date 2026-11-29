import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { LocalDevelopmentStore } from '../server/db/localStore.ts';
import { SEED_PRODUCTS } from '../server/db/seedCatalogData.ts';
import { toAddisDateKey } from '../server/services/closingMath.ts';
import { buildEthiopianDemoDataset } from '../server/services/demoDataBuilder.ts';
import { resolveNotificationNavigation } from '../src/components/admin/notificationRouting.ts';
import type { AdminModuleKey } from '../src/types/patisserie.ts';

describe('Demo Sales (~ETB 60,000/day) & Notification Routing Suite', () => {
  it('generates varied ~ETB 60,000/day demo sales strictly from confirmed-price menu items', async () => {
    const store = new LocalDevelopmentStore({ autoSeedDemo: true });
    const status = await store.getDemoDataStatus();
    assert.equal(status.demoCounts.orders, 2160);

    const orders = await store.listOrders({ limit: 4000, offset: 0, dataScope: 'demo' });
    const unconfirmedSlugs = new Set(
      SEED_PRODUCTS.filter((p) => p.isPriceConfirmed === false || p.priceEtb <= 0).map(
        (p) => p.id
      )
    );
    const validPriceByProductId = new Map<string, number>();
    for (const p of SEED_PRODUCTS) {
      if (p.isPriceConfirmed !== false && p.priceEtb > 0) {
        validPriceByProductId.set(p.id, p.priceEtb);
      }
    }

    const dailyRevenueMap = new Map<string, number>();
    const dailyCountMap = new Map<string, number>();

    for (const o of orders) {
      const dk = toAddisDateKey(o.createdAtIso);
      dailyCountMap.set(dk, (dailyCountMap.get(dk) || 0) + 1);
      if (o.status !== 'cancelled') {
        dailyRevenueMap.set(dk, (dailyRevenueMap.get(dk) || 0) + o.totalEtb);
      }
      for (const it of o.items) {
        assert.ok(it.unitPriceEtb > 0, `Demo item "${it.productName}" must have > 0 ETB unit price`);
        assert.ok(
          !it.productId || !unconfirmedSlugs.has(it.productId),
          `Unpriced menu item "${it.productName}" must never be included in demo orders`
        );
        if (it.productId && !it.variantId && validPriceByProductId.has(it.productId)) {
          assert.equal(
            it.unitPriceEtb,
            validPriceByProductId.get(it.productId),
            `Unit price mismatch for ${it.productName}`
          );
        }
      }
    }

    const dayRevenues = Array.from(dailyRevenueMap.values());
    const dayCounts = Array.from(dailyCountMap.values());
    assert.equal(dayRevenues.length, 90);

    const avgDailyGross =
      dayRevenues.reduce((sum, v) => sum + v, 0) / dayRevenues.length;
    const minDay = Math.min(...dayRevenues);
    const maxDay = Math.max(...dayRevenues);

    assert.ok(
      avgDailyGross >= 55000 && avgDailyGross <= 65000,
      `Expected average daily gross ~60,000 ETB, got ${avgDailyGross.toFixed(2)}`
    );
    assert.ok(
      minDay >= 35000 && maxDay <= 86000,
      `Expected realistic daily bounds (~40k-80k), got min=${minDay}, max=${maxDay}`
    );
    assert.ok(
      new Set(dayRevenues.map((v) => Math.round(v))).size >= 75,
      'Daily revenue values must vary organically without repeating identical figures'
    );
    assert.ok(
      new Set(dayCounts).size >= 10,
      'Daily order counts must fluctuate realistically across weekdays and weekends'
    );

    const closings = await store.listDailyClosingReports({ dataScope: 'demo' });
    assert.ok(closings.length >= 88);
    assert.ok(
      closings.every((c) => c.expectedClosingCashEtb >= 0),
      'All demo daily cash closings should have realistic non-negative expected drawer balances'
    );

    // Verify seed notifications exist for owner on auto-seeded demo store
    const ownerNotifs = await store.listNotifications('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
    assert.ok(ownerNotifs.length >= 4, 'Expected actionable demo notifications for staff');
  });

  it('also hits ~ETB 60,000/day when buildEthiopianDemoDataset is called with 720 targetOrders', async () => {
    const store = new LocalDevelopmentStore({ autoSeedDemo: false });
    const [providers, products, ingredients] = await Promise.all([
      store.listPaymentProviders(true),
      store.listProducts({ includeArchived: false }),
      store.listIngredients(true),
    ]);
    const dataset = buildEthiopianDemoDataset({
      providers,
      products,
      ingredients,
      ownerId: 'owner-1',
      managerId: 'mgr-1',
      cashierId: 'cash-1',
      days: 90,
      targetOrders: 720,
      targetCustomers: 210,
      orderSequenceStart: 5000,
    });

    assert.equal(dataset.orders.length, 720);
    const dayMap = new Map<string, number>();
    for (const o of dataset.orders) {
      if (o.status === 'cancelled') continue;
      const dk = toAddisDateKey(o.createdAtIso);
      dayMap.set(dk, (dayMap.get(dk) || 0) + o.totalEtb);
    }
    const vals = Array.from(dayMap.values());
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    assert.ok(
      avg >= 55000 && avg <= 65000,
      `Expected ~60,000 ETB/day at 720 orders too, got ${avg.toFixed(2)}`
    );
  });

  it('upgrades stale v1 persisted snapshot demo data while preserving real records intact', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lusso-v2-upgrade-'));
    const filePath = path.join(tmpDir, 'store.json');

    try {
      // Seed real order on disk alongside stale v1 demo data
      const initialStore = new LocalDevelopmentStore({
        autoSeedDemo: false,
        persistenceFilePath: filePath,
      });
      const createdReal = await initialStore.createOrder({
        customerName: 'Real Walk-in Guest',
        phoneNumber: '0911223344',
        email: 'walkin@example.com',
        fulfillmentMethod: 'pickup',
        items: [{ productId: SEED_PRODUCTS[0].id, quantity: 2 }],
      });

      // Inject a synthetic v1 demo order and clear demoDatasetVersion on disk to simulate old snapshot
      await initialStore.generateDemoData(
        { days: 30, targetOrders: 360, targetCustomers: 150, forceRegenerate: true },
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
      );
      const rawSnap = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      delete rawSnap.demoDatasetVersion;
      fs.writeFileSync(filePath, JSON.stringify(rawSnap), 'utf8');

      // Reload with autoSeedDemo: true -> should upgrade demo to v2 while keeping realOrder untouched
      const upgradedStore = new LocalDevelopmentStore({
        autoSeedDemo: true,
        persistenceFilePath: filePath,
      });
      const realOrders = await upgradedStore.listOrders({ dataScope: 'real' });
      assert.equal(realOrders.length, 1);
      assert.equal(realOrders[0].id, createdReal.order.id);
      assert.equal(realOrders[0].guestName, 'Real Walk-in Guest');

      const demoStatus = await upgradedStore.getDemoDataStatus();
      assert.equal(demoStatus.demoCounts.orders, 2160);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('resolves notification targets with deep links and enforces RBAC', () => {
    const ownerModules: AdminModuleKey[] = [
      'dashboard',
      'orders',
      'products',
      'categories',
      'inventory',
      'recipes',
      'customers',
      'payments',
      'closing',
      'promotions',
      'reports',
      'staff',
      'notifications',
      'activityLogs',
      'content',
      'settings',
    ];
    const cashierModules: AdminModuleKey[] = [
      'dashboard',
      'orders',
      'payments',
      'closing',
      'customers',
      'notifications',
    ];
    const kitchenModules: AdminModuleKey[] = ['dashboard', 'orders', 'recipes', 'notifications'];

    const orderNav = resolveNotificationNavigation(
      {
        title: 'New Order LSO-DEMO-1205',
        body: 'Dawit placed a pickup order totaling 1,720 ETB.',
      },
      cashierModules
    );
    assert.equal(orderNav.authorized, true);
    assert.equal(orderNav.targetModule, 'orders');
    assert.equal(orderNav.orderReference, 'LSO-DEMO-1205');

    const paymentNav = resolveNotificationNavigation(
      {
        title: 'Payment Recorded · LSO-DEMO-1205',
        body: '1,720 ETB via CBE awaiting transfer verification.',
      },
      cashierModules
    );
    assert.equal(paymentNav.authorized, true);
    assert.equal(paymentNav.targetModule, 'payments');
    assert.equal(paymentNav.searchQuery, 'LSO-DEMO-1205');

    const closingNav = resolveNotificationNavigation(
      {
        title: 'Daily Closing Submitted · 2026-11-25',
        body: 'Cashier submitted register closing for 2026-11-25.',
      },
      ownerModules
    );
    assert.equal(closingNav.authorized, true);
    assert.equal(closingNav.targetModule, 'closing');
    assert.equal(closingNav.businessDate, '2026-11-25');

    const lowStockAllowed = resolveNotificationNavigation(
      {
        title: 'Low Stock Alert · Heavy Whipping Cream 35% (Demo)',
        body: 'Heavy Whipping Cream 35% (Demo) (DEMO-ING-CREAM) is at 6 L (reorder level 8 L).',
      },
      ownerModules
    );
    assert.equal(lowStockAllowed.authorized, true);
    assert.equal(lowStockAllowed.targetModule, 'inventory');
    assert.equal(lowStockAllowed.searchQuery, 'DEMO-ING-CREAM');

    // RBAC denial checks
    const lowStockDeniedForKitchen = resolveNotificationNavigation(
      {
        title: 'Low Stock Alert · Heavy Whipping Cream 35% (Demo)',
        body: 'Heavy Whipping Cream 35% (Demo) (DEMO-ING-CREAM) is at 6 L.',
      },
      kitchenModules
    );
    assert.equal(lowStockDeniedForKitchen.authorized, false);
    assert.equal(lowStockDeniedForKitchen.targetModule, 'inventory');
    assert.ok(lowStockDeniedForKitchen.deniedMessage?.includes('Inventory'));

    const closingDeniedForKitchen = resolveNotificationNavigation(
      {
        title: 'Daily Closing Submitted · 2026-11-25',
        body: 'Cashier submitted register closing.',
      },
      kitchenModules
    );
    assert.equal(closingDeniedForKitchen.authorized, false);
    assert.equal(closingDeniedForKitchen.targetModule, 'closing');
  });
});
