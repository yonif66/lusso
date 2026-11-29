import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  X,
  XCircle,
} from 'lucide-react';
import {
  DataScopeSelector,
  EmptyState,
  ErrorBanner,
  LoadingTableSkeleton,
  PaymentStatusLabel,
  VerificationStatusLabel,
} from '../../components/admin/AdminShared';
import { formatAddisDateTime, formatEtb } from '../../lib/formatters';
import { adminRepository } from '../../services/adminRepository';
import { useAuth } from '../../state/AuthContext';
import type {
  AdminOrderRecord,
  AdminPaymentRecord,
  DataScopeFilter,
  PaymentCategory,
  PaymentProviderRecord,
  PaymentRefundRecord,
} from '../../types/patisserie';

const CATEGORY_LABELS: Record<PaymentCategory, string> = {
  cash: 'Physical Cash',
  bank_transfer: 'Bank Transfer',
  mobile_money: 'Mobile Money',
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getOrderRemainingBalance(order: AdminOrderRecord, allPayments: AdminPaymentRecord[]): number {
  const orderPayments = allPayments.filter((p) => p.orderId === order.id);
  const netVerified = orderPayments
    .filter((p) => p.verification?.verificationStatus === 'verified')
    .reduce((sum, p) => sum + Math.max(0, p.amountPaidEtb - (p.refundedAmountEtb || 0)), 0);
  const pendingReserved = orderPayments
    .filter(
      (p) =>
        p.paymentStatus !== 'failed' &&
        p.paymentStatus !== 'rejected' &&
        p.paymentStatus !== 'reversed' &&
        (!p.verification || p.verification.verificationStatus === 'pending')
    )
    .reduce((sum, p) => sum + p.amountPaidEtb, 0);
  return Math.max(0, round2(order.totalEtb - netVerified - pendingReserved));
}

export function AdminPaymentsView({
  initialProviderId,
  initialDataScope,
  initialSearch,
  onClearInitialProvider,
  onClearInitialSearch,
  onToast,
}: {
  initialProviderId?: string;
  initialDataScope?: DataScopeFilter;
  initialSearch?: string;
  onClearInitialProvider?: () => void;
  onClearInitialSearch?: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}) {
  const { user } = useAuth();
  const isOwner = Boolean(user?.roles.includes('owner_super_admin'));
  const isManagerOrOwner = Boolean(
    user?.roles.some((r) => r === 'owner_super_admin' || r === 'manager')
  );

  const [subView, setSubView] = useState<'ledger' | 'providers' | 'refunds'>('ledger');
  const [payments, setPayments] = useState<AdminPaymentRecord[]>([]);
  const [refunds, setRefunds] = useState<PaymentRefundRecord[]>([]);
  const [orders, setOrders] = useState<AdminOrderRecord[]>([]);
  const [providers, setProviders] = useState<PaymentProviderRecord[]>([]);

  const [verFilter, setVerFilter] = useState('');
  const [providerFilter, setProviderFilter] = useState(initialProviderId || '');
  const [categoryFilter, setCategoryFilter] = useState<PaymentCategory | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [dataScope, setDataScope] = useState<DataScopeFilter>(initialDataScope || 'all');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Payment policy settings (Owner configurable)
  const [autoConfirmCashPayments, setAutoConfirmCashPayments] = useState(true);
  const [cashierCanVerifyElectronicPayments, setCashierCanVerifyElectronicPayments] =
    useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Record Manual Payment Modal
  const [recordOpen, setRecordOpen] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [selectedProviderId, setSelectedProviderId] = useState('');
  const [amountPaidEtb, setAmountPaidEtb] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [autoConfirmCash, setAutoConfirmCash] = useState(true);
  const [recording, setRecording] = useState(false);

  // Verify / Reject / Mark Failed Modal
  const [verifyTarget, setVerifyTarget] = useState<{
    payment: AdminPaymentRecord;
    decision: 'verified' | 'rejected';
    markAsFailed: boolean;
  } | null>(null);
  const [verifyNotes, setVerifyNotes] = useState('');
  const [verifying, setVerifying] = useState(false);

  // Refund / Reversal Modal
  const [refundTarget, setRefundTarget] = useState<AdminPaymentRecord | null>(null);
  const [refundType, setRefundType] = useState<'refund' | 'partial_refund' | 'reversal'>('refund');
  const [refundAmountEtb, setRefundAmountEtb] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundRef, setRefundRef] = useState('');
  const [refunding, setRefunding] = useState(false);

  // Create / Edit Provider Modal
  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<PaymentProviderRecord | null>(null);
  const [provCode, setProvCode] = useState('');
  const [provName, setProvName] = useState('');
  const [provCategory, setProvCategory] = useState<PaymentCategory>('bank_transfer');
  const [provRequiresReference, setProvRequiresReference] = useState(true);
  const [provRequiresVerification, setProvRequiresVerification] = useState(true);
  const [provInstructions, setProvInstructions] = useState('');
  const [provDemoWeight, setProvDemoWeight] = useState('10');
  const [savingProvider, setSavingProvider] = useState(false);

  useEffect(() => {
    if (initialProviderId !== undefined) {
      setProviderFilter(initialProviderId);
      setSubView('ledger');
    }
  }, [initialProviderId]);

  useEffect(() => {
    if (initialDataScope) {
      setDataScope(initialDataScope);
    }
  }, [initialDataScope]);

  useEffect(() => {
    if (initialSearch) {
      setSubView('ledger');
      setVerFilter('');
      setProviderFilter('');
      setCategoryFilter('');
      setDateFrom('');
      setDateTo('');
      setDataScope('all');
      setSearch(initialSearch);
      onClearInitialSearch?.();
    }
  }, [initialSearch, onClearInitialSearch]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [payList, orderRes, provList, refundList] = await Promise.all([
        adminRepository.listPayments({
          verificationStatus: verFilter || undefined,
          providerId: providerFilter || undefined,
          paymentCategory: categoryFilter || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          search: search || undefined,
          dataScope,
        }),
        adminRepository.listOrders({ limit: 150, offset: 0, dataScope }),
        adminRepository.listPaymentProviders(true),
        adminRepository.listPaymentRefunds({ dataScope }),
      ]);
      setPayments(payList);
      setOrders(orderRes.orders.filter((o) => o.status !== 'cancelled'));
      setProviders(provList);
      setRefunds(refundList);

      if (isOwner) {
        try {
          const settings = await adminRepository.listSettings();
          const policy = settings.find((s) => s.settingKey === 'payment_settings')?.settingValue;
          if (policy) {
            setAutoConfirmCashPayments(policy.autoConfirmCashPayments !== false);
            setCashierCanVerifyElectronicPayments(
              policy.cashierCanVerifyElectronicPayments === true
            );
          }
        } catch {
          // Non-fatal if settings unreadable
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load payment records.');
    } finally {
      setLoading(false);
    }
  }, [verFilter, providerFilter, categoryFilter, dateFrom, dateTo, search, dataScope, isOwner]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (recordOpen && !recording) setRecordOpen(false);
      else if (verifyTarget && !verifying) setVerifyTarget(null);
      else if (refundTarget && !refunding) setRefundTarget(null);
      else if (providerModalOpen && !savingProvider) setProviderModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [recordOpen, recording, verifyTarget, verifying, refundTarget, refunding, providerModalOpen, savingProvider]);

  const activeProviders = useMemo(() => providers.filter((p) => p.isActive), [providers]);

  const selectedProvider = useMemo(
    () =>
      activeProviders.find((p) => p.id === selectedProviderId) ||
      providers.find((p) => p.id === selectedProviderId) ||
      null,
    [activeProviders, providers, selectedProviderId]
  );

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const selectedOrderRemainingEtb = useMemo(() => {
    if (!selectedOrder) return 0;
    return getOrderRemainingBalance(selectedOrder, payments);
  }, [selectedOrder, payments]);

  const openRecordModal = () => {
    const unpaidCandidates = orders.filter(
      (o) => o.paymentStatus !== 'paid' && o.paymentStatus !== 'refunded'
    );
    const firstOrder = unpaidCandidates[0] || orders[0];
    const defaultProvider =
      activeProviders.find((p) => p.code === 'cash') || activeProviders[0] || null;

    setSelectedOrderId(firstOrder?.id || '');
    setSelectedProviderId(defaultProvider?.id || '');
    const remaining = firstOrder ? getOrderRemainingBalance(firstOrder, payments) : 0;
    setAmountPaidEtb(
      firstOrder ? String(remaining > 0 ? remaining : firstOrder.totalEtb) : ''
    );
    setPaymentReference('');
    setPaymentNotes('');
    setAutoConfirmCash(autoConfirmCashPayments);
    setRecordOpen(true);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderId || !selectedProvider) return;
    setRecording(true);
    try {
      const recorded = await adminRepository.recordPayment({
        orderId: selectedOrderId,
        providerId: selectedProvider.id,
        paymentMethod: selectedProvider.name,
        amountPaidEtb: Number(amountPaidEtb),
        paymentReference: paymentReference.trim() || undefined,
        notes: paymentNotes.trim() || undefined,
        autoConfirmCash: selectedProvider.category === 'cash' ? autoConfirmCash : undefined,
      });
      onToast(
        'success',
        recorded.verification?.verificationStatus === 'verified'
          ? `${selectedProvider.name} payment (${formatEtb(recorded.amountPaidEtb)}) confirmed at counter.`
          : `${selectedProvider.name} payment (${formatEtb(recorded.amountPaidEtb)}) recorded and queued for verification.`
      );
      setRecordOpen(false);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setRecording(false);
    }
  };

  const handleVerifyDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyTarget) return;
    setVerifying(true);
    try {
      await adminRepository.verifyPayment(
        verifyTarget.payment.id,
        verifyTarget.decision,
        verifyNotes,
        verifyTarget.markAsFailed
      );
      const label = verifyTarget.markAsFailed
        ? 'failed'
        : verifyTarget.decision;
      onToast(
        'success',
        `Payment ${verifyTarget.payment.paymentReference} marked "${label}".`
      );
      setVerifyTarget(null);
      setVerifyNotes('');
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const openRefundModal = (pay: AdminPaymentRecord) => {
    const refundable = Math.max(0, round2(pay.amountPaidEtb - (pay.refundedAmountEtb || 0)));
    setRefundTarget(pay);
    setRefundType('refund');
    setRefundAmountEtb(String(refundable));
    setRefundReason('');
    setRefundRef('');
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setRefunding(true);
    try {
      const res = await adminRepository.refundPayment(refundTarget.id, {
        amountEtb: Number(refundAmountEtb),
        refundType,
        reason: refundReason.trim(),
        referenceNumber: refundRef.trim() || null,
      });
      onToast(
        'success',
        `${refundType.replace('_', ' ')} of ${formatEtb(res.refund.amountEtb)} recorded against ${refundTarget.paymentMethod}.`
      );
      setRefundTarget(null);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to process refund.');
    } finally {
      setRefunding(false);
    }
  };

  const openCreateProviderModal = () => {
    setEditingProvider(null);
    setProvCode('');
    setProvName('');
    setProvCategory('bank_transfer');
    setProvRequiresReference(true);
    setProvRequiresVerification(true);
    setProvInstructions('');
    setProvDemoWeight('10');
    setProviderModalOpen(true);
  };

  const openEditProviderModal = (p: PaymentProviderRecord) => {
    setEditingProvider(p);
    setProvCode(p.code);
    setProvName(p.name);
    setProvCategory(p.category);
    setProvRequiresReference(p.requiresReference);
    setProvRequiresVerification(p.requiresVerification);
    setProvInstructions(p.instructions || '');
    setProvDemoWeight(String(p.demoWeight));
    setProviderModalOpen(true);
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProvider(true);
    try {
      if (editingProvider) {
        await adminRepository.updatePaymentProvider(editingProvider.id, {
          name: provName.trim(),
          category: provCategory,
          requiresReference: provRequiresReference,
          requiresVerification: provRequiresVerification,
          instructions: provInstructions.trim() || null,
          demoWeight: Number(provDemoWeight) || 10,
        });
        onToast('success', `Updated provider "${provName.trim()}".`);
      } else {
        await adminRepository.createPaymentProvider({
          code: provCode.trim().toLowerCase().replace(/\s+/g, '_'),
          name: provName.trim(),
          category: provCategory,
          isActive: true,
          requiresReference: provRequiresReference,
          requiresVerification: provRequiresVerification,
          instructions: provInstructions.trim() || null,
          demoWeight: Number(provDemoWeight) || 10,
        });
        onToast('success', `Created payment provider "${provName.trim()}".`);
      }
      setProviderModalOpen(false);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save provider.');
    } finally {
      setSavingProvider(false);
    }
  };

  const handleToggleProviderActive = async (p: PaymentProviderRecord) => {
    try {
      await adminRepository.updatePaymentProvider(p.id, { isActive: !p.isActive });
      onToast('success', `${p.name} is now ${!p.isActive ? 'active' : 'inactive'}.`);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to toggle provider.');
    }
  };

  const handleSavePolicy = async () => {
    setSavingPolicy(true);
    try {
      await adminRepository.upsertSetting({
        settingKey: 'payment_settings',
        settingValue: {
          autoConfirmCashPayments,
          cashierCanVerifyElectronicPayments,
          allowSplitPayments: true,
          requireOrderBeforePayment: true,
        },
        isPublic: false,
      });
      onToast('success', 'Payment verification & cash counter rules updated.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update payment rules.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const summaryMetrics = useMemo(() => {
    let cashVerified = 0;
    let electronicVerified = 0;
    let pendingElectronic = 0;
    let refundedTotal = 0;
    for (const p of payments) {
      const refunded = p.refundedAmountEtb || 0;
      refundedTotal += refunded;
      if (p.verification?.verificationStatus === 'verified') {
        const net = Math.max(0, p.amountPaidEtb - refunded);
        if (p.paymentCategory === 'cash') cashVerified += net;
        else electronicVerified += net;
      } else if (
        p.paymentCategory !== 'cash' &&
        p.paymentStatus !== 'failed' &&
        p.paymentStatus !== 'rejected' &&
        p.paymentStatus !== 'reversed' &&
        (!p.verification || p.verification.verificationStatus === 'pending')
      ) {
        pendingElectronic += p.amountPaidEtb;
      }
    }
    return {
      cashVerified: round2(cashVerified),
      electronicVerified: round2(electronicVerified),
      pendingElectronic: round2(pendingElectronic),
      refundedTotal: round2(refundedTotal),
    };
  }, [payments]);

  return (
    <div className="space-y-6">
      {/* Sub-navigation + Data Scope + Primary Action */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-espresso/12 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView('ledger')}
            className={`min-h-[36px] px-4 py-1.5 text-xs uppercase tracking-[0.14em] whitespace-nowrap ${
              subView === 'ledger'
                ? 'bg-espresso text-ivory'
                : 'border border-espresso/20 text-espresso hover:border-espresso'
            }`}
          >
            Payments Ledger ({payments.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('providers')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 px-4 py-1.5 text-xs uppercase tracking-[0.14em] whitespace-nowrap ${
              subView === 'providers'
                ? 'bg-espresso text-ivory'
                : 'border border-espresso/20 text-espresso hover:border-espresso'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Providers &amp; Rules ({providers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('refunds')}
            className={`min-h-[36px] px-4 py-1.5 text-xs uppercase tracking-[0.14em] whitespace-nowrap ${
              subView === 'refunds'
                ? 'bg-espresso text-ivory'
                : 'border border-espresso/20 text-espresso hover:border-espresso'
            }`}
          >
            Refunds &amp; Reversals ({refunds.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <DataScopeSelector value={dataScope} onChange={setDataScope} />
          <button
            type="button"
            onClick={openRecordModal}
            disabled={orders.length === 0 || activeProviders.length === 0}
            className="lusso-tap inline-flex min-h-[40px] items-center gap-2 bg-crimson px-5 py-2 text-xs uppercase tracking-[0.14em] text-white whitespace-nowrap hover:bg-crimson-hover disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Record Payment</span>
          </button>
        </div>
      </div>

      {/* Live channel summary strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="border border-espresso/12 bg-white p-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
            Net Verified Physical Cash
          </p>
          <p className="mt-1.5 font-display text-2xl tabular-nums text-espresso">
            {formatEtb(summaryMetrics.cashVerified)}
          </p>
        </div>
        <div className="border border-espresso/12 bg-white p-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
            Net Verified Electronic
          </p>
          <p className="mt-1.5 font-display text-2xl tabular-nums text-emerald-700">
            {formatEtb(summaryMetrics.electronicVerified)}
          </p>
        </div>
        <div className="border border-espresso/12 bg-white p-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
            Pending Electronic Verify
          </p>
          <p className="mt-1.5 font-display text-2xl tabular-nums text-gold-muted">
            {formatEtb(summaryMetrics.pendingElectronic)}
          </p>
        </div>
        <div className="border border-espresso/12 bg-white p-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
            Refunded / Reversed
          </p>
          <p className="mt-1.5 font-display text-2xl tabular-nums text-crimson">
            {formatEtb(summaryMetrics.refundedTotal)}
          </p>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {subView === 'ledger' && (
        <>
          {/* Quick Verification Tabs (Von Restorff & Parkinson's Law) */}
          <div
            role="tablist"
            aria-label="Quick payment verification filter"
            className="flex flex-wrap items-center gap-1.5 border border-espresso/12 bg-white p-2"
          >
            {(
              [
                { value: '', label: 'All Payments' },
                { value: 'pending', label: 'Pending Review' },
                { value: 'verified', label: 'Verified' },
                { value: 'rejected', label: 'Rejected / Failed' },
              ] as const
            ).map((tab) => {
              const active = verFilter === tab.value;
              return (
                <button
                  key={tab.value || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setVerFilter(tab.value)}
                  className={`lusso-tap min-h-[38px] px-3.5 py-1.5 text-[11px] uppercase tracking-[0.14em] transition-colors ${
                    active
                      ? 'bg-espresso font-medium text-ivory'
                      : tab.value === 'pending' && summaryMetrics.pendingElectronic > 0
                        ? 'border border-amber-300 bg-amber-50/70 text-amber-900 hover:border-espresso'
                        : 'border border-espresso/15 bg-ivory/40 text-espresso-soft hover:border-espresso hover:text-espresso'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border border-espresso/12 bg-white p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-espresso-soft"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Order ref, tx ref, method..."
                  className="min-h-[38px] w-64 border border-espresso/20 bg-ivory/40 pr-3 pl-9 text-xs text-espresso focus:border-espresso focus:bg-white focus:outline-none"
                />
              </div>

              <select
                value={providerFilter}
                onChange={(e) => {
                  setProviderFilter(e.target.value);
                  if (!e.target.value && onClearInitialProvider) onClearInitialProvider();
                }}
                aria-label="Filter by payment provider"
                className="min-h-[38px] border border-espresso/20 bg-ivory/40 px-3 text-xs text-espresso"
              >
                <option value="">All Payment Methods</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({CATEGORY_LABELS[p.category]})
                  </option>
                ))}
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as PaymentCategory | '')}
                aria-label="Filter by payment channel category"
                className="min-h-[38px] border border-espresso/20 bg-ivory/40 px-3 text-xs text-espresso"
              >
                <option value="">All Channels</option>
                <option value="cash">Physical Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="mobile_money">Mobile Money</option>
              </select>

              <select
                value={verFilter}
                onChange={(e) => setVerFilter(e.target.value)}
                aria-label="Filter by verification status"
                className="min-h-[38px] border border-espresso/20 bg-ivory/40 px-3 text-xs text-espresso"
              >
                <option value="">All Verifications</option>
                <option value="pending">Pending Review</option>
                <option value="verified">Verified</option>
                <option value="rejected">Rejected / Failed</option>
              </select>

              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Payment date from"
                className="min-h-[38px] border border-espresso/20 bg-ivory/40 px-2.5 text-xs text-espresso"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Payment date to"
                className="min-h-[38px] border border-espresso/20 bg-ivory/40 px-2.5 text-xs text-espresso"
              />

              {(providerFilter || categoryFilter || verFilter || dateFrom || dateTo || search) && (
                <button
                  type="button"
                  onClick={() => {
                    setProviderFilter('');
                    setCategoryFilter('');
                    setVerFilter('');
                    setDateFrom('');
                    setDateTo('');
                    setSearch('');
                    if (onClearInitialProvider) onClearInitialProvider();
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 border border-espresso/25 px-2.5 text-[11px] uppercase tracking-[0.12em] text-espresso hover:border-espresso"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  <span>Clear Filters</span>
                </button>
              )}
            </div>

            {!isManagerOrOwner && (
              <p className="text-[11px] text-espresso-soft">
                Cashier role: Counter cash auto-confirms; electronic bank/mobile transfers require Manager or Owner verification.
              </p>
            )}
          </div>

          {loading ? (
            <LoadingTableSkeleton rows={6} columns={7} />
          ) : payments.length === 0 ? (
            <EmptyState
              title="No Payment Records Found"
              description="Recorded cash, Commercial Bank of Ethiopia (CBE), Awash Bank, Telebirr, and custom provider entries will appear here."
              actionLabel={orders.length > 0 ? 'Record Manual Payment' : undefined}
              onAction={orders.length > 0 ? openRecordModal : undefined}
            />
          ) : (
            <div className="border border-espresso/12 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-4 py-3">Order</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Provider &amp; Reference</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Recorded (EAT)</th>
                      <th className="px-4 py-3">Verification</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {payments.map((pay) => {
                      const verStatus = pay.verification?.verificationStatus || 'pending';
                      const isCash = pay.paymentCategory === 'cash';
                      const canVerifyThis = isManagerOrOwner || isCash;
                      const refundable = round2(pay.amountPaidEtb - (pay.refundedAmountEtb || 0));
                      const canRefund =
                        isManagerOrOwner &&
                        verStatus === 'verified' &&
                        refundable > 0.01 &&
                        pay.paymentStatus !== 'reversed';

                      const isPendingElectronic =
                        verStatus === 'pending' && !isCash && pay.paymentStatus !== 'failed';

                      return (
                        <tr
                          key={pay.id}
                          className={`transition-colors hover:bg-ivory/40 ${
                            isPendingElectronic ? 'bg-amber-50/35' : ''
                          }`}
                        >
                          <td className="px-4 py-3">
                            <span className="font-mono font-medium text-espresso">
                              {pay.orderReference || pay.orderId}
                            </span>
                            {pay.isDemo && (
                              <span className="ml-2 border border-gold/40 bg-ivory px-1.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-espresso-soft">
                                Demo
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-espresso">
                            {pay.customerName || '—'}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-espresso">{pay.paymentMethod}</p>
                            <p className="font-mono text-[11px] text-espresso-soft">
                              {pay.paymentReference} · {CATEGORY_LABELS[pay.paymentCategory]}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <p className="font-medium text-espresso">
                              {formatEtb(pay.amountPaidEtb)}
                            </p>
                            {pay.refundedAmountEtb > 0 && (
                              <p className="text-[11px] text-crimson">
                                -{formatEtb(pay.refundedAmountEtb)} refunded
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-espresso-soft">
                            <p className="tabular-nums">{formatAddisDateTime(pay.paymentDateIso)}</p>
                            {pay.recordedByName && <p>by {pay.recordedByName}</p>}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-col items-start gap-1">
                              {pay.paymentStatus === 'failed' ||
                              pay.paymentStatus === 'reversed' ||
                              pay.paymentStatus === 'refunded' ||
                              pay.paymentStatus === 'partially_refunded' ? (
                                <PaymentStatusLabel status={pay.paymentStatus} />
                              ) : (
                                <VerificationStatusLabel status={verStatus} />
                              )}
                              {pay.verification?.verifiedByName && (
                                <span className="text-[11px] text-espresso-soft">
                                  by {pay.verification.verifiedByName}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {verStatus === 'pending' && pay.paymentStatus !== 'failed' ? (
                              canVerifyThis ? (
                                <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setVerifyTarget({
                                        payment: pay,
                                        decision: 'verified',
                                        markAsFailed: false,
                                      });
                                      setVerifyNotes('');
                                    }}
                                    className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-emerald-300 bg-emerald-50 px-2.5 text-[11px] font-medium text-emerald-900 whitespace-nowrap hover:bg-emerald-100"
                                  >
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Verify</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setVerifyTarget({
                                        payment: pay,
                                        decision: 'rejected',
                                        markAsFailed: false,
                                      });
                                      setVerifyNotes('');
                                    }}
                                    className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-crimson/35 px-2.5 text-[11px] text-crimson whitespace-nowrap hover:bg-crimson hover:text-white"
                                  >
                                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Reject</span>
                                  </button>
                                  {!isCash && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setVerifyTarget({
                                          payment: pay,
                                          decision: 'rejected',
                                          markAsFailed: true,
                                        });
                                        setVerifyNotes('');
                                      }}
                                      className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-espresso/25 px-2.5 text-[11px] text-espresso whitespace-nowrap hover:border-crimson hover:text-crimson"
                                    >
                                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Failed</span>
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <span className="inline-block border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-900 whitespace-nowrap">
                                  Manager/Owner Verify
                                </span>
                              )
                            ) : canRefund ? (
                              <button
                                type="button"
                                onClick={() => openRefundModal(pay)}
                                className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-espresso/25 px-2.5 text-[11px] text-espresso whitespace-nowrap hover:border-crimson hover:text-crimson"
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Refund / Reverse</span>
                              </button>
                            ) : (
                              <span className="text-[11px] text-espresso-soft">
                                {pay.verification?.verificationNotes || 'Completed'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {subView === 'providers' && (
        <div className="space-y-6">
          {isOwner && (
            <div className="border border-espresso/12 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-espresso/10 pb-3">
                <div>
                  <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                    Ethiopian Café Payment Policy Controls
                  </h3>
                  <p className="mt-1 text-xs text-espresso-soft">
                    Configure counter cash auto-confirmation and whether cashiers are permitted to verify electronic bank or Telebirr transfers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSavePolicy()}
                  disabled={savingPolicy}
                  className="min-h-[38px] bg-espresso px-5 py-2 text-xs uppercase tracking-[0.14em] text-ivory hover:bg-crimson disabled:opacity-50"
                >
                  {savingPolicy ? 'Saving...' : 'Save Policy Rules'}
                </button>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                <label className="flex items-start gap-3 border border-espresso/12 bg-ivory/40 p-3.5">
                  <input
                    type="checkbox"
                    checked={autoConfirmCashPayments}
                    onChange={(e) => setAutoConfirmCashPayments(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-espresso"
                  />
                  <div>
                    <p className="font-medium text-espresso">
                      Auto-confirm Physical Cash received at counter
                    </p>
                    <p className="mt-0.5 text-espresso-soft">
                      Cashiers record physical cash directly as verified without extra approval steps.
                    </p>
                  </div>
                </label>
                <label className="flex items-start gap-3 border border-espresso/12 bg-ivory/40 p-3.5">
                  <input
                    type="checkbox"
                    checked={cashierCanVerifyElectronicPayments}
                    onChange={(e) => setCashierCanVerifyElectronicPayments(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-espresso"
                  />
                  <div>
                    <p className="font-medium text-espresso">
                      Allow Cashiers to verify electronic transfers (CBE / Awash / Telebirr)
                    </p>
                    <p className="mt-0.5 text-espresso-soft">
                      Default off: only Managers and Owner / Super Admin can verify non-cash transfers.
                    </p>
                  </div>
                </label>
              </div>
            </div>
          )}

          <div className="border border-espresso/12 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-espresso/10 pb-3">
              <div>
                <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                  Configurable Ethiopian Payment Providers
                </h3>
                <p className="mt-1 text-xs text-espresso-soft">
                  Manage Physical Cash, Commercial Bank of Ethiopia (CBE), Awash Bank, Telebirr, or add custom local banks and wallets.
                </p>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={openCreateProviderModal}
                  className="inline-flex min-h-[38px] items-center gap-1.5 bg-crimson px-4 py-2 text-xs uppercase tracking-[0.14em] text-white hover:bg-crimson-hover"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Custom Provider</span>
                </button>
              )}
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="px-3 py-2.5">Provider</th>
                    <th className="px-3 py-2.5">Category</th>
                    <th className="px-3 py-2.5">Ref Required</th>
                    <th className="px-3 py-2.5">Manual Verify</th>
                    <th className="px-3 py-2.5">Instructions</th>
                    <th className="px-3 py-2.5">Status</th>
                    {isOwner && <th className="px-3 py-2.5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {providers.map((p) => (
                    <tr key={p.id} className="hover:bg-ivory/40">
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-espresso">{p.name}</p>
                        <p className="font-mono text-[11px] text-espresso-soft">{p.code}</p>
                      </td>
                      <td className="px-3 py-2.5 text-espresso">{CATEGORY_LABELS[p.category]}</td>
                      <td className="px-3 py-2.5">{p.requiresReference ? 'Yes' : 'Optional'}</td>
                      <td className="px-3 py-2.5">
                        {p.requiresVerification ? 'Pending Verify' : 'Counter Confirm'}
                      </td>
                      <td className="max-w-xs px-3 py-2.5 text-espresso-soft">
                        {p.instructions || '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-block border px-2 py-0.5 text-[11px] uppercase tracking-[0.1em] ${
                            p.isActive
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : 'border-espresso/20 bg-ivory text-espresso-soft'
                          }`}
                        >
                          {p.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      {isOwner && (
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditProviderModal(p)}
                              className="border border-espresso/25 px-2.5 py-1 text-[11px] uppercase tracking-[0.1em] text-espresso hover:border-espresso"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleProviderActive(p)}
                              className="border border-espresso/25 px-2.5 py-1 text-[11px] uppercase tracking-[0.1em] text-espresso hover:border-crimson hover:text-crimson"
                            >
                              {p.isActive ? 'Disable' : 'Enable'}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subView === 'refunds' && (
        <div className="border border-espresso/12 bg-white">
          <div className="border-b border-espresso/10 px-4 py-3">
            <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Refunds &amp; Payment Reversals Ledger
            </h3>
          </div>
          {refunds.length === 0 ? (
            <div className="p-8 text-center text-xs text-espresso-soft">
              No refunds or reversals recorded in this scope.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="px-4 py-3">Date (EAT)</th>
                    <th className="px-4 py-3">Order Ref</th>
                    <th className="px-4 py-3">Provider</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Reason &amp; By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {refunds.map((rf) => (
                    <tr key={rf.id} className="hover:bg-ivory/40">
                      <td className="px-4 py-3 tabular-nums text-espresso-soft">
                        {formatAddisDateTime(rf.refundedAtIso)}
                      </td>
                      <td className="px-4 py-3 font-mono font-medium text-espresso">
                        {rf.orderReference || rf.orderId}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium text-espresso">{rf.paymentMethod}</span>
                        <span className="ml-1.5 text-espresso-soft">
                          ({CATEGORY_LABELS[rf.paymentCategory]})
                        </span>
                      </td>
                      <td className="px-4 py-3 uppercase text-crimson">
                        {rf.refundType.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums text-crimson">
                        {formatEtb(rf.amountEtb)}
                      </td>
                      <td className="px-4 py-3 text-espresso-soft">
                        <p className="text-espresso">{rf.reason}</p>
                        {rf.refundedByName && (
                          <p className="text-[11px]">
                            Authorized by {rf.refundedByName}
                            {rf.referenceNumber ? ` · Ref ${rf.referenceNumber}` : ''}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Record Manual Payment Modal */}
      {recordOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !recording) setRecordOpen(false);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-lg border border-espresso/20 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                Record Order Payment
              </h2>
              <button
                type="button"
                onClick={() => setRecordOpen(false)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleRecordPayment} className="mt-5 space-y-4 text-xs">
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Order *
                </label>
                <select
                  required
                  value={selectedOrderId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedOrderId(nextId);
                    const ord = orders.find((o) => o.id === nextId);
                    if (ord) {
                      const rem = getOrderRemainingBalance(ord, payments);
                      setAmountPaidEtb(String(rem > 0 ? rem : ord.totalEtb));
                    }
                  }}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs text-espresso"
                >
                  {orders.map((ord) => {
                    const rem = getOrderRemainingBalance(ord, payments);
                    return (
                      <option key={ord.id} value={ord.id}>
                        {ord.orderReference} · {ord.guestName} · Total {formatEtb(ord.totalEtb)} (Remaining{' '}
                        {formatEtb(rem)})
                      </option>
                    );
                  })}
                </select>
                {selectedOrder && (
                  <p className="mt-1.5 text-[11px] text-espresso-soft">
                    Order Total: <strong className="text-espresso">{formatEtb(selectedOrder.totalEtb)}</strong>{' '}
                    · Remaining Unpaid Balance:{' '}
                    <strong className="text-espresso tabular-nums">
                      {formatEtb(selectedOrderRemainingEtb)}
                    </strong>{' '}
                    (supports partial &amp; split multi-provider payments)
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Payment Provider *
                  </label>
                  <select
                    required
                    value={selectedProviderId}
                    onChange={(e) => setSelectedProviderId(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs text-espresso"
                  >
                    {activeProviders.map((prov) => (
                      <option key={prov.id} value={prov.id}>
                        {prov.name} ({CATEGORY_LABELS[prov.category]})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Amount Paid (ETB) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={selectedOrderRemainingEtb > 0 ? selectedOrderRemainingEtb : undefined}
                    step="0.01"
                    required
                    value={amountPaidEtb}
                    onChange={(e) => setAmountPaidEtb(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums text-espresso"
                  />
                </div>
              </div>

              {selectedProvider?.instructions && (
                <div className="border border-espresso/12 bg-ivory/50 p-3 text-[11px] text-espresso-soft">
                  <strong className="uppercase tracking-[0.1em] text-espresso">
                    Provider Instructions:
                  </strong>{' '}
                  {selectedProvider.instructions}
                </div>
              )}

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Transaction / Receipt Reference{' '}
                  {selectedProvider?.requiresReference ? '*' : '(Optional for Cash)'}
                </label>
                <input
                  type="text"
                  required={Boolean(selectedProvider?.requiresReference)}
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder={
                    selectedProvider?.category === 'cash'
                      ? 'Auto-generated if left blank'
                      : 'e.g., FT26324CBE91 or TB-2026-0091'
                  }
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 font-mono text-xs text-espresso"
                />
              </div>

              {selectedProvider?.category === 'cash' && (
                <label className="flex items-center gap-2.5 border border-espresso/12 bg-ivory/40 p-3">
                  <input
                    type="checkbox"
                    checked={autoConfirmCash}
                    onChange={(e) => setAutoConfirmCash(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span className="text-xs text-espresso">
                    Confirm physical cash immediately at counter
                  </span>
                </label>
              )}

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-xs text-espresso"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setRecordOpen(false)}
                  className="min-h-[40px] border border-espresso/25 px-5 py-2 uppercase tracking-[0.14em] text-espresso"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recording}
                  className="min-h-[40px] bg-crimson px-6 py-2 uppercase tracking-[0.14em] text-white hover:bg-crimson-hover disabled:opacity-50"
                >
                  {recording ? 'Recording...' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Verify / Reject / Mark Failed Modal */}
      {verifyTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !verifying) setVerifyTarget(null);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-md border border-espresso/20 bg-white p-6 shadow-2xl">
            <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
              {verifyTarget.markAsFailed
                ? 'Mark Transfer Failed'
                : verifyTarget.decision === 'verified'
                  ? 'Verify Payment'
                  : 'Reject Payment'}
            </h2>
            <p className="mt-2 text-xs text-espresso-soft">
              {verifyTarget.payment.paymentMethod} ·{' '}
              <span className="font-mono text-espresso">
                {verifyTarget.payment.paymentReference}
              </span>{' '}
              · {formatEtb(verifyTarget.payment.amountPaidEtb)}
            </p>

            <form onSubmit={handleVerifyDecision} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Verification Note
                </label>
                <textarea
                  rows={3}
                  value={verifyNotes}
                  onChange={(e) => setVerifyNotes(e.target.value)}
                  placeholder="Reference check details or rejection reason..."
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-xs text-espresso"
                />
              </div>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setVerifyTarget(null)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em] text-espresso"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={verifying}
                  className={`min-h-[38px] px-5 py-2 uppercase tracking-[0.14em] text-white disabled:opacity-50 ${
                    verifyTarget.decision === 'verified'
                      ? 'bg-emerald-700 hover:bg-emerald-800'
                      : 'bg-crimson hover:bg-crimson-hover'
                  }`}
                >
                  {verifying
                    ? 'Saving...'
                    : verifyTarget.markAsFailed
                      ? 'Confirm Failed'
                      : verifyTarget.decision === 'verified'
                        ? 'Confirm Verification'
                        : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Refund / Reversal Modal */}
      {refundTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !refunding) setRefundTarget(null);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-md border border-espresso/20 bg-white p-6 shadow-2xl">
            <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
              Process Refund or Reversal
            </h2>
            <p className="mt-1.5 text-xs text-espresso-soft">
              {refundTarget.orderReference || refundTarget.orderId} · {refundTarget.paymentMethod} ·{' '}
              Paid {formatEtb(refundTarget.amountPaidEtb)}
            </p>

            <form onSubmit={handleRefundSubmit} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Action Type *
                  </label>
                  <select
                    value={refundType}
                    onChange={(e) =>
                      setRefundType(e.target.value as 'refund' | 'partial_refund' | 'reversal')
                    }
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-2.5 text-xs text-espresso"
                  >
                    <option value="refund">Full Refund</option>
                    <option value="partial_refund">Partial Refund</option>
                    <option value="reversal">Payment Reversal</option>
                  </select>
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Amount (ETB) *
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    max={round2(refundTarget.amountPaidEtb - (refundTarget.refundedAmountEtb || 0))}
                    step="0.01"
                    required
                    value={refundAmountEtb}
                    onChange={(e) => setRefundAmountEtb(e.target.value)}
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 tabular-nums text-espresso"
                  />
                </div>
              </div>

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Reason *
                </label>
                <textarea
                  rows={2}
                  required
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="Describe why this refund or reversal is issued..."
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-xs text-espresso"
                />
              </div>

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Reversal / Refund Reference (Optional)
                </label>
                <input
                  type="text"
                  value={refundRef}
                  onChange={(e) => setRefundRef(e.target.value)}
                  className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 font-mono text-xs text-espresso"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setRefundTarget(null)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em] text-espresso"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={refunding}
                  className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white hover:bg-crimson-hover disabled:opacity-50"
                >
                  {refunding ? 'Processing...' : 'Authorize Refund'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Payment Provider Modal */}
      {providerModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingProvider) setProviderModalOpen(false);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-lg border border-espresso/20 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                {editingProvider ? `Edit ${editingProvider.name}` : 'Add Custom Payment Provider'}
              </h2>
              <button
                type="button"
                onClick={() => setProviderModalOpen(false)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveProvider} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Provider Code *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingProvider)}
                    value={provCode}
                    onChange={(e) => setProvCode(e.target.value)}
                    placeholder="e.g., dashen_bank"
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 font-mono text-xs text-espresso disabled:bg-ivory/60"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Display Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={provName}
                    onChange={(e) => setProvName(e.target.value)}
                    placeholder="e.g., Dashen Bank"
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 text-xs text-espresso"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Channel Category *
                  </label>
                  <select
                    value={provCategory}
                    onChange={(e) => setProvCategory(e.target.value as PaymentCategory)}
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 text-xs text-espresso"
                  >
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="mobile_money">Mobile Money</option>
                    <option value="cash">Physical Cash</option>
                  </select>
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Demo Share Weight
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={provDemoWeight}
                    onChange={(e) => setProvDemoWeight(e.target.value)}
                    className="mt-1.5 min-h-[38px] w-full border border-espresso/20 px-3 tabular-nums text-espresso"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <label className="flex items-center gap-2 border border-espresso/12 p-3">
                  <input
                    type="checkbox"
                    checked={provRequiresReference}
                    onChange={(e) => setProvRequiresReference(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span>Requires Tx Reference</span>
                </label>
                <label className="flex items-center gap-2 border border-espresso/12 p-3">
                  <input
                    type="checkbox"
                    checked={provRequiresVerification}
                    onChange={(e) => setProvRequiresVerification(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span>Requires Staff Verification</span>
                </label>
              </div>

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Payment Instructions
                </label>
                <textarea
                  rows={2}
                  value={provInstructions}
                  onChange={(e) => setProvInstructions(e.target.value)}
                  placeholder="Account number, merchant short code, or verification instructions..."
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-xs text-espresso"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setProviderModalOpen(false)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em] text-espresso"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProvider}
                  className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white hover:bg-crimson-hover disabled:opacity-50"
                >
                  {savingProvider ? 'Saving...' : 'Save Provider'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
