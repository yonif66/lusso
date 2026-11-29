import type {
  CashMovementRecord,
  CashierSessionRecord,
  ClosingProviderSummary,
  DailyClosingReportRecord,
  ExpenseRecord,
  FinancialAdjustmentRecord,
  OrderPaymentStatus,
  OrderRecordInternal,
  PaymentCategory,
  PaymentProviderRecord,
  PaymentRecord,
  PaymentRefundRecord,
} from '../types/domain.ts';

export function round2(val: number): number {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

export function toAddisDateKey(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString.slice(0, 10);
  }
  const addisMs = date.getTime() + 3 * 60 * 60 * 1000;
  return new Date(addisMs).toISOString().slice(0, 10);
}

export function toAddisHour(isoString: string): number {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 12;
  const addisMs = date.getTime() + 3 * 60 * 60 * 1000;
  return new Date(addisMs).getUTCHours();
}

export function getTodayAddisDateKey(): string {
  return toAddisDateKey(new Date().toISOString());
}

export function defaultSeededPaymentProviders(): PaymentProviderRecord[] {
  const nowIso = '2026-01-10T08:00:00.000Z';
  return [
    {
      id: '66666666-6666-4666-8666-666666666601',
      code: 'cash',
      name: 'Cash',
      category: 'cash',
      isActive: true,
      requiresReference: false,
      requiresVerification: false,
      instructions:
        'Collect physical ETB banknotes/coins at the front counter and count into cash drawer.',
      notes: 'Physical cash collected at counter. Included in physical daily cash drawer reconciliation.',
      displayOrder: 1,
      demoWeight: 42,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: '66666666-6666-4666-8666-666666666602',
      code: 'cbe',
      name: 'Commercial Bank of Ethiopia (CBE)',
      category: 'bank_transfer',
      isActive: true,
      requiresReference: true,
      requiresVerification: true,
      instructions:
        'Record CBE transfer reference / FT number. Verify against CBE statement before settlement.',
      notes: 'Electronic bank transfer. Tracked separately from physical cash.',
      displayOrder: 2,
      demoWeight: 25,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: '66666666-6666-4666-8666-666666666603',
      code: 'awash_bank',
      name: 'Awash Bank',
      category: 'bank_transfer',
      isActive: true,
      requiresReference: true,
      requiresVerification: true,
      instructions: 'Record Awash Bank transfer reference. Verify against Awash Bank record.',
      notes: 'Electronic bank transfer. Tracked separately from physical cash.',
      displayOrder: 3,
      demoWeight: 11,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: '66666666-6666-4666-8666-666666666604',
      code: 'telebirr',
      name: 'Telebirr',
      category: 'mobile_money',
      isActive: true,
      requiresReference: true,
      requiresVerification: true,
      instructions:
        'Record Telebirr transaction ID. Verify against Telebirr merchant SMS/portal.',
      notes: 'Mobile money collection. Tracked separately from physical cash.',
      displayOrder: 4,
      demoWeight: 22,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
  ];
}

export function inferPaymentCategory(methodName: string): PaymentCategory {
  const lower = methodName.toLowerCase();
  if (lower.includes('cash')) return 'cash';
  if (lower.includes('telebirr') || lower.includes('mpesa') || lower.includes('m-pesa') || lower.includes('mobile')) {
    return 'mobile_money';
  }
  return 'bank_transfer';
}

export function resolveProviderMatch(
  providers: PaymentProviderRecord[],
  providerId?: string | null,
  paymentMethod?: string | null
): PaymentProviderRecord | null {
  if (providerId) {
    const byId = providers.find((p) => p.id === providerId);
    if (byId) return byId;
  }
  const raw = (paymentMethod || '').trim().toLowerCase();
  if (!raw) return null;

  const exact = providers.find(
    (p) => p.code.toLowerCase() === raw || p.name.toLowerCase() === raw
  );
  if (exact) return exact;

  // Known aliases from legacy records or shorthand input
  if (raw === 'cash' || raw.includes('cash at counter') || raw.includes('physical cash')) {
    return providers.find((p) => p.code === 'cash') || null;
  }
  if (raw === 'cbe' || raw.includes('cbe') || raw.includes('commercial bank of ethiopia')) {
    return providers.find((p) => p.code === 'cbe') || null;
  }
  if (raw === 'awash' || raw.includes('awash')) {
    return providers.find((p) => p.code === 'awash_bank') || null;
  }
  if (raw.includes('telebirr')) {
    return providers.find((p) => p.code === 'telebirr') || null;
  }

  return (
    providers.find(
      (p) =>
        raw.includes(p.code.toLowerCase()) ||
        p.name.toLowerCase().includes(raw) ||
        raw.includes(p.name.toLowerCase())
    ) || null
  );
}

export interface OrderPaymentComputation {
  verifiedGrossEtb: number;
  verifiedRefundedEtb: number;
  netVerifiedEtb: number;
  pendingEtb: number;
  activeAllocatedEtb: number;
  remainingAllocatableEtb: number;
  unpaidBalanceEtb: number;
  orderPaymentStatus: OrderPaymentStatus;
}

export function computeOrderPaymentSummary(
  orderTotalEtb: number,
  payments: PaymentRecord[]
): OrderPaymentComputation {
  let verifiedGrossEtb = 0;
  let verifiedRefundedEtb = 0;
  let pendingEtb = 0;

  for (const p of payments) {
    const isRejected =
      p.verification?.verificationStatus === 'rejected' || p.paymentStatus === 'rejected';
    const isFailed = p.paymentStatus === 'failed';
    const isReversed = p.paymentStatus === 'reversed';

    if (isReversed) {
      // Reversed payments have 0 active contribution
      if (p.verification?.verificationStatus === 'verified') {
        verifiedRefundedEtb += Math.min(p.amountPaidEtb, p.refundedAmountEtb || p.amountPaidEtb);
        verifiedGrossEtb += p.amountPaidEtb;
      }
      continue;
    }

    if (isRejected || isFailed) {
      continue;
    }

    if (p.verification?.verificationStatus === 'verified') {
      verifiedGrossEtb += p.amountPaidEtb;
      verifiedRefundedEtb += p.refundedAmountEtb || 0;
    } else {
      pendingEtb += p.amountPaidEtb;
    }
  }

  verifiedGrossEtb = round2(verifiedGrossEtb);
  verifiedRefundedEtb = round2(verifiedRefundedEtb);
  const netVerifiedEtb = Math.max(0, round2(verifiedGrossEtb - verifiedRefundedEtb));
  pendingEtb = round2(pendingEtb);
  const activeAllocatedEtb = round2(netVerifiedEtb + pendingEtb);
  const remainingAllocatableEtb = Math.max(0, round2(orderTotalEtb - activeAllocatedEtb));
  const unpaidBalanceEtb = Math.max(0, round2(orderTotalEtb - netVerifiedEtb));

  let orderPaymentStatus: OrderPaymentStatus = 'unpaid';
  if (netVerifiedEtb >= orderTotalEtb && orderTotalEtb > 0) {
    orderPaymentStatus = 'paid';
  } else if (verifiedRefundedEtb > 0 && netVerifiedEtb > 0) {
    orderPaymentStatus = 'partially_refunded';
  } else if (verifiedRefundedEtb > 0 && netVerifiedEtb <= 0) {
    orderPaymentStatus = 'refunded';
  } else if (netVerifiedEtb > 0) {
    orderPaymentStatus = 'partially_paid';
  } else if (pendingEtb > 0) {
    orderPaymentStatus = 'pending';
  } else if (payments.some((p) => p.paymentStatus === 'reversed')) {
    orderPaymentStatus = 'reversed';
  } else if (payments.some((p) => p.paymentStatus === 'failed')) {
    orderPaymentStatus = 'failed';
  } else if (payments.some((p) => p.paymentStatus === 'rejected' || p.verification?.verificationStatus === 'rejected')) {
    orderPaymentStatus = 'rejected';
  }

  return {
    verifiedGrossEtb,
    verifiedRefundedEtb,
    netVerifiedEtb,
    pendingEtb,
    activeAllocatedEtb,
    remainingAllocatableEtb,
    unpaidBalanceEtb,
    orderPaymentStatus,
  };
}

export function buildProviderBreakdown(params: {
  providers: PaymentProviderRecord[];
  payments: PaymentRecord[];
  refunds: PaymentRefundRecord[];
}): ClosingProviderSummary[] {
  const map = new Map<string, ClosingProviderSummary>();

  for (const prov of [...params.providers].sort((a, b) => a.displayOrder - b.displayOrder)) {
    map.set(prov.id, {
      providerId: prov.id,
      providerCode: prov.code,
      providerName: prov.name,
      category: prov.category,
      recordedCount: 0,
      recordedEtb: 0,
      verifiedCount: 0,
      verifiedEtb: 0,
      pendingCount: 0,
      pendingEtb: 0,
      rejectedCount: 0,
      rejectedEtb: 0,
      failedCount: 0,
      failedEtb: 0,
      refundedCount: 0,
      refundedEtb: 0,
      netVerifiedEtb: 0,
    });
  }

  const getOrCreateBucket = (
    providerId: string | null,
    methodName: string,
    category: PaymentCategory
  ): ClosingProviderSummary => {
    const matched = resolveProviderMatch(params.providers, providerId, methodName);
    const key = matched?.id || `legacy:${methodName.toLowerCase()}`;
    const existing = map.get(key);
    if (existing) return existing;
    const created: ClosingProviderSummary = {
      providerId: matched?.id ?? providerId ?? null,
      providerCode: matched?.code || methodName.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      providerName: matched?.name || methodName,
      category: matched?.category || category || inferPaymentCategory(methodName),
      recordedCount: 0,
      recordedEtb: 0,
      verifiedCount: 0,
      verifiedEtb: 0,
      pendingCount: 0,
      pendingEtb: 0,
      rejectedCount: 0,
      rejectedEtb: 0,
      failedCount: 0,
      failedEtb: 0,
      refundedCount: 0,
      refundedEtb: 0,
      netVerifiedEtb: 0,
    };
    map.set(key, created);
    return created;
  };

  for (const p of params.payments) {
    const bucket = getOrCreateBucket(p.providerId, p.paymentMethod, p.paymentCategory);
    bucket.recordedCount += 1;
    bucket.recordedEtb = round2(bucket.recordedEtb + p.amountPaidEtb);

    if (p.paymentStatus === 'failed') {
      bucket.failedCount += 1;
      bucket.failedEtb = round2(bucket.failedEtb + p.amountPaidEtb);
    } else if (
      p.paymentStatus === 'rejected' ||
      p.verification?.verificationStatus === 'rejected'
    ) {
      bucket.rejectedCount += 1;
      bucket.rejectedEtb = round2(bucket.rejectedEtb + p.amountPaidEtb);
    } else if (p.verification?.verificationStatus === 'verified') {
      bucket.verifiedCount += 1;
      bucket.verifiedEtb = round2(bucket.verifiedEtb + p.amountPaidEtb);
    } else if (p.paymentStatus !== 'reversed') {
      bucket.pendingCount += 1;
      bucket.pendingEtb = round2(bucket.pendingEtb + p.amountPaidEtb);
    }
  }

  for (const r of params.refunds) {
    const bucket = getOrCreateBucket(r.providerId, r.paymentMethod, r.paymentCategory);
    bucket.refundedCount += 1;
    bucket.refundedEtb = round2(bucket.refundedEtb + r.amountEtb);
  }

  const summaries = Array.from(map.values()).map((s) => ({
    ...s,
    netVerifiedEtb: round2(s.verifiedEtb - s.refundedEtb),
  }));

  return summaries;
}

export function computeDailyClosingCalculations(params: {
  businessDate: string;
  session: CashierSessionRecord | null;
  providers: PaymentProviderRecord[];
  orders: OrderRecordInternal[];
  payments: PaymentRecord[];
  refunds: PaymentRefundRecord[];
  expenses: ExpenseRecord[];
  cashMovements: CashMovementRecord[];
  adjustments?: FinancialAdjustmentRecord[];
}): Omit<
  DailyClosingReportRecord,
  | 'id'
  | 'cashierId'
  | 'cashierName'
  | 'status'
  | 'actualCountedCashEtb'
  | 'cashDifferenceEtb'
  | 'cashierNotes'
  | 'submittedAtIso'
  | 'reviewedBy'
  | 'reviewedByName'
  | 'reviewedAtIso'
  | 'reviewNotes'
  | 'snapshotLockedAtIso'
  | 'isDemo'
  | 'createdAtIso'
  | 'updatedAtIso'
> {
  const dayOrders = params.orders.filter(
    (o) => toAddisDateKey(o.createdAtIso) === params.businessDate
  );
  const dayPayments = params.payments.filter(
    (p) => toAddisDateKey(p.paymentDateIso) === params.businessDate
  );
  const dayRefunds = params.refunds.filter(
    (r) => toAddisDateKey(r.refundedAtIso) === params.businessDate
  );
  const dayExpenses = params.expenses.filter((e) => e.expenseDate === params.businessDate);
  const dayMovements = params.cashMovements.filter(
    (m) =>
      m.businessDate === params.businessDate &&
      (!params.session || m.sessionId === params.session.id)
  );

  const providerBreakdown = buildProviderBreakdown({
    providers: params.providers,
    payments: dayPayments,
    refunds: dayRefunds,
  });

  const openingFloatEtb = round2(params.session?.openingFloatEtb ?? 0);
  const verifiedCashSalesEtb = round2(
    providerBreakdown
      .filter((p) => p.category === 'cash')
      .reduce((acc, p) => acc + p.verifiedEtb, 0)
  );
  const otherCashInEtb = round2(
    dayMovements
      .filter((m) => m.movementType === 'other_cash_in')
      .reduce((acc, m) => acc + m.amountEtb, 0)
  );
  const cashRefundsEtb = round2(
    dayRefunds
      .filter((r) => r.paymentCategory === 'cash')
      .reduce((acc, r) => acc + r.amountEtb, 0)
  );
  const cashExpensesEtb = round2(
    dayExpenses
      .filter((e) => e.paymentCategory === 'cash')
      .reduce((acc, e) => acc + e.amountEtb, 0)
  );
  const cashDropsWithdrawalsEtb = round2(
    dayMovements
      .filter(
        (m) =>
          m.movementType === 'cash_drop' ||
          m.movementType === 'cash_withdrawal' ||
          m.movementType === 'petty_cash'
      )
      .reduce((acc, m) => acc + m.amountEtb, 0)
  );
  const cashAdjustmentsEtb = round2(
    (params.adjustments || [])
      .filter((a) => a.adjustmentType === 'cash_correction')
      .reduce((acc, a) => acc + a.amountEtb, 0)
  );

  const expectedClosingCashEtb = round2(
    openingFloatEtb +
      verifiedCashSalesEtb +
      otherCashInEtb -
      cashRefundsEtb -
      cashExpensesEtb -
      cashDropsWithdrawalsEtb +
      cashAdjustmentsEtb
  );

  const completedOrderSalesEtb = round2(
    dayOrders
      .filter((o) => o.status === 'completed')
      .reduce((acc, o) => acc + o.totalEtb, 0)
  );

  const totalVerifiedCollectionsEtb = round2(
    providerBreakdown.reduce((acc, p) => acc + p.netVerifiedEtb, 0)
  );

  return {
    businessDate: params.businessDate,
    sessionId: params.session?.id ?? null,
    openingFloatEtb,
    verifiedCashSalesEtb,
    otherCashInEtb,
    cashRefundsEtb,
    cashExpensesEtb,
    cashDropsWithdrawalsEtb,
    expectedClosingCashEtb,
    completedOrderSalesEtb,
    totalVerifiedCollectionsEtb,
    providerBreakdown,
    adjustments: params.adjustments || [],
  };
}
