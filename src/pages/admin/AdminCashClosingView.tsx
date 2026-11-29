import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  ClosingStatusLabel,
  ConfirmDialog,
  DataScopeSelector,
  ErrorBanner,
  StatCard,
  VerificationStatusLabel,
} from '../../components/admin/AdminShared';
import { DashboardOverviewSkeleton } from '../../components/ui/Skeletons';
import { DailyClosingStepper } from '../../components/ui/WorkflowStepper';
import { formatAddisDateTime, formatEtb } from '../../lib/formatters';
import { adminRepository } from '../../services/adminRepository';
import { useAuth } from '../../state/AuthContext';
import type {
  AdminPaymentRecord,
  CashMovementType,
  DailyClosingReportRecord,
  DataScopeFilter,
  DemoDataStatus,
  ExpenseCategory,
  ExpenseRecord,
  FinancialAdjustmentRecord,
  LiveClosingPreview,
  PaymentCategory,
  PaymentProviderRecord,
  PaymentRefundRecord,
} from '../../types/patisserie';

type ClosingSubTab = 'closing' | 'providers' | 'expenses' | 'history' | 'demo';

function getTodayAddisIso(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Addis_Ababa',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function AdminCashClosingView({
  initialBusinessDate,
  onClearInitialBusinessDate,
  onToast,
}: {
  initialBusinessDate?: string;
  onClearInitialBusinessDate?: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}) {
  const { user } = useAuth();
  const isOwner = Boolean(user?.roles.includes('owner_super_admin'));
  const isManagerOrOwner = Boolean(
    user?.roles.some((r) => r === 'owner_super_admin' || r === 'manager')
  );

  const [subTab, setSubTab] = useState<ClosingSubTab>('closing');
  const [businessDate, setBusinessDate] = useState(initialBusinessDate || getTodayAddisIso());
  const [dataScope, setDataScope] = useState<DataScopeFilter>('all');
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [showNewSessionForm, setShowNewSessionForm] = useState(false);

  useEffect(() => {
    if (initialBusinessDate) {
      setSubTab('closing');
      setSelectedSessionId('');
      setDataScope('all');
      setBusinessDate(initialBusinessDate);
      onClearInitialBusinessDate?.();
    }
  }, [initialBusinessDate, onClearInitialBusinessDate]);

  const [preview, setPreview] = useState<LiveClosingPreview | null>(null);
  const [reports, setReports] = useState<DailyClosingReportRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [providers, setProviders] = useState<PaymentProviderRecord[]>([]);
  const [demoStatus, setDemoStatus] = useState<DemoDataStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Open Register Session state
  const [openingFloatInput, setOpeningFloatInput] = useState('1500');
  const [sessionNotesInput, setSessionNotesInput] = useState('');
  const [openingSession, setOpeningSession] = useState(false);

  // Submit Closing state
  const [countedCashInput, setCountedCashInput] = useState('');
  const [cashierNotesInput, setCashierNotesInput] = useState('');
  const [closingBusy, setClosingBusy] = useState(false);
  const [verifyingPaymentId, setVerifyingPaymentId] = useState<string | null>(null);

  // Add Cash Movement Modal
  const [movementOpen, setMovementOpen] = useState(false);
  const [movementType, setMovementType] = useState<CashMovementType>('cash_drop');
  const [movementAmount, setMovementAmount] = useState('');
  const [movementReason, setMovementReason] = useState('');
  const [movementRef, setMovementRef] = useState('');
  const [savingMovement, setSavingMovement] = useState(false);

  // Add Expense Modal
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expDate, setExpDate] = useState(getTodayAddisIso());
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('ingredients');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expProviderId, setExpProviderId] = useState('');
  const [expRef, setExpRef] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);
  const [expChannelFilter, setExpChannelFilter] = useState<'' | PaymentCategory>('');

  // Provider Drilldown Drawer
  const [drilldown, setDrilldown] = useState<{
    providerName: string;
    payments: AdminPaymentRecord[];
    refunds: PaymentRefundRecord[];
    expenses: ExpenseRecord[];
    totals: {
      recordedEtb: number;
      verifiedEtb: number;
      pendingEtb: number;
      refundedEtb: number;
      expensesEtb: number;
    };
  } | null>(null);
  const [loadingDrilldown, setLoadingDrilldown] = useState(false);

  // Owner Review / Adjustment Modals
  const [reviewTarget, setReviewTarget] = useState<{
    report: DailyClosingReportRecord;
    decision: 'approved' | 'rejected' | 'correction_requested';
  } | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  const [adjustTarget, setAdjustTarget] = useState<DailyClosingReportRecord | null>(null);
  const [adjustType, setAdjustType] =
    useState<FinancialAdjustmentRecord['adjustmentType']>('cash_correction');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustBusy, setAdjustBusy] = useState(false);

  // Demo Data Actions
  const [demoBusy, setDemoBusy] = useState(false);
  const [confirmResetDemoOpen, setConfirmResetDemoOpen] = useState(false);

  const loadAll = useCallback(
    async (overrideSessionId?: string | null) => {
      setLoading(true);
      setError(null);
      const effectiveSessionId =
        overrideSessionId !== undefined ? overrideSessionId || undefined : selectedSessionId || undefined;
      try {
        const [liveData, reportList, expenseList, providerList, demoData] = await Promise.all([
          adminRepository.getLiveClosingPreview({
            businessDate,
            sessionId: effectiveSessionId,
            dataScope,
          }),
          adminRepository.listClosingReports({ dataScope }),
          adminRepository.listExpenses({
            paymentCategory: expChannelFilter || undefined,
            dataScope,
          }),
          adminRepository.listPaymentProviders(true),
          adminRepository.getDemoDataStatus(),
        ]);
        setPreview(liveData);
        setReports(reportList);
        setExpenses(expenseList);
        setProviders(providerList);
        setDemoStatus(demoData);

        if (
          liveData.existingReport?.actualCountedCashEtb !== null &&
          liveData.existingReport?.actualCountedCashEtb !== undefined
        ) {
          setCountedCashInput(String(liveData.existingReport.actualCountedCashEtb));
        } else {
          setCountedCashInput(String(liveData.calculations.expectedClosingCashEtb));
        }
        setCashierNotesInput(liveData.existingReport?.cashierNotes || '');

        const cashProv =
          providerList.find((p) => p.category === 'cash' && p.isActive) || providerList[0];
        if (cashProv && !expProviderId) {
          setExpProviderId(cashProv.id);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load daily cash closing data.');
      } finally {
        setLoading(false);
      }
    },
    [businessDate, dataScope, expChannelFilter, expProviderId, selectedSessionId]
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (movementOpen && !savingMovement) setMovementOpen(false);
      else if (expenseOpen && !savingExpense) setExpenseOpen(false);
      else if (reviewTarget && !reviewBusy) setReviewTarget(null);
      else if (adjustTarget && !adjustBusy) setAdjustTarget(null);
      else if (drilldown) setDrilldown(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    movementOpen,
    savingMovement,
    expenseOpen,
    savingExpense,
    reviewTarget,
    reviewBusy,
    adjustTarget,
    adjustBusy,
    drilldown,
  ]);

  const activeReport = preview?.existingReport || null;
  const isLocked = Boolean(
    activeReport && activeReport.status === 'approved' && activeReport.snapshotLockedAtIso
  );
  const hasOpenSessionOnDate = Boolean(
    preview?.sessionsForDate.some((s) => s.status === 'open')
  );

  const liveVariancePreview = useMemo(() => {
    if (!preview) return null;
    const counted = Number(countedCashInput);
    if (!Number.isFinite(counted)) return null;
    return Math.round((counted - preview.calculations.expectedClosingCashEtb) * 100) / 100;
  }, [preview, countedCashInput]);

  const handleOpenSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setOpeningSession(true);
    try {
      const created = await adminRepository.openCashierSession({
        businessDate,
        openingFloatEtb: Number(openingFloatInput) || 0,
        notes: sessionNotesInput.trim() || null,
      });
      onToast('success', `Register session opened for ${businessDate}.`);
      setSessionNotesInput('');
      setShowNewSessionForm(false);
      setSelectedSessionId(created.id);
      await loadAll(created.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to open session.');
    } finally {
      setOpeningSession(false);
    }
  };

  const handleVerifyPendingPayment = async (paymentId: string) => {
    setVerifyingPaymentId(paymentId);
    try {
      await adminRepository.verifyPayment(
        paymentId,
        'verified',
        'Verified during daily cash closing reconciliation'
      );
      onToast('success', 'Electronic payment verified.');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to verify payment.');
    } finally {
      setVerifyingPaymentId(null);
    }
  };

  const handleGenerateDraft = async () => {
    setClosingBusy(true);
    try {
      const saved = await adminRepository.generateClosingDraft({
        businessDate,
        sessionId: preview?.session?.id || null,
        cashierNotes: cashierNotesInput.trim() || null,
        dataScope,
      });
      onToast('success', `Closing draft generated for ${saved.businessDate}.`);
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to generate closing draft.');
    } finally {
      setClosingBusy(false);
    }
  };

  const handleSubmitClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    setClosingBusy(true);
    try {
      let reportId = activeReport?.id;
      if (!reportId) {
        const draft = await adminRepository.generateClosingDraft({
          businessDate,
          sessionId: preview?.session?.id || null,
          cashierNotes: cashierNotesInput.trim() || null,
          dataScope,
        });
        reportId = draft.id;
      }
      const submitted = await adminRepository.submitClosingReport(reportId, {
        actualCountedCashEtb: Number(countedCashInput),
        cashierNotes: cashierNotesInput.trim() || null,
      });
      onToast(
        'success',
        `Daily closing submitted for ${submitted.businessDate} (Variance: ${formatEtb(submitted.cashDifferenceEtb || 0)}).`
      );
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to submit closing report.');
    } finally {
      setClosingBusy(false);
    }
  };

  const handleCreateMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview?.session) {
      onToast('error', 'Open a register session for this business date first.');
      return;
    }
    setSavingMovement(true);
    try {
      await adminRepository.createCashMovement({
        sessionId: preview.session.id,
        movementType,
        amountEtb: Number(movementAmount),
        reason: movementReason.trim(),
        referenceNumber: movementRef.trim() || null,
      });
      onToast('success', 'Cash drawer movement recorded.');
      setMovementOpen(false);
      setMovementAmount('');
      setMovementReason('');
      setMovementRef('');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to record cash movement.');
    } finally {
      setSavingMovement(false);
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingExpense(true);
    try {
      const prov = providers.find((p) => p.id === expProviderId);
      await adminRepository.createExpense({
        expenseDate: expDate,
        category: expCategory,
        description: expDesc.trim(),
        amountEtb: Number(expAmount),
        providerId: expProviderId || undefined,
        paymentMethod: prov?.name,
        referenceNumber: expRef.trim() || null,
      });
      onToast('success', 'Operating expense recorded.');
      setExpenseOpen(false);
      setExpDesc('');
      setExpAmount('');
      setExpRef('');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to record expense.');
    } finally {
      setSavingExpense(false);
    }
  };

  const handleInspectProvider = async (providerId: string | null, providerName: string, providerCode: string) => {
    setLoadingDrilldown(true);
    try {
      const res = await adminRepository.getProviderTransactionsDrilldown({
        dateFrom: businessDate,
        dateTo: businessDate,
        providerId: providerId || undefined,
        providerCode: !providerId ? providerCode : undefined,
        dataScope,
      });
      setDrilldown({
        providerName,
        payments: res.payments,
        refunds: res.refunds,
        expenses: res.expenses,
        totals: res.totals,
      });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to inspect provider transactions.');
    } finally {
      setLoadingDrilldown(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setReviewBusy(true);
    try {
      await adminRepository.reviewClosingReport(reviewTarget.report.id, {
        decision: reviewTarget.decision,
        reviewNotes: reviewNotes.trim() || null,
      });
      onToast(
        'success',
        `Closing report for ${reviewTarget.report.businessDate} marked "${reviewTarget.decision.replace('_', ' ')}".`
      );
      setReviewTarget(null);
      setReviewNotes('');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Closing review failed.');
    } finally {
      setReviewBusy(false);
    }
  };

  const handleAuthorizeAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setAdjustBusy(true);
    try {
      await adminRepository.authorizeFinancialAdjustment(adjustTarget.id, {
        adjustmentType: adjustType,
        amountEtb: Number(adjustAmount),
        reason: adjustReason.trim(),
      });
      onToast('success', 'Authorized financial adjustment recorded.');
      setAdjustTarget(null);
      setAdjustAmount('');
      setAdjustReason('');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to authorize adjustment.');
    } finally {
      setAdjustBusy(false);
    }
  };

  const handleGenerateDemo = async (forceRegenerate = false) => {
    setDemoBusy(true);
    try {
      const status = await adminRepository.generateDemoData({
        days: 90,
        targetOrders: 2160,
        targetCustomers: 210,
        forceRegenerate,
      });
      setDemoStatus(status);
      onToast(
        'success',
        `Ethiopian 90-day demonstration dataset generated (${status.demoCounts.orders} orders across Cash, CBE, Awash & Telebirr).`
      );
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to generate demo data.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleResetDemo = async () => {
    setDemoBusy(true);
    try {
      const status = await adminRepository.resetDemoData();
      setDemoStatus(status);
      setConfirmResetDemoOpen(false);
      onToast(
        'success',
        `Demo records removed. ${status.realCounts.orders} real order(s) remain untouched.`
      );
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to reset demo data.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleExportClosingStatement = () => {
    if (!preview) return;
    const c = preview.calculations;
    const rows = [
      ['Business Date (EAT)', preview.businessDate],
      ['Opening Cash Float (ETB)', String(c.openingFloatEtb)],
      ['Verified Cash Sales (ETB)', String(c.verifiedCashSalesEtb)],
      ['Other Cash In (ETB)', String(c.otherCashInEtb)],
      ['Cash Refunds (ETB)', String(-c.cashRefundsEtb)],
      ['Cash Expenses (ETB)', String(-c.cashExpensesEtb)],
      ['Cash Drops / Withdrawals (ETB)', String(-c.cashDropsWithdrawalsEtb)],
      ['Expected Closing Cash (ETB)', String(c.expectedClosingCashEtb)],
      ['Actual Counted Cash (ETB)', String(activeReport?.actualCountedCashEtb ?? countedCashInput)],
      ['Cash Variance (ETB)', String(activeReport?.cashDifferenceEtb ?? liveVariancePreview ?? 0)],
      ['Total Verified All-Channel Collections (ETB)', String(c.totalVerifiedCollectionsEtb)],
      ...c.providerBreakdown.map((p) => [
        `Provider: ${p.providerName} (${p.category}) Net Verified (ETB)`,
        String(p.netVerifiedEtb),
      ]),
    ];
    const csv = ['Line Item,Amount', ...rows.map((r) => `"${r[0]}","${r[1]}"`)].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lusso-daily-closing-${preview.businessDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-espresso/12 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'closing', label: 'Register & Closing' },
              { id: 'providers', label: 'Provider Reconciliation' },
              { id: 'expenses', label: `Expenses & Drawer (${expenses.length})` },
              { id: 'history', label: `Closing History (${reports.length})` },
              { id: 'demo', label: 'Demo Data' },
            ] as Array<{ id: ClosingSubTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`lusso-tap min-h-[38px] px-3.5 py-1.5 text-xs uppercase tracking-[0.13em] whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-espresso text-ivory'
                  : 'border border-espresso/20 text-espresso hover:border-espresso'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-espresso">
            <span className="text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
              EAT Date
            </span>
            <input
              type="date"
              value={businessDate}
              onChange={(e) => {
                setSelectedSessionId('');
                setShowNewSessionForm(false);
                setBusinessDate(e.target.value);
              }}
              className="min-h-[36px] border border-espresso/20 px-2.5 text-xs text-espresso"
            />
          </label>
          <DataScopeSelector
            value={dataScope}
            onChange={(nextScope) => {
              setSelectedSessionId('');
              setShowNewSessionForm(false);
              setDataScope(nextScope);
            }}
            demoActive={demoStatus?.hasDemoData}
          />
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex min-h-[36px] items-center gap-1.5 border border-espresso/20 px-3 py-1.5 text-xs uppercase tracking-[0.12em] text-espresso hover:border-espresso"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {demoStatus?.hasDemoData && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-gold/45 bg-ivory px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-espresso">
            <Database className="h-4 w-4 text-gold-muted" aria-hidden="true" />
            <span>
              <strong>Demo Dataset Active:</strong> {demoStatus.demoCounts.orders} demo orders,{' '}
              {demoStatus.demoCounts.payments} demo payments &amp; {demoStatus.demoCounts.closingReports}{' '}
              closing snapshots alongside {demoStatus.realCounts.orders} real order(s).
            </span>
          </div>
          <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-espresso-soft">
            Scope: {dataScope}
          </span>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={() => void loadAll()} />}

      {loading || !preview ? (
        <DashboardOverviewSkeleton />
      ) : subTab === 'closing' ? (
        <div className="space-y-6">
          <DailyClosingStepper
            hasSession={Boolean(preview.session)}
            hasTransactions={
              preview.ordersCount > 0 ||
              preview.calculations.verifiedCashSalesEtb > 0 ||
              preview.calculations.totalVerifiedCollectionsEtb > 0 ||
              preview.expenses.length > 0 ||
              preview.cashMovements.length > 0
            }
            pendingElectronicCount={preview.pendingElectronicPayments.length}
            hasCountedCash={
              Boolean(
                activeReport?.actualCountedCashEtb !== null &&
                  activeReport?.actualCountedCashEtb !== undefined
              ) || countedCashInput.trim().length > 0
            }
            hasVarianceChecked={liveVariancePreview !== null}
            reportStatus={activeReport?.status || null}
          />

          {/* Shift Session Switcher & New Shift Action */}
          {preview.sessionsForDate.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border border-espresso/12 bg-white px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                  Shift Sessions ({preview.sessionsForDate.length}):
                </span>
                {preview.sessionsForDate.map((sess, idx) => {
                  const isSelected = preview.session?.id === sess.id;
                  const shiftNumber = preview.sessionsForDate.length - idx;
                  return (
                    <button
                      key={sess.id}
                      type="button"
                      onClick={() => {
                        setSelectedSessionId(sess.id);
                        setShowNewSessionForm(false);
                        void loadAll(sess.id);
                      }}
                      className={`inline-flex min-h-[34px] items-center gap-2 border px-3 py-1 text-[11px] transition-colors ${
                        isSelected
                          ? 'border-espresso bg-espresso text-ivory'
                          : 'border-espresso/20 bg-ivory/40 text-espresso hover:border-espresso'
                      }`}
                    >
                      <span className="font-medium uppercase tracking-[0.08em]">
                        Shift #{shiftNumber}
                      </span>
                      <span className="tabular-nums opacity-90">
                        · {formatEtb(sess.openingFloatEtb)} float
                      </span>
                      <span
                        className={`px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] ${
                          sess.status === 'open'
                            ? isSelected
                              ? 'bg-emerald-500/25 text-emerald-100'
                              : 'bg-emerald-100 text-emerald-900'
                            : sess.status === 'approved'
                              ? isSelected
                                ? 'bg-ivory/15 text-ivory'
                                : 'bg-espresso/10 text-espresso-soft'
                              : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {sess.status.replace('_', ' ')}
                      </span>
                    </button>
                  );
                })}
              </div>

              {!hasOpenSessionOnDate && (
                <button
                  type="button"
                  onClick={() => setShowNewSessionForm((prev) => !prev)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 border border-espresso bg-espresso px-3.5 py-1.5 text-[11px] uppercase tracking-[0.12em] text-ivory hover:bg-crimson hover:border-crimson"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{showNewSessionForm ? 'Hide New Shift Form' : 'Open New Shift Session'}</span>
                </button>
              )}
            </div>
          )}

          {/* Top Summary Cards */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              label="Expected Closing Cash"
              value={formatEtb(preview.calculations.expectedClosingCashEtb)}
              hint={`Float ${formatEtb(preview.calculations.openingFloatEtb)} + Cash Sales ${formatEtb(preview.calculations.verifiedCashSalesEtb)}`}
            />
            <StatCard
              label="All Verified Collections"
              value={formatEtb(preview.calculations.totalVerifiedCollectionsEtb)}
              hint={`${preview.ordersCount} order(s) on ${preview.businessDate}`}
              tone="emerald"
            />
            <StatCard
              label="Pending Electronic Verify"
              value={preview.pendingElectronicPayments.length}
              hint={`${formatEtb(preview.pendingElectronicPayments.reduce((s, p) => s + p.amountPaidEtb, 0))} unverified`}
              tone={preview.pendingElectronicPayments.length > 0 ? 'gold' : 'default'}
            />
            <StatCard
              label="Closing Status"
              value={activeReport ? activeReport.status.replace('_', ' ').toUpperCase() : 'OPEN'}
              hint={
                isLocked
                  ? `Snapshot locked ${formatAddisDateTime(activeReport?.snapshotLockedAtIso || undefined)}`
                  : preview.session
                    ? `Opened by ${preview.session.openedByName || 'Staff'}`
                    : 'No register session opened yet'
              }
              tone={isLocked ? 'emerald' : 'default'}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Column: Session + Cash Reconciliation Equation */}
            <div className="space-y-6 lg:col-span-7">
              {((!preview.session && !isLocked) || (!hasOpenSessionOnDate && showNewSessionForm)) && (
                <form
                  onSubmit={handleOpenSession}
                  className="border border-espresso/12 bg-white p-5 space-y-4"
                >
                  <div className="flex items-center justify-between border-b border-espresso/10 pb-3">
                    <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                      Open Cashier Register Session ({preview.businessDate})
                    </h3>
                    {preview.sessionsForDate.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowNewSessionForm(false)}
                        className="text-xs text-espresso-soft hover:text-espresso"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                    <div>
                      <label className="block uppercase tracking-[0.12em] text-espresso">
                        Opening Cash Float (ETB) *
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        required
                        value={openingFloatInput}
                        onChange={(e) => setOpeningFloatInput(e.target.value)}
                        className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 tabular-nums text-espresso"
                      />
                    </div>
                    <div>
                      <label className="block uppercase tracking-[0.12em] text-espresso">
                        Shift Notes (Optional)
                      </label>
                      <input
                        type="text"
                        value={sessionNotesInput}
                        onChange={(e) => setSessionNotesInput(e.target.value)}
                        placeholder="Morning drawer count"
                        className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 text-espresso"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={openingSession}
                    className="min-h-[38px] bg-espresso px-5 py-2 text-xs uppercase tracking-[0.14em] text-ivory hover:bg-crimson disabled:opacity-50"
                  >
                    {openingSession ? 'Opening...' : 'Open Register Session'}
                  </button>
                </form>
              )}

              {/* Physical Cash Reconciliation Equation */}
              <div className="border border-espresso/12 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-espresso/10 pb-3">
                  <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                    Physical Cash Drawer Equation
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setExpDate(businessDate);
                        setExpenseOpen(true);
                      }}
                      className="inline-flex min-h-[32px] items-center gap-1 border border-espresso/20 px-2.5 text-[11px] uppercase tracking-[0.1em] text-espresso hover:border-espresso"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      <span>Expense</span>
                    </button>
                    {preview.session && !isLocked && (
                      <button
                        type="button"
                        onClick={() => setMovementOpen(true)}
                        className="inline-flex min-h-[32px] items-center gap-1 border border-espresso/20 px-2.5 text-[11px] uppercase tracking-[0.1em] text-espresso hover:border-espresso"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Cash Drop / In</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleExportClosingStatement}
                      className="inline-flex min-h-[32px] items-center gap-1 border border-espresso/20 px-2.5 text-[11px] uppercase tracking-[0.1em] text-espresso hover:border-espresso"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex min-h-[32px] items-center gap-1 border border-espresso/20 px-2.5 text-[11px] uppercase tracking-[0.1em] text-espresso hover:border-espresso"
                    >
                      <Printer className="h-3 w-3" aria-hidden="true" />
                      <span>Print</span>
                    </button>
                  </div>
                </div>

                <table className="mt-4 w-full text-xs">
                  <tbody className="divide-y divide-espresso/8">
                    <tr>
                      <td className="py-2.5 text-espresso">Opening Cash Float</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-espresso">
                        +{formatEtb(preview.calculations.openingFloatEtb)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 text-espresso">Verified Physical Cash Sales</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-emerald-800">
                        +{formatEtb(preview.calculations.verifiedCashSalesEtb)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 text-espresso">Other Cash In</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-emerald-800">
                        +{formatEtb(preview.calculations.otherCashInEtb)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 text-espresso">Cash Refunds</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-crimson">
                        -{formatEtb(preview.calculations.cashRefundsEtb)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 text-espresso">Cash Operating Expenses</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-crimson">
                        -{formatEtb(preview.calculations.cashExpensesEtb)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 text-espresso">Cash Drops, Petty Cash &amp; Withdrawals</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-crimson">
                        -{formatEtb(preview.calculations.cashDropsWithdrawalsEtb)}
                      </td>
                    </tr>
                    {preview.calculations.adjustments
                      .filter((a) => a.adjustmentType === 'cash_correction')
                      .map((adj) => (
                        <tr key={adj.id}>
                          <td className="py-2.5 text-espresso">
                            Owner Adjustment: {adj.reason}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-espresso">
                            {adj.amountEtb >= 0 ? '+' : ''}
                            {formatEtb(adj.amountEtb)}
                          </td>
                        </tr>
                      ))}
                    <tr className="bg-ivory/60 font-medium">
                      <td className="px-2 py-3 text-espresso uppercase tracking-[0.08em]">
                        Expected Closing Physical Cash
                      </td>
                      <td className="px-2 py-3 text-right font-mono text-base tabular-nums text-espresso">
                        {formatEtb(preview.calculations.expectedClosingCashEtb)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right Column: Submit Physical Cash Count + Pending Electronic Warning */}
            <div className="space-y-6 lg:col-span-5">
              <div className="border border-espresso/12 bg-white p-5">
                <div className="flex items-center justify-between border-b border-espresso/10 pb-3">
                  <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                    Physical Cash Count &amp; Submission
                  </h3>
                  {activeReport && <ClosingStatusLabel status={activeReport.status} />}
                </div>

                {isLocked ? (
                  <div className="mt-4 space-y-3 text-xs">
                    <div className="flex items-center gap-2 border border-emerald-300 bg-emerald-50 p-3 text-emerald-900">
                      <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        Approved &amp; locked on{' '}
                        {formatAddisDateTime(activeReport?.snapshotLockedAtIso || undefined)} by{' '}
                        {activeReport?.reviewedByName || 'Owner'}.
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 border border-espresso/10 bg-ivory/40 p-3 tabular-nums">
                      <div>
                        <p className="text-[11px] uppercase text-espresso-soft">Counted Cash</p>
                        <p className="mt-1 font-mono text-base text-espresso">
                          {formatEtb(activeReport?.actualCountedCashEtb || 0)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] uppercase text-espresso-soft">Cash Variance</p>
                        <p className="mt-1 font-mono text-base text-espresso">
                          {formatEtb(activeReport?.cashDifferenceEtb || 0)}
                        </p>
                      </div>
                    </div>
                    {!hasOpenSessionOnDate && (
                      <button
                        type="button"
                        onClick={() => setShowNewSessionForm(true)}
                        className="inline-flex min-h-[38px] w-full items-center justify-center gap-2 border border-espresso bg-espresso px-4 py-2 text-xs uppercase tracking-[0.12em] text-ivory hover:bg-crimson hover:border-crimson"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Open Another Shift Session ({preview.businessDate})</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleSubmitClosing} className="mt-4 space-y-4 text-xs">
                    <div>
                      <label className="block uppercase tracking-[0.12em] text-espresso">
                        Actual Counted Cash in Drawer (ETB) *
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        required
                        value={countedCashInput}
                        onChange={(e) => setCountedCashInput(e.target.value)}
                        className="mt-1.5 min-h-[42px] w-full border border-espresso/20 px-3 font-mono text-base tabular-nums text-espresso"
                      />
                    </div>

                    {liveVariancePreview !== null && (
                      <div
                        className={`flex items-center justify-between border px-3 py-2.5 ${
                          liveVariancePreview < 0
                            ? 'border-crimson/40 bg-crimson/5'
                            : liveVariancePreview > 0
                              ? 'border-emerald-300 bg-emerald-50/50'
                              : 'border-espresso/12 bg-ivory/50'
                        }`}
                      >
                        <span className="uppercase tracking-[0.1em] text-espresso-soft">
                          Cash Difference (Counted - Expected)
                        </span>
                        <span
                          className={`font-mono text-sm font-medium tabular-nums ${
                            liveVariancePreview < 0
                              ? 'text-crimson'
                              : liveVariancePreview > 0
                                ? 'text-emerald-700'
                                : 'text-espresso'
                          }`}
                        >
                          {liveVariancePreview >= 0 ? '+' : ''}
                          {formatEtb(liveVariancePreview)}
                        </span>
                      </div>
                    )}

                    <div>
                      <label className="block uppercase tracking-[0.12em] text-espresso">
                        Cashier Closing Notes
                      </label>
                      <textarea
                        rows={2}
                        value={cashierNotesInput}
                        onChange={(e) => setCashierNotesInput(e.target.value)}
                        placeholder="Explain any over/short discrepancy or note pending bank transfers..."
                        className="mt-1.5 w-full border border-espresso/20 p-3 text-xs text-espresso"
                      />
                    </div>

                    <div className="flex flex-wrap gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleGenerateDraft()}
                        disabled={closingBusy}
                        className="lusso-tap min-h-[40px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.12em] text-espresso hover:border-espresso disabled:opacity-50"
                      >
                        Save Draft Snapshot
                      </button>
                      <button
                        type="submit"
                        disabled={closingBusy}
                        className="lusso-tap min-h-[40px] flex-1 bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white hover:bg-crimson-hover disabled:opacity-50"
                      >
                        {closingBusy ? 'Submitting...' : 'Submit Daily Closing'}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Pending Electronic Payments Warning */}
              <div className="border border-espresso/12 bg-white p-5">
                <h3 className="font-display text-base uppercase tracking-[0.06em] text-espresso">
                  Unverified Electronic Transfers ({preview.pendingElectronicPayments.length})
                </h3>
                {preview.pendingElectronicPayments.length === 0 ? (
                  <p className="mt-2 text-xs text-espresso-soft">
                    All electronic bank and Telebirr transfers for {preview.businessDate} have been reconciled.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2 text-xs">
                    {preview.pendingElectronicPayments.slice(0, 6).map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-2 border border-amber-200 bg-amber-50/50 px-3 py-2"
                      >
                        <div>
                          <p className="font-medium text-espresso">{p.paymentMethod}</p>
                          <p className="font-mono text-[11px] text-espresso-soft">
                            {p.orderReference || p.orderId} · {p.paymentReference}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-medium tabular-nums text-espresso">
                            {formatEtb(p.amountPaidEtb)}
                          </span>
                          {isManagerOrOwner && (
                            <button
                              type="button"
                              onClick={() => void handleVerifyPendingPayment(p.id)}
                              disabled={verifyingPaymentId === p.id}
                              className="inline-flex min-h-[30px] items-center gap-1 border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] uppercase tracking-[0.08em] text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              <span>{verifyingPaymentId === p.id ? 'Verifying...' : 'Verify'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {!isManagerOrOwner && (
                      <p className="pt-1 text-[11px] text-amber-900">
                        Managers or Owners must verify pending electronic transfers before Transactions turns green.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : subTab === 'providers' ? (
        <div className="space-y-6">
          <div className="border border-espresso/12 bg-white p-5">
            <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Provider Reconciliation · {preview.businessDate} (Physical Cash vs Electronic)
            </h3>
            <p className="mt-1 text-xs text-espresso-soft">
              Physical cash is counted in drawer reconciliation; CBE, Awash Bank, Telebirr, and custom providers are verified independently per bank statement or SMS reference.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="px-3 py-2.5">Provider</th>
                    <th className="px-3 py-2.5">Channel</th>
                    <th className="px-3 py-2.5 text-right">Verified</th>
                    <th className="px-3 py-2.5 text-right">Pending</th>
                    <th className="px-3 py-2.5 text-right">Refunded</th>
                    <th className="px-3 py-2.5 text-right">Net Verified</th>
                    <th className="px-3 py-2.5 text-right">Drilldown</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {preview.calculations.providerBreakdown.map((p) => (
                    <tr key={p.providerCode} className="hover:bg-ivory/40">
                      <td className="px-3 py-2.5 font-medium text-espresso">{p.providerName}</td>
                      <td className="px-3 py-2.5 capitalize text-espresso-soft">
                        {p.category.replace('_', ' ')}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {p.verifiedCount} ({formatEtb(p.verifiedEtb)})
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-gold-muted">
                        {p.pendingCount} ({formatEtb(p.pendingEtb)})
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-crimson">
                        {formatEtb(p.refundedEtb)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums text-emerald-800">
                        {formatEtb(p.netVerifiedEtb)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void handleInspectProvider(p.providerId, p.providerName, p.providerCode)
                          }
                          disabled={loadingDrilldown}
                          className="border border-espresso/25 px-2.5 py-1 text-[11px] uppercase tracking-[0.1em] text-espresso hover:border-espresso"
                        >
                          Inspect Transactions
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {drilldown && (
            <div className="border border-espresso/20 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-espresso/10 pb-3">
                <div>
                  <h4 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                    {drilldown.providerName} Transactions · {preview.businessDate}
                  </h4>
                  <p className="text-xs text-espresso-soft tabular-nums">
                    Verified {formatEtb(drilldown.totals.verifiedEtb)} · Pending{' '}
                    {formatEtb(drilldown.totals.pendingEtb)} · Refunded{' '}
                    {formatEtb(drilldown.totals.refundedEtb)} · Expenses Paid{' '}
                    {formatEtb(drilldown.totals.expensesEtb)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrilldown(null)}
                  className="p-1 text-espresso-soft hover:text-espresso"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="py-2">Order</th>
                      <th className="py-2">Reference</th>
                      <th className="py-2 text-right">Amount</th>
                      <th className="py-2">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {drilldown.payments.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-5 text-center text-espresso-soft">
                          No transactions matched for this provider on {preview.businessDate}.
                        </td>
                      </tr>
                    ) : (
                      drilldown.payments.map((pay) => (
                        <tr key={pay.id}>
                          <td className="py-2 font-mono text-espresso">
                            {pay.orderReference || pay.orderId}
                          </td>
                          <td className="py-2 font-mono text-espresso-soft">
                            {pay.paymentReference}
                          </td>
                          <td className="py-2 text-right tabular-nums">
                            {formatEtb(pay.amountPaidEtb)}
                          </td>
                          <td className="py-2">
                            <VerificationStatusLabel
                              status={pay.verification?.verificationStatus || 'pending'}
                            />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : subTab === 'expenses' ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border border-espresso/12 bg-white p-4">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={expChannelFilter}
                onChange={(e) => setExpChannelFilter(e.target.value as '' | PaymentCategory)}
                aria-label="Filter expenses by payment channel"
                className="min-h-[36px] border border-espresso/20 px-3 text-xs text-espresso"
              >
                <option value="">All Payment Channels</option>
                <option value="cash">Physical Cash Only</option>
                <option value="bank_transfer">Bank Transfers</option>
                <option value="mobile_money">Mobile Money</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              {preview.session && !isLocked && (
                <button
                  type="button"
                  onClick={() => setMovementOpen(true)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 border border-espresso/25 px-4 py-1.5 text-xs uppercase tracking-[0.12em] text-espresso hover:border-espresso"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Record Cash Movement</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setExpDate(businessDate);
                  setExpenseOpen(true);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 bg-crimson px-4 py-1.5 text-xs uppercase tracking-[0.12em] text-white hover:bg-crimson-hover"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Record Expense</span>
              </button>
            </div>
          </div>

          <div className="border border-espresso/12 bg-white p-5">
            <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Operating Expenses Ledger
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Category</th>
                    <th className="px-3 py-2.5">Description</th>
                    <th className="px-3 py-2.5">Paid Via</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {expenses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-espresso-soft">
                        No expenses found in this filter.
                      </td>
                    </tr>
                  ) : (
                    expenses.map((ex) => (
                      <tr key={ex.id} className="hover:bg-ivory/40">
                        <td className="px-3 py-2.5 font-mono text-espresso">{ex.expenseDate}</td>
                        <td className="px-3 py-2.5 capitalize text-espresso-soft">
                          {ex.category.replace('_', ' ')}
                        </td>
                        <td className="px-3 py-2.5 text-espresso">{ex.description}</td>
                        <td className="px-3 py-2.5 text-espresso-soft">
                          {ex.paymentMethod} ({ex.paymentCategory.replace('_', ' ')})
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums text-crimson">
                          {formatEtb(ex.amountEtb)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="border border-espresso/12 bg-white p-5">
            <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Register Cash Movements ({preview.businessDate})
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="px-3 py-2.5">Time (EAT)</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Reason</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {preview.cashMovements.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-5 text-center text-espresso-soft">
                        No drawer cash drops or adjustments on {preview.businessDate}.
                      </td>
                    </tr>
                  ) : (
                    preview.cashMovements.map((m) => (
                      <tr key={m.id}>
                        <td className="px-3 py-2.5 tabular-nums text-espresso-soft">
                          {formatAddisDateTime(m.performedAtIso)}
                        </td>
                        <td className="px-3 py-2.5 uppercase text-espresso">
                          {m.movementType.replace('_', ' ')}
                        </td>
                        <td className="px-3 py-2.5 text-espresso-soft">{m.reason}</td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                          {formatEtb(m.amountEtb)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : subTab === 'history' ? (
        <div className="border border-espresso/12 bg-white p-5">
          <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Daily Closing Reports &amp; Owner Approval History
          </h3>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Cashier</th>
                  <th className="px-3 py-2.5 text-right">Expected Cash</th>
                  <th className="px-3 py-2.5 text-right">Counted Cash</th>
                  <th className="px-3 py-2.5 text-right">Variance</th>
                  <th className="px-3 py-2.5 text-right">All Verified</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Review Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-espresso/8">
                {reports.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-8 text-center text-espresso-soft">
                      No daily closing reports found.
                    </td>
                  </tr>
                ) : (
                  reports.map((r) => {
                    const locked = r.status === 'approved' && Boolean(r.snapshotLockedAtIso);
                    return (
                      <tr key={r.id} className="hover:bg-ivory/40">
                        <td className="px-3 py-2.5 font-mono text-espresso">
                          {r.businessDate}
                          {r.isDemo && (
                            <span className="ml-1.5 border border-gold/40 bg-ivory px-1.5 py-0.5 text-[10px] uppercase text-espresso-soft">
                              Demo
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-espresso">{r.cashierName || '—'}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatEtb(r.expectedClosingCashEtb)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {r.actualCountedCashEtb !== null ? formatEtb(r.actualCountedCashEtb) : '—'}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-medium tabular-nums ${
                            (r.cashDifferenceEtb ?? 0) < 0
                              ? 'text-crimson'
                              : (r.cashDifferenceEtb ?? 0) > 0
                                ? 'text-emerald-700'
                                : 'text-espresso'
                          }`}
                        >
                          {r.cashDifferenceEtb !== null ? formatEtb(r.cashDifferenceEtb) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatEtb(r.totalVerifiedCollectionsEtb)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <ClosingStatusLabel status={r.status} />
                            {locked && <Lock className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {isManagerOrOwner && !locked && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewTarget({ report: r, decision: 'correction_requested' });
                                  setReviewNotes('');
                                }}
                                className="border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-900 whitespace-nowrap hover:bg-amber-100"
                              >
                                Request Correction
                              </button>
                            )}
                            {isOwner && !locked && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewTarget({ report: r, decision: 'approved' });
                                    setReviewNotes('');
                                  }}
                                  className="inline-flex items-center gap-1 border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] text-emerald-900 whitespace-nowrap hover:bg-emerald-100"
                                >
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                  <span>Approve</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewTarget({ report: r, decision: 'rejected' });
                                    setReviewNotes('');
                                  }}
                                  className="border border-crimson/35 px-2 py-1 text-[11px] text-crimson whitespace-nowrap hover:bg-crimson hover:text-white"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustTarget(r);
                                  setAdjustType('cash_correction');
                                  setAdjustAmount('');
                                  setAdjustReason('');
                                }}
                                className="border border-espresso/25 px-2 py-1 text-[11px] text-espresso whitespace-nowrap hover:border-espresso"
                              >
                                Adjustment
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Demo Data Manager */
        <div className="space-y-6">
          <div className="border border-espresso/12 bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-espresso/10 pb-4">
              <div>
                <h3 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                  Ethiopian 90-Day Demonstration Dataset Manager
                </h3>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-espresso-soft">
                  Generate realistic 90-day Lusso Pastry café operations across Physical Cash, Commercial Bank of Ethiopia (CBE), Awash Bank, and Telebirr—including split payments, pending transfers, refunds, operating expenses, and daily cash closing reports. Demo records are isolated via <code className="font-mono text-espresso">isDemo</code> and never modify or erase real business records.
                </p>
              </div>
              {isOwner && (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleGenerateDemo(false)}
                    disabled={demoBusy}
                    className="inline-flex min-h-[40px] items-center gap-2 bg-espresso px-5 py-2 text-xs uppercase tracking-[0.14em] text-ivory hover:bg-crimson disabled:opacity-50"
                  >
                    <Database className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {demoBusy
                        ? 'Processing...'
                        : demoStatus?.hasDemoData
                          ? 'Ensure Demo Data Ready'
                          : 'Generate 90-Day Demo Data'}
                    </span>
                  </button>
                  {demoStatus?.hasDemoData && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleGenerateDemo(true)}
                        disabled={demoBusy}
                        className="min-h-[40px] border border-espresso/25 px-4 py-2 text-xs uppercase tracking-[0.14em] text-espresso hover:border-espresso disabled:opacity-50"
                      >
                        Regenerate
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetDemoOpen(true)}
                        disabled={demoBusy}
                        className="inline-flex min-h-[40px] items-center gap-1.5 border border-crimson/40 px-4 py-2 text-xs uppercase tracking-[0.14em] text-crimson hover:bg-crimson hover:text-white disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reset Demo Data Only</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {demoStatus && (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="border border-espresso/12 bg-ivory/40 p-4">
                  <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-espresso">
                    Demonstration Dataset Counts (isDemo = true)
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs tabular-nums">
                    <div>Demo Customers: <strong>{demoStatus.demoCounts.customers}</strong></div>
                    <div>Demo Orders: <strong>{demoStatus.demoCounts.orders}</strong></div>
                    <div>Demo Payments: <strong>{demoStatus.demoCounts.payments}</strong></div>
                    <div>Demo Refunds: <strong>{demoStatus.demoCounts.refunds}</strong></div>
                    <div>Demo Expenses: <strong>{demoStatus.demoCounts.expenses}</strong></div>
                    <div>Closing Snapshots: <strong>{demoStatus.demoCounts.closingReports}</strong></div>
                  </div>
                </div>
                <div className="border border-espresso/12 bg-white p-4">
                  <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-emerald-800">
                    Real Production Records Protected (isDemo = false)
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs tabular-nums">
                    <div>Real Customers: <strong>{demoStatus.realCounts.customers}</strong></div>
                    <div>Real Orders: <strong>{demoStatus.realCounts.orders}</strong></div>
                    <div>Real Payments: <strong>{demoStatus.realCounts.payments}</strong></div>
                    <div>Real Expenses: <strong>{demoStatus.realCounts.expenses}</strong></div>
                    <div>Real Closings: <strong>{demoStatus.realCounts.closingReports}</strong></div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cash Movement Modal */}
      {movementOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingMovement) setMovementOpen(false);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-md border border-espresso/20 bg-white p-6 shadow-2xl">
            <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
              Record Cash Drawer Movement
            </h2>
            <form onSubmit={handleCreateMovement} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-[0.12em] text-espresso">Type *</label>
                  <select
                    value={movementType}
                    onChange={(e) => setMovementType(e.target.value as CashMovementType)}
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-2.5 text-espresso"
                  >
                    <option value="cash_drop">Cash Safe Drop</option>
                    <option value="cash_withdrawal">Owner Withdrawal</option>
                    <option value="petty_cash">Petty Cash Out</option>
                    <option value="other_cash_in">Other Cash In</option>
                  </select>
                </div>
                <div>
                  <label className="block uppercase tracking-[0.12em] text-espresso">Amount (ETB) *</label>
                  <input
                    type="number"
                    min={0.01}
                    step="0.01"
                    required
                    value={movementAmount}
                    onChange={(e) => setMovementAmount(e.target.value)}
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 tabular-nums text-espresso"
                  />
                </div>
              </div>
              <div>
                <label className="block uppercase tracking-[0.12em] text-espresso">Reason *</label>
                <input
                  type="text"
                  required
                  value={movementReason}
                  onChange={(e) => setMovementReason(e.target.value)}
                  placeholder="e.g., Mid-day bank safe deposit"
                  className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 text-espresso"
                />
              </div>
              <div>
                <label className="block uppercase tracking-[0.12em] text-espresso">Reference # (Optional)</label>
                <input
                  type="text"
                  value={movementRef}
                  onChange={(e) => setMovementRef(e.target.value)}
                  className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 font-mono text-espresso"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setMovementOpen(false)} className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.12em] text-espresso">
                  Cancel
                </button>
                <button type="submit" disabled={savingMovement} className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.12em] text-white hover:bg-crimson-hover disabled:opacity-50">
                  {savingMovement ? 'Saving...' : 'Save Movement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Expense Modal */}
      {expenseOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingExpense) setExpenseOpen(false);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-lg border border-espresso/20 bg-white p-6 shadow-2xl">
            <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
              Record Operating Expense
            </h2>
            <form onSubmit={handleCreateExpense} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-[0.12em] text-espresso">Date *</label>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 text-espresso"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.12em] text-espresso">Category *</label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 text-espresso"
                  >
                    <option value="ingredients">Ingredients</option>
                    <option value="packaging">Packaging</option>
                    <option value="utilities">Utilities</option>
                    <option value="delivery">Delivery</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="staff_allowance">Staff Allowance</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block uppercase tracking-[0.12em] text-espresso">Description *</label>
                <input
                  type="text"
                  required
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="e.g., Fresh mascarpone & espresso beans"
                  className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 text-espresso"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-[0.12em] text-espresso">Paid From *</label>
                  <select
                    value={expProviderId}
                    onChange={(e) => setExpProviderId(e.target.value)}
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 text-espresso"
                  >
                    {providers.filter((p) => p.isActive).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.category === 'cash' ? 'Drawer Cash' : 'Electronic'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block uppercase tracking-[0.12em] text-espresso">Amount (ETB) *</label>
                  <input
                    type="number"
                    min={0.01}
                    step="0.01"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 tabular-nums text-espresso"
                  />
                </div>
              </div>
              <div>
                <label className="block uppercase tracking-[0.12em] text-espresso">Receipt / Transfer Ref (Optional)</label>
                <input
                  type="text"
                  value={expRef}
                  onChange={(e) => setExpRef(e.target.value)}
                  className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 font-mono text-espresso"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setExpenseOpen(false)} className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.12em] text-espresso">
                  Cancel
                </button>
                <button type="submit" disabled={savingExpense} className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.12em] text-white hover:bg-crimson-hover disabled:opacity-50">
                  {savingExpense ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner / Manager Review Modal */}
      {reviewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !reviewBusy) setReviewTarget(null);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-md border border-espresso/20 bg-white p-6 shadow-2xl">
            <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
              {reviewTarget.decision === 'approved'
                ? 'Approve & Lock Closing Snapshot'
                : reviewTarget.decision === 'rejected'
                  ? 'Reject Closing Report'
                  : 'Request Closing Correction'}
            </h2>
            <p className="mt-1.5 text-xs text-espresso-soft">
              Business Date: <strong className="text-espresso">{reviewTarget.report.businessDate}</strong> · Expected{' '}
              {formatEtb(reviewTarget.report.expectedClosingCashEtb)} · Counted{' '}
              {reviewTarget.report.actualCountedCashEtb !== null
                ? formatEtb(reviewTarget.report.actualCountedCashEtb)
                : 'N/A'}
            </p>
            <form onSubmit={handleReviewSubmit} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block uppercase tracking-[0.12em] text-espresso">Review Notes</label>
                <textarea
                  rows={3}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Optional approval remark or required correction details..."
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-xs text-espresso"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => setReviewTarget(null)} className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.12em] text-espresso">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reviewBusy}
                  className={`min-h-[38px] px-5 py-2 uppercase tracking-[0.12em] text-white disabled:opacity-50 ${
                    reviewTarget.decision === 'approved' ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-crimson hover:bg-crimson-hover'
                  }`}
                >
                  {reviewBusy ? 'Saving...' : 'Confirm Decision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner Financial Adjustment Modal */}
      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !adjustBusy) setAdjustTarget(null);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-md border border-espresso/20 bg-white p-6 shadow-2xl">
            <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
              Authorize Financial Adjustment
            </h2>
            <p className="mt-1.5 text-xs text-espresso-soft">
              Closing Date: <strong className="text-espresso">{adjustTarget.businessDate}</strong>
            </p>
            <form onSubmit={handleAuthorizeAdjustment} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-[0.12em] text-espresso">Adjustment Type *</label>
                  <select
                    value={adjustType}
                    onChange={(e) =>
                      setAdjustType(e.target.value as FinancialAdjustmentRecord['adjustmentType'])
                    }
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-2.5 text-espresso"
                  >
                    <option value="cash_correction">Cash Correction</option>
                    <option value="provider_correction">Provider Correction</option>
                    <option value="fee_adjustment">Bank Fee Adjustment</option>
                    <option value="write_off">Write-Off</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block uppercase tracking-[0.12em] text-espresso">Amount (+/- ETB) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={adjustAmount}
                    onChange={(e) => setAdjustAmount(e.target.value)}
                    placeholder="-150 or 200"
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 tabular-nums text-espresso"
                  />
                </div>
              </div>
              <div>
                <label className="block uppercase tracking-[0.12em] text-espresso">Audit Reason *</label>
                <textarea
                  rows={2}
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-xs text-espresso"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => setAdjustTarget(null)} className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.12em] text-espresso">
                  Cancel
                </button>
                <button type="submit" disabled={adjustBusy} className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.12em] text-white hover:bg-crimson-hover disabled:opacity-50">
                  {adjustBusy ? 'Authorizing...' : 'Authorize Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmResetDemoOpen}
        title="Reset Demonstration Dataset"
        message={`This removes all demo orders (${demoStatus?.demoCounts.orders || 0}), demo payments (${demoStatus?.demoCounts.payments || 0}), demo expenses, and demo closing reports. Your ${demoStatus?.realCounts.orders || 0} real business order(s) and settings will remain untouched.`}
        confirmLabel="Reset Demo Data Only"
        isBusy={demoBusy}
        onCancel={() => setConfirmResetDemoOpen(false)}
        onConfirm={() => void handleResetDemo()}
      />
    </div>
  );
}
