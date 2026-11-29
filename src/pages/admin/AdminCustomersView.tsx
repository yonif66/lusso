import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit2, Eye, Link2, Search, X } from 'lucide-react';
import {
  EmptyState,
  ErrorBanner,
  LoadingTableSkeleton,
  OrderStatusLabel,
  PaginationBar,
  PaymentStatusLabel,
  StatCard,
} from '../../components/admin/AdminShared';
import { formatAddisDateTime, formatEtb } from '../../lib/formatters';
import { adminRepository } from '../../services/adminRepository';
import type { AdminOrderRecord, CustomerSummary } from '../../types/patisserie';

function SegmentTag({ segment }: { segment: CustomerSummary['customerSegment'] }) {
  const map: Record<CustomerSummary['customerSegment'], { label: string; cls: string }> = {
    returning: {
      label: 'Returning',
      cls: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    },
    new: {
      label: 'New',
      cls: 'border-sky-300 bg-sky-50 text-sky-900',
    },
    no_orders: {
      label: 'No Orders',
      cls: 'border-espresso/20 bg-ivory text-espresso-soft',
    },
  };
  const cfg = map[segment] || map.no_orders;
  return (
    <span
      className={`inline-block border px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

export function AdminCustomersView({
  initialSearch = '',
  onInspectOrder,
  onToast,
}: {
  initialSearch?: string;
  onInspectOrder: (orderId: string) => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}) {
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [search, setSearch] = useState(initialSearch);
  const [segmentFilter, setSegmentFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const PAGE_LIMIT = 25;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [historyTarget, setHistoryTarget] = useState<{
    customer: CustomerSummary;
    orders: AdminOrderRecord[];
  } | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [editTarget, setEditTarget] = useState<CustomerSummary | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [allowPhoneContact, setAllowPhoneContact] = useState(true);
  const [allowEmailContact, setAllowEmailContact] = useState(true);
  const [saving, setSaving] = useState(false);

  // Guest Association Modal
  const [associateGuest, setAssociateGuest] = useState<CustomerSummary | null>(null);
  const [targetRegisteredId, setTargetRegisteredId] = useState('');
  const [verificationNote, setVerificationNote] = useState('');
  const [associating, setAssociating] = useState(false);

  useEffect(() => {
    setSearch(initialSearch);
    setOffset(0);
  }, [initialSearch]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await adminRepository.listCustomers(search);
      setCustomers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customer records.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const hasOverlay = Boolean(historyTarget) || Boolean(editTarget) || Boolean(associateGuest);
    if (!hasOverlay) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (associateGuest && !associating) setAssociateGuest(null);
      else if (editTarget && !saving) setEditTarget(null);
      else if (historyTarget) setHistoryTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [historyTarget, editTarget, associateGuest, associating, saving]);

  const registeredCustomers = useMemo(
    () => customers.filter((c) => c.isRegistered),
    [customers]
  );

  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (segmentFilter && c.customerSegment !== segmentFilter) return false;
      if (accountFilter === 'registered' && !c.isRegistered) return false;
      if (accountFilter === 'guest' && c.isRegistered) return false;
      if (statusFilter && c.status !== statusFilter) return false;
      return true;
    });
  }, [customers, segmentFilter, accountFilter, statusFilter]);

  const paginatedCustomers = useMemo(
    () => filteredCustomers.slice(offset, offset + PAGE_LIMIT),
    [filteredCustomers, offset]
  );

  const kpis = useMemo(() => {
    return {
      total: customers.length,
      registered: customers.filter((c) => c.isRegistered).length,
      guest: customers.filter((c) => !c.isRegistered).length,
      newSegment: customers.filter((c) => c.customerSegment === 'new').length,
      returningSegment: customers.filter((c) => c.customerSegment === 'returning').length,
    };
  }, [customers]);

  const openHistory = async (customer: CustomerSummary) => {
    setLoadingHistory(true);
    try {
      const data = await adminRepository.getCustomerOrders(customer.id);
      setHistoryTarget(data);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load customer profile.');
    } finally {
      setLoadingHistory(false);
    }
  };

  const openEdit = (customer: CustomerSummary) => {
    setEditTarget(customer);
    setFullName(customer.fullName);
    setPhone(customer.phone);
    setEmail(customer.email || '');
    setNotes(customer.notes || '');
    setStatus(customer.status || 'active');
    setAllowPhoneContact(customer.contactPreferences?.allowPhoneContact ?? true);
    setAllowEmailContact(customer.contactPreferences?.allowEmailContact ?? true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSaving(true);
    try {
      await adminRepository.updateCustomer(editTarget.id, {
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        notes: notes.trim() || null,
        status,
        contactPreferences: {
          allowPhoneContact,
          allowEmailContact,
        },
      });
      onToast('success', `Updated customer "${fullName.trim()}".`);
      setEditTarget(null);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update customer.');
    } finally {
      setSaving(false);
    }
  };

  const openAssociateModal = (guest: CustomerSummary) => {
    setAssociateGuest(guest);
    const phoneMatch = registeredCustomers.find((r) => r.phone === guest.phone);
    setTargetRegisteredId(phoneMatch?.id || registeredCustomers[0]?.id || '');
    setVerificationNote('');
  };

  const handleAssociate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!associateGuest || !targetRegisteredId) return;
    setAssociating(true);
    try {
      const res = await adminRepository.associateGuestCustomer({
        guestCustomerId: associateGuest.id,
        targetCustomerId: targetRegisteredId,
        verificationNote: verificationNote.trim(),
      });
      onToast(
        'success',
        `Associated guest record to ${res.associatedCustomer.fullName} (${res.reassignedOrdersCount} order(s) reassigned).`
      );
      setAssociateGuest(null);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to associate guest record.');
    } finally {
      setAssociating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="Total Customers" value={kpis.total} />
        <StatCard label="Registered Accounts" value={kpis.registered} />
        <StatCard label="Guest Checkouts" value={kpis.guest} />
        <StatCard label="New Customers" value={kpis.newSegment} />
        <StatCard label="Returning" value={kpis.returningSegment} tone="emerald" />
      </div>

      {/* Filter Bar */}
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
              onChange={(e) => {
                setSearch(e.target.value);
                setOffset(0);
              }}
              placeholder="Search ID, name, phone, or email..."
              className="min-h-[38px] w-64 border border-espresso/20 bg-ivory/40 pr-3 pl-9 text-xs text-espresso focus:border-espresso focus:bg-white focus:outline-none"
            />
          </div>
          <select
            value={segmentFilter}
            onChange={(e) => {
              setSegmentFilter(e.target.value);
              setOffset(0);
            }}
            aria-label="Filter by customer segment"
            className="min-h-[38px] border border-espresso/20 px-3 text-xs"
          >
            <option value="">All Segments</option>
            <option value="returning">Returning</option>
            <option value="new">New</option>
            <option value="no_orders">No Orders</option>
          </select>
          <select
            value={accountFilter}
            onChange={(e) => {
              setAccountFilter(e.target.value);
              setOffset(0);
            }}
            aria-label="Filter by account type"
            className="min-h-[38px] border border-espresso/20 px-3 text-xs"
          >
            <option value="">All Account Types</option>
            <option value="registered">Registered</option>
            <option value="guest">Guest</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setOffset(0);
            }}
            aria-label="Filter by status"
            className="min-h-[38px] border border-espresso/20 px-3 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
        <span className="text-xs tabular-nums text-espresso-soft">
          {filteredCustomers.length} customer record(s)
        </span>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <LoadingTableSkeleton rows={5} columns={7} />
      ) : filteredCustomers.length === 0 ? (
        search.trim() || segmentFilter || accountFilter || statusFilter ? (
          <EmptyState
            title="No Matching Customers"
            description="No customer records match your active search or segment filters."
            actionLabel="Clear Filters"
            onAction={() => {
              setSearch('');
              setSegmentFilter('');
              setAccountFilter('');
              setStatusFilter('');
              setOffset(0);
            }}
          />
        ) : (
          <EmptyState
            title="No Customer Records"
            description="Both guest checkouts and registered accounts will appear here automatically once orders or customer profiles are created."
          />
        )
      ) : (
        <div className="border border-espresso/12 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Type &amp; Segment</th>
                  <th className="px-4 py-3 text-right">Total Orders</th>
                  <th className="px-4 py-3 text-right">Total Spending</th>
                  <th className="px-4 py-3">Registered (EAT)</th>
                  <th className="px-4 py-3">Last Order</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-espresso/8">
                {paginatedCustomers.map((c) => (
                  <tr key={c.id} className="transition-colors hover:bg-ivory/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-espresso">{c.fullName}</p>
                        {c.isDemo && (
                          <span className="border border-gold/40 bg-ivory px-1.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-espresso-soft">
                            Demo
                          </span>
                        )}
                        {c.status === 'inactive' && (
                          <span className="border border-crimson/30 bg-crimson/5 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-crimson">
                            Inactive
                          </span>
                        )}
                      </div>
                      <p className="tabular-nums text-espresso-soft">
                        {c.phone} {c.email ? `· ${c.email}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-block border px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] ${
                            c.isRegistered
                              ? 'border-espresso/30 bg-ivory text-espresso'
                              : 'border-espresso/15 text-espresso-soft'
                          }`}
                        >
                          {c.isRegistered ? 'Registered' : 'Guest'}
                        </span>
                        <SegmentTag segment={c.customerSegment} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-espresso">
                      {c.totalOrders}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums text-espresso">
                      {formatEtb(c.totalSpendingEtb)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-espresso-soft">
                      {formatAddisDateTime(c.createdAtIso)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-espresso-soft">
                      {c.lastOrderDateIso ? formatAddisDateTime(c.lastOrderDateIso) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openHistory(c)}
                          className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-espresso/20 px-2.5 text-[11px] text-espresso hover:border-espresso"
                        >
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          <span>Profile</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-espresso/20 px-2.5 text-[11px] text-espresso hover:border-espresso"
                        >
                          <Edit2 className="h-3 w-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        {!c.isRegistered && registeredCustomers.length > 0 && (
                          <button
                            type="button"
                            onClick={() => openAssociateModal(c)}
                            title="Associate verified guest record to registered customer"
                            className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-gold/60 bg-ivory/60 px-2.5 text-[11px] text-espresso hover:border-espresso"
                          >
                            <Link2 className="h-3 w-3" aria-hidden="true" />
                            <span>Associate</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar
            total={filteredCustomers.length}
            limit={PAGE_LIMIT}
            offset={offset}
            onPageChange={setOffset}
          />
        </div>
      )}

      {/* Customer Profile & Itemized Order History Drawer */}
      {(historyTarget || loadingHistory) && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-espresso/45"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !loadingHistory) setHistoryTarget(null);
          }}
        >
          <div className="lusso-drawer-enter flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 px-6 py-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.16em] text-gold-muted">
                  Customer Profile &amp; Order History
                </p>
                <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                  {historyTarget?.customer.fullName || 'Loading...'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="p-2 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto p-6 text-xs">
              {loadingHistory || !historyTarget ? (
                <LoadingTableSkeleton rows={4} columns={4} />
              ) : (
                <>
                  {/* Customer Profile Card */}
                  <div className="space-y-3 border border-espresso/12 bg-ivory/40 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <SegmentTag segment={historyTarget.customer.customerSegment} />
                        <span className="border border-espresso/20 bg-white px-2 py-0.5 text-[10px] uppercase tracking-[0.1em]">
                          {historyTarget.customer.isRegistered ? 'Registered' : 'Guest'}
                        </span>
                        <span className="border border-espresso/20 bg-white px-2 py-0.5 text-[10px] uppercase tracking-[0.1em]">
                          {historyTarget.customer.status}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-espresso-soft">
                        {historyTarget.customer.id}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <p className="uppercase tracking-[0.12em] text-espresso-soft">Phone</p>
                        <p className="mt-0.5 tabular-nums text-espresso">
                          {historyTarget.customer.phone}
                        </p>
                      </div>
                      <div>
                        <p className="uppercase tracking-[0.12em] text-espresso-soft">Email</p>
                        <p className="mt-0.5 text-espresso">
                          {historyTarget.customer.email || '—'}
                        </p>
                      </div>
                      <div>
                        <p className="uppercase tracking-[0.12em] text-espresso-soft">
                          Contact Preferences
                        </p>
                        <p className="mt-0.5 text-espresso">
                          Phone:{' '}
                          {historyTarget.customer.contactPreferences?.allowPhoneContact
                            ? 'Allowed'
                            : 'No'}{' '}
                          · Email:{' '}
                          {historyTarget.customer.contactPreferences?.allowEmailContact
                            ? 'Allowed'
                            : 'No'}
                        </p>
                      </div>
                      <div>
                        <p className="uppercase tracking-[0.12em] text-espresso-soft">
                          Lifetime Spend
                        </p>
                        <p className="mt-0.5 font-medium tabular-nums text-espresso">
                          {formatEtb(historyTarget.customer.totalSpendingEtb)} (
                          {historyTarget.customer.totalOrders} orders)
                        </p>
                      </div>
                    </div>

                    {historyTarget.customer.notes && (
                      <div className="border-t border-espresso/10 pt-2">
                        <p className="uppercase tracking-[0.12em] text-espresso-soft">Notes</p>
                        <p className="mt-0.5 text-espresso">{historyTarget.customer.notes}</p>
                      </div>
                    )}

                    {historyTarget.customer.addresses?.length > 0 && (
                      <div className="border-t border-espresso/10 pt-2">
                        <p className="uppercase tracking-[0.12em] text-espresso-soft">
                          Saved / Observed Delivery Addresses
                        </p>
                        <ul className="mt-1 space-y-1">
                          {historyTarget.customer.addresses.map((addr) => (
                            <li key={addr.id} className="text-espresso">
                              <strong>{addr.label}:</strong> {addr.addressLine} ({addr.city})
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Order History */}
                  <div>
                    <h3 className="uppercase tracking-[0.14em] text-espresso">
                      Itemized Order History ({historyTarget.orders.length})
                    </h3>
                    {historyTarget.orders.length === 0 ? (
                      <p className="mt-3 border border-espresso/12 p-4 text-center text-espresso-soft">
                        No orders recorded for this customer yet.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {historyTarget.orders.map((ord) => (
                          <div key={ord.id} className="border border-espresso/12 p-4">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-medium text-espresso">
                                {ord.orderReference}
                              </span>
                              <span className="font-medium tabular-nums text-espresso">
                                {formatEtb(ord.totalEtb)}
                              </span>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <OrderStatusLabel status={ord.status} />
                              <PaymentStatusLabel status={ord.paymentStatus} />
                              <span className="ml-auto tabular-nums text-espresso-soft">
                                {formatAddisDateTime(ord.createdAtIso)}
                              </span>
                            </div>
                            {ord.items && ord.items.length > 0 && (
                              <ul className="mt-2.5 space-y-1 border-t border-espresso/8 pt-2 text-[11px] text-espresso-soft">
                                {ord.items.map((item) => (
                                  <li key={item.id} className="flex justify-between">
                                    <span>
                                      {item.quantity} × {item.productName}
                                      {item.variantLabel ? ` (${item.variantLabel})` : ''}
                                    </span>
                                    <span className="tabular-nums">
                                      {formatEtb(item.lineTotalEtb)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setHistoryTarget(null);
                                onInspectOrder(ord.id);
                              }}
                              className="mt-3 text-[11px] uppercase tracking-[0.14em] text-crimson hover:underline"
                            >
                              Open Order Detail
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Customer Modal */}
      {editTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setEditTarget(null);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-md bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                Edit Customer Details
              </h2>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-5 space-y-4 text-xs">
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Phone *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
                />
              </div>
              <div className="space-y-2 border border-espresso/10 bg-ivory/40 p-3">
                <p className="uppercase tracking-[0.12em] text-espresso-soft">
                  Contact Preferences
                </p>
                <label className="flex cursor-pointer items-center gap-2 text-espresso">
                  <input
                    type="checkbox"
                    checked={allowPhoneContact}
                    onChange={(e) => setAllowPhoneContact(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span>Allow Phone / Order Confirmation Calls</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-espresso">
                  <input
                    type="checkbox"
                    checked={allowEmailContact}
                    onChange={(e) => setAllowEmailContact(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span>Allow Email Updates</span>
                </label>
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Internal Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-xs"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Associate Verified Guest Record Modal */}
      {associateGuest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !associating) setAssociateGuest(null);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-md bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                Associate Guest Record
              </h2>
              <button
                type="button"
                onClick={() => setAssociateGuest(null)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleAssociate} className="mt-5 space-y-4 text-xs">
              <div className="border border-gold/40 bg-ivory/60 p-3 text-espresso-soft">
                Guest record{' '}
                <strong className="text-espresso">
                  {associateGuest.fullName} ({associateGuest.phone})
                </strong>{' '}
                will be linked to the selected registered account, reassigning its orders under an
                audited trail. Only merge verified identities.
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Target Registered Customer *
                </label>
                <select
                  required
                  value={targetRegisteredId}
                  onChange={(e) => setTargetRegisteredId(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                >
                  {registeredCustomers.map((rc) => (
                    <option key={rc.id} value={rc.id}>
                      {rc.fullName} ({rc.phone}
                      {rc.email ? ` · ${rc.email}` : ''})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Verification Note *
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={2}
                  value={verificationNote}
                  onChange={(e) => setVerificationNote(e.target.value)}
                  placeholder="e.g., Confirmed matching phone number & delivery address with customer at counter."
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-xs"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setAssociateGuest(null)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={associating}
                  className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white"
                >
                  {associating ? 'Associating...' : 'Confirm Association'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
