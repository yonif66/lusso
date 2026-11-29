import crypto from 'node:crypto';
import type {
  CashMovementRecord,
  CashierSessionRecord,
  CustomerRecord,
  DailyClosingReportRecord,
  DetailedRecipeRecord,
  ExpenseCategory,
  ExpenseRecord,
  FinancialAdjustmentRecord,
  FulfillmentMethod,
  IngredientCategoryRecord,
  IngredientRecord,
  InventoryTransactionRecord,
  InventoryTransactionType,
  OrderItemSnapshotRecord,
  OrderRecordInternal,
  OrderStatus,
  PaymentProviderRecord,
  PaymentRecord,
  PaymentRefundRecord,
  ProductRecipeRecord,
  ProductRecord,
  PromotionRecord,
  RecipeVersionIngredientRecord,
} from '../types/domain.ts';
import { formatFulfillmentLabel, formatStatusLabel } from '../types/domain.ts';
import { computeConvertedCost } from '../utils/unitConversion.ts';
import {
  computeDailyClosingCalculations,
  computeOrderPaymentSummary,
  getTodayAddisDateKey,
  round2,
  toAddisDateKey,
} from './closingMath.ts';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addisDateDaysAgo(todayKey: string, daysAgo: number): string {
  const dt = new Date(`${todayKey}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - daysAgo);
  return dt.toISOString().slice(0, 10);
}

function makeAddisIso(dateKey: string, addisHour: number, minute: number, second = 0): string {
  // Addis Ababa is UTC+3 year-round. Build local Addis timestamp and subtract 3 hours for UTC ISO.
  const hh = String(Math.max(0, Math.min(23, addisHour))).padStart(2, '0');
  const mm = String(Math.max(0, Math.min(59, minute))).padStart(2, '0');
  const ss = String(Math.max(0, Math.min(59, second))).padStart(2, '0');
  const utcMs = Date.parse(`${dateKey}T${hh}:${mm}:${ss}.000Z`) - 3 * 60 * 60 * 1000;
  return new Date(utcMs).toISOString();
}

const FIRST_NAMES = [
  'Abebe', 'Selamawit', 'Dawit', 'Bethlehem', 'Eyob', 'Mekdes', 'Yohannes', 'Rahel',
  'Bereket', 'Tigist', 'Daniel', 'Hanna', 'Yonas', 'Meron', 'Solomon', 'Sara',
  'Tewodros', 'Liya', 'Kidist', 'Natnael', 'Biniyam', 'Mahlet', 'Samuel', 'Eden',
  'Robel', 'Ruth', 'Elias', 'Tsion', 'Mikias', 'Fikir', 'Henok', 'Seble',
  'Kaleb', 'Nardos', 'Biruk', 'Rediet', 'Nahom', 'kalkidan', 'Amanuel', 'Betelhem',
];

const LAST_NAMES = [
  'Tadesse', 'Bekele', 'Haile', 'Kebede', 'Tesfaye', 'Girma', 'Alemu', 'Mekonnen',
  'Desta', 'Assefa', 'Getachew', 'Solomon', 'Abate', 'Wondimu', 'Negash', 'Lemma',
  'Mengistu', 'Gebre', 'Kassa', 'Fikadu', 'Demissie', 'Worku', 'Tsegaye', 'Berhanu',
];

const ADDIS_NEIGHBORHOODS = [
  'Summit Fiyel Bet, near Safari Academy',
  'Bole Atlas, behind Shoa Supermarket',
  'CMC Michael, beside Century Mall',
  'Kazanchis, near Radisson Blu',
  'Sarbet, opposite AU Gate',
  'Bole Medhanialem, Edna Mall area',
  'Ayat Zone 2, near St. Gabriel',
  'Piassa, near Churchill Avenue',
  'Gerji Mebrat Hail, Imperial Hotel',
  'Yeka Abado, near Condominium Block 14',
];

export interface DemoDatasetOutput {
  customers: CustomerRecord[];
  promotions: PromotionRecord[];
  orders: OrderRecordInternal[];
  payments: PaymentRecord[];
  refunds: PaymentRefundRecord[];
  expenses: ExpenseRecord[];
  sessions: CashierSessionRecord[];
  cashMovements: CashMovementRecord[];
  closingReports: DailyClosingReportRecord[];
  adjustments: FinancialAdjustmentRecord[];
  suppliers: import('../types/domain.ts').SupplierRecord[];
  ingredients: IngredientRecord[];
  inventoryTransactions: InventoryTransactionRecord[];
  detailedRecipes: DetailedRecipeRecord[];
  productRecipes: ProductRecipeRecord[];
  promotionUsages: Array<{
    promotionId: string;
    orderId: string;
    customerId: string | null;
    discountAppliedEtb: number;
  }>;
}

export function buildEthiopianDemoDataset(params: {
  providers: PaymentProviderRecord[];
  products: ProductRecord[];
  ingredients: IngredientRecord[];
  ingredientCategories?: IngredientCategoryRecord[];
  ownerId: string;
  managerId: string;
  cashierId: string;
  days: number;
  targetOrders: number;
  targetCustomers: number;
  orderSequenceStart: number;
}): DemoDatasetOutput {
  const rng = mulberry32(20261120);
  const todayKey = getTodayAddisDateKey();
  const activeProviders = params.providers.filter((p) => p.isActive);
  const fallbackProviders = activeProviders.length > 0 ? activeProviders : params.providers;

  const cashProvider =
    fallbackProviders.find((p) => p.category === 'cash' || p.code === 'cash') || fallbackProviders[0];
  const cbeProvider =
    fallbackProviders.find((p) => p.code === 'cbe' || p.name.toLowerCase().includes('cbe')) ||
    fallbackProviders.find((p) => p.category === 'bank_transfer') ||
    fallbackProviders[0];
  const awashProvider =
    fallbackProviders.find((p) => p.code === 'awash_bank' || p.name.toLowerCase().includes('awash')) ||
    cbeProvider;
  const telebirrProvider =
    fallbackProviders.find((p) => p.code === 'telebirr' || p.category === 'mobile_money') ||
    cbeProvider;

  const pickWeightedProvider = (): PaymentProviderRecord => {
    const weighted = fallbackProviders.filter((p) => p.demoWeight > 0);
    const pool = weighted.length > 0 ? weighted : fallbackProviders;
    const totalW = pool.reduce((acc, p) => acc + Math.max(1, p.demoWeight), 0);
    let r = rng() * totalW;
    for (const p of pool) {
      r -= Math.max(1, p.demoWeight);
      if (r <= 0) return p;
    }
    return pool[0];
  };

  // 1. Build 150-300 fictional Ethiopian customers (guaranteed today + 30d spread)
  const customers: CustomerRecord[] = [];
  for (let i = 0; i < params.targetCustomers; i += 1) {
    const fn = FIRST_NAMES[i % FIRST_NAMES.length];
    const ln = LAST_NAMES[(i * 7 + Math.floor(i / FIRST_NAMES.length)) % LAST_NAMES.length];
    const capFn = fn.charAt(0).toUpperCase() + fn.slice(1);
    const createdDaysAgo =
      i < 3
        ? 0
        : i < Math.max(12, Math.floor(params.targetCustomers * 0.45))
          ? Math.floor(rng() * Math.min(30, params.days))
          : Math.floor(rng() * params.days);
    const createdIso = makeAddisIso(
      addisDateDaysAgo(todayKey, createdDaysAgo),
      9 + Math.floor(rng() * 10),
      Math.floor(rng() * 60)
    );
    const phoneSuffix = String(100000 + i * 37).slice(-6);
    const prefix = i % 5 === 0 ? '0920' : i % 3 === 0 ? '0930' : '0911';
    const hasEmail = i % 2 === 0;
    customers.push({
      id: crypto.randomUUID(),
      profileId: null,
      fullName: `${capFn} ${ln}`,
      phone: `${prefix}${phoneSuffix}`,
      email: hasEmail ? `${capFn.toLowerCase()}.${ln.toLowerCase()}.${i + 1}@example.com` : null,
      notes: i % 8 === 0 ? 'Regular tiramisu box & espresso guest (Demo)' : null,
      status: 'active',
      contactPreferences: {
        allowPhoneContact: true,
        allowEmailContact: hasEmail,
      },
      addresses: [
        {
          id: crypto.randomUUID(),
          label: 'Home / Office',
          addressLine: ADDIS_NEIGHBORHOODS[i % ADDIS_NEIGHBORHOODS.length],
          landmark: 'Addis Ababa',
          city: 'Addis Ababa',
          isDefault: true,
        },
      ],
      isDemo: true,
      createdAtIso: createdIso,
      updatedAtIso: createdIso,
    });
  }

  // 2. Demo promotions
  const promoStartIso = makeAddisIso(addisDateDaysAgo(todayKey, params.days), 8, 0);
  const promoEndIso = makeAddisIso(addisDateDaysAgo(todayKey, -30), 23, 0);
  const promotions: PromotionRecord[] = [
    {
      id: crypto.randomUUID(),
      code: 'DEMO-TIRAMISU10',
      name: 'Demo Weekend Tiramisu 10%',
      description: 'Demonstration 10% savings across signature tiramisu collections.',
      promotionType: 'percentage',
      discountType: 'percentage',
      discountValue: 10,
      minOrderEtb: 800,
      maxDiscountEtb: 600,
      maxUses: null,
      maxUsesPerCustomer: null,
      usesCount: 0,
      applicableProductIds: [],
      applicableCategoryIds: [],
      startsAtIso: promoStartIso,
      endsAtIso: promoEndIso,
      isActive: true,
      computedStatus: 'active',
      totalDiscountGrantedEtb: 0,
      createdAtIso: promoStartIso,
    },
    {
      id: crypto.randomUUID(),
      code: 'DEMO-SWEET150',
      name: 'Demo Celebration Cake 150 ETB Off',
      description: 'Demonstration 150 ETB reward on celebration orders over 1,500 ETB.',
      promotionType: 'fixed_etb',
      discountType: 'fixed_etb',
      discountValue: 150,
      minOrderEtb: 1500,
      maxDiscountEtb: 150,
      maxUses: null,
      maxUsesPerCustomer: null,
      usesCount: 0,
      applicableProductIds: [],
      applicableCategoryIds: [],
      startsAtIso: promoStartIso,
      endsAtIso: promoEndIso,
      isActive: true,
      computedStatus: 'active',
      totalDiscountGrantedEtb: 0,
      createdAtIso: promoStartIso,
    },
  ];
  // Tag promotions with isDemo via extra property supported by DB & localStore
  const taggedPromotions = promotions.map((p) => Object.assign(p, { isDemo: true }));

  const availableProducts = params.products.filter(
    (p) => !p.isArchived && p.isAvailable && p.isPriceConfirmed !== false && p.priceEtb > 0
  );
  const fallbackPriced = params.products.filter(
    (p) => !p.isArchived && p.isPriceConfirmed !== false && p.priceEtb > 0
  );
  const positivePricePool = params.products.filter((p) => p.priceEtb > 0);
  const productPool =
    availableProducts.length > 0
      ? availableProducts
      : fallbackPriced.length > 0
        ? fallbackPriced
        : positivePricePool;

  // 3. Allocate organic order counts & daily gross revenue targets (~60,000 ETB/day avg)
  const dowWeights = [1.24, 0.88, 0.83, 0.90, 0.96, 1.12, 1.27];
  const dailyCounts: number[] = [];
  const rawDayScores: number[] = [];
  const avgOrdersPerDay = params.targetOrders / Math.max(1, params.days);
  const minDayOrders = Math.max(4, Math.floor(avgOrdersPerDay * 0.55));

  for (let d = params.days - 1; d >= 0; d -= 1) {
    const dk = addisDateDaysAgo(todayKey, d);
    const dow = new Date(`${dk}T12:00:00Z`).getUTCDay();
    const weekendBoost = dowWeights[dow] ?? 1.0;
    const growthFactor = 0.93 + ((params.days - d) / Math.max(1, params.days)) * 0.14;
    const organicJitter = 0.84 + rng() * 0.34;
    const occasionalShift = rng() < 0.09 ? 0.81 : rng() > 0.91 ? 1.19 : 1.0;
    const score = weekendBoost * growthFactor * organicJitter * occasionalShift;
    rawDayScores.push(score);

    const estCount = Math.round(avgOrdersPerDay * (0.85 * weekendBoost * (0.88 + rng() * 0.24) + 0.15 * growthFactor));
    dailyCounts.push(
      d === 0
        ? Math.max(avgOrdersPerDay >= 14 ? 18 : 12, estCount)
        : Math.max(minDayOrders, estCount)
    );
  }

  // Reconcile dailyCounts to exact params.targetOrders using strided indices to avoid uniform flat days
  const currentTotal = dailyCounts.reduce((a, b) => a + b, 0);
  let diff = params.targetOrders - currentTotal;
  let stepCursor = 0;
  while (diff !== 0 && stepCursor < dailyCounts.length * 12) {
    const pos = (stepCursor * 7) % Math.max(1, dailyCounts.length - 1);
    if (diff > 0) {
      dailyCounts[pos] += 1;
      diff -= 1;
    } else if (dailyCounts[pos] > minDayOrders) {
      dailyCounts[pos] -= 1;
      diff += 1;
    }
    stepCursor += 1;
  }

  // Compute daily gross revenue targets centered at ~60,000 ETB/day (organic 41k–79k range)
  const DAILY_AVG_GROSS_ETB = 60800;
  const scoreMean =
    rawDayScores.reduce((acc, s) => acc + s, 0) / Math.max(1, rawDayScores.length);
  const dailyRevenueTargets = rawDayScores.map((score, i) => {
    const countBias = dailyCounts[i] / Math.max(1, avgOrdersPerDay);
    const blended = 0.65 * (score / Math.max(0.01, scoreMean)) + 0.35 * countBias;
    const target = Math.round(DAILY_AVG_GROSS_ETB * blended);
    return Math.max(41200, Math.min(78900, target));
  });
  // Recenter once while respecting realistic [41k, 79k] bounds
  const meanTarget =
    dailyRevenueTargets.reduce((a, b) => a + b, 0) / Math.max(1, dailyRevenueTargets.length);
  if (meanTarget > 0) {
    const scaleBack = DAILY_AVG_GROSS_ETB / meanTarget;
    for (let i = 0; i < dailyRevenueTargets.length; i += 1) {
      dailyRevenueTargets[i] = Math.max(
        41200,
        Math.min(78900, Math.round(dailyRevenueTargets[i] * scaleBack + (rng() - 0.5) * 420))
      );
    }
  }

  const orders: OrderRecordInternal[] = [];
  const payments: PaymentRecord[] = [];
  const refunds: PaymentRefundRecord[] = [];
  const promotionUsages: DemoDatasetOutput['promotionUsages'] = [];
  const expenses: ExpenseRecord[] = [];
  const sessions: CashierSessionRecord[] = [];
  const cashMovements: CashMovementRecord[] = [];
  const closingReports: DailyClosingReportRecord[] = [];
  const adjustments: FinancialAdjustmentRecord[] = [];
  const inventoryTransactions: InventoryTransactionRecord[] = [];

  let seq = params.orderSequenceStart;
  let payRefSeq = 9001;

  const nextRef = (prov: PaymentProviderRecord): string => {
    payRefSeq += 1;
    if (prov.category === 'cash') return `CASH-RCPT-${payRefSeq}`;
    if (prov.code === 'cbe') return `FT26${payRefSeq}CBE`;
    if (prov.code === 'awash_bank') return `AWB-${payRefSeq}77`;
    if (prov.code === 'telebirr') return `TB99${payRefSeq}`;
    return `${prov.code.toUpperCase()}-${payRefSeq}`;
  };

  const makePaymentRow = (pParams: {
    order: OrderRecordInternal;
    provider: PaymentProviderRecord;
    amount: number;
    iso: string;
    verifyState: 'verified' | 'pending' | 'rejected' | 'failed';
    refundAmount?: number;
    refundType?: 'refund' | 'partial_refund' | 'reversal';
    refundReason?: string;
  }) => {
    const payId = crypto.randomUUID();
    const refundedAmt = pParams.refundAmount ? round2(Math.min(pParams.amount, pParams.refundAmount)) : 0;
    const isVerified = pParams.verifyState === 'verified';
    let payStatus: PaymentRecord['paymentStatus'] = 'pending';
    if (pParams.verifyState === 'failed') payStatus = 'failed';
    else if (pParams.verifyState === 'rejected') payStatus = 'rejected';
    else if (refundedAmt >= pParams.amount && pParams.refundType === 'reversal') payStatus = 'reversed';
    else if (refundedAmt >= pParams.amount) payStatus = 'refunded';
    else if (refundedAmt > 0) payStatus = 'partially_refunded';
    else if (isVerified) {
      payStatus = pParams.amount >= pParams.order.totalEtb ? 'paid' : 'partially_paid';
    } else {
      payStatus = 'pending_verification';
    }

    const verBy =
      pParams.provider.category === 'cash' ? params.cashierId : params.managerId;

    const payment: PaymentRecord = {
      id: payId,
      orderId: pParams.order.id,
      orderReference: pParams.order.orderReference,
      customerName: pParams.order.guestName,
      orderTotalEtb: pParams.order.totalEtb,
      providerId: pParams.provider.id,
      paymentMethod: pParams.provider.name,
      paymentCategory: pParams.provider.category,
      amountPaidEtb: round2(pParams.amount),
      refundedAmountEtb: refundedAmt,
      paymentReference: nextRef(pParams.provider),
      paymentDateIso: pParams.iso,
      paymentStatus: payStatus,
      recordedBy: params.cashierId,
      notes: 'Demonstration transaction',
      isDemo: true,
      createdAtIso: pParams.iso,
      verification:
        pParams.verifyState === 'pending' || pParams.verifyState === 'failed'
          ? {
              id: crypto.randomUUID(),
              verificationStatus: 'pending',
              verifiedBy: null,
              verifiedAtIso: null,
              verificationNotes: pParams.verifyState === 'failed' ? 'Transfer failed or timed out' : null,
            }
          : {
              id: crypto.randomUUID(),
              verificationStatus: pParams.verifyState,
              verifiedBy: verBy,
              verifiedAtIso: pParams.iso,
              verificationNotes:
                pParams.verifyState === 'rejected'
                  ? 'Reference could not be matched on statement'
                  : pParams.provider.category === 'cash'
                    ? 'Confirmed at counter'
                    : 'Verified against provider statement',
            },
    };
    payments.push(payment);

    if (refundedAmt > 0) {
      const refIso = new Date(Date.parse(pParams.iso) + 45 * 60 * 1000).toISOString();
      refunds.push({
        id: crypto.randomUUID(),
        paymentId: payId,
        orderId: pParams.order.id,
        orderReference: pParams.order.orderReference,
        providerId: pParams.provider.id,
        paymentMethod: pParams.provider.name,
        paymentCategory: pParams.provider.category,
        amountEtb: refundedAmt,
        refundType: pParams.refundType || (refundedAmt >= pParams.amount ? 'refund' : 'partial_refund'),
        reason: pParams.refundReason || 'Customer requested order adjustment',
        referenceNumber: `RF-${payRefSeq}`,
        refundedBy: params.managerId,
        refundedAtIso: refIso,
        isDemo: true,
      });
    }
    return payment;
  };

  // Weighted EAT hours between 08:00 and 20:00
  const hourChoices = [8, 9, 9, 10, 10, 11, 12, 13, 14, 15, 15, 16, 16, 17, 17, 18, 18, 19, 20];

  for (let d = params.days - 1; d >= 0; d -= 1) {
    const dayIdx = params.days - 1 - d;
    const dateKey = addisDateDaysAgo(todayKey, d);
    const countForDay = dailyCounts[dayIdx];
    const dayTargetGrossEtb = dailyRevenueTargets[dayIdx];
    const isToday = d === 0;

    // Open register session for this business date
    const openingFloatEtb = 3000 + (dayIdx % 4) * 500;
    const sessionId = crypto.randomUUID();
    const sessionOpenedIso = makeAddisIso(dateKey, 7, 45);
    const session: CashierSessionRecord = {
      id: sessionId,
      businessDate: dateKey,
      openedBy: params.cashierId,
      openedAtIso: sessionOpenedIso,
      openingFloatEtb,
      status: isToday ? 'open' : d === 1 ? 'closing_submitted' : 'approved',
      notes: isToday ? 'Active today demonstration shift' : `Summit Fiyel Bet shift (${dateKey})`,
      isDemo: true,
    };
    sessions.push(session);

    // Cash-in movements scaled for ~ETB 60k/day café cash flow (cash_drop added after day cash sales are tallied)
    if (dayIdx % 5 === 0 || isToday) {
      cashMovements.push({
        id: crypto.randomUUID(),
        sessionId,
        businessDate: dateKey,
        movementType: 'other_cash_in',
        amountEtb: 1000,
        reason: 'Extra small-change float added to drawer',
        referenceNumber: `IN-${dateKey.replace(/-/g, '')}`,
        performedBy: params.cashierId,
        performedAtIso: makeAddisIso(dateKey, 11, 20),
        isDemo: true,
      });
    }

    // Operational expenses for the day (mix of cash & electronic, realistic for ~60k/day cafe)
    const dayExpenseTemplates: Array<{
      cat: ExpenseCategory;
      desc: string;
      amt: number;
      prov: PaymentProviderRecord;
    }> = [
      {
        cat: 'ingredients',
        desc: 'Fresh dairy cream, eggs & seasonal berries',
        amt: 950 + ((dayIdx * 3 + Math.floor(rng() * 4)) % 6) * 180,
        prov: cashProvider,
      },
      {
        cat: 'packaging',
        desc: 'Pastry takeaway boxes, ribbons & espresso cups',
        amt: 1250 + ((dayIdx * 5 + Math.floor(rng() * 4)) % 5) * 220,
        prov: dayIdx % 2 === 0 ? cbeProvider : telebirrProvider,
      },
      {
        cat: 'delivery',
        desc: 'Addis rider dispatch & insulated box fees',
        amt: 640 + ((dayIdx * 7 + Math.floor(rng() * 3)) % 5) * 110,
        prov: telebirrProvider,
      },
      {
        cat: 'utilities',
        desc: 'Espresso bar ice, purified water & counter supplies',
        amt: 480 + (dayIdx % 4) * 90,
        prov: cashProvider,
      },
    ];
    const expCount = isToday ? 3 : dayIdx % 3 === 0 ? 3 : 2;
    for (let eIdx = 0; eIdx < expCount; eIdx += 1) {
      const tpl = dayExpenseTemplates[(dayIdx + eIdx) % dayExpenseTemplates.length];
      expenses.push({
        id: crypto.randomUUID(),
        expenseDate: dateKey,
        category: tpl.cat,
        description: tpl.desc,
        amountEtb: tpl.amt,
        providerId: tpl.prov.id,
        paymentMethod: tpl.prov.name,
        paymentCategory: tpl.prov.category,
        referenceNumber: tpl.prov.category === 'cash' ? null : `EXP-${dateKey.replace(/-/g, '')}-${eIdx + 1}`,
        recordedBy: params.cashierId,
        approvedBy: params.managerId,
        notes: 'Demo operating expense',
        isDemo: true,
        createdAtIso: makeAddisIso(dateKey, 12 + eIdx * 2, 10 + eIdx * 7),
      });
    }

    const dayOrders: OrderRecordInternal[] = [];
    const dayPayments: PaymentRecord[] = [];
    const dayRefunds: PaymentRefundRecord[] = [];

    // Pre-determine order statuses so active (non-cancelled) orders hit the day's target gross revenue
    const dayStatuses: OrderStatus[] = [];
    for (let o = 0; o < countForDay; o += 1) {
      let status: OrderStatus = 'completed';
      if (isToday) {
        if (o === 0 || o === 1) status = 'completed';
        else if (o === 2 || o === 3) status = 'ready';
        else if (o === 4 || o === 5) status = 'preparing';
        else if (o === 6 || o === 7) status = 'confirmed';
        else if (o === 8) status = 'pending';
        else if (o === countForDay - 1) status = 'cancelled';
        else status = o % 2 === 0 ? 'completed' : 'ready';
      } else {
        const r = rng();
        if (r < 0.85) status = 'completed';
        else if (r < 0.92) status = 'ready';
        else if (r < 0.95) status = 'confirmed';
        else status = 'cancelled';
      }
      dayStatuses.push(status);
    }

    // Assign diverse per-order target values summing to dayTargetGrossEtb across non-cancelled orders
    const activeOrderWeights = dayStatuses.map((st) => {
      if (st === 'cancelled') return 0;
      const tier = rng();
      if (tier < 0.34) return 0.45 + rng() * 0.28; // Quick café visit / duo
      if (tier < 0.80) return 0.86 + rng() * 0.42; // Family / office pastry box
      return 1.42 + rng() * 0.72; // Celebration / group assortment
    });
    const sumWeights = activeOrderWeights.reduce((a, b) => a + b, 0) || 1;
    const perLineQtyCap = avgOrdersPerDay >= 14 ? 10 : 24;

    for (let o = 0; o < countForDay; o += 1) {
      seq += 1;
      const cust = customers[(dayIdx * 13 + o * 7 + Math.floor(rng() * 5)) % customers.length];
      const addisHour = hourChoices[(o * 3 + dayIdx + Math.floor(rng() * 3)) % hourChoices.length];
      const minute = Math.floor(rng() * 60);
      const createdIso = makeAddisIso(dateKey, addisHour, minute);
      const status = dayStatuses[o];

      const orderTargetEtb =
        status === 'cancelled'
          ? 1100 + Math.round(rng() * 1400)
          : (dayTargetGrossEtb * activeOrderWeights[o]) / sumWeights;

      // Determine promo intent upfront so item selection compensates cleanly
      const willApplyPctPromo = o % 9 === 0 && orderTargetEtb >= 800;
      const willApplyFixedPromo = !willApplyPctPromo && o % 15 === 0 && orderTargetEtb >= 1500;
      const preDiscountTarget = willApplyPctPromo
        ? orderTargetEtb / 0.9
        : willApplyFixedPromo
          ? orderTargetEtb + 150
          : orderTargetEtb;

      const desiredLines =
        preDiscountTarget < 1500
          ? rng() < 0.45 ? 1 : 2
          : preDiscountTarget < 3400
            ? rng() < 0.5 ? 3 : 4
            : rng() < 0.5 ? 4 : 5;

      // Pick distinct confirmed-price Lusso products for this order
      const pickedIndices = new Set<number>();
      let pickAttempts = 0;
      while (
        pickedIndices.size < Math.min(desiredLines, productPool.length) &&
        pickAttempts < productPool.length * 3
      ) {
        const idx =
          (dayIdx * 5 + o * 3 + pickAttempts * 7 + Math.floor(rng() * productPool.length)) %
          productPool.length;
        pickedIndices.add(idx);
        pickAttempts += 1;
      }

      const orderItems: OrderItemSnapshotRecord[] = Array.from(pickedIndices).map((pIdx) => {
        const prod = productPool[pIdx];
        const validVariants = prod.variants.filter((v) => v.isAvailable && v.priceEtb > 0);
        const variant =
          validVariants.length > 0 && rng() < 0.4
            ? validVariants[Math.floor(rng() * validVariants.length)]
            : null;
        const unitPrice = variant ? variant.priceEtb : prod.priceEtb;
        return {
          id: crypto.randomUUID(),
          productId: prod.id,
          variantId: variant?.id ?? null,
          productName: prod.name,
          variantLabel: variant?.label ?? null,
          unitPriceEtb: unitPrice,
          quantity: 1,
          lineTotalEtb: unitPrice,
        };
      });

      // Scale item quantities naturally using real menu prices to match orderTargetEtb
      let subtotalEtb = round2(orderItems.reduce((acc, it) => acc + it.lineTotalEtb, 0));
      let growLoops = 0;
      while (subtotalEtb < preDiscountTarget - 180 && growLoops < 65) {
        growLoops += 1;
        const candidates = orderItems.filter((it) => it.quantity < perLineQtyCap);
        if (candidates.length === 0) {
          if (orderItems.length < productPool.length) {
            const extraProd =
              productPool[(dayIdx + o + growLoops * 5) % productPool.length];
            const extraVar =
              extraProd.variants.find((v) => v.isAvailable && v.priceEtb > 0) || null;
            const uPrice = extraVar ? extraVar.priceEtb : extraProd.priceEtb;
            orderItems.push({
              id: crypto.randomUUID(),
              productId: extraProd.id,
              variantId: extraVar?.id ?? null,
              productName: extraProd.name,
              variantLabel: extraVar?.label ?? null,
              unitPriceEtb: uPrice,
              quantity: 1,
              lineTotalEtb: uPrice,
            });
            subtotalEtb = round2(subtotalEtb + uPrice);
            continue;
          }
          break;
        }
        const chosen = candidates[Math.floor(rng() * candidates.length)];
        const remainingGap = preDiscountTarget - subtotalEtb;
        if (
          subtotalEtb >= preDiscountTarget * 0.85 &&
          chosen.unitPriceEtb > remainingGap * 1.45
        ) {
          break;
        }
        chosen.quantity += 1;
        chosen.lineTotalEtb = round2(chosen.unitPriceEtb * chosen.quantity);
        subtotalEtb = round2(subtotalEtb + chosen.unitPriceEtb);
      }

      const fulfillment: FulfillmentMethod = rng() < 0.68 ? 'pickup' : 'delivery';
      let promoApplied: PromotionRecord | null = null;
      let discountEtb = 0;
      if (willApplyPctPromo && subtotalEtb >= 800) {
        promoApplied = taggedPromotions[0];
        discountEtb = Math.min(600, round2(subtotalEtb * 0.1));
      } else if (willApplyFixedPromo && subtotalEtb >= 1500) {
        promoApplied = taggedPromotions[1];
        discountEtb = 150;
      }

      const totalEtb = Math.max(0, round2(subtotalEtb - discountEtb));

      const orderId = crypto.randomUUID();
      const order: OrderRecordInternal = {
        id: orderId,
        orderReference: `LSO-DEMO-${seq}`,
        trackingToken: crypto.randomBytes(12).toString('hex'),
        idempotencyKey: null,
        customerId: cust.id,
        userId: null,
        guestName: cust.fullName,
        guestPhone: cust.phone,
        guestEmail: cust.email,
        fulfillmentMethod: fulfillment,
        fulfillmentLabel: formatFulfillmentLabel(fulfillment),
        deliveryAddress: fulfillment === 'delivery' ? cust.addresses[0]?.addressLine || 'Addis Ababa' : null,
        preferredTime: `${String(addisHour).padStart(2, '0')}:30`,
        customerNotes: null,
        promotionId: promoApplied?.id ?? null,
        promotionSnapshot: promoApplied
          ? {
              promotionId: promoApplied.id,
              code: promoApplied.code,
              name: promoApplied.name,
              promotionType: promoApplied.promotionType,
              discountType: promoApplied.discountType,
              discountValue: promoApplied.discountValue,
              discountAppliedEtb: discountEtb,
            }
          : null,
        subtotalEtb,
        deliveryFeeEtb: 0,
        discountEtb,
        totalEtb,
        currency: 'ETB',
        status,
        paymentStatus: 'unpaid',
        isDemo: true,
        createdAtIso: createdIso,
        updatedAtIso: createdIso,
        items: orderItems,
        statusHistory: [
          {
            id: crypto.randomUUID(),
            fromStatus: null,
            toStatus: status,
            label: formatStatusLabel(status),
            changedBy: params.cashierId,
            timestampIso: createdIso,
            note: 'Demo order entry',
          },
        ],
      };

      if (promoApplied && status !== 'cancelled') {
        promoApplied.usesCount += 1;
        promotionUsages.push({
          promotionId: promoApplied.id,
          orderId: order.id,
          customerId: cust.id,
          discountAppliedEtb: discountEtb,
        });
      }

      const orderPays: PaymentRecord[] = [];
      const payIso = new Date(Date.parse(createdIso) + 8 * 60 * 1000).toISOString();

      if (status !== 'cancelled' && totalEtb > 0) {
        if (isToday && o === 0) {
          // Today Split payment: Cash (verified) + CBE (verified)
          const cashPart = round2(totalEtb * 0.4);
          const cbePart = round2(totalEtb - cashPart);
          orderPays.push(
            makePaymentRow({ order, provider: cashProvider, amount: cashPart, iso: payIso, verifyState: 'verified' }),
            makePaymentRow({ order, provider: cbeProvider, amount: cbePart, iso: payIso, verifyState: 'verified' })
          );
        } else if (isToday && o === 1) {
          // Today Split payment: Telebirr (verified) + Awash Bank (pending verification)
          const tbPart = round2(totalEtb * 0.5);
          const awPart = round2(totalEtb - tbPart);
          orderPays.push(
            makePaymentRow({ order, provider: telebirrProvider, amount: tbPart, iso: payIso, verifyState: 'verified' }),
            makePaymentRow({ order, provider: awashProvider, amount: awPart, iso: payIso, verifyState: 'pending' })
          );
        } else if (isToday && o === 2) {
          // Today Partial payment via Cash (60% paid, 40% unpaid balance)
          const partial = round2(totalEtb * 0.6);
          orderPays.push(
            makePaymentRow({ order, provider: cashProvider, amount: partial, iso: payIso, verifyState: 'verified' })
          );
        } else if (isToday && o === 3) {
          // Today Pending CBE payment awaiting verification
          orderPays.push(
            makePaymentRow({ order, provider: cbeProvider, amount: totalEtb, iso: payIso, verifyState: 'pending' })
          );
        } else if (isToday && o === 4) {
          // Today Pending Telebirr payment awaiting verification
          orderPays.push(
            makePaymentRow({ order, provider: telebirrProvider, amount: totalEtb, iso: payIso, verifyState: 'pending' })
          );
        } else if (isToday && o === 8) {
          // Today unpaid pending order
        } else if (!isToday && o === 1 && dayIdx % 6 === 0) {
          // Historical Split payment (Cash + Telebirr)
          const p1 = round2(totalEtb * 0.55);
          const p2 = round2(totalEtb - p1);
          orderPays.push(
            makePaymentRow({ order, provider: cashProvider, amount: p1, iso: payIso, verifyState: 'verified' }),
            makePaymentRow({ order, provider: telebirrProvider, amount: p2, iso: payIso, verifyState: 'verified' })
          );
        } else if (!isToday && o === 2 && dayIdx % 8 === 0) {
          // Historical Partial payment
          orderPays.push(
            makePaymentRow({
              order,
              provider: cbeProvider,
              amount: round2(totalEtb * 0.5),
              iso: payIso,
              verifyState: 'verified',
            })
          );
        } else if (!isToday && o === 3 && dayIdx % 11 === 0) {
          // Historical Rejected + Retried Verified
          orderPays.push(
            makePaymentRow({ order, provider: awashProvider, amount: totalEtb, iso: payIso, verifyState: 'rejected' }),
            makePaymentRow({ order, provider: telebirrProvider, amount: totalEtb, iso: payIso, verifyState: 'verified' })
          );
        } else if (!isToday && o === 4 && dayIdx % 14 === 0) {
          // Historical Partial refund on verified payment
          const prov = dayIdx % 28 === 0 ? cashProvider : cbeProvider;
          orderPays.push(
            makePaymentRow({
              order,
              provider: prov,
              amount: totalEtb,
              iso: payIso,
              verifyState: 'verified',
              refundAmount: round2(totalEtb * 0.3),
              refundType: 'partial_refund',
              refundReason: 'Item out of stock partial refund',
            })
          );
        } else if (!isToday && o === 5 && dayIdx % 21 === 0) {
          // Historical Failed electronic transfer
          orderPays.push(
            makePaymentRow({ order, provider: telebirrProvider, amount: totalEtb, iso: payIso, verifyState: 'failed' })
          );
        } else {
          // Standard single-provider payment weighted by active providers
          const prov = pickWeightedProvider();
          const pendingToday = isToday && prov.category !== 'cash' && o % 3 === 0;
          orderPays.push(
            makePaymentRow({
              order,
              provider: prov,
              amount: totalEtb,
              iso: payIso,
              verifyState: pendingToday ? 'pending' : 'verified',
            })
          );
        }
      } else if (status === 'cancelled' && !isToday && dayIdx % 12 === 0 && totalEtb > 0) {
        // Refunded cancelled order
        const prov = dayIdx % 24 === 0 ? cashProvider : cbeProvider;
        orderPays.push(
          makePaymentRow({
            order,
            provider: prov,
            amount: totalEtb,
            iso: payIso,
            verifyState: 'verified',
            refundAmount: totalEtb,
            refundType: 'refund',
            refundReason: 'Order cancelled before preparation',
          })
        );
      }

      const summary = computeOrderPaymentSummary(order.totalEtb, orderPays);
      order.paymentStatus = summary.orderPaymentStatus;
      order.payments = orderPays;

      orders.push(order);
      dayOrders.push(order);
      for (const p of orderPays) {
        dayPayments.push(p);
      }
    }

    // Filter day refunds
    for (const r of refunds) {
      if (toAddisDateKey(r.refundedAtIso) === dateKey) {
        dayRefunds.push(r);
      }
    }

    const dayExpenses = expenses.filter((e) => e.expenseDate === dateKey);
    const verifiedCashSales = dayPayments
      .filter((p) => p.paymentCategory === 'cash' && p.verification?.verificationStatus === 'verified')
      .reduce((acc, p) => acc + p.amountPaidEtb, 0);
    const cashRefundsAmt = dayRefunds
      .filter((r) => r.paymentCategory === 'cash')
      .reduce((acc, r) => acc + r.amountEtb, 0);
    const cashExpensesAmt = dayExpenses
      .filter((e) => e.paymentCategory === 'cash')
      .reduce((acc, e) => acc + e.amountEtb, 0);
    const otherCashInAmt = cashMovements
      .filter((m) => m.sessionId === sessionId && m.movementType === 'other_cash_in')
      .reduce((acc, m) => acc + m.amountEtb, 0);
    const availableDrawerCash =
      openingFloatEtb + verifiedCashSales + otherCashInAmt - cashRefundsAmt - cashExpensesAmt;

    if ((dayIdx % 2 === 0 || isToday) && availableDrawerCash > 6500) {
      const desiredDrop = isToday ? 6500 : 6000 + ((dayIdx + Math.floor(rng() * 4)) % 5) * 1500;
      const safeDrop = Math.min(
        desiredDrop,
        Math.floor((availableDrawerCash - 3500) / 500) * 500
      );
      if (safeDrop >= 1500) {
        cashMovements.push({
          id: crypto.randomUUID(),
          sessionId,
          businessDate: dateKey,
          movementType: 'cash_drop',
          amountEtb: safeDrop,
          reason: 'Mid-day safe drop from counter drawer',
          referenceNumber: `DROP-${dateKey.replace(/-/g, '')}`,
          performedBy: params.cashierId,
          performedAtIso: makeAddisIso(dateKey, 14, 15),
          isDemo: true,
        });
      }
    }

    // Create historical closing reports (yesterday and older; Today stays live open for user!)
    if (!isToday) {
      const dayMovements = cashMovements.filter((m) => m.sessionId === sessionId);
      const calc = computeDailyClosingCalculations({
        businessDate: dateKey,
        session,
        providers: params.providers,
        orders: dayOrders,
        payments: dayPayments,
        refunds: dayRefunds,
        expenses: dayExpenses,
        cashMovements: dayMovements,
      });

      const isYesterday = d === 1;
      const variance = d === 3 ? -120 : d === 7 ? 50 : 0;
      const actualCash = round2(Math.max(0, calc.expectedClosingCashEtb + variance));
      const submitIso = makeAddisIso(dateKey, 20, 45);
      const reviewIso = makeAddisIso(dateKey, 21, 15);

      closingReports.push({
        id: crypto.randomUUID(),
        ...calc,
        cashierId: params.cashierId,
        status: isYesterday ? 'submitted' : 'approved',
        actualCountedCashEtb: actualCash,
        cashDifferenceEtb: round2(actualCash - calc.expectedClosingCashEtb),
        cashierNotes:
          variance === -120
            ? 'Short by 120 ETB — delivery change receipt pending check.'
            : variance === 50
              ? 'Drawer count 50 ETB over expected.'
              : 'Drawer balanced at close of business.',
        submittedAtIso: submitIso,
        reviewedBy: isYesterday ? null : params.ownerId,
        reviewedAtIso: isYesterday ? null : reviewIso,
        reviewNotes: isYesterday ? null : 'Reconciled and approved.',
        snapshotLockedAtIso: isYesterday ? null : reviewIso,
        adjustments: [],
        isDemo: true,
        createdAtIso: submitIso,
        updatedAtIso: isYesterday ? submitIso : reviewIso,
      });
    }
  }

  // 4. Demo Suppliers (5 ETH / Addis Ababa pastry supply partners)
  const supCreatedIso = makeAddisIso(addisDateDaysAgo(todayKey, params.days), 8, 30);
  const suppliers = [
    {
      id: crypto.randomUUID(),
      name: 'Addis Creamery & Mascarpone Dairy (Demo)',
      contactPerson: 'Mekonnen Haile',
      phone: '0911410021',
      email: 'orders.dairy@example.com',
      address: 'Bole Rwanda Road, Addis Ababa',
      notes: 'Chilled mascarpone, whipping cream, and cultured pastry butter partner.',
      isActive: true,
      isDemo: true,
      createdAtIso: supCreatedIso,
      updatedAtIso: supCreatedIso,
    },
    {
      id: crypto.randomUUID(),
      name: 'Yirgacheffe Specialty Coffee Roasters (Demo)',
      contactPerson: 'Rahel Kebede',
      phone: '0911410022',
      email: 'roastery@example.com',
      address: 'Kazanchis Coffee Exchange, Addis Ababa',
      notes: 'Weekly small-batch single-origin espresso roast delivery.',
      isActive: true,
      isDemo: true,
      createdAtIso: supCreatedIso,
      updatedAtIso: supCreatedIso,
    },
    {
      id: crypto.randomUUID(),
      name: 'Summit Fine Flours & Dry Goods (Demo)',
      contactPerson: 'Dawit Bekele',
      phone: '0920410023',
      email: 'flour.supply@example.com',
      address: 'Akaki Kaliti Industrial Zone, Addis Ababa',
      notes: 'Fine Type 00 pastry flour and Savoiardi sponge biscuit packs.',
      isActive: true,
      isDemo: true,
      createdAtIso: supCreatedIso,
      updatedAtIso: supCreatedIso,
    },
    {
      id: crypto.randomUUID(),
      name: 'Cacao & Mediterranean Pantry Import (Demo)',
      contactPerson: 'Tigist Alemu',
      phone: '0930410024',
      email: 'pantry.import@example.com',
      address: 'Sarbet Import Hub, Addis Ababa',
      notes: 'Belgian dark cocoa, pistachio paste, and caramelized Biscoff spread.',
      isActive: true,
      isDemo: true,
      createdAtIso: supCreatedIso,
      updatedAtIso: supCreatedIso,
    },
    {
      id: crypto.randomUUID(),
      name: 'Highland Berry & Orchard Produce (Demo)',
      contactPerson: 'Yonas Desta',
      phone: '0911410025',
      email: 'orchard@example.com',
      address: 'Piazza Cold Chain Market, Addis Ababa',
      notes: 'Seasonal strawberries, passion fruit puree, and citrus zest.',
      isActive: true,
      isDemo: true,
      createdAtIso: supCreatedIso,
      updatedAtIso: supCreatedIso,
    },
  ];

  // 5. Demo Priced Ingredients + Reconciled Chronological Stock Transactions (starting from 0)
  const resolveCategory = (keyword: string, fallbackId: string | null, fallbackName: string) => {
    const match = (params.ingredientCategories || []).find((c) =>
      c.name.toLowerCase().includes(keyword.toLowerCase())
    );
    return {
      categoryId: match?.id ?? fallbackId,
      categoryName: match?.name ?? fallbackName,
    };
  };

  interface DemoIngredientPlan {
    key: string;
    sku: string;
    name: string;
    catKeyword: string;
    catFallbackName: string;
    description: string;
    unit: string;
    reorderLevel: number;
    reorderQuantity: number;
    unitCostEtb: number;
    supplierIdx: number;
    storageInfo: string;
    expirationDaysOffset: number | null;
    events: Array<{
      daysAgo: number;
      hour: number;
      type: InventoryTransactionType;
      delta: number;
      notes: string;
    }>;
  }

  const demoIngPlans: DemoIngredientPlan[] = [
    {
      key: 'masc',
      sku: 'DEMO-ING-MASC',
      name: 'Italian-Style Mascarpone Cream (Demo)',
      catKeyword: 'dairy',
      catFallbackName: 'Dairy & Cream',
      description: 'Silky chilled mascarpone cream base for tiramisu batches.',
      unit: 'kg',
      reorderLevel: 5,
      reorderQuantity: 10,
      unitCostEtb: 1450,
      supplierIdx: 0,
      storageInfo: 'Chilled 2°C – 4°C',
      expirationDaysOffset: 12,
      events: [
        { daysAgo: 28, hour: 9, type: 'purchase', delta: 16, notes: 'Opening cold-chain mascarpone delivery' },
        { daysAgo: 20, hour: 14, type: 'usage', delta: -6.5, notes: 'Weekend tiramisu tray production' },
        { daysAgo: 12, hour: 10, type: 'received', delta: 12, notes: 'Scheduled dairy replenishment' },
        { daysAgo: 6, hour: 15, type: 'usage', delta: -5.5, notes: 'Mid-week tiramisu batches' },
        { daysAgo: 2, hour: 18, type: 'wastage', delta: -0.5, notes: 'Trim & chilled bowl loss' },
        { daysAgo: 0, hour: 11, type: 'usage', delta: -2.0, notes: 'Morning signature tiramisu prep' },
      ],
    },
    {
      key: 'cream',
      sku: 'DEMO-ING-CREAM',
      name: 'Heavy Whipping Cream 35% (Demo)',
      catKeyword: 'dairy',
      catFallbackName: 'Dairy & Cream',
      description: 'Fresh 35% butterfat dairy cream for mousse and frosting.',
      unit: 'L',
      reorderLevel: 8,
      reorderQuantity: 12,
      unitCostEtb: 480,
      supplierIdx: 0,
      storageInfo: 'Chilled 2°C – 4°C',
      expirationDaysOffset: 6,
      events: [
        { daysAgo: 25, hour: 9, type: 'purchase', delta: 18, notes: 'Initial fresh cream stock receipt' },
        { daysAgo: 18, hour: 16, type: 'usage', delta: -8, notes: 'Tiramisu & cake whipping batches' },
        { daysAgo: 9, hour: 10, type: 'received', delta: 10, notes: 'Dairy replenishment' },
        { daysAgo: 4, hour: 17, type: 'damaged', delta: -1, notes: 'Carton seal punctured in cooler' },
        { daysAgo: 1, hour: 15, type: 'usage', delta: -10, notes: 'Weekend pastry production run' },
        { daysAgo: 0, hour: 12, type: 'usage', delta: -3, notes: 'Today dessert finishing prep (Low Stock)' },
      ],
    },
    {
      key: 'espr',
      sku: 'DEMO-ING-ESPR',
      name: 'Single-Origin Espresso Roast (Demo)',
      catKeyword: 'coffee',
      catFallbackName: 'Coffee & Espresso',
      description: 'Freshly roasted Yirgacheffe espresso beans for soak and bar.',
      unit: 'kg',
      reorderLevel: 4,
      reorderQuantity: 8,
      unitCostEtb: 920,
      supplierIdx: 1,
      storageInfo: 'Airtight dry vault',
      expirationDaysOffset: 90,
      events: [
        { daysAgo: 26, hour: 10, type: 'purchase', delta: 14, notes: 'Freshly roasted 14 kg lot' },
        { daysAgo: 16, hour: 13, type: 'usage', delta: -5, notes: 'Espresso bar & tiramisu soak consumption' },
        { daysAgo: 8, hour: 11, type: 'received', delta: 8, notes: 'Roastery restock batch' },
        { daysAgo: 3, hour: 18, type: 'adjustment', delta: 0.5, notes: 'Cycle count calibration gain' },
        { daysAgo: 0, hour: 10, type: 'usage', delta: -3.5, notes: 'Daily espresso & dessert soak usage' },
      ],
    },
    {
      key: 'savor',
      sku: 'DEMO-ING-SAVOR',
      name: 'Savoiardi Ladyfinger Packs (Demo)',
      catKeyword: 'dry',
      catFallbackName: 'Dry Goods & Biscuits',
      description: 'Crisp imported Savoiardi packs for layered tiramisu trays.',
      unit: 'packs',
      reorderLevel: 10,
      reorderQuantity: 20,
      unitCostEtb: 290,
      supplierIdx: 2,
      storageInfo: 'Dry pastry rack',
      expirationDaysOffset: 120,
      events: [
        { daysAgo: 27, hour: 9, type: 'purchase', delta: 30, notes: 'Dry pantry initial ladyfinger case' },
        { daysAgo: 15, hour: 14, type: 'usage', delta: -14, notes: 'Tiramisu assembly batches' },
        { daysAgo: 7, hour: 10, type: 'received', delta: 18, notes: 'Pantry restock order' },
        { daysAgo: 2, hour: 16, type: 'damaged', delta: -2, notes: 'Crushed pack edges discarded' },
        { daysAgo: 0, hour: 9, type: 'usage', delta: -6, notes: 'Today tiramisu tray assembly' },
      ],
    },
    {
      key: 'cocoa',
      sku: 'DEMO-ING-COCOA',
      name: 'Belgian Dark Cocoa & Couverture (Demo)',
      catKeyword: 'dry',
      catFallbackName: 'Dry Goods & Biscuits',
      description: 'Rich 70% dark cocoa powder and ganache chocolate base.',
      unit: 'kg',
      reorderLevel: 4,
      reorderQuantity: 6,
      unitCostEtb: 1650,
      supplierIdx: 3,
      storageInfo: 'Cool chocolate room 18°C',
      expirationDaysOffset: 150,
      events: [
        { daysAgo: 24, hour: 11, type: 'purchase', delta: 12, notes: 'Couverture & Dutch cocoa purchase' },
        { daysAgo: 14, hour: 15, type: 'usage', delta: -4.5, notes: 'Opera, Chocolate Cake & dusting usage' },
        { daysAgo: 5, hour: 10, type: 'received', delta: 5, notes: 'Supplemental cacao replenishment' },
        { daysAgo: 0, hour: 13, type: 'usage', delta: -2.0, notes: 'Today ganache & tiramisu dusting' },
      ],
    },
    {
      key: 'pist',
      sku: 'DEMO-ING-PIST',
      name: 'Roasted Pistachio Paste (Demo)',
      catKeyword: 'nut',
      catFallbackName: 'Nuts & Flavors',
      description: 'Concentrated roasted pistachio cream for signature desserts.',
      unit: 'kg',
      reorderLevel: 3,
      reorderQuantity: 5,
      unitCostEtb: 3400,
      supplierIdx: 3,
      storageInfo: 'Chilled dry pantry',
      expirationDaysOffset: 75,
      events: [
        { daysAgo: 22, hour: 10, type: 'purchase', delta: 6, notes: 'Imported pistachio paste buckets' },
        { daysAgo: 11, hour: 16, type: 'usage', delta: -2.4, notes: 'Pistachio Tiramisu signature runs' },
        { daysAgo: 3, hour: 17, type: 'wastage', delta: -0.4, notes: 'Piping bag residue loss' },
        { daysAgo: 0, hour: 14, type: 'usage', delta: -1.4, notes: 'Today pistachio filling batch (Low Stock)' },
      ],
    },
    {
      key: 'bisc',
      sku: 'DEMO-ING-BISC',
      name: 'Caramelized Biscoff Spread (Demo)',
      catKeyword: 'nut',
      catFallbackName: 'Nuts & Flavors',
      description: 'Spiced caramelized biscuit spread for Biscoff Tiramisu.',
      unit: 'kg',
      reorderLevel: 3,
      reorderQuantity: 6,
      unitCostEtb: 1850,
      supplierIdx: 3,
      storageInfo: 'Cool pantry shelf',
      expirationDaysOffset: 60,
      events: [
        { daysAgo: 21, hour: 11, type: 'purchase', delta: 5, notes: 'Biscoff spread opening stock' },
        { daysAgo: 10, hour: 15, type: 'usage', delta: -3.2, notes: 'Biscoff Tiramisu & glaze batches' },
        { daysAgo: 3, hour: 18, type: 'expired', delta: -0.6, notes: 'Opened tub past shelf window written off' },
        { daysAgo: 0, hour: 12, type: 'usage', delta: -1.2, notes: 'Final jar used for morning tray (Out of Stock)' },
      ],
    },
    {
      key: 'butt',
      sku: 'DEMO-ING-BUTT',
      name: 'Cultured Pastry Lamination Butter (Demo)',
      catKeyword: 'dairy',
      catFallbackName: 'Dairy & Cream',
      description: '84% butterfat sheets for flaky croissants and sponge cakes.',
      unit: 'kg',
      reorderLevel: 5,
      reorderQuantity: 10,
      unitCostEtb: 1120,
      supplierIdx: 0,
      storageInfo: 'Chilled 2°C – 4°C',
      expirationDaysOffset: 25,
      events: [
        { daysAgo: 23, hour: 9, type: 'purchase', delta: 20, notes: 'Lamination butter sheet delivery' },
        { daysAgo: 13, hour: 12, type: 'usage', delta: -8.5, notes: 'Croissant dough lock-in & cake sponges' },
        { daysAgo: 6, hour: 9, type: 'received', delta: 6, notes: 'Mid-week butter restock' },
        { daysAgo: 1, hour: 11, type: 'usage', delta: -4.5, notes: 'Weekend morning viennoiserie bake' },
      ],
    },
    {
      key: 'flour',
      sku: 'DEMO-ING-FLOUR',
      name: 'Type 00 Fine Pastry Flour (Demo)',
      catKeyword: 'dry',
      catFallbackName: 'Dry Goods & Biscuits',
      description: 'Silky high-extraction pastry flour for croissants and sponges.',
      unit: 'kg',
      reorderLevel: 10,
      reorderQuantity: 25,
      unitCostEtb: 145,
      supplierIdx: 2,
      storageInfo: 'Elevated dry flour store',
      expirationDaysOffset: 180,
      events: [
        { daysAgo: 29, hour: 8, type: 'purchase', delta: 50, notes: 'Monthly 50 kg pastry flour sack' },
        { daysAgo: 17, hour: 15, type: 'usage', delta: -15, notes: 'Croissant, Red Velvet & Chocolate sponge baking' },
        { daysAgo: 4, hour: 14, type: 'adjustment', delta: -1, notes: 'Sifting & weighing bin audit adjustment' },
        { daysAgo: 0, hour: 8, type: 'usage', delta: -6, notes: 'Morning lamination dough prep' },
      ],
    },
  ];

  const demoIngredients: IngredientRecord[] = [];
  const demoIngredientsByKey = new Map<string, IngredientRecord>();

  for (const plan of demoIngPlans) {
    const ingId = crypto.randomUUID();
    const sup = suppliers[plan.supplierIdx];
    const cat = resolveCategory(plan.catKeyword, null, plan.catFallbackName);
    const createdIso = makeAddisIso(addisDateDaysAgo(todayKey, 29), 8, 15);
    const expirationDate =
      plan.expirationDaysOffset !== null
        ? addisDateDaysAgo(todayKey, -plan.expirationDaysOffset)
        : null;

    let runningStock = 0;
    const sortedEvents = [...plan.events].sort((a, b) => b.daysAgo - a.daysAgo || a.hour - b.hour);
    let lastUpdatedIso = createdIso;

    for (let eIdx = 0; eIdx < sortedEvents.length; eIdx += 1) {
      const ev = sortedEvents[eIdx];
      const prev = Number(runningStock.toFixed(3));
      const next = Number((prev + ev.delta).toFixed(3));
      const evDateKey = addisDateDaysAgo(todayKey, ev.daysAgo);
      const evIso = makeAddisIso(evDateKey, ev.hour, (eIdx * 11) % 55);
      lastUpdatedIso = evIso;

      inventoryTransactions.push({
        id: crypto.randomUUID(),
        ingredientId: ingId,
        ingredientName: plan.name,
        ingredientUnit: plan.unit,
        transactionType: ev.type,
        quantityDelta: Number(ev.delta.toFixed(3)),
        unit: plan.unit,
        previousStock: prev,
        newStock: next,
        referenceOrderId: null,
        referenceNumber: `DEMO-${ev.type.toUpperCase().slice(0, 4)}-${evDateKey.replace(/-/g, '')}`,
        idempotencyKey: `demo:${plan.sku}:${eIdx}`,
        performedBy: params.managerId,
        notes: ev.notes,
        isDemo: true,
        createdAtIso: evIso,
      });

      runningStock = next;
    }

    const finalStock = Number(runningStock.toFixed(3));
    const status: IngredientRecord['status'] =
      finalStock <= 0
        ? 'out_of_stock'
        : finalStock <= plan.reorderLevel
          ? 'low_stock'
          : 'in_stock';

    const ingRecord: IngredientRecord = {
      id: ingId,
      sku: plan.sku,
      name: plan.name,
      categoryId: cat.categoryId,
      categoryName: cat.categoryName,
      description: plan.description,
      unit: plan.unit,
      currentStock: finalStock,
      reorderLevel: plan.reorderLevel,
      reorderQuantity: plan.reorderQuantity,
      unitCostEtb: plan.unitCostEtb,
      supplierId: sup.id,
      supplierName: sup.name,
      storageInfo: plan.storageInfo,
      expirationDate,
      isActive: true,
      status,
      isDemo: true,
      createdAtIso: createdIso,
      updatedAtIso: lastUpdatedIso,
    };
    demoIngredients.push(ingRecord);
    demoIngredientsByKey.set(plan.key, ingRecord);
  }

  // Keep subtle historical demo movements for any pre-existing unpriced starter ingredients (net 0)
  for (let i = 0; i < Math.min(2, params.ingredients.length); i += 1) {
    const ing = params.ingredients[i];
    if (ing.isDemo) continue;
    const purchaseDate = addisDateDaysAgo(todayKey, 14 + i * 7);
    const usageDate = addisDateDaysAgo(todayKey, 5 + i * 3);
    const qty = 2;
    inventoryTransactions.push(
      {
        id: crypto.randomUUID(),
        ingredientId: ing.id,
        ingredientName: ing.name,
        ingredientUnit: ing.unit,
        transactionType: 'purchase',
        quantityDelta: qty,
        unit: ing.unit,
        previousStock: ing.currentStock,
        newStock: round2(ing.currentStock + qty),
        referenceOrderId: null,
        referenceNumber: `DEMO-PO-${100 + i}`,
        idempotencyKey: `demo:po:${ing.id}:${i}`,
        performedBy: params.managerId,
        notes: 'Demo stock replenishment (rebalanced)',
        isDemo: true,
        createdAtIso: makeAddisIso(purchaseDate, 10, 0),
      },
      {
        id: crypto.randomUUID(),
        ingredientId: ing.id,
        ingredientName: ing.name,
        ingredientUnit: ing.unit,
        transactionType: 'usage',
        quantityDelta: -qty,
        unit: ing.unit,
        previousStock: round2(ing.currentStock + qty),
        newStock: ing.currentStock,
        referenceOrderId: null,
        referenceNumber: `DEMO-BATCH-${200 + i}`,
        idempotencyKey: `demo:use:${ing.id}:${i}`,
        performedBy: params.managerId,
        notes: 'Demo kitchen batch consumption (rebalanced)',
        isDemo: true,
        createdAtIso: makeAddisIso(usageDate, 15, 30),
      }
    );
  }

  // 6. Demo Approved Costed Recipes (8 signature Lusso Pastry items)
  const findProductBySlugOrName = (slug: string, nameSub: string): ProductRecord | undefined =>
    params.products.find(
      (p) => p.slug.toLowerCase() === slug || p.name.toLowerCase().includes(nameSub.toLowerCase())
    );

  const recipeBlueprints: Array<{
    slug: string;
    nameSub: string;
    recipeName: string;
    yieldQuantity: number;
    yieldUnit: string;
    portionSize: string;
    prepMinutes: number;
    instructions: string;
    lines: Array<{ key: string; quantity: number; unit: string; notes: string }>;
  }> = [
    {
      slug: 'lusso-classic-tiramisu',
      nameSub: 'classic tiramisu',
      recipeName: '[Demo Estimated] Lusso Classic Tiramisu Batch',
      yieldQuantity: 12,
      yieldUnit: 'portions',
      portionSize: '185 g slice',
      prepMinutes: 45,
      instructions:
        'Brew single-origin espresso roast and chill completely. Whip heavy cream to soft peaks, fold into chilled mascarpone cream, dip Savoiardi biscuits briefly in espresso, layer and chill 6 hours, dust with dark cocoa before service.',
      lines: [
        { key: 'masc', quantity: 800, unit: 'g', notes: 'Chilled mascarpone base' },
        { key: 'cream', quantity: 500, unit: 'ml', notes: 'Whipped cream fold' },
        { key: 'espr', quantity: 160, unit: 'g', notes: 'Single-origin espresso soak' },
        { key: 'savor', quantity: 2, unit: 'packs', notes: 'Layered sponge biscuits' },
        { key: 'cocoa', quantity: 120, unit: 'g', notes: 'Final surface dusting' },
      ],
    },
    {
      slug: 'chocolate-tiramisu',
      nameSub: 'chocolate tiramisu',
      recipeName: '[Demo Estimated] Chocolate Tiramisu Batch',
      yieldQuantity: 12,
      yieldUnit: 'portions',
      portionSize: '190 g slice',
      prepMinutes: 50,
      instructions:
        'Melt Belgian dark cocoa & couverture into warm cream ganache, temper and fold with mascarpone mousse. Layer over espresso-soaked Savoiardi and finish with dark cocoa curls.',
      lines: [
        { key: 'masc', quantity: 750, unit: 'g', notes: 'Mascarpone cream mousse' },
        { key: 'cream', quantity: 500, unit: 'ml', notes: 'Ganache & whipped base' },
        { key: 'cocoa', quantity: 400, unit: 'g', notes: 'Dark chocolate ganache layers' },
        { key: 'espr', quantity: 140, unit: 'g', notes: 'Espresso soak balance' },
        { key: 'savor', quantity: 2, unit: 'packs', notes: 'Ladyfinger base' },
      ],
    },
    {
      slug: 'pistachio-tiramisu',
      nameSub: 'pistachio tiramisu',
      recipeName: '[Demo Estimated] Pistachio Tiramisu Batch',
      yieldQuantity: 12,
      yieldUnit: 'portions',
      portionSize: '190 g slice',
      prepMinutes: 50,
      instructions:
        'Emulsify roasted pistachio paste into whipped mascarpone cream until glossy green. Layer gently over lightly espresso-brushed Savoiardi biscuits and chill overnight.',
      lines: [
        { key: 'masc', quantity: 700, unit: 'g', notes: 'Mascarpone mousse base' },
        { key: 'cream', quantity: 500, unit: 'ml', notes: 'Chilled dairy cream' },
        { key: 'pist', quantity: 300, unit: 'g', notes: 'Pure roasted pistachio cream' },
        { key: 'savor', quantity: 2, unit: 'packs', notes: 'Sponge ladyfingers' },
        { key: 'espr', quantity: 100, unit: 'g', notes: 'Light espresso soak' },
      ],
    },
    {
      slug: 'biscoff-tiramisu',
      nameSub: 'biscoff tiramisu',
      recipeName: '[Demo Estimated] Biscoff Tiramisu Batch',
      yieldQuantity: 12,
      yieldUnit: 'portions',
      portionSize: '190 g slice',
      prepMinutes: 45,
      instructions:
        'Warm caramelized Biscoff spread gently to pourable silk and ribbon through whipped mascarpone cream over coffee-brushed Savoiardi layers.',
      lines: [
        { key: 'masc', quantity: 700, unit: 'g', notes: 'Mascarpone base' },
        { key: 'cream', quantity: 500, unit: 'ml', notes: 'Whipped cream structure' },
        { key: 'bisc', quantity: 450, unit: 'g', notes: 'Caramelized Biscoff ribbons & glaze' },
        { key: 'savor', quantity: 2, unit: 'packs', notes: 'Sponge biscuit layer' },
        { key: 'espr', quantity: 100, unit: 'g', notes: 'Mild espresso soak' },
      ],
    },
    {
      slug: 'opera-cake',
      nameSub: 'opera cake',
      recipeName: '[Demo Estimated] Opera Cake Classic Frame',
      yieldQuantity: 10,
      yieldUnit: 'portions',
      portionSize: '140 g slice',
      prepMinutes: 75,
      instructions:
        'Bake thin pastry sponge sheets, brush generously with single-origin espresso syrup, alternate coffee buttercream and dark cocoa ganache layers, and glaze mirror-smooth.',
      lines: [
        { key: 'butt', quantity: 450, unit: 'g', notes: 'French coffee buttercream' },
        { key: 'cocoa', quantity: 350, unit: 'g', notes: 'Bittersweet ganache & mirror glaze' },
        { key: 'flour', quantity: 400, unit: 'g', notes: 'Sponge sheets base' },
        { key: 'cream', quantity: 400, unit: 'ml', notes: 'Ganache emulsion cream' },
        { key: 'espr', quantity: 150, unit: 'g', notes: 'Coffee soak & buttercream infusion' },
      ],
    },
    {
      slug: 'chocolate-cake',
      nameSub: 'chocolate cake',
      recipeName: '[Demo Estimated] Chocolate Cake Signature Tier',
      yieldQuantity: 10,
      yieldUnit: 'portions',
      portionSize: '165 g slice',
      prepMinutes: 65,
      instructions:
        'Prepare moist dark cacao sponge with Type 00 flour and cultured butter. Fill and coat smoothly with dark chocolate ganache.',
      lines: [
        { key: 'cocoa', quantity: 500, unit: 'g', notes: 'Sponge & dark chocolate ganache' },
        { key: 'butt', quantity: 400, unit: 'g', notes: 'Enriched sponge butter' },
        { key: 'cream', quantity: 500, unit: 'ml', notes: 'Silky ganache cream' },
        { key: 'flour', quantity: 600, unit: 'g', notes: 'Fine pastry flour' },
      ],
    },
    {
      slug: 'red-velvet',
      nameSub: 'red velvet',
      recipeName: '[Demo Estimated] Red Velvet Cream Layer Cake',
      yieldQuantity: 10,
      yieldUnit: 'portions',
      portionSize: '175 g slice',
      prepMinutes: 70,
      instructions:
        'Bake crimson cocoa sponge layers until tender; whip chilled mascarpone and cream cheese frosting cleanly and coat with fine crumb finish.',
      lines: [
        { key: 'masc', quantity: 650, unit: 'g', notes: 'Whipped cream cheese & mascarpone frosting' },
        { key: 'butt', quantity: 350, unit: 'g', notes: 'Crimson sponge butter' },
        { key: 'cream', quantity: 450, unit: 'ml', notes: 'Lightened frosting fold' },
        { key: 'cocoa', quantity: 180, unit: 'g', notes: 'Subtle dark cocoa balance' },
        { key: 'flour', quantity: 550, unit: 'g', notes: 'Type 00 cake flour' },
      ],
    },
    {
      slug: 'plain-croissant',
      nameSub: 'plain croissant',
      recipeName: '[Demo Estimated] Plain Croissant Morning Batch',
      yieldQuantity: 16,
      yieldUnit: 'pcs',
      portionSize: '85 g pastry',
      prepMinutes: 90,
      instructions:
        'Cold-ferment détrempe overnight, lock in 84% cultured butter sheet with three book-folds, proof at 26°C until jiggly, and bake golden at 195°C.',
      lines: [
        { key: 'flour', quantity: 1200, unit: 'g', notes: 'Détrempe lamination flour' },
        { key: 'butt', quantity: 650, unit: 'g', notes: 'Butter lock-in & tourage' },
        { key: 'cream', quantity: 200, unit: 'ml', notes: 'Enriched dough & glaze wash' },
      ],
    },
  ];

  const detailedRecipes: DetailedRecipeRecord[] = [];
  const productRecipes: ProductRecipeRecord[] = [];
  const recipeCreatedIso = makeAddisIso(addisDateDaysAgo(todayKey, 20), 9, 0);

  for (const bp of recipeBlueprints) {
    const prod = findProductBySlugOrName(bp.slug, bp.nameSub);
    if (!prod) continue;

    const recipeId = crypto.randomUUID();
    const versionId = crypto.randomUUID();

    let totalKnownCostEtb = 0;
    const hydratedLines: RecipeVersionIngredientRecord[] = [];
    for (const line of bp.lines) {
      const ing = demoIngredientsByKey.get(line.key);
      if (!ing) continue;
      const costRes = computeConvertedCost({
        quantity: line.quantity,
        recipeUnit: line.unit,
        ingredientUnit: ing.unit,
        ingredientUnitCostEtb: ing.unitCostEtb,
      });
      if (costRes.lineCostEtb !== null) {
        totalKnownCostEtb = round2(totalKnownCostEtb + costRes.lineCostEtb);
      }
      hydratedLines.push({
        id: crypto.randomUUID(),
        recipeVersionId: versionId,
        ingredientId: ing.id,
        ingredientName: ing.name,
        ingredientUnit: ing.unit,
        ingredientUnitCostEtb: ing.unitCostEtb,
        quantity: line.quantity,
        unit: line.unit,
        convertedQuantityInIngredientUnit: costRes.convertedQuantity,
        lineCostEtb: costRes.lineCostEtb,
        isCostAvailable: costRes.lineCostEtb !== null,
        notes: line.notes,
      });

      if (costRes.convertedQuantity !== null) {
        productRecipes.push({
          id: crypto.randomUUID(),
          productId: prod.id,
          productName: prod.name,
          variantId: null,
          variantLabel: null,
          ingredientId: ing.id,
          ingredientName: ing.name,
          ingredientUnit: ing.unit,
          quantityRequired: Number((costRes.convertedQuantity / bp.yieldQuantity).toFixed(3)),
          isDemo: true,
        });
      }
    }

    const costPerUnitEtb = round2(totalKnownCostEtb / bp.yieldQuantity);
    const estimatedGrossMarginEtb = round2(prod.priceEtb - costPerUnitEtb);
    const estimatedMarginPercent =
      prod.priceEtb > 0
        ? Number((((prod.priceEtb - costPerUnitEtb) / prod.priceEtb) * 100).toFixed(1))
        : null;

    detailedRecipes.push({
      id: recipeId,
      name: bp.recipeName,
      productId: prod.id,
      productName: prod.name,
      variantId: null,
      variantLabel: null,
      status: 'approved',
      activeVersionId: versionId,
      isArchived: false,
      isDemo: true,
      createdBy: params.managerId,
      createdAtIso: recipeCreatedIso,
      updatedAtIso: recipeCreatedIso,
      versions: [
        {
          id: versionId,
          recipeId,
          versionNumber: 1,
          preparationInstructions: bp.instructions,
          yieldQuantity: bp.yieldQuantity,
          yieldUnit: bp.yieldUnit,
          portionSize: bp.portionSize,
          estimatedPrepMinutes: bp.prepMinutes,
          notes: 'Estimated demonstration costed recipe for GP & COGS analytics.',
          status: 'approved',
          isActive: true,
          createdBy: params.managerId,
          createdByName: null,
          createdAtIso: recipeCreatedIso,
          ingredients: hydratedLines,
          costSummary: {
            totalKnownCostEtb,
            costPerUnitEtb,
            isCostComplete: hydratedLines.length > 0,
            missingCostIngredientNames: [],
            hasUnitMismatch: false,
            sellingPriceEtb: prod.priceEtb,
            estimatedGrossMarginEtb,
            estimatedMarginPercent,
          },
        },
      ],
    });
  }

  return {
    customers,
    promotions: taggedPromotions,
    orders,
    payments,
    refunds,
    expenses,
    sessions,
    cashMovements,
    closingReports,
    adjustments,
    suppliers,
    ingredients: demoIngredients,
    inventoryTransactions,
    detailedRecipes,
    productRecipes,
    promotionUsages,
  };
}
