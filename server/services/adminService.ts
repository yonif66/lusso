import { getStore } from '../db/index.ts';
import {
  formatStatusLabel,
  type OrderRecordInternal,
  type OrderStatus,
  type PaymentProviderRecord,
  type PaymentRecord,
  type PaymentRefundRecord,
  ROLE_PERMISSION_MATRIX,
  type RoleCode,
} from '../types/domain.ts';
import {
  buildProviderBreakdown,
  computeOrderPaymentSummary,
  getTodayAddisDateKey,
  round2,
  toAddisDateKey,
  toAddisHour,
} from './closingMath.ts';

function getBucketKey(isoString: string, groupBy: 'daily' | 'weekly' | 'monthly'): string {
  const dayKey = toAddisDateKey(isoString);
  if (groupBy === 'monthly') {
    return dayKey.slice(0, 7);
  }
  if (groupBy === 'weekly') {
    const dt = new Date(`${dayKey}T00:00:00Z`);
    const day = dt.getUTCDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    dt.setUTCDate(dt.getUTCDate() + diffToMonday);
    return `Wk ${dt.toISOString().slice(0, 10)}`;
  }
  return dayKey;
}

function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const dt = new Date(`${dateKey}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function summarizeProviderCollections(params: {
  providers: PaymentProviderRecord[];
  payments: PaymentRecord[];
  refunds: PaymentRefundRecord[];
}) {
  const breakdown = buildProviderBreakdown(params);
  const totalNet = breakdown.reduce((acc, b) => acc + Math.max(0, b.netVerifiedEtb), 0);
  const distribution = breakdown
    .filter((b) => b.recordedCount > 0 || b.verifiedEtb > 0 || b.pendingEtb > 0)
    .map((b) => ({
      providerId: b.providerId,
      providerCode: b.providerCode,
      providerName: b.providerName,
      category: b.category,
      verifiedEtb: b.verifiedEtb,
      pendingEtb: b.pendingEtb,
      refundedEtb: b.refundedEtb,
      netVerifiedEtb: b.netVerifiedEtb,
      count: b.verifiedCount + b.pendingCount,
      percentage: totalNet > 0 ? round2((Math.max(0, b.netVerifiedEtb) / totalNet) * 100) : 0,
    }))
    .sort((a, b) => b.netVerifiedEtb - a.netVerifiedEtb || b.pendingEtb - a.pendingEtb);

  const byCategory = {
    cashEtb: round2(
      breakdown.filter((b) => b.category === 'cash').reduce((acc, b) => acc + b.netVerifiedEtb, 0)
    ),
    bankTransferEtb: round2(
      breakdown
        .filter((b) => b.category === 'bank_transfer')
        .reduce((acc, b) => acc + b.netVerifiedEtb, 0)
    ),
    mobileMoneyEtb: round2(
      breakdown
        .filter((b) => b.category === 'mobile_money')
        .reduce((acc, b) => acc + b.netVerifiedEtb, 0)
    ),
  };

  return { breakdown, distribution, byCategory };
}

function calculateUnpaidBalanceForOrders(orders: OrderRecordInternal[]): number {
  let unpaid = 0;
  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    const summary = computeOrderPaymentSummary(o.totalEtb, o.payments || []);
    unpaid += summary.unpaidBalanceEtb;
  }
  return round2(unpaid);
}

export const adminService = {
  getRolePermissionsSummary(roles: RoleCode[]) {
    const allowedModules = new Set<string>();
    for (const role of roles) {
      if (role !== 'customer' && ROLE_PERMISSION_MATRIX[role]) {
        for (const mod of ROLE_PERMISSION_MATRIX[role].modules) {
          allowedModules.add(mod);
        }
      }
    }
    return {
      userRoles: roles,
      allowedModules: Array.from(allowedModules),
      matrix: ROLE_PERMISSION_MATRIX,
    };
  },

  async getDashboardOverview(
    userRoles: RoleCode[],
    dataScope: 'all' | 'real' | 'demo' = 'all'
  ) {
    const store = getStore();
    const [
      orders,
      payments,
      refunds,
      providers,
      customers,
      ingredients,
      products,
      activityLogs,
      closingReports,
      demoStatus,
    ] = await Promise.all([
      store.listOrders({ limit: 4000, offset: 0, dataScope }),
      store.listPayments({ dataScope }),
      store.listPaymentRefunds({ dataScope }),
      store.listPaymentProviders(true),
      store.listCustomerSummaries(),
      store.listIngredients(),
      store.listProducts({ includeArchived: true }),
      store.listActivityLogs({ limit: 12 }),
      store.listDailyClosingReports({ dataScope }),
      store.getDemoDataStatus(),
    ]);

    const todayKey = getTodayAddisDateKey();
    const nonCancelledOrders = orders.filter((o) => o.status !== 'cancelled');

    const todaysOrdersList = orders.filter((o) => toAddisDateKey(o.createdAtIso) === todayKey);
    const todaysOrders = todaysOrdersList.length;
    const todaysOrderSalesEtb = round2(
      todaysOrdersList
        .filter((o) => o.status !== 'cancelled')
        .reduce((acc, o) => acc + o.totalEtb, 0)
    );

    const pendingOrders = orders.filter((o) =>
      ['pending', 'confirmed', 'preparing'].includes(o.status)
    ).length;
    const completedOrders = orders.filter((o) => o.status === 'completed').length;
    const cancelledOrders = orders.filter((o) => o.status === 'cancelled').length;

    const totalOrderValueEtb = round2(nonCancelledOrders.reduce((acc, o) => acc + o.totalEtb, 0));

    const verifiedPayments = payments.filter(
      (p) => p.verification?.verificationStatus === 'verified'
    );
    const verifiedRevenueEtb = round2(
      verifiedPayments.reduce((acc, p) => acc + p.amountPaidEtb, 0) -
        refunds.reduce((acc, r) => acc + r.amountEtb, 0)
    );

    const pendingPaymentList = payments.filter(
      (p) =>
        p.paymentStatus !== 'failed' &&
        p.paymentStatus !== 'rejected' &&
        p.paymentStatus !== 'reversed' &&
        (!p.verification || p.verification.verificationStatus === 'pending')
    );
    const pendingPaymentsEtb = round2(
      pendingPaymentList.reduce((acc, p) => acc + p.amountPaidEtb, 0)
    );
    const pendingElectronicPayments = pendingPaymentList.filter(
      (p) => p.paymentCategory !== 'cash'
    );
    const pendingElectronicEtb = round2(
      pendingElectronicPayments.reduce((acc, p) => acc + p.amountPaidEtb, 0)
    );

    const outstandingBalancesEtb = calculateUnpaidBalanceForOrders(orders);

    // Today's verified collections split by provider
    const todaysPayments = payments.filter((p) => toAddisDateKey(p.paymentDateIso) === todayKey);
    const todaysRefunds = refunds.filter((r) => toAddisDateKey(r.refundedAtIso) === todayKey);
    const todayCollections = summarizeProviderCollections({
      providers,
      payments: todaysPayments,
      refunds: todaysRefunds,
    });
    const totalCollections = summarizeProviderCollections({
      providers,
      payments,
      refunds,
    });

    const todaysVerifiedCollectionsEtb = round2(
      todayCollections.breakdown.reduce((acc, b) => acc + b.netVerifiedEtb, 0)
    );
    const todaysCashCollectionsEtb = todayCollections.byCategory.cashEtb;
    const todaysBankCollectionsEtb = todayCollections.byCategory.bankTransferEtb;
    const todaysMobileMoneyCollectionsEtb = todayCollections.byCategory.mobileMoneyEtb;

    const todayClosingReport = closingReports.find((r) => r.businessDate === todayKey) || null;
    const pendingClosingReportsCount = closingReports.filter(
      (r) => r.status === 'submitted' || r.status === 'correction_requested'
    ).length;

    const lowStockIngredients = ingredients.filter(
      (i) => i.isActive && (i.status === 'low_stock' || i.status === 'out_of_stock')
    );

    const activeProductsCount = products.filter((p) => !p.isArchived).length;

    // Last 14 days time series in Africa/Addis_Ababa
    const dailyMap = new Map<
      string,
      { date: string; ordersCount: number; orderTotalsEtb: number; verifiedRevenueEtb: number }
    >();
    const now = Date.now();
    for (let i = 13; i >= 0; i -= 1) {
      const dateStr = toAddisDateKey(new Date(now - i * 86400000).toISOString());
      dailyMap.set(dateStr, {
        date: dateStr,
        ordersCount: 0,
        orderTotalsEtb: 0,
        verifiedRevenueEtb: 0,
      });
    }

    for (const order of orders) {
      const key = toAddisDateKey(order.createdAtIso);
      const bucket = dailyMap.get(key);
      if (bucket) {
        bucket.ordersCount += 1;
        if (order.status !== 'cancelled') {
          bucket.orderTotalsEtb = round2(bucket.orderTotalsEtb + order.totalEtb);
        }
      }
    }

    for (const payment of verifiedPayments) {
      const key = toAddisDateKey(payment.paymentDateIso);
      const bucket = dailyMap.get(key);
      if (bucket) {
        bucket.verifiedRevenueEtb = round2(bucket.verifiedRevenueEtb + payment.amountPaidEtb);
      }
    }

    const statusOrder: OrderStatus[] = [
      'pending',
      'confirmed',
      'preparing',
      'ready',
      'completed',
      'cancelled',
    ];
    const ordersByStatus = statusOrder.map((st) => ({
      status: st,
      label: formatStatusLabel(st),
      count: orders.filter((o) => o.status === st).length,
    }));

    const productAgg = new Map<
      string,
      { productKey: string; productName: string; quantitySold: number; revenueEtb: number }
    >();
    for (const order of nonCancelledOrders) {
      for (const item of order.items) {
        const key = item.productId || item.productName;
        const existing = productAgg.get(key) || {
          productKey: key,
          productName: item.productName,
          quantitySold: 0,
          revenueEtb: 0,
        };
        existing.quantitySold += item.quantity;
        existing.revenueEtb = round2(existing.revenueEtb + item.lineTotalEtb);
        productAgg.set(key, existing);
      }
    }

    const popularProducts = Array.from(productAgg.values())
      .sort((a, b) => b.quantitySold - a.quantitySold || b.revenueEtb - a.revenueEtb)
      .slice(0, 6);

    const scopedCustomersList =
      dataScope === 'demo'
        ? customers.filter((c) => c.isDemo === true)
        : dataScope === 'real'
          ? customers.filter((c) => c.isDemo !== true)
          : customers;
    const visibleCustomersCount = scopedCustomersList.length;
    const thirtyDaysAgoKey = addDaysToDateKey(todayKey, -29);
    const newCustomersToday = scopedCustomersList.filter(
      (c) => toAddisDateKey(c.createdAtIso) === todayKey
    ).length;
    const newCustomers30d = scopedCustomersList.filter(
      (c) => toAddisDateKey(c.createdAtIso) >= thirtyDaysAgoKey
    ).length;
    const averageOrderValueEtb =
      nonCancelledOrders.length > 0 ? Math.round(totalOrderValueEtb / nonCancelledOrders.length) : 0;

    return {
      todayBusinessDate: todayKey,
      timezone: 'Africa/Addis_Ababa' as const,
      dataScope,
      demoStatus,
      stats: {
        totalOrders: orders.length,
        todaysOrders,
        todaysOrderSalesEtb,
        todaysVerifiedCollectionsEtb,
        todaysCashCollectionsEtb,
        todaysBankCollectionsEtb,
        todaysMobileMoneyCollectionsEtb,
        pendingOrders,
        completedOrders,
        cancelledOrders,
        totalOrderValueEtb,
        averageOrderValueEtb,
        verifiedRevenueEtb,
        verifiedPaymentsCount: verifiedPayments.length,
        pendingPaymentsCount: pendingPaymentList.length,
        pendingPaymentsEtb,
        pendingElectronicCount: pendingElectronicPayments.length,
        pendingElectronicEtb,
        outstandingBalancesEtb,
        todayClosingVarianceEtb: todayClosingReport?.cashDifferenceEtb ?? null,
        todayClosingStatus: todayClosingReport?.status ?? null,
        pendingClosingReportsCount,
        lowStockIngredientsCount: lowStockIngredients.length,
        totalCustomers: visibleCustomersCount,
        newCustomersToday,
        newCustomers30d,
        activeProductsCount,
      },
      todayProviderCollections: todayCollections.breakdown,
      charts: {
        hasOrderData: orders.length > 0,
        hasPaymentData: payments.length > 0,
        salesOverTime: Array.from(dailyMap.values()),
        ordersByStatus,
        popularProducts,
        paymentMethodDistribution: totalCollections.distribution,
        todayPaymentMethodDistribution: todayCollections.distribution,
      },
      recentOrders: orders.slice(0, 8).map((o) => ({
        id: o.id,
        orderReference: o.orderReference,
        guestName: o.guestName,
        status: o.status,
        paymentStatus: o.paymentStatus,
        fulfillmentMethod: o.fulfillmentMethod,
        totalEtb: o.totalEtb,
        isDemo: o.isDemo ?? false,
        createdAtIso: o.createdAtIso,
      })),
      recentTransactions: payments.slice(0, 8),
      pendingPayments: pendingPaymentList.slice(0, 8),
      lowStockIngredients,
      recentActivity: userRoles.some((r) => r === 'owner_super_admin' || r === 'manager')
        ? activityLogs.slice(0, 10)
        : [],
    };
  },

  async generateReports(
    params: {
      dateFrom?: string;
      dateTo?: string;
      groupBy?: 'daily' | 'weekly' | 'monthly';
      dataScope?: 'all' | 'real' | 'demo';
      reportDate?: string;
    },
    userRoles: RoleCode[] = ['owner_super_admin']
  ) {
    const store = getStore();
    const groupBy = params.groupBy || 'daily';
    const dataScope = params.dataScope || 'all';
    const todayKey = getTodayAddisDateKey();
    const reportDate = params.reportDate || params.dateTo || todayKey;

    const hasFinancialAccess = userRoles.some(
      (r) => r === 'owner_super_admin' || r === 'manager'
    );

    const [ingredients, transactions, detailedRecipes] = await Promise.all([
      store.listIngredients(true),
      store.listInventoryTransactions(),
      store.listDetailedRecipes(false),
    ]);

    const fromKey = params.dateFrom ? params.dateFrom.slice(0, 10) : null;
    const toKey = params.dateTo ? params.dateTo.slice(0, 10) : null;

    const scopedTxs =
      dataScope === 'demo'
        ? transactions.filter((t) => t.isDemo === true)
        : dataScope === 'real'
          ? transactions.filter((t) => t.isDemo !== true)
          : transactions;

    const transactionsInRange = scopedTxs.filter((t) => {
      const k = toAddisDateKey(t.createdAtIso);
      if (fromKey && k < fromKey) return false;
      if (toKey && k > toKey) return false;
      return true;
    });

    const activeIngredients = ingredients.filter((i) => i.isActive);
    const inventorySummary = ingredients.map((ing) => ({
      ...ing,
      estimatedValueEtb:
        ing.unitCostEtb !== null ? Math.round(ing.currentStock * ing.unitCostEtb) : null,
    }));

    const lossTypes = new Set(['wastage', 'damaged', 'expired']);
    const lossTxs = transactionsInRange.filter((t) => lossTypes.has(t.transactionType));
    const damagedExpiredSummary = {
      totalLossEvents: lossTxs.length,
      wastageEvents: lossTxs.filter((t) => t.transactionType === 'wastage').length,
      damagedEvents: lossTxs.filter((t) => t.transactionType === 'damaged').length,
      expiredEvents: lossTxs.filter((t) => t.transactionType === 'expired').length,
      movements: lossTxs.slice(0, 50),
    };

    const purchaseTypes = new Set(['purchase', 'received']);
    const adjustmentTypes = new Set(['adjustment', 'correction', 'return']);
    const ingredientLookup = new Map(ingredients.map((i) => [i.id, i]));
    const usageAggMap = new Map<
      string,
      {
        ingredientId: string;
        ingredientName: string;
        unit: string;
        purchaseQty: number;
        usageQty: number;
        adjustmentDelta: number;
        lossQty: number;
      }
    >();

    let purchasesCount = 0;
    let purchasesQtySum = 0;
    let usageCount = 0;
    let usageQtySum = 0;
    let adjustmentsCount = 0;
    let adjustmentsQtyDeltaSum = 0;

    for (const tx of transactionsInRange) {
      const ing = ingredientLookup.get(tx.ingredientId);
      const uEntry = usageAggMap.get(tx.ingredientId) || {
        ingredientId: tx.ingredientId,
        ingredientName: tx.ingredientName || ing?.name || tx.ingredientId,
        unit: tx.unit || tx.ingredientUnit || ing?.unit || '',
        purchaseQty: 0,
        usageQty: 0,
        adjustmentDelta: 0,
        lossQty: 0,
      };
      if (purchaseTypes.has(tx.transactionType)) {
        purchasesCount += 1;
        purchasesQtySum = round2(purchasesQtySum + Math.abs(tx.quantityDelta));
        uEntry.purchaseQty = round2(uEntry.purchaseQty + Math.abs(tx.quantityDelta));
      } else if (tx.transactionType === 'usage') {
        usageCount += 1;
        usageQtySum = round2(usageQtySum + Math.abs(tx.quantityDelta));
        uEntry.usageQty = round2(uEntry.usageQty + Math.abs(tx.quantityDelta));
      } else if (adjustmentTypes.has(tx.transactionType)) {
        adjustmentsCount += 1;
        adjustmentsQtyDeltaSum = round2(adjustmentsQtyDeltaSum + tx.quantityDelta);
        uEntry.adjustmentDelta = round2(uEntry.adjustmentDelta + tx.quantityDelta);
      } else if (lossTypes.has(tx.transactionType)) {
        uEntry.lossQty = round2(uEntry.lossQty + Math.abs(tx.quantityDelta));
      }
      usageAggMap.set(tx.ingredientId, uEntry);
    }

    const totalEstimatedStockValueEtb = round2(
      inventorySummary
        .filter((i) => i.isActive)
        .reduce((acc, i) => acc + (i.estimatedValueEtb ?? 0), 0)
    );

    const inventoryReport = {
      totalIngredients: activeIngredients.length,
      archivedIngredients: ingredients.filter((i) => !i.isActive).length,
      lowStockCount: activeIngredients.filter((i) => i.status === 'low_stock').length,
      outOfStockCount: activeIngredients.filter((i) => i.status === 'out_of_stock').length,
      transactionsInRangeCount: transactionsInRange.length,
      totalEstimatedStockValueEtb,
      damagedExpiredSummary,
      movementsSummary: {
        purchasesCount,
        purchasesQtySum,
        usageCount,
        usageQtySum,
        adjustmentsCount,
        adjustmentsQtyDeltaSum,
        lossCount: lossTxs.length,
      },
      ingredientUsage: Array.from(usageAggMap.values()).sort(
        (a, b) => b.usageQty - a.usageQty || b.purchaseQty - a.purchaseQty
      ),
      ingredients: inventorySummary,
      stockMovements: transactionsInRange.slice(0, 150),
    };

    const recipesReport = {
      totalRecipes: detailedRecipes.length,
      approvedCount: detailedRecipes.filter((r) => r.status === 'approved').length,
      incompleteCostCount: detailedRecipes.filter((r) => {
        const ver = r.versions.find((v) => v.id === r.activeVersionId) || r.versions[0];
        return ver ? !ver.costSummary.isCostComplete : true;
      }).length,
      items: detailedRecipes.map((r) => {
        const ver = r.versions.find((v) => v.id === r.activeVersionId) || r.versions[0];
        return {
          recipeId: r.id,
          name: r.name,
          productName: r.productName,
          variantLabel: r.variantLabel,
          status: r.status,
          versionNumber: ver?.versionNumber ?? 1,
          yieldQuantity: ver?.yieldQuantity ?? 1,
          yieldUnit: ver?.yieldUnit ?? 'portion',
          ingredientCount: ver?.ingredients.length ?? 0,
          totalKnownCostEtb: ver?.costSummary.totalKnownCostEtb ?? 0,
          costPerUnitEtb: ver?.costSummary.costPerUnitEtb ?? null,
          isCostComplete: ver?.costSummary.isCostComplete ?? false,
          missingCostIngredientNames: ver?.costSummary.missingCostIngredientNames ?? [],
          sellingPriceEtb: ver?.costSummary.sellingPriceEtb ?? 0,
          estimatedGrossMarginEtb: ver?.costSummary.estimatedGrossMarginEtb ?? null,
          estimatedMarginPercent: ver?.costSummary.estimatedMarginPercent ?? null,
        };
      }),
    };

    if (!hasFinancialAccess) {
      return {
        timezone: 'Africa/Addis_Ababa',
        currency: 'ETB',
        dataScope,
        restrictedToInventoryScope: true,
        filters: {
          dateFrom: params.dateFrom ?? null,
          dateTo: params.dateTo ?? null,
          groupBy,
          reportDate,
        },
        salesReport: null,
        ordersReport: null,
        productsReport: null,
        paymentsReport: null,
        customersReport: null,
        promotionsReport: null,
        dailyReport: null,
        weeklySummary: null,
        monthlySummary: null,
        financialReport: null,
        inventoryReport,
        recipesReport,
      };
    }

    const [
      ordersInRange,
      allOrdersInScope,
      allPaymentsInScope,
      allRefundsInScope,
      allExpensesInScope,
      allClosingReportsInScope,
      providers,
      products,
      categories,
      customers,
      promotions,
      recentActivityLogs,
    ] = await Promise.all([
      store.listOrders({
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
        dataScope,
        limit: 5000,
      }),
      store.listOrders({ dataScope, limit: 5000 }),
      store.listPayments({ dataScope }),
      store.listPaymentRefunds({ dataScope }),
      store.listExpenses({ dataScope }),
      store.listDailyClosingReports({ dataScope }),
      store.listPaymentProviders(true),
      store.listProducts({ includeArchived: true }),
      store.listCategories(true),
      store.listCustomerSummaries(),
      store.listPromotions(),
      store.listActivityLogs({ limit: 30 }),
    ]);

    const paymentsInRange = allPaymentsInScope.filter((p) => {
      const k = toAddisDateKey(p.paymentDateIso);
      if (fromKey && k < fromKey) return false;
      if (toKey && k > toKey) return false;
      return true;
    });

    const refundsInRange = allRefundsInScope.filter((r) => {
      const k = toAddisDateKey(r.refundedAtIso);
      if (fromKey && k < fromKey) return false;
      if (toKey && k > toKey) return false;
      return true;
    });

    const expensesInRange = allExpensesInScope.filter((e) => {
      if (fromKey && e.expenseDate < fromKey) return false;
      if (toKey && e.expenseDate > toKey) return false;
      return true;
    });

    const nonCancelledOrders = ordersInRange.filter((o) => o.status !== 'cancelled');
    const verifiedPayments = paymentsInRange.filter(
      (p) => p.verification?.verificationStatus === 'verified'
    );
    const refundedAmountEtb = round2(refundsInRange.reduce((acc, r) => acc + r.amountEtb, 0));

    // 1. Sales Report
    const bucketMap = new Map<
      string,
      {
        period: string;
        ordersCount: number;
        orderTotalsEtb: number;
        recordedPaymentsEtb: number;
        verifiedRevenueEtb: number;
      }
    >();

    for (const order of ordersInRange) {
      const period = getBucketKey(order.createdAtIso, groupBy);
      const entry = bucketMap.get(period) || {
        period,
        ordersCount: 0,
        orderTotalsEtb: 0,
        recordedPaymentsEtb: 0,
        verifiedRevenueEtb: 0,
      };
      entry.ordersCount += 1;
      if (order.status !== 'cancelled') {
        entry.orderTotalsEtb = round2(entry.orderTotalsEtb + order.totalEtb);
      }
      bucketMap.set(period, entry);
    }

    for (const payment of paymentsInRange) {
      const period = getBucketKey(payment.paymentDateIso, groupBy);
      const entry = bucketMap.get(period) || {
        period,
        ordersCount: 0,
        orderTotalsEtb: 0,
        recordedPaymentsEtb: 0,
        verifiedRevenueEtb: 0,
      };
      entry.recordedPaymentsEtb = round2(entry.recordedPaymentsEtb + payment.amountPaidEtb);
      if (payment.verification?.verificationStatus === 'verified') {
        entry.verifiedRevenueEtb = round2(
          entry.verifiedRevenueEtb + (payment.amountPaidEtb - (payment.refundedAmountEtb || 0))
        );
      }
      bucketMap.set(period, entry);
    }

    const salesSeries = Array.from(bucketMap.values()).sort((a, b) =>
      a.period.localeCompare(b.period)
    );

    // 2. Orders Report
    const statuses: OrderStatus[] = [
      'pending',
      'confirmed',
      'preparing',
      'ready',
      'completed',
      'cancelled',
    ];
    const orderStatusBreakdown = statuses.map((st) => {
      const matched = ordersInRange.filter((o) => o.status === st);
      return {
        status: st,
        label: formatStatusLabel(st),
        count: matched.length,
        orderValueEtb: round2(matched.reduce((acc, o) => acc + o.totalEtb, 0)),
      };
    });

    const fulfillmentBreakdown = (['pickup', 'delivery'] as const).map((method) => {
      const matched = nonCancelledOrders.filter((o) => o.fulfillmentMethod === method);
      return {
        fulfillmentMethod: method,
        count: matched.length,
        orderValueEtb: round2(matched.reduce((acc, o) => acc + o.totalEtb, 0)),
      };
    });

    // 3. Product & Category Performance
    const productCategoryLookup = new Map<string, string>();
    for (const p of products) {
      productCategoryLookup.set(p.id, p.categoryName);
    }

    const prodPerfMap = new Map<
      string,
      {
        productId: string | null;
        productName: string;
        categoryName: string;
        unitsSold: number;
        orderRevenueEtb: number;
      }
    >();

    for (const order of nonCancelledOrders) {
      for (const item of order.items) {
        const key = item.productId || item.productName;
        const categoryName =
          (item.productId && productCategoryLookup.get(item.productId)) || 'Patisserie';
        const existing = prodPerfMap.get(key) || {
          productId: item.productId,
          productName: item.productName,
          categoryName,
          unitsSold: 0,
          orderRevenueEtb: 0,
        };
        existing.unitsSold += item.quantity;
        existing.orderRevenueEtb = round2(existing.orderRevenueEtb + item.lineTotalEtb);
        prodPerfMap.set(key, existing);
      }
    }

    const productPerformance = Array.from(prodPerfMap.values()).sort(
      (a, b) => b.orderRevenueEtb - a.orderRevenueEtb || b.unitsSold - a.unitsSold
    );

    const catPerfMap = new Map<
      string,
      { categoryName: string; unitsSold: number; orderRevenueEtb: number }
    >();
    for (const cat of categories) {
      catPerfMap.set(cat.name, { categoryName: cat.name, unitsSold: 0, orderRevenueEtb: 0 });
    }
    for (const item of productPerformance) {
      const entry = catPerfMap.get(item.categoryName) || {
        categoryName: item.categoryName,
        unitsSold: 0,
        orderRevenueEtb: 0,
      };
      entry.unitsSold += item.unitsSold;
      entry.orderRevenueEtb = round2(entry.orderRevenueEtb + item.orderRevenueEtb);
      catPerfMap.set(item.categoryName, entry);
    }

    // 4. Payments Report + Dynamic Provider Breakdown
    const providerBreakdownRange = buildProviderBreakdown({
      providers,
      payments: paymentsInRange,
      refunds: refundsInRange,
    });

    const methodMap = new Map<
      string,
      {
        paymentMethod: string;
        recordedCount: number;
        recordedAmountEtb: number;
        verifiedCount: number;
        verifiedAmountEtb: number;
        pendingCount: number;
        rejectedCount: number;
        refundedCount: number;
      }
    >();
    for (const p of paymentsInRange) {
      const entry = methodMap.get(p.paymentMethod) || {
        paymentMethod: p.paymentMethod,
        recordedCount: 0,
        recordedAmountEtb: 0,
        verifiedCount: 0,
        verifiedAmountEtb: 0,
        pendingCount: 0,
        rejectedCount: 0,
        refundedCount: 0,
      };
      entry.recordedCount += 1;
      entry.recordedAmountEtb = round2(entry.recordedAmountEtb + p.amountPaidEtb);
      if (p.paymentStatus === 'refunded' || p.paymentStatus === 'reversed') {
        entry.refundedCount += 1;
      } else if (p.verification?.verificationStatus === 'verified') {
        entry.verifiedCount += 1;
        entry.verifiedAmountEtb = round2(entry.verifiedAmountEtb + p.amountPaidEtb);
      } else if (
        p.verification?.verificationStatus === 'rejected' ||
        p.paymentStatus === 'failed'
      ) {
        entry.rejectedCount += 1;
      } else {
        entry.pendingCount += 1;
      }
      methodMap.set(p.paymentMethod, entry);
    }

    // 5. Promotions Report
    const scopedPromos =
      dataScope === 'demo'
        ? promotions.filter((p) => p.isDemo === true)
        : dataScope === 'real'
          ? promotions.filter((p) => p.isDemo !== true)
          : promotions;
    const promoItems = scopedPromos.map((promo) => {
      const matchedOrders = nonCancelledOrders.filter(
        (o) => o.promotionId === promo.id || o.promotionSnapshot?.promotionId === promo.id
      );
      return {
        promotionId: promo.id,
        code: promo.code,
        name: promo.name,
        promotionType: promo.promotionType,
        computedStatus: promo.computedStatus,
        usesInRange: matchedOrders.length,
        totalUses: promo.usesCount,
        discountGrantedInRangeEtb: round2(
          matchedOrders.reduce((acc, o) => acc + o.discountEtb, 0)
        ),
        totalDiscountGrantedEtb: promo.totalDiscountGrantedEtb,
        orderRevenueGeneratedEtb: round2(
          matchedOrders.reduce((acc, o) => acc + o.totalEtb, 0)
        ),
      };
    });

    // 6. Comprehensive Daily Report (Part 6.1) for `reportDate`
    const dayOrders = allOrdersInScope.filter(
      (o) => toAddisDateKey(o.createdAtIso) === reportDate
    );
    const dayNonCancelledOrders = dayOrders.filter((o) => o.status !== 'cancelled');
    const dayPayments = allPaymentsInScope.filter(
      (p) => toAddisDateKey(p.paymentDateIso) === reportDate
    );
    const dayRefunds = allRefundsInScope.filter(
      (r) => toAddisDateKey(r.refundedAtIso) === reportDate
    );
    const dayExpenses = allExpensesInScope.filter((e) => e.expenseDate === reportDate);

    const hourlyMap = new Map<number, { hour: number; label: string; ordersCount: number; salesEtb: number }>();
    for (let h = 6; h <= 22; h += 1) {
      hourlyMap.set(h, {
        hour: h,
        label: `${String(h).padStart(2, '0')}:00`,
        ordersCount: 0,
        salesEtb: 0,
      });
    }
    let dayUnitsSold = 0;
    const dayProductAgg = new Map<
      string,
      { productName: string; categoryName: string; unitsSold: number; revenueEtb: number }
    >();
    const dayCatAgg = new Map<string, { categoryName: string; unitsSold: number; revenueEtb: number }>();

    for (const order of dayNonCancelledOrders) {
      const hr = toAddisHour(order.createdAtIso);
      const bucket = hourlyMap.get(hr) || {
        hour: hr,
        label: `${String(hr).padStart(2, '0')}:00`,
        ordersCount: 0,
        salesEtb: 0,
      };
      bucket.ordersCount += 1;
      bucket.salesEtb = round2(bucket.salesEtb + order.totalEtb);
      hourlyMap.set(hr, bucket);

      for (const item of order.items) {
        dayUnitsSold += item.quantity;
        const catName =
          (item.productId && productCategoryLookup.get(item.productId)) || 'Patisserie';
        const pEntry = dayProductAgg.get(item.productName) || {
          productName: item.productName,
          categoryName: catName,
          unitsSold: 0,
          revenueEtb: 0,
        };
        pEntry.unitsSold += item.quantity;
        pEntry.revenueEtb = round2(pEntry.revenueEtb + item.lineTotalEtb);
        dayProductAgg.set(item.productName, pEntry);

        const cEntry = dayCatAgg.get(catName) || {
          categoryName: catName,
          unitsSold: 0,
          revenueEtb: 0,
        };
        cEntry.unitsSold += item.quantity;
        cEntry.revenueEtb = round2(cEntry.revenueEtb + item.lineTotalEtb);
        dayCatAgg.set(catName, cEntry);
      }
    }

    const dayProviderBreakdown = buildProviderBreakdown({
      providers,
      payments: dayPayments,
      refunds: dayRefunds,
    });
    const dayGrossSales = round2(
      dayNonCancelledOrders.reduce((acc, o) => acc + o.subtotalEtb + o.deliveryFeeEtb, 0)
    );
    const dayDiscounts = round2(dayNonCancelledOrders.reduce((acc, o) => acc + o.discountEtb, 0));
    const dayNetSales = round2(dayNonCancelledOrders.reduce((acc, o) => acc + o.totalEtb, 0));
    const dayVerifiedPaymentsEtb = round2(
      dayProviderBreakdown.reduce((acc, b) => acc + b.verifiedEtb, 0)
    );
    const dayPendingPaymentsEtb = round2(
      dayProviderBreakdown.reduce((acc, b) => acc + b.pendingEtb, 0)
    );
    const dayRefundsEtb = round2(dayRefunds.reduce((acc, r) => acc + r.amountEtb, 0));
    const dayExpensesEtb = round2(dayExpenses.reduce((acc, e) => acc + e.amountEtb, 0));

    const dailyReport = {
      businessDate: reportDate,
      totalOrders: dayOrders.length,
      completedOrders: dayOrders.filter((o) => o.status === 'completed').length,
      pendingOrders: dayOrders.filter((o) =>
        ['pending', 'confirmed', 'preparing', 'ready'].includes(o.status)
      ).length,
      cancelledOrders: dayOrders.filter((o) => o.status === 'cancelled').length,
      refundedOrders: dayOrders.filter(
        (o) => o.paymentStatus === 'refunded' || o.paymentStatus === 'partially_refunded'
      ).length,
      grossSalesEtb: dayGrossSales,
      discountsGrantedEtb: dayDiscounts,
      netSalesEtb: dayNetSales,
      averageOrderValueEtb:
        dayNonCancelledOrders.length > 0
          ? round2(dayNetSales / dayNonCancelledOrders.length)
          : 0,
      unitsSold: dayUnitsSold,
      recordedPaymentsEtb: round2(dayPayments.reduce((acc, p) => acc + p.amountPaidEtb, 0)),
      verifiedPaymentsEtb: dayVerifiedPaymentsEtb,
      pendingVerificationEtb: dayPendingPaymentsEtb,
      outstandingUnpaidEtb: calculateUnpaidBalanceForOrders(dayOrders),
      refundsEtb: dayRefundsEtb,
      expensesEtb: dayExpensesEtb,
      hourlySales: Array.from(hourlyMap.values()).sort((a, b) => a.hour - b.hour),
      bestSellingProducts: Array.from(dayProductAgg.values())
        .sort((a, b) => b.unitsSold - a.unitsSold || b.revenueEtb - a.revenueEtb)
        .slice(0, 8),
      salesByCategory: Array.from(dayCatAgg.values()).sort((a, b) => b.revenueEtb - a.revenueEtb),
      providerBreakdown: dayProviderBreakdown,
    };

    // 7. Weekly & Monthly Summaries (Part 6.2 & 6.3)
    const weekStartKey = addDaysToDateKey(reportDate, -6);
    const weekOrders = allOrdersInScope.filter((o) => {
      const k = toAddisDateKey(o.createdAtIso);
      return k >= weekStartKey && k <= reportDate;
    });
    const weekPayments = allPaymentsInScope.filter((p) => {
      const k = toAddisDateKey(p.paymentDateIso);
      return k >= weekStartKey && k <= reportDate;
    });
    const weekRefunds = allRefundsInScope.filter((r) => {
      const k = toAddisDateKey(r.refundedAtIso);
      return k >= weekStartKey && k <= reportDate;
    });
    const weekExpenses = allExpensesInScope.filter(
      (e) => e.expenseDate >= weekStartKey && e.expenseDate <= reportDate
    );
    const weekProviderBreakdown = buildProviderBreakdown({
      providers,
      payments: weekPayments,
      refunds: weekRefunds,
    });
    const weekNetSales = round2(
      weekOrders.filter((o) => o.status !== 'cancelled').reduce((acc, o) => acc + o.totalEtb, 0)
    );
    const weeklySummary = {
      startDate: weekStartKey,
      endDate: reportDate,
      totalOrders: weekOrders.length,
      netSalesEtb: weekNetSales,
      verifiedCollectionsEtb: round2(
        weekProviderBreakdown.reduce((acc, b) => acc + b.netVerifiedEtb, 0)
      ),
      refundsEtb: round2(weekRefunds.reduce((acc, r) => acc + r.amountEtb, 0)),
      expensesEtb: round2(weekExpenses.reduce((acc, e) => acc + e.amountEtb, 0)),
      providerBreakdown: weekProviderBreakdown,
    };

    const currentMonthKey = reportDate.slice(0, 7);
    const monthDt = new Date(`${currentMonthKey}-01T12:00:00Z`);
    monthDt.setUTCMonth(monthDt.getUTCMonth() - 1);
    const prevMonthKey = monthDt.toISOString().slice(0, 7);

    const monthOrders = allOrdersInScope.filter(
      (o) => toAddisDateKey(o.createdAtIso).slice(0, 7) === currentMonthKey
    );
    const prevMonthOrders = allOrdersInScope.filter(
      (o) => toAddisDateKey(o.createdAtIso).slice(0, 7) === prevMonthKey
    );
    const monthPayments = allPaymentsInScope.filter(
      (p) => toAddisDateKey(p.paymentDateIso).slice(0, 7) === currentMonthKey
    );
    const monthRefunds = allRefundsInScope.filter(
      (r) => toAddisDateKey(r.refundedAtIso).slice(0, 7) === currentMonthKey
    );
    const monthExpenses = allExpensesInScope.filter(
      (e) => e.expenseDate.slice(0, 7) === currentMonthKey
    );
    const monthClosings = allClosingReportsInScope.filter(
      (c) => c.businessDate.slice(0, 7) === currentMonthKey
    );

    const monthProviderBreakdown = buildProviderBreakdown({
      providers,
      payments: monthPayments,
      refunds: monthRefunds,
    });
    const monthNetSales = round2(
      monthOrders.filter((o) => o.status !== 'cancelled').reduce((acc, o) => acc + o.totalEtb, 0)
    );
    const prevMonthNetSales = round2(
      prevMonthOrders
        .filter((o) => o.status !== 'cancelled')
        .reduce((acc, o) => acc + o.totalEtb, 0)
    );
    const monthGrowthPercent =
      prevMonthNetSales > 0
        ? round2(((monthNetSales - prevMonthNetSales) / prevMonthNetSales) * 100)
        : null;

    const monthlySummary = {
      month: currentMonthKey,
      previousMonth: prevMonthKey,
      totalOrders: monthOrders.length,
      netSalesEtb: monthNetSales,
      previousMonthNetSalesEtb: prevMonthNetSales,
      monthOverMonthGrowthPercent: monthGrowthPercent,
      verifiedCollectionsEtb: round2(
        monthProviderBreakdown.reduce((acc, b) => acc + b.netVerifiedEtb, 0)
      ),
      refundsEtb: round2(monthRefunds.reduce((acc, r) => acc + r.amountEtb, 0)),
      expensesEtb: round2(monthExpenses.reduce((acc, e) => acc + e.amountEtb, 0)),
      totalCashVarianceEtb: round2(
        monthClosings.reduce((acc, c) => acc + (c.cashDifferenceEtb || 0), 0)
      ),
      closingLog: monthClosings.slice(0, 31).map((c) => ({
        id: c.id,
        businessDate: c.businessDate,
        status: c.status,
        expectedClosingCashEtb: c.expectedClosingCashEtb,
        actualCountedCashEtb: c.actualCountedCashEtb,
        cashDifferenceEtb: c.cashDifferenceEtb,
        totalVerifiedCollectionsEtb: c.totalVerifiedCollectionsEtb,
      })),
      providerBreakdown: monthProviderBreakdown,
    };

    // 8. Financial & Profitability Report (Part 6.4)
    const recipeCostByProduct = new Map<string, number>();
    for (const r of detailedRecipes) {
      if (r.isArchived) continue;
      const ver = r.versions.find((v) => v.id === r.activeVersionId) || r.versions[0];
      if (ver && ver.costSummary.costPerUnitEtb !== null) {
        if (!recipeCostByProduct.has(r.productId) || r.status === 'approved') {
          recipeCostByProduct.set(r.productId, ver.costSummary.costPerUnitEtb);
        }
      }
    }

    let estimatedCogsEtb = 0;
    let unitsWithKnownCost = 0;
    let totalUnitsInRange = 0;
    for (const order of nonCancelledOrders) {
      for (const item of order.items) {
        totalUnitsInRange += item.quantity;
        const unitCost = item.productId ? recipeCostByProduct.get(item.productId) : undefined;
        if (unitCost !== undefined) {
          estimatedCogsEtb += unitCost * item.quantity;
          unitsWithKnownCost += item.quantity;
        }
      }
    }
    estimatedCogsEtb = round2(estimatedCogsEtb);

    const grossOrderRevenueEtb = round2(
      nonCancelledOrders.reduce((acc, o) => acc + o.subtotalEtb + o.deliveryFeeEtb, 0)
    );
    const totalDiscountsEtb = round2(
      nonCancelledOrders.reduce((acc, o) => acc + o.discountEtb, 0)
    );
    const netOrderRevenueEtb = round2(nonCancelledOrders.reduce((acc, o) => acc + o.totalEtb, 0));
    const totalExpensesEtb = round2(expensesInRange.reduce((acc, e) => acc + e.amountEtb, 0));
    const cashExpensesEtb = round2(
      expensesInRange
        .filter((e) => e.paymentCategory === 'cash')
        .reduce((acc, e) => acc + e.amountEtb, 0)
    );
    const electronicExpensesEtb = round2(
      expensesInRange
        .filter((e) => e.paymentCategory !== 'cash')
        .reduce((acc, e) => acc + e.amountEtb, 0)
    );

    const expenseByCategoryMap = new Map<string, { category: string; amountEtb: number; count: number }>();
    for (const e of expensesInRange) {
      const entry = expenseByCategoryMap.get(e.category) || {
        category: e.category,
        amountEtb: 0,
        count: 0,
      };
      entry.amountEtb = round2(entry.amountEtb + e.amountEtb);
      entry.count += 1;
      expenseByCategoryMap.set(e.category, entry);
    }

    const grossProfitEtb = round2(netOrderRevenueEtb - estimatedCogsEtb);
    const netOperatingProfitEtb = round2(grossProfitEtb - totalExpensesEtb);

    const verifiedCashCollectionsEtb = round2(
      providerBreakdownRange
        .filter((b) => b.category === 'cash')
        .reduce((acc, b) => acc + b.netVerifiedEtb, 0)
    );
    const verifiedBankCollectionsEtb = round2(
      providerBreakdownRange
        .filter((b) => b.category === 'bank_transfer')
        .reduce((acc, b) => acc + b.netVerifiedEtb, 0)
    );
    const verifiedMobileCollectionsEtb = round2(
      providerBreakdownRange
        .filter((b) => b.category === 'mobile_money')
        .reduce((acc, b) => acc + b.netVerifiedEtb, 0)
    );
    const pendingCashEtb = round2(
      providerBreakdownRange
        .filter((b) => b.category === 'cash')
        .reduce((acc, b) => acc + b.pendingEtb, 0)
    );
    const pendingElectronicEtb = round2(
      providerBreakdownRange
        .filter((b) => b.category !== 'cash')
        .reduce((acc, b) => acc + b.pendingEtb, 0)
    );

    const financialClosingReportsInRange = allClosingReportsInScope
      .filter((c) => {
        if (fromKey && c.businessDate < fromKey) return false;
        if (toKey && c.businessDate > toKey) return false;
        return true;
      })
      .sort((a, b) => b.businessDate.localeCompare(a.businessDate));

    const financialTrendMap = new Map<
      string,
      {
        period: string;
        netSalesEtb: number;
        verifiedCollectionsEtb: number;
        refundsEtb: number;
        expensesEtb: number;
        netCashPositionEtb: number;
      }
    >();
    const ensureFinBucket = (period: string) => {
      const existing = financialTrendMap.get(period);
      if (existing) return existing;
      const created = {
        period,
        netSalesEtb: 0,
        verifiedCollectionsEtb: 0,
        refundsEtb: 0,
        expensesEtb: 0,
        netCashPositionEtb: 0,
      };
      financialTrendMap.set(period, created);
      return created;
    };

    for (const o of nonCancelledOrders) {
      const b = ensureFinBucket(getBucketKey(o.createdAtIso, groupBy));
      b.netSalesEtb = round2(b.netSalesEtb + o.totalEtb);
    }
    for (const p of verifiedPayments) {
      const b = ensureFinBucket(getBucketKey(p.paymentDateIso, groupBy));
      b.verifiedCollectionsEtb = round2(
        b.verifiedCollectionsEtb + (p.amountPaidEtb - (p.refundedAmountEtb || 0))
      );
    }
    for (const r of refundsInRange) {
      const b = ensureFinBucket(getBucketKey(r.refundedAtIso, groupBy));
      b.refundsEtb = round2(b.refundsEtb + r.amountEtb);
    }
    for (const e of expensesInRange) {
      const b = ensureFinBucket(getBucketKey(`${e.expenseDate}T12:00:00Z`, groupBy));
      b.expensesEtb = round2(b.expensesEtb + e.amountEtb);
    }
    const financialTrendsSeries = Array.from(financialTrendMap.values())
      .map((row) => ({
        ...row,
        netCashPositionEtb: round2(row.verifiedCollectionsEtb - row.expensesEtb),
      }))
      .sort((a, b) => a.period.localeCompare(b.period));

    const totalVerifiedCollectionsEtb = round2(
      verifiedCashCollectionsEtb + verifiedBankCollectionsEtb + verifiedMobileCollectionsEtb
    );

    const financialReport = {
      grossOrderRevenueEtb,
      discountsEtb: totalDiscountsEtb,
      netOrderRevenueEtb,
      totalVerifiedCollectionsEtb,
      refundsEtb: refundedAmountEtb,
      estimatedCogsEtb,
      cogsCoveragePercent:
        totalUnitsInRange > 0 ? round2((unitsWithKnownCost / totalUnitsInRange) * 100) : 0,
      grossProfitEtb,
      totalOperatingExpensesEtb: totalExpensesEtb,
      cashExpensesEtb,
      electronicExpensesEtb,
      netOperatingProfitEtb,
      outstandingCustomerBalancesEtb: calculateUnpaidBalanceForOrders(ordersInRange),
      reconciliationByChannel: {
        physicalCash: {
          netVerifiedEtb: verifiedCashCollectionsEtb,
          pendingEtb: pendingCashEtb,
          expensesPaidEtb: cashExpensesEtb,
          netCashFlowEtb: round2(verifiedCashCollectionsEtb - cashExpensesEtb),
        },
        bankTransfers: {
          netVerifiedEtb: verifiedBankCollectionsEtb,
          pendingEtb: round2(
            providerBreakdownRange
              .filter((b) => b.category === 'bank_transfer')
              .reduce((acc, b) => acc + b.pendingEtb, 0)
          ),
          providers: providerBreakdownRange.filter((b) => b.category === 'bank_transfer'),
        },
        mobileMoney: {
          netVerifiedEtb: verifiedMobileCollectionsEtb,
          pendingEtb: round2(
            providerBreakdownRange
              .filter((b) => b.category === 'mobile_money')
              .reduce((acc, b) => acc + b.pendingEtb, 0)
          ),
          providers: providerBreakdownRange.filter((b) => b.category === 'mobile_money'),
        },
        pendingElectronicTotalEtb: pendingElectronicEtb,
        electronicExpensesEtb,
      },
      expensesByCategory: Array.from(expenseByCategoryMap.values()).sort(
        (a, b) => b.amountEtb - a.amountEtb
      ),
      expensesLedger: expensesInRange.slice(0, 150),
      providerBreakdown: providerBreakdownRange,
      cashReconciliationSummary: {
        reportsCount: financialClosingReportsInRange.length,
        approvedCount: financialClosingReportsInRange.filter((c) => c.status === 'approved').length,
        pendingReviewCount: financialClosingReportsInRange.filter(
          (c) => c.status === 'submitted' || c.status === 'correction_requested'
        ).length,
        totalExpectedCashEtb: round2(
          financialClosingReportsInRange.reduce((acc, c) => acc + c.expectedClosingCashEtb, 0)
        ),
        totalCountedCashEtb: round2(
          financialClosingReportsInRange.reduce((acc, c) => acc + (c.actualCountedCashEtb ?? 0), 0)
        ),
        totalCashVarianceEtb: round2(
          financialClosingReportsInRange.reduce((acc, c) => acc + (c.cashDifferenceEtb ?? 0), 0)
        ),
        closingLog: financialClosingReportsInRange.slice(0, 31).map((c) => ({
          id: c.id,
          businessDate: c.businessDate,
          status: c.status,
          expectedClosingCashEtb: c.expectedClosingCashEtb,
          actualCountedCashEtb: c.actualCountedCashEtb,
          cashDifferenceEtb: c.cashDifferenceEtb,
          totalVerifiedCollectionsEtb: c.totalVerifiedCollectionsEtb,
        })),
      },
      trendsSeries: financialTrendsSeries,
    };

    const scopedCustomers =
      dataScope === 'demo'
        ? customers.filter((c) => c.isDemo === true)
        : dataScope === 'real'
          ? customers.filter((c) => c.isDemo !== true)
          : customers;
    const newCustomersInRangeCount = scopedCustomers.filter((c) => {
      const k = toAddisDateKey(c.createdAtIso);
      if (fromKey && k < fromKey) return false;
      if (toKey && k > toKey) return false;
      return true;
    }).length;

    // Customer frequency & range activity
    const custRangeStats = new Map<string, { ordersCount: number; spendEtb: number }>();
    for (const o of nonCancelledOrders) {
      const key = o.customerId || o.guestPhone;
      if (!key) continue;
      const entry = custRangeStats.get(key) || { ordersCount: 0, spendEtb: 0 };
      entry.ordersCount += 1;
      entry.spendEtb = round2(entry.spendEtb + o.totalEtb);
      custRangeStats.set(key, entry);
    }

    const buyingCustomers = scopedCustomers.filter((c) => c.totalOrders > 0);
    const totalCustomerOrdersCount = buyingCustomers.reduce((acc, c) => acc + c.totalOrders, 0);
    const totalCustomerSpendSum = buyingCustomers.reduce((acc, c) => acc + c.totalSpendingEtb, 0);
    const averageOrdersPerCustomer =
      buyingCustomers.length > 0 ? round2(totalCustomerOrdersCount / buyingCustomers.length) : 0;
    const averageSpendPerCustomerEtb =
      buyingCustomers.length > 0 ? round2(totalCustomerSpendSum / buyingCustomers.length) : 0;
    const frequencyDistribution = [
      {
        bucket: '1 order',
        count: buyingCustomers.filter((c) => c.totalOrders === 1).length,
      },
      {
        bucket: '2–3 orders',
        count: buyingCustomers.filter((c) => c.totalOrders >= 2 && c.totalOrders <= 3).length,
      },
      {
        bucket: '4+ orders',
        count: buyingCustomers.filter((c) => c.totalOrders >= 4).length,
      },
    ];

    const recentActiveCustomers = [...scopedCustomers]
      .filter((c) => c.lastOrderDateIso !== null)
      .sort((a, b) => (b.lastOrderDateIso || '').localeCompare(a.lastOrderDateIso || ''))
      .slice(0, 20)
      .map((c) => {
        const rangeStat = custRangeStats.get(c.id) || custRangeStats.get(c.phone);
        return {
          ...c,
          ordersInRangeCount: rangeStat?.ordersCount ?? 0,
          spendInRangeEtb: rangeStat?.spendEtb ?? 0,
        };
      });

    // Previous period comparison for Sales
    let salesPreviousPeriod: {
      dateFrom: string;
      dateTo: string;
      netSalesEtb: number;
      ordersCount: number;
      growthPercent: number | null;
    } | null = null;
    if (fromKey && toKey) {
      const startDt = new Date(`${fromKey}T12:00:00Z`);
      const endDt = new Date(`${toKey}T12:00:00Z`);
      const spanDays = Math.max(
        1,
        Math.round((endDt.getTime() - startDt.getTime()) / 86400000) + 1
      );
      const prevTo = addDaysToDateKey(fromKey, -1);
      const prevFrom = addDaysToDateKey(prevTo, -(spanDays - 1));
      const prevOrders = allOrdersInScope.filter((o) => {
        const k = toAddisDateKey(o.createdAtIso);
        return k >= prevFrom && k <= prevTo && o.status !== 'cancelled';
      });
      const prevNetSales = round2(prevOrders.reduce((acc, o) => acc + o.totalEtb, 0));
      salesPreviousPeriod = {
        dateFrom: prevFrom,
        dateTo: prevTo,
        netSalesEtb: prevNetSales,
        ordersCount: prevOrders.length,
        growthPercent:
          prevNetSales > 0
            ? round2(((netOrderRevenueEtb - prevNetSales) / prevNetSales) * 100)
            : null,
      };
    }

    // Lowest selling & product catalog availability
    const activeCatalog = products.filter((p) => !p.isArchived);
    const allCatalogProductPerf = activeCatalog.map((p) => {
      const sold = prodPerfMap.get(p.id);
      return {
        productId: p.id,
        productName: p.name,
        categoryName: p.categoryName,
        priceEtb: p.priceEtb,
        isAvailable: p.isAvailable,
        unitsSold: sold?.unitsSold ?? 0,
        orderRevenueEtb: sold?.orderRevenueEtb ?? 0,
      };
    });
    const lowestSellingProducts = [...allCatalogProductPerf]
      .sort(
        (a, b) =>
          a.unitsSold - b.unitsSold ||
          a.orderRevenueEtb - b.orderRevenueEtb ||
          a.productName.localeCompare(b.productName)
      )
      .slice(0, 15);

    const productAvailabilitySummary = {
      totalActiveCatalog: activeCatalog.length,
      availableCount: activeCatalog.filter((p) => p.isAvailable).length,
      unavailableCount: activeCatalog.filter((p) => !p.isAvailable).length,
      archivedCount: products.filter((p) => p.isArchived).length,
    };

    // Split payment & pending/rejected breakdown for Payments Report
    const pendingPaymentsInRange = paymentsInRange.filter(
      (p) =>
        p.paymentStatus !== 'failed' &&
        p.paymentStatus !== 'rejected' &&
        p.paymentStatus !== 'reversed' &&
        (!p.verification || p.verification.verificationStatus === 'pending')
    );
    const rejectedPaymentsInRange = paymentsInRange.filter(
      (p) => p.verification?.verificationStatus === 'rejected' || p.paymentStatus === 'failed'
    );

    const orderPaymentCounts = new Map<
      string,
      Array<{ method: string; category: string; amountEtb: number }>
    >();
    for (const p of paymentsInRange) {
      if (p.verification?.verificationStatus === 'rejected' || p.paymentStatus === 'failed') {
        continue;
      }
      const list = orderPaymentCounts.get(p.orderId) || [];
      list.push({
        method: p.paymentMethod,
        category: p.paymentCategory,
        amountEtb: p.amountPaidEtb,
      });
      orderPaymentCounts.set(p.orderId, list);
    }

    let unpaidOrdersCount = 0;
    let singlePaymentOrdersCount = 0;
    let splitPaymentOrdersCount = 0;
    let splitPaymentTotalEtb = 0;
    const splitOrdersList: Array<{
      orderId: string;
      orderReference: string;
      guestName: string;
      totalEtb: number;
      paidEtb: number;
      paymentMethods: string[];
      createdAtIso: string;
    }> = [];

    for (const o of nonCancelledOrders) {
      const orderPays =
        (o.payments && o.payments.length > 0
          ? o.payments
              .filter(
                (p) =>
                  p.verification?.verificationStatus !== 'rejected' &&
                  p.paymentStatus !== 'failed'
              )
              .map((p) => ({
                method: p.paymentMethod,
                category: p.paymentCategory,
                amountEtb: p.amountPaidEtb,
              }))
          : orderPaymentCounts.get(o.id)) || [];

      if (orderPays.length === 0) {
        unpaidOrdersCount += 1;
      } else if (orderPays.length === 1) {
        singlePaymentOrdersCount += 1;
      } else {
        splitPaymentOrdersCount += 1;
        const paidEtb = round2(orderPays.reduce((acc, p) => acc + p.amountEtb, 0));
        splitPaymentTotalEtb = round2(splitPaymentTotalEtb + paidEtb);
        splitOrdersList.push({
          orderId: o.id,
          orderReference: o.orderReference,
          guestName: o.guestName,
          totalEtb: o.totalEtb,
          paidEtb,
          paymentMethods: Array.from(new Set(orderPays.map((p) => p.method))),
          createdAtIso: o.createdAtIso,
        });
      }
    }

    const cashRows = providerBreakdownRange.filter((b) => b.category === 'cash');
    const electronicRows = providerBreakdownRange.filter((b) => b.category !== 'cash');

    const recentOrdersList = [...ordersInRange]
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso))
      .slice(0, 100)
      .map((o) => ({
        id: o.id,
        orderReference: o.orderReference,
        guestName: o.guestName,
        guestPhone: o.guestPhone,
        status: o.status,
        paymentStatus: o.paymentStatus,
        fulfillmentMethod: o.fulfillmentMethod,
        totalEtb: o.totalEtb,
        itemsCount: o.items.reduce((acc, item) => acc + item.quantity, 0),
        paymentMethodsSummary: o.paymentMethodsSummary || [],
        createdAtIso: o.createdAtIso,
        isDemo: o.isDemo ?? false,
      }));

    const scopedActivityInRange = recentActivityLogs.filter((log) => {
      const k = toAddisDateKey(log.createdAtIso);
      if (fromKey && k < fromKey) return false;
      if (toKey && k > toKey) return false;
      return true;
    });
    const overviewRecentActivity =
      scopedActivityInRange.length > 0
        ? scopedActivityInRange.slice(0, 10)
        : recentActivityLogs.slice(0, 10);

    return {
      timezone: 'Africa/Addis_Ababa',
      currency: 'ETB',
      dataScope,
      restrictedToInventoryScope: false,
      filters: {
        dateFrom: params.dateFrom ?? null,
        dateTo: params.dateTo ?? null,
        groupBy,
        reportDate,
      },
      salesReport: {
        summary: {
          totalOrders: ordersInRange.length,
          nonCancelledOrders: nonCancelledOrders.length,
          grossOrderValueEtb: grossOrderRevenueEtb,
          totalOrderValueEtb: netOrderRevenueEtb,
          totalDiscountEtb: totalDiscountsEtb,
          recordedPaymentsEtb: round2(
            paymentsInRange.reduce((acc, p) => acc + p.amountPaidEtb, 0)
          ),
          verifiedRevenueEtb: round2(
            verifiedPayments.reduce(
              (acc, p) => acc + (p.amountPaidEtb - (p.refundedAmountEtb || 0)),
              0
            )
          ),
          refundedAmountEtb,
          refundedCount: Math.max(
            refundsInRange.length,
            ordersInRange.filter((o) => o.paymentStatus === 'refunded').length
          ),
        },
        previousPeriod: salesPreviousPeriod,
        hourlySeries: fromKey && toKey && fromKey === toKey ? dailyReport.hourlySales : null,
        series: salesSeries,
      },
      ordersReport: {
        totalOrders: ordersInRange.length,
        completedOrders: ordersInRange.filter((o) => o.status === 'completed').length,
        pendingOrders: ordersInRange.filter((o) =>
          ['pending', 'confirmed', 'preparing', 'ready'].includes(o.status)
        ).length,
        cancelledOrders: ordersInRange.filter((o) => o.status === 'cancelled').length,
        refundedOrders: ordersInRange.filter(
          (o) =>
            o.paymentStatus === 'refunded' ||
            o.paymentStatus === 'partially_refunded' ||
            o.paymentStatus === 'reversed'
        ).length,
        averageOrderValueEtb:
          nonCancelledOrders.length > 0
            ? Math.round(netOrderRevenueEtb / nonCancelledOrders.length)
            : 0,
        byStatus: orderStatusBreakdown,
        byFulfillment: fulfillmentBreakdown,
        orders: recentOrdersList,
      },
      productsReport: {
        products: productPerformance,
        lowestSellingProducts,
        availabilitySummary: productAvailabilitySummary,
        categories: Array.from(catPerfMap.values()).sort(
          (a, b) => b.orderRevenueEtb - a.orderRevenueEtb
        ),
      },
      paymentsReport: {
        totalRecordedCount: paymentsInRange.length,
        recordedAmountEtb: round2(
          paymentsInRange.reduce((acc, p) => acc + p.amountPaidEtb, 0)
        ),
        verifiedAmountEtb: round2(
          verifiedPayments.reduce((acc, p) => acc + p.amountPaidEtb, 0)
        ),
        pendingAmountEtb: round2(
          pendingPaymentsInRange.reduce((acc, p) => acc + p.amountPaidEtb, 0)
        ),
        rejectedCount: rejectedPaymentsInRange.length,
        rejectedAmountEtb: round2(
          rejectedPaymentsInRange.reduce((acc, p) => acc + p.amountPaidEtb, 0)
        ),
        refundedAmountEtb,
        refundedCount: refundsInRange.length,
        pendingVerificationCount: pendingPaymentsInRange.length,
        outstandingBalancesEtb: financialReport.outstandingCustomerBalancesEtb,
        cashSummary: {
          recordedCount: cashRows.reduce((acc, r) => acc + r.recordedCount, 0),
          verifiedEtb: round2(cashRows.reduce((acc, r) => acc + r.verifiedEtb, 0)),
          pendingEtb: round2(cashRows.reduce((acc, r) => acc + r.pendingEtb, 0)),
          refundedEtb: round2(cashRows.reduce((acc, r) => acc + r.refundedEtb, 0)),
          netVerifiedEtb: round2(cashRows.reduce((acc, r) => acc + r.netVerifiedEtb, 0)),
        },
        electronicSummary: {
          recordedCount: electronicRows.reduce((acc, r) => acc + r.recordedCount, 0),
          verifiedEtb: round2(electronicRows.reduce((acc, r) => acc + r.verifiedEtb, 0)),
          pendingEtb: round2(electronicRows.reduce((acc, r) => acc + r.pendingEtb, 0)),
          refundedEtb: round2(electronicRows.reduce((acc, r) => acc + r.refundedEtb, 0)),
          netVerifiedEtb: round2(electronicRows.reduce((acc, r) => acc + r.netVerifiedEtb, 0)),
        },
        splitPaymentAnalysis: {
          totalOrdersAnalyzed: nonCancelledOrders.length,
          unpaidOrdersCount,
          singlePaymentOrdersCount,
          splitPaymentOrdersCount,
          splitPaymentTotalEtb,
          splitOrders: splitOrdersList.slice(0, 30),
        },
        byMethod: Array.from(methodMap.values()),
        byProvider: providerBreakdownRange,
      },
      customersReport: {
        totalCustomers: scopedCustomers.length,
        newCustomersInRangeCount,
        activeCustomersInRangeCount: custRangeStats.size,
        registeredCount: scopedCustomers.filter((c) => c.isRegistered).length,
        guestCount: scopedCustomers.filter((c) => !c.isRegistered).length,
        newSegmentCount: scopedCustomers.filter((c) => c.customerSegment === 'new').length,
        returningSegmentCount: scopedCustomers.filter((c) => c.customerSegment === 'returning')
          .length,
        averageOrdersPerCustomer,
        averageSpendPerCustomerEtb,
        frequencyDistribution,
        topCustomers: [...scopedCustomers]
          .sort((a, b) => b.totalSpendingEtb - a.totalSpendingEtb || b.totalOrders - a.totalOrders)
          .slice(0, 15),
        recentActiveCustomers,
      },
      promotionsReport: {
        totalPromotions: scopedPromos.length,
        activeCount: scopedPromos.filter((p) => p.computedStatus === 'active').length,
        totalDiscountGrantedInRangeEtb: round2(
          promoItems.reduce((acc, p) => acc + p.discountGrantedInRangeEtb, 0)
        ),
        items: promoItems,
      },
      dailyReport,
      weeklySummary,
      monthlySummary,
      financialReport,
      overviewReport: {
        recentActivity: overviewRecentActivity,
      },
      inventoryReport,
      recipesReport,
    };
  },

  async updateCmsContent(
    input: {
      contactInfo?: Record<string, unknown>;
      cmsContent?: Record<string, unknown>;
      businessProfile?: Record<string, unknown>;
      featuredProductIds?: string[];
    },
    actorUserId: string
  ) {
    const store = getStore();
    const existingSettings = await store.listAllSettings();
    const byKey = new Map(existingSettings.map((s) => [s.settingKey, s]));

    if (input.contactInfo) {
      const prev = byKey.get('contact_info')?.settingValue ?? {};
      await store.upsertSetting(
        {
          settingKey: 'contact_info',
          settingValue: { ...prev, ...input.contactInfo },
          isPublic: true,
          description: 'Customer-facing boutique contact details and operating hours',
        },
        actorUserId
      );
    }

    if (input.cmsContent) {
      const prev = byKey.get('cms_content')?.settingValue ?? {};
      await store.upsertSetting(
        {
          settingKey: 'cms_content',
          settingValue: { ...prev, ...input.cmsContent },
          isPublic: true,
          description: 'Storefront editorial copy and promotional banner',
        },
        actorUserId
      );
    }

    if (input.businessProfile) {
      const prev = byKey.get('business_profile')?.settingValue ?? {};
      await store.upsertSetting(
        {
          settingKey: 'business_profile',
          settingValue: { ...prev, ...input.businessProfile },
          isPublic: true,
          description: 'Public store identity, address, and currency',
        },
        actorUserId
      );
    }

    if (input.featuredProductIds) {
      const featuredSet = new Set(input.featuredProductIds);
      const products = await store.listProducts({ includeArchived: false });
      for (const product of products) {
        const shouldBeFeatured = featuredSet.has(product.id);
        if (product.isFeatured !== shouldBeFeatured) {
          await store.updateProduct(
            product.id,
            { isFeatured: shouldBeFeatured },
            actorUserId
          );
        }
      }
    }

    await store.logActivity({
      actorUserId,
      action: 'cms.updated',
      entityType: 'cms',
      entityId: 'storefront_content',
      metadata: {
        updatedContact: Boolean(input.contactInfo),
        updatedCopy: Boolean(input.cmsContent),
        updatedProfile: Boolean(input.businessProfile),
        updatedFeaturedCount: input.featuredProductIds?.length ?? null,
      },
    });

    return {
      publicSettings: await store.getPublicSettings(),
      featuredProductIds: input.featuredProductIds,
    };
  },
};
