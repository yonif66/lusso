import { getStore } from '../db/index.ts';
import {
  AppError,
  type AuthUserContext,
  CLOSING_ACCESS_ROLES,
  CLOSING_APPROVE_ROLES,
  CLOSING_REVIEW_ROLES,
  type CashMovementRecord,
  type CashMovementType,
  type CashierSessionRecord,
  type DailyClosingReportRecord,
  type ExpenseCategory,
  type ExpenseRecord,
  type FinancialAdjustmentRecord,
  type PaymentCategory,
} from '../types/domain.ts';
import {
  computeDailyClosingCalculations,
  getTodayAddisDateKey,
  round2,
  toAddisDateKey,
} from './closingMath.ts';

function hasAnyRole(user: AuthUserContext, allowed: string[]): boolean {
  return user.roles.some((r) => allowed.includes(r));
}

function assertClosingAccess(actor: AuthUserContext) {
  if (!hasAnyRole(actor, CLOSING_ACCESS_ROLES)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Only cashiers, managers, or owners may access daily closing operations.'
    );
  }
}

export const closingService = {
  async listExpenses(
    filter: {
      dateFrom?: string;
      dateTo?: string;
      paymentCategory?: PaymentCategory;
      category?: ExpenseCategory;
      dataScope?: 'all' | 'real' | 'demo';
    },
    actor: AuthUserContext
  ): Promise<ExpenseRecord[]> {
    assertClosingAccess(actor);
    return getStore().listExpenses(filter);
  },

  async createExpense(
    input: {
      expenseDate: string;
      category: ExpenseCategory;
      description: string;
      amountEtb: number;
      providerId?: string;
      paymentMethod?: string;
      referenceNumber?: string | null;
      notes?: string | null;
    },
    actor: AuthUserContext
  ): Promise<ExpenseRecord> {
    assertClosingAccess(actor);
    return getStore().createExpense({
      ...input,
      recordedBy: actor.id,
    });
  },

  async listSessions(
    filter: { businessDate?: string; dataScope?: 'all' | 'real' | 'demo' },
    actor: AuthUserContext
  ): Promise<CashierSessionRecord[]> {
    assertClosingAccess(actor);
    return getStore().listCashierSessions(filter);
  },

  async openSession(
    input: { businessDate?: string; openingFloatEtb: number; notes?: string | null },
    actor: AuthUserContext
  ): Promise<CashierSessionRecord> {
    assertClosingAccess(actor);
    const businessDate = input.businessDate || getTodayAddisDateKey();
    return getStore().openCashierSession(
      {
        businessDate,
        openingFloatEtb: input.openingFloatEtb,
        notes: input.notes ?? null,
      },
      actor.id
    );
  },

  async listCashMovements(
    filter: { sessionId?: string; businessDate?: string; dataScope?: 'all' | 'real' | 'demo' },
    actor: AuthUserContext
  ): Promise<CashMovementRecord[]> {
    assertClosingAccess(actor);
    return getStore().listCashMovements(filter);
  },

  async createCashMovement(
    input: {
      sessionId: string;
      movementType: CashMovementType;
      amountEtb: number;
      reason: string;
      referenceNumber?: string | null;
    },
    actor: AuthUserContext
  ): Promise<CashMovementRecord> {
    assertClosingAccess(actor);
    return getStore().createCashMovement(input, actor.id);
  },

  async getLiveClosingPreview(
    params: {
      businessDate?: string;
      sessionId?: string;
      dataScope?: 'all' | 'real' | 'demo';
    },
    actor: AuthUserContext
  ) {
    assertClosingAccess(actor);
    const store = getStore();
    const businessDate = params.businessDate || getTodayAddisDateKey();
    const dataScope = params.dataScope || 'all';

    const [sessions, providers, orders, payments, refunds, expenses, cashMovements, reports] =
      await Promise.all([
        store.listCashierSessions({ businessDate, dataScope }),
        store.listPaymentProviders(true),
        store.listOrders({
          dateFrom: businessDate,
          dateTo: businessDate,
          dataScope,
          limit: 3000,
        }),
        store.listPayments({
          dateFrom: businessDate,
          dateTo: businessDate,
          dataScope,
        }),
        store.listPaymentRefunds({
          dateFrom: businessDate,
          dateTo: businessDate,
          dataScope,
        }),
        store.listExpenses({
          dateFrom: businessDate,
          dateTo: businessDate,
          dataScope,
        }),
        store.listCashMovements({ businessDate, dataScope }),
        store.listDailyClosingReports({ businessDate, dataScope }),
      ]);

    const activeSession =
      (params.sessionId ? sessions.find((s) => s.id === params.sessionId) : null) ||
      sessions.find((s) => s.status === 'open') ||
      sessions.find((s) => s.status !== 'approved') ||
      sessions[0] ||
      null;
    const existingReport = activeSession
      ? (reports.find((r) => r.sessionId === activeSession.id) ?? null)
      : (reports.find((r) => !r.sessionId) ?? reports[0] ?? null);

    // If an approved snapshot exists and is locked, return its immutable locked values while also attaching day movements
    const calculations =
      existingReport && existingReport.status === 'approved' && existingReport.snapshotLockedAtIso
        ? {
            businessDate: existingReport.businessDate,
            sessionId: existingReport.sessionId,
            openingFloatEtb: existingReport.openingFloatEtb,
            verifiedCashSalesEtb: existingReport.verifiedCashSalesEtb,
            otherCashInEtb: existingReport.otherCashInEtb,
            cashRefundsEtb: existingReport.cashRefundsEtb,
            cashExpensesEtb: existingReport.cashExpensesEtb,
            cashDropsWithdrawalsEtb: existingReport.cashDropsWithdrawalsEtb,
            expectedClosingCashEtb: existingReport.expectedClosingCashEtb,
            completedOrderSalesEtb: existingReport.completedOrderSalesEtb,
            totalVerifiedCollectionsEtb: existingReport.totalVerifiedCollectionsEtb,
            providerBreakdown: existingReport.providerBreakdown,
            adjustments: existingReport.adjustments || [],
          }
        : computeDailyClosingCalculations({
            businessDate,
            session: activeSession,
            providers,
            orders,
            payments,
            refunds,
            expenses,
            cashMovements,
            adjustments: existingReport?.adjustments || [],
          });

    const pendingElectronicPayments = payments.filter(
      (p) =>
        p.paymentCategory !== 'cash' &&
        p.paymentStatus !== 'failed' &&
        p.paymentStatus !== 'rejected' &&
        p.paymentStatus !== 'reversed' &&
        (!p.verification || p.verification.verificationStatus === 'pending')
    );

    return {
      businessDate,
      timezone: 'Africa/Addis_Ababa' as const,
      currency: 'ETB' as const,
      session: activeSession,
      sessionsForDate: sessions,
      existingReport,
      calculations,
      pendingElectronicPayments,
      cashMovements: cashMovements.filter(
        (m) => !activeSession || m.sessionId === activeSession.id
      ),
      expenses,
      refunds,
      ordersCount: orders.length,
    };
  },

  async listClosingReports(
    filter: {
      businessDate?: string;
      status?: DailyClosingReportRecord['status'];
      dataScope?: 'all' | 'real' | 'demo';
    },
    actor: AuthUserContext
  ): Promise<DailyClosingReportRecord[]> {
    assertClosingAccess(actor);
    return getStore().listDailyClosingReports(filter);
  },

  async generateClosingDraft(
    params: {
      businessDate?: string;
      sessionId?: string | null;
      cashierNotes?: string | null;
      dataScope?: 'all' | 'real' | 'demo';
    },
    actor: AuthUserContext
  ): Promise<DailyClosingReportRecord> {
    assertClosingAccess(actor);
    const store = getStore();
    const businessDate = params.businessDate || getTodayAddisDateKey();
    const dataScope = params.dataScope || 'all';

    const preview = await this.getLiveClosingPreview(
      {
        businessDate,
        sessionId: params.sessionId ?? undefined,
        dataScope,
      },
      actor
    );

    if (
      preview.existingReport &&
      preview.existingReport.status === 'approved' &&
      preview.existingReport.snapshotLockedAtIso
    ) {
      throw new AppError(
        409,
        'CLOSING_LOCKED',
        'An approved daily closing report is already locked for this date/session.'
      );
    }

    const calc = preview.calculations;
    const prev = preview.existingReport;

    const saved = await store.saveDailyClosingReport({
      id: prev?.id,
      businessDate,
      sessionId: calc.sessionId,
      cashierId: prev?.cashierId || actor.id,
      cashierName: prev?.cashierName || actor.fullName,
      status: prev?.status === 'correction_requested' ? 'correction_requested' : 'draft',
      openingFloatEtb: calc.openingFloatEtb,
      verifiedCashSalesEtb: calc.verifiedCashSalesEtb,
      otherCashInEtb: calc.otherCashInEtb,
      cashRefundsEtb: calc.cashRefundsEtb,
      cashExpensesEtb: calc.cashExpensesEtb,
      cashDropsWithdrawalsEtb: calc.cashDropsWithdrawalsEtb,
      expectedClosingCashEtb: calc.expectedClosingCashEtb,
      actualCountedCashEtb: prev?.actualCountedCashEtb ?? null,
      cashDifferenceEtb:
        prev?.actualCountedCashEtb !== null && prev?.actualCountedCashEtb !== undefined
          ? round2(prev.actualCountedCashEtb - calc.expectedClosingCashEtb)
          : null,
      completedOrderSalesEtb: calc.completedOrderSalesEtb,
      totalVerifiedCollectionsEtb: calc.totalVerifiedCollectionsEtb,
      providerBreakdown: calc.providerBreakdown,
      cashierNotes:
        params.cashierNotes !== undefined ? params.cashierNotes : (prev?.cashierNotes ?? null),
      submittedAtIso: prev?.submittedAtIso ?? null,
      reviewedBy: prev?.reviewedBy ?? null,
      reviewedByName: prev?.reviewedByName ?? null,
      reviewedAtIso: prev?.reviewedAtIso ?? null,
      reviewNotes: prev?.reviewNotes ?? null,
      snapshotLockedAtIso: null,
      adjustments: prev?.adjustments || [],
      isDemo: preview.session?.isDemo ?? false,
    });

    await store.logActivity({
      actorUserId: actor.id,
      module: 'closing',
      action: 'closing.draft_generated',
      entityType: 'daily_closing_report',
      entityId: saved.id,
      metadata: {
        businessDate,
        expectedClosingCashEtb: saved.expectedClosingCashEtb,
        totalVerifiedCollectionsEtb: saved.totalVerifiedCollectionsEtb,
      },
    });

    return saved;
  },

  async submitClosingReport(
    params: {
      closingId: string;
      actualCountedCashEtb: number;
      cashierNotes?: string | null;
    },
    actor: AuthUserContext
  ): Promise<DailyClosingReportRecord> {
    assertClosingAccess(actor);
    const store = getStore();
    const existing = await store.getDailyClosingReportById(params.closingId);
    if (!existing) {
      throw new AppError(404, 'CLOSING_NOT_FOUND', 'Daily closing report was not found.');
    }
    if (existing.status === 'approved' && existing.snapshotLockedAtIso) {
      throw new AppError(
        409,
        'CLOSING_LOCKED',
        'Approved closing report snapshot is locked and cannot be re-submitted.'
      );
    }

    const scope: 'all' | 'real' | 'demo' = existing.isDemo ? 'demo' : 'real';
    const [sessions, providers, orders, payments, refunds, expenses, cashMovements] =
      await Promise.all([
        store.listCashierSessions({ businessDate: existing.businessDate, dataScope: scope }),
        store.listPaymentProviders(true),
        store.listOrders({
          dateFrom: existing.businessDate,
          dateTo: existing.businessDate,
          dataScope: scope,
          limit: 3000,
        }),
        store.listPayments({
          dateFrom: existing.businessDate,
          dateTo: existing.businessDate,
          dataScope: scope,
        }),
        store.listPaymentRefunds({
          dateFrom: existing.businessDate,
          dateTo: existing.businessDate,
          dataScope: scope,
        }),
        store.listExpenses({
          dateFrom: existing.businessDate,
          dateTo: existing.businessDate,
          dataScope: scope,
        }),
        store.listCashMovements({ businessDate: existing.businessDate, dataScope: scope }),
      ]);

    const session =
      (existing.sessionId ? sessions.find((s) => s.id === existing.sessionId) : null) ||
      sessions[0] ||
      null;

    const calc = computeDailyClosingCalculations({
      businessDate: existing.businessDate,
      session,
      providers,
      orders,
      payments,
      refunds,
      expenses,
      cashMovements,
      adjustments: existing.adjustments || [],
    });

    const counted = round2(params.actualCountedCashEtb);
    const diff = round2(counted - calc.expectedClosingCashEtb);
    const nowIso = new Date().toISOString();

    const saved = await store.saveDailyClosingReport({
      id: existing.id,
      businessDate: existing.businessDate,
      sessionId: calc.sessionId ?? existing.sessionId,
      cashierId: existing.cashierId || actor.id,
      cashierName: existing.cashierName || actor.fullName,
      status: 'submitted',
      openingFloatEtb: calc.openingFloatEtb,
      verifiedCashSalesEtb: calc.verifiedCashSalesEtb,
      otherCashInEtb: calc.otherCashInEtb,
      cashRefundsEtb: calc.cashRefundsEtb,
      cashExpensesEtb: calc.cashExpensesEtb,
      cashDropsWithdrawalsEtb: calc.cashDropsWithdrawalsEtb,
      expectedClosingCashEtb: calc.expectedClosingCashEtb,
      actualCountedCashEtb: counted,
      cashDifferenceEtb: diff,
      completedOrderSalesEtb: calc.completedOrderSalesEtb,
      totalVerifiedCollectionsEtb: calc.totalVerifiedCollectionsEtb,
      providerBreakdown: calc.providerBreakdown,
      cashierNotes:
        params.cashierNotes !== undefined ? params.cashierNotes : existing.cashierNotes,
      submittedAtIso: nowIso,
      reviewedBy: existing.reviewedBy,
      reviewedByName: existing.reviewedByName,
      reviewedAtIso: existing.reviewedAtIso,
      reviewNotes: existing.reviewNotes,
      snapshotLockedAtIso: null,
      adjustments: existing.adjustments || [],
      isDemo: existing.isDemo,
    });

    await store.createStaffNotification({
      roles: ['owner_super_admin', 'manager'],
      title: `Daily Closing Submitted · ${existing.businessDate}`,
      body: `${actor.fullName} submitted cash closing (${counted.toFixed(2)} ETB counted vs ${calc.expectedClosingCashEtb.toFixed(2)} ETB expected; difference ${diff >= 0 ? '+' : ''}${diff.toFixed(2)} ETB).`,
    });

    await store.logActivity({
      actorUserId: actor.id,
      module: 'closing',
      action: 'closing.submitted',
      entityType: 'daily_closing_report',
      entityId: saved.id,
      metadata: {
        businessDate: saved.businessDate,
        expectedClosingCashEtb: saved.expectedClosingCashEtb,
        actualCountedCashEtb: counted,
        cashDifferenceEtb: diff,
      },
    });

    return saved;
  },

  async reviewClosingReport(
    params: {
      closingId: string;
      decision: 'approved' | 'rejected' | 'correction_requested';
      reviewNotes?: string | null;
    },
    actor: AuthUserContext
  ): Promise<DailyClosingReportRecord> {
    if (params.decision === 'correction_requested') {
      if (!hasAnyRole(actor, CLOSING_REVIEW_ROLES)) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Only Managers or Owner / Super Admin may request closing corrections.'
        );
      }
    } else if (!hasAnyRole(actor, CLOSING_APPROVE_ROLES)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only Owner / Super Admin may approve or reject daily closing reports.'
      );
    }

    const store = getStore();
    const existing = await store.getDailyClosingReportById(params.closingId);
    if (!existing) {
      throw new AppError(404, 'CLOSING_NOT_FOUND', 'Daily closing report was not found.');
    }
    if (existing.status === 'approved' && existing.snapshotLockedAtIso) {
      throw new AppError(
        409,
        'CLOSING_LOCKED',
        'This closing report has already been approved and locked.'
      );
    }
    if (existing.cashierId === actor.id && params.decision === 'approved') {
      throw new AppError(
        403,
        'SELF_APPROVAL_FORBIDDEN',
        'You cannot approve a daily closing report that you submitted yourself.'
      );
    }

    const nowIso = new Date().toISOString();
    const isApproved = params.decision === 'approved';

    const saved = await store.saveDailyClosingReport({
      id: existing.id,
      businessDate: existing.businessDate,
      sessionId: existing.sessionId,
      cashierId: existing.cashierId,
      cashierName: existing.cashierName,
      status: params.decision,
      openingFloatEtb: existing.openingFloatEtb,
      verifiedCashSalesEtb: existing.verifiedCashSalesEtb,
      otherCashInEtb: existing.otherCashInEtb,
      cashRefundsEtb: existing.cashRefundsEtb,
      cashExpensesEtb: existing.cashExpensesEtb,
      cashDropsWithdrawalsEtb: existing.cashDropsWithdrawalsEtb,
      expectedClosingCashEtb: existing.expectedClosingCashEtb,
      actualCountedCashEtb: existing.actualCountedCashEtb,
      cashDifferenceEtb: existing.cashDifferenceEtb,
      completedOrderSalesEtb: existing.completedOrderSalesEtb,
      totalVerifiedCollectionsEtb: existing.totalVerifiedCollectionsEtb,
      providerBreakdown: existing.providerBreakdown,
      cashierNotes: existing.cashierNotes,
      submittedAtIso: existing.submittedAtIso || nowIso,
      reviewedBy: actor.id,
      reviewedByName: actor.fullName,
      reviewedAtIso: nowIso,
      reviewNotes: params.reviewNotes ?? null,
      snapshotLockedAtIso: isApproved ? nowIso : null,
      adjustments: existing.adjustments || [],
      isDemo: existing.isDemo,
    });

    await store.logActivity({
      actorUserId: actor.id,
      module: 'closing',
      action: `closing.${params.decision}`,
      entityType: 'daily_closing_report',
      entityId: saved.id,
      previousValue: { status: existing.status },
      newValue: { status: saved.status, snapshotLockedAtIso: saved.snapshotLockedAtIso },
      metadata: {
        businessDate: saved.businessDate,
        reviewNotes: params.reviewNotes ?? null,
      },
    });

    return saved;
  },

  async authorizeAdjustment(
    params: {
      closingId: string;
      adjustmentType: FinancialAdjustmentRecord['adjustmentType'];
      amountEtb: number;
      reason: string;
    },
    actor: AuthUserContext
  ): Promise<DailyClosingReportRecord> {
    if (!hasAnyRole(actor, CLOSING_APPROVE_ROLES)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only Owner / Super Admin may authorize financial adjustments.'
      );
    }
    const store = getStore();
    const existing = await store.getDailyClosingReportById(params.closingId);
    if (!existing) {
      throw new AppError(404, 'CLOSING_NOT_FOUND', 'Daily closing report was not found.');
    }

    return store.addFinancialAdjustment(
      {
        closingReportId: params.closingId,
        adjustmentType: params.adjustmentType,
        amountEtb: params.amountEtb,
        reason: params.reason,
        isDemo: existing.isDemo,
      },
      actor.id
    );
  },

  async getProviderTransactionsDrilldown(
    params: {
      dateFrom?: string;
      dateTo?: string;
      providerId?: string;
      providerCode?: string;
      category?: PaymentCategory;
      dataScope?: 'all' | 'real' | 'demo';
    },
    actor: AuthUserContext
  ) {
    assertClosingAccess(actor);
    const store = getStore();
    const [providers, payments, refunds, expenses] = await Promise.all([
      store.listPaymentProviders(true),
      store.listPayments({
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
        providerId: params.providerId,
        paymentCategory: params.category,
        dataScope: params.dataScope,
      }),
      store.listPaymentRefunds({
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
        dataScope: params.dataScope,
      }),
      store.listExpenses({
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
        paymentCategory: params.category,
        dataScope: params.dataScope,
      }),
    ]);

    const matchedProvider = params.providerId
      ? providers.find((p) => p.id === params.providerId) || null
      : params.providerCode
        ? providers.find((p) => p.code.toLowerCase() === params.providerCode?.toLowerCase()) ||
          null
        : null;

    const filterMatchesProvider = (
      pid: string | null,
      methodName: string,
      cat: PaymentCategory
    ) => {
      if (params.category && cat !== params.category) return false;
      if (matchedProvider) {
        return (
          pid === matchedProvider.id ||
          methodName.toLowerCase().includes(matchedProvider.code.toLowerCase()) ||
          methodName.toLowerCase() === matchedProvider.name.toLowerCase()
        );
      }
      if (params.providerId) {
        return pid === params.providerId;
      }
      return true;
    };

    const filteredPayments = payments.filter((p) =>
      filterMatchesProvider(p.providerId, p.paymentMethod, p.paymentCategory)
    );
    const filteredRefunds = refunds.filter((r) =>
      filterMatchesProvider(r.providerId, r.paymentMethod, r.paymentCategory)
    );
    const filteredExpenses = expenses.filter((e) =>
      filterMatchesProvider(e.providerId, e.paymentMethod, e.paymentCategory)
    );

    return {
      provider: matchedProvider,
      payments: filteredPayments,
      refunds: filteredRefunds,
      expenses: filteredExpenses,
      totals: {
        recordedEtb: round2(filteredPayments.reduce((acc, p) => acc + p.amountPaidEtb, 0)),
        verifiedEtb: round2(
          filteredPayments
            .filter((p) => p.verification?.verificationStatus === 'verified')
            .reduce((acc, p) => acc + p.amountPaidEtb, 0)
        ),
        pendingEtb: round2(
          filteredPayments
            .filter(
              (p) =>
                p.paymentStatus !== 'failed' &&
                p.paymentStatus !== 'rejected' &&
                p.paymentStatus !== 'reversed' &&
                (!p.verification || p.verification.verificationStatus === 'pending')
            )
            .reduce((acc, p) => acc + p.amountPaidEtb, 0)
        ),
        refundedEtb: round2(filteredRefunds.reduce((acc, r) => acc + r.amountEtb, 0)),
        expensesEtb: round2(filteredExpenses.reduce((acc, e) => acc + e.amountEtb, 0)),
      },
      generatedAtAddisDate: toAddisDateKey(new Date().toISOString()),
    };
  },
};
