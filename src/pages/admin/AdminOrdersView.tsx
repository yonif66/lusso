import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Eye, Loader2, Search, X } from 'lucide-react';
import {
  ConfirmDialog,
  DataScopeSelector,
  EmptyState,
  ErrorBanner,
  LoadingTableSkeleton,
  OrderStatusLabel,
  PaginationBar,
  PaymentStatusLabel,
  VerificationStatusLabel,
} from '../../components/admin/AdminShared';
import { OrderProgressStepper } from '../../components/ui/WorkflowStepper';
import { formatAddisDateTime, formatEtb } from '../../lib/formatters';
import { adminRepository } from '../../services/adminRepository';
import { useAuth } from '../../state/AuthContext';
import type {
  AdminOrderRecord,
  DataScopeFilter,
  OrderPaymentStatus,
  OrderStatus,
} from '../../types/patisserie';

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'preparing', 'cancelled'],
  confirmed: ['preparing', 'ready', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

const PAGE_LIMIT = 20;

export function AdminOrdersView({
  initialOrderId,
  initialOrderRef,
  initialSearch = '',
  onClearInitialOrder,
  onClearInitialOrderRef,
  onToast,
}: {
  initialOrderId: string | null;
  initialOrderRef?: string | null;
  initialSearch?: string;
  onClearInitialOrder: () => void;
  onClearInitialOrderRef?: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}) {
  const { user } = useAuth();
  const [orders, setOrders] = useState<AdminOrderRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('');
  const [paymentFilter, setPaymentFilter] = useState<OrderPaymentStatus | ''>('');
  const [fulfillmentFilter, setFulfillmentFilter] = useState('');
  const [search, setSearch] = useState(initialSearch);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [dataScope, setDataScope] = useState<DataScopeFilter>('all');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedOrder, setSelectedOrder] = useState<AdminOrderRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [rowUpdatingId, setRowUpdatingId] = useState<string | null>(null);
  const [confirmCancelStatus, setConfirmCancelStatus] = useState<OrderStatus | null>(null);
  const [pendingOrderRef, setPendingOrderRef] = useState<string | null>(null);

  useEffect(() => {
    setSearch(initialSearch);
    setOffset(0);
  }, [initialSearch]);

  useEffect(() => {
    if (initialOrderRef) {
      setStatusFilter('');
      setPaymentFilter('');
      setFulfillmentFilter('');
      setDateFrom('');
      setDateTo('');
      setDataScope('all');
      setSearch(initialOrderRef);
      setOffset(0);
      setPendingOrderRef(initialOrderRef);
      onClearInitialOrderRef?.();
    }
  }, [initialOrderRef, onClearInitialOrderRef]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminRepository.listOrders({
        status: statusFilter,
        paymentStatus: paymentFilter,
        fulfillmentMethod: fulfillmentFilter || undefined,
        search,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        dataScope,
        limit: PAGE_LIMIT,
        offset,
      });
      setOrders(res.orders);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load orders.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, paymentFilter, fulfillmentFilter, search, dateFrom, dateTo, dataScope, offset]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const openOrderDetail = useCallback(
    async (orderId: string) => {
      setLoadingDetail(true);
      try {
        const detail = await adminRepository.getOrderById(orderId);
        setSelectedOrder(detail);
        setStatusNote('');
      } catch (err) {
        onToast('error', err instanceof Error ? err.message : 'Unable to load order details.');
      } finally {
        setLoadingDetail(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    if (initialOrderId) {
      void openOrderDetail(initialOrderId);
      onClearInitialOrder();
    }
  }, [initialOrderId, openOrderDetail, onClearInitialOrder]);

  useEffect(() => {
    if (!pendingOrderRef || loading) return;
    const match = orders.find(
      (o) => o.orderReference.toLowerCase() === pendingOrderRef.toLowerCase()
    );
    if (match) {
      setPendingOrderRef(null);
      void openOrderDetail(match.id);
    } else if (search.toLowerCase() === pendingOrderRef.toLowerCase()) {
      setPendingOrderRef(null);
    }
  }, [pendingOrderRef, loading, orders, search, openOrderDetail]);

  useEffect(() => {
    if (!selectedOrder && !loadingDetail) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmCancelStatus) {
        setSelectedOrder(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrder, loadingDetail, confirmCancelStatus]);

  const isSeniorStaff = Boolean(
    user?.roles.some((r) => r === 'owner_super_admin' || r === 'manager')
  );
  const canKitchenRole = Boolean(user?.roles.includes('kitchen_staff'));
  const canCashierRole = Boolean(user?.roles.includes('cashier'));

  const getAllowedNextStatusesForActor = (currentStatus: OrderStatus): OrderStatus[] => {
    const valid = VALID_TRANSITIONS[currentStatus] || [];
    if (isSeniorStaff) return valid;
    return valid.filter((target) => {
      if (canKitchenRole && (target === 'preparing' || target === 'ready')) return true;
      if (
        canCashierRole &&
        (target === 'confirmed' || target === 'completed' || target === 'cancelled')
      ) {
        return true;
      }
      return false;
    });
  };

  const executeStatusUpdate = async (targetStatus: OrderStatus) => {
    if (!selectedOrder) return;
    setUpdatingStatus(true);
    try {
      const updated = await adminRepository.updateOrderStatus(
        selectedOrder.id,
        targetStatus,
        statusNote
      );
      setSelectedOrder({ ...updated, payments: selectedOrder.payments });
      setStatusNote('');
      onToast(
        'success',
        `Order ${selectedOrder.orderReference} updated to "${targetStatus}".`
      );
      await loadOrders();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setUpdatingStatus(false);
      setConfirmCancelStatus(null);
    }
  };

  const handleQuickRowAdvance = async (ord: AdminOrderRecord, targetStatus: OrderStatus) => {
    setRowUpdatingId(ord.id);
    try {
      const updated = await adminRepository.updateOrderStatus(ord.id, targetStatus, '');
      setOrders((prev) =>
        prev.map((row) => (row.id === ord.id ? { ...row, status: updated.status } : row))
      );
      if (selectedOrder?.id === ord.id) {
        setSelectedOrder({ ...updated, payments: selectedOrder.payments });
      }
      onToast('success', `Order ${ord.orderReference} updated to "${targetStatus}".`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to advance order status.');
    } finally {
      setRowUpdatingId(null);
    }
  };

  const quickStatusTabs: Array<{ value: OrderStatus | ''; label: string }> = [
    { value: '', label: 'All Orders' },
    { value: 'pending', label: 'Pending' },
    { value: 'confirmed', label: 'Confirmed' },
    { value: 'preparing', label: 'Preparing' },
    { value: 'ready', label: 'Ready' },
    { value: 'completed', label: 'Completed' },
    { value: 'cancelled', label: 'Cancelled' },
  ];

  return (
    <div className="space-y-6">
      {/* Quick Status Tabs (Parkinson's Law) */}
      <div
        role="tablist"
        aria-label="Quick order status filter"
        className="flex flex-wrap items-center gap-1.5 border border-espresso/12 bg-white p-2"
      >
        {quickStatusTabs.map((tab) => {
          const active = statusFilter === tab.value;
          return (
            <button
              key={tab.value || 'all'}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setStatusFilter(tab.value);
                setOffset(0);
              }}
              className={`lusso-tap min-h-[38px] px-3.5 py-1.5 text-[11px] uppercase tracking-[0.14em] transition-colors ${
                active
                  ? 'bg-espresso font-medium text-ivory'
                  : 'border border-espresso/15 bg-ivory/40 text-espresso-soft hover:border-espresso hover:text-espresso'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filters Bar */}
      <div className="border border-espresso/12 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-espresso-soft"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setOffset(0);
              }}
              placeholder="Search ref, customer, phone..."
              className="min-h-[40px] w-full border border-espresso/20 bg-ivory/40 pr-3 pl-9 text-xs text-espresso focus:border-espresso focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as OrderStatus | '');
              setOffset(0);
            }}
            aria-label="Filter by order status"
            className="min-h-[40px] border border-espresso/20 bg-ivory/40 px-3 text-xs text-espresso focus:border-espresso focus:outline-none"
          >
            <option value="">All Order Statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="preparing">Preparing</option>
            <option value="ready">Ready</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <select
            value={paymentFilter}
            onChange={(e) => {
              setPaymentFilter(e.target.value as OrderPaymentStatus | '');
              setOffset(0);
            }}
            aria-label="Filter by payment status"
            className="min-h-[40px] border border-espresso/20 bg-ivory/40 px-3 text-xs text-espresso focus:border-espresso focus:outline-none"
          >
            <option value="">All Payment Statuses</option>
            <option value="unpaid">Unpaid</option>
            <option value="pending">Pending Verification</option>
            <option value="partially_paid">Partially Paid</option>
            <option value="paid">Paid</option>
            <option value="rejected">Rejected</option>
            <option value="failed">Failed</option>
            <option value="partially_refunded">Partially Refunded</option>
            <option value="refunded">Refunded</option>
            <option value="reversed">Reversed</option>
          </select>

          <select
            value={fulfillmentFilter}
            onChange={(e) => {
              setFulfillmentFilter(e.target.value);
              setOffset(0);
            }}
            aria-label="Filter by fulfillment method"
            className="min-h-[40px] border border-espresso/20 bg-ivory/40 px-3 text-xs text-espresso focus:border-espresso focus:outline-none"
          >
            <option value="">All Fulfillment</option>
            <option value="pickup">Pickup</option>
            <option value="delivery">Delivery</option>
          </select>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setOffset(0);
              }}
              aria-label="From date"
              className="min-h-[40px] w-1/2 border border-espresso/20 bg-ivory/40 px-2 text-xs text-espresso"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setOffset(0);
              }}
              aria-label="To date"
              className="min-h-[40px] w-1/2 border border-espresso/20 bg-ivory/40 px-2 text-xs text-espresso"
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-espresso/10 pt-3">
          <DataScopeSelector
            value={dataScope}
            onChange={(next) => {
              setDataScope(next);
              setOffset(0);
            }}
          />
          <span className="text-xs tabular-nums text-espresso-soft">
            {total} matching order(s)
          </span>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadOrders()} />}

      {loading ? (
        <LoadingTableSkeleton rows={6} columns={7} />
      ) : orders.length === 0 ? (
        <EmptyState
          title="No Matching Orders"
          description="No orders match the current filter criteria. Clear filters or wait for incoming customer orders."
          actionLabel="Clear Filters"
          onAction={() => {
            setStatusFilter('');
            setPaymentFilter('');
            setFulfillmentFilter('');
            setSearch('');
            setDateFrom('');
            setDateTo('');
            setOffset(0);
          }}
        />
      ) : (
        <div className="border border-espresso/12 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                  <th className="px-4 py-3">Order Ref</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Fulfillment</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Order Status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Method(s)</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Created (EAT)</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-espresso/8">
                {orders.map((ord) => {
                  const quickNext = getAllowedNextStatusesForActor(ord.status).filter(
                    (s) => s !== 'cancelled'
                  )[0];
                  const isRowBusy = rowUpdatingId === ord.id;
                  const isPendingRow = ord.status === 'pending';

                  return (
                    <tr
                      key={ord.id}
                      className={`transition-colors hover:bg-ivory/40 ${
                        isPendingRow ? 'bg-amber-50/30' : ''
                      }`}
                    >
                      <td className="px-4 py-3 font-mono font-medium text-espresso">
                        {ord.orderReference}
                        {ord.isDemo && (
                          <span className="ml-1.5 inline-block border border-gold/40 bg-ivory px-1.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-espresso-soft">
                            Demo
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-espresso">{ord.guestName}</p>
                        <p className="tabular-nums text-espresso-soft">{ord.guestPhone}</p>
                      </td>
                      <td className="px-4 py-3 capitalize text-espresso-soft">
                        {ord.fulfillmentMethod}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-espresso-soft">
                        {ord.items.reduce((acc, i) => acc + i.quantity, 0)}
                      </td>
                      <td className="px-4 py-3">
                        <OrderStatusLabel status={ord.status} />
                      </td>
                      <td className="px-4 py-3">
                        <PaymentStatusLabel status={ord.paymentStatus} />
                      </td>
                      <td className="px-4 py-3 text-espresso-soft">
                        {ord.paymentMethodsSummary && ord.paymentMethodsSummary.length > 0
                          ? ord.paymentMethodsSummary.join(', ')
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums text-espresso">
                        {formatEtb(ord.totalEtb)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-espresso-soft">
                        {formatAddisDateTime(ord.createdAtIso)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {quickNext && (
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => void handleQuickRowAdvance(ord, quickNext)}
                              className="lusso-tap inline-flex min-h-[36px] items-center gap-1 bg-espresso px-2.5 py-1 text-[11px] uppercase tracking-[0.12em] text-ivory transition-colors hover:bg-crimson disabled:opacity-50 whitespace-nowrap"
                            >
                              {isRowBusy ? (
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <ArrowRight className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>{quickNext}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void openOrderDetail(ord.id)}
                            className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-espresso/20 px-2.5 py-1 text-[11px] uppercase tracking-[0.12em] text-espresso hover:border-espresso"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Inspect</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationBar
            total={total}
            limit={PAGE_LIMIT}
            offset={offset}
            onPageChange={setOffset}
          />
        </div>
      )}

      {/* Order Detail Drawer */}
      {(selectedOrder || loadingDetail) && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-espresso/45"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !confirmCancelStatus) {
              setSelectedOrder(null);
            }
          }}
        >
          <div className="lusso-drawer-enter flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 px-6 py-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.16em] text-gold-muted">
                  Order Detail
                </p>
                <h2 className="font-display text-2xl uppercase tracking-[0.06em] text-espresso">
                  {selectedOrder?.orderReference || 'Loading...'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                aria-label="Close order drawer"
                className="lusso-tap flex h-10 w-10 items-center justify-center text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-6 text-sm">
              {loadingDetail || !selectedOrder ? (
                <LoadingTableSkeleton rows={4} columns={4} />
              ) : (
                <>
                  {/* Fulfillment Progress Stepper */}
                  <OrderProgressStepper status={selectedOrder.status} compact />

                  {/* Statuses */}
                  <div className="flex flex-wrap items-center gap-3 border border-espresso/12 bg-ivory/40 p-4">
                    <div>
                      <span className="mr-2 text-xs text-espresso-soft">Fulfillment:</span>
                      <OrderStatusLabel status={selectedOrder.status} />
                    </div>
                    <div>
                      <span className="mr-2 text-xs text-espresso-soft">Payment:</span>
                      <PaymentStatusLabel status={selectedOrder.paymentStatus} />
                    </div>
                    <span className="ml-auto text-xs tabular-nums text-espresso-soft">
                      {formatAddisDateTime(selectedOrder.createdAtIso)}
                    </span>
                  </div>

                  {/* Customer & Fulfillment */}
                  <div className="grid grid-cols-1 gap-4 border-b border-espresso/10 pb-5 sm:grid-cols-2">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
                        Customer
                      </p>
                      <p className="mt-1 font-medium text-espresso">
                        {selectedOrder.guestName}
                      </p>
                      <p className="tabular-nums text-xs text-espresso-soft">
                        {selectedOrder.guestPhone}
                      </p>
                      {selectedOrder.guestEmail && (
                        <p className="text-xs text-espresso-soft">{selectedOrder.guestEmail}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
                        Fulfillment
                      </p>
                      <p className="mt-1 text-espresso">{selectedOrder.fulfillmentLabel}</p>
                      {selectedOrder.deliveryAddress && (
                        <p className="mt-1 text-xs text-espresso-soft">
                          Address: {selectedOrder.deliveryAddress}
                        </p>
                      )}
                      {selectedOrder.preferredTime && (
                        <p className="text-xs text-espresso-soft">
                          Preferred: {selectedOrder.preferredTime}
                        </p>
                      )}
                    </div>
                  </div>

                  {selectedOrder.customerNotes && (
                    <div className="border border-gold/40 bg-ivory/40 p-3.5 text-xs">
                      <p className="uppercase tracking-[0.14em] text-gold-muted">
                        Customer Notes
                      </p>
                      <p className="mt-1 text-espresso">{selectedOrder.customerNotes}</p>
                    </div>
                  )}

                  {/* Line Items */}
                  <div>
                    <h3 className="font-display text-base uppercase tracking-[0.06em] text-espresso">
                      Order Items
                    </h3>
                    <div className="mt-3 divide-y divide-espresso/10 border border-espresso/12">
                      {selectedOrder.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-medium text-espresso">
                              {item.quantity} × {item.productName}
                            </p>
                            {item.variantLabel && (
                              <p className="text-espresso-soft">{item.variantLabel}</p>
                            )}
                          </div>
                          <div className="text-right tabular-nums">
                            <p className="text-espresso-soft">
                              {formatEtb(item.unitPriceEtb)} each
                            </p>
                            <p className="font-medium text-espresso">
                              {formatEtb(item.lineTotalEtb)}
                            </p>
                          </div>
                        </div>
                      ))}
                      <div className="space-y-1 bg-ivory/50 px-4 py-3 text-xs">
                        <div className="flex justify-between">
                          <span className="text-espresso-soft">Subtotal</span>
                          <span className="tabular-nums">
                            {formatEtb(selectedOrder.subtotalEtb)}
                          </span>
                        </div>
                        {selectedOrder.discountEtb > 0 && (
                          <div className="flex justify-between text-emerald-700">
                            <span>Promotion Discount</span>
                            <span className="tabular-nums">
                              −{formatEtb(selectedOrder.discountEtb)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <span className="text-espresso-soft">Delivery Fee</span>
                          <span className="tabular-nums">
                            {formatEtb(selectedOrder.deliveryFeeEtb)}
                          </span>
                        </div>
                        <div className="flex justify-between border-t border-espresso/12 pt-2 font-medium text-espresso">
                          <span>Authoritative Total</span>
                          <span className="tabular-nums">
                            {formatEtb(selectedOrder.totalEtb)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Role-Enforced Status Workflow */}
                  {getAllowedNextStatusesForActor(selectedOrder.status).length > 0 && (
                    <div className="border border-espresso/12 bg-ivory/40 p-4">
                      <h3 className="font-display text-base uppercase tracking-[0.06em] text-espresso">
                        Update Fulfillment Status
                      </h3>
                      <input
                        type="text"
                        value={statusNote}
                        onChange={(e) => setStatusNote(e.target.value)}
                        placeholder="Optional status transition note (e.g., ready at counter)..."
                        className="mt-3 min-h-[38px] w-full border border-espresso/20 bg-white px-3 text-xs text-espresso focus:border-espresso focus:outline-none"
                      />
                      <div className="mt-3 flex flex-wrap gap-2">
                        {getAllowedNextStatusesForActor(selectedOrder.status).map((nextSt) => (
                          <button
                            key={nextSt}
                            type="button"
                            disabled={updatingStatus}
                            onClick={() => {
                              if (nextSt === 'cancelled') {
                                setConfirmCancelStatus('cancelled');
                              } else {
                                void executeStatusUpdate(nextSt);
                              }
                            }}
                            className={`lusso-tap min-h-[40px] px-4 py-1.5 text-xs uppercase tracking-[0.14em] transition-colors disabled:opacity-50 ${
                              nextSt === 'cancelled'
                                ? 'border border-crimson/40 bg-white text-crimson hover:bg-crimson hover:text-white'
                                : 'bg-espresso text-ivory hover:bg-crimson'
                            }`}
                          >
                            Mark {nextSt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Linked Payment Records */}
                  <div>
                    <h3 className="font-display text-base uppercase tracking-[0.06em] text-espresso">
                      Payment Records
                    </h3>
                    {!selectedOrder.payments || selectedOrder.payments.length === 0 ? (
                      <p className="mt-2 text-xs text-espresso-soft">
                        No manual payment entries recorded yet for this order. Record or verify payments in the Payments module.
                      </p>
                    ) : (
                      <div className="mt-2 divide-y divide-espresso/10 border border-espresso/12 text-xs">
                        {selectedOrder.payments.map((pay) => (
                          <div key={pay.id} className="flex items-center justify-between p-3">
                            <div>
                              <p className="font-medium text-espresso">
                                {pay.paymentMethod} ·{' '}
                                <span className="font-mono">{pay.paymentReference}</span>
                              </p>
                              <p className="text-espresso-soft">
                                {formatAddisDateTime(pay.paymentDateIso)}
                                {pay.recordedByName ? ` · Recorded by ${pay.recordedByName}` : ''}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="font-medium tabular-nums text-espresso">
                                {formatEtb(pay.amountPaidEtb)}
                              </p>
                              <VerificationStatusLabel
                                status={pay.verification?.verificationStatus || 'pending'}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Status Audit Timeline */}
                  <div>
                    <h3 className="font-display text-base uppercase tracking-[0.06em] text-espresso">
                      Status History
                    </h3>
                    <ul className="mt-3 space-y-2.5 text-xs">
                      {selectedOrder.statusHistory.map((h, idx) => (
                        <li
                          key={h.id || idx}
                          className="flex items-start justify-between gap-3 border-b border-espresso/8 pb-2"
                        >
                          <div>
                            <p className="font-medium text-espresso">
                              {h.label}
                              {h.changedByName ? ` · ${h.changedByName}` : ''}
                            </p>
                            {h.note && <p className="mt-0.5 text-espresso-soft">{h.note}</p>}
                          </div>
                          <span className="shrink-0 tabular-nums text-espresso-soft">
                            {h.timestampIso ? formatAddisDateTime(h.timestampIso) : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmCancelStatus)}
        title="Cancel Order?"
        message={`Are you sure you want to cancel order ${selectedOrder?.orderReference || ''}? Cancelled orders cannot be restored.`}
        confirmLabel="Cancel Order"
        tone="danger"
        isBusy={updatingStatus}
        onCancel={() => setConfirmCancelStatus(null)}
        onConfirm={() => {
          if (confirmCancelStatus) {
            void executeStatusUpdate(confirmCancelStatus);
          }
        }}
      />
    </div>
  );
}
