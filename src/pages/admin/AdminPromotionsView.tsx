import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit2, Plus, Trash2, X } from 'lucide-react';
import {
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingTableSkeleton,
  StatCard,
} from '../../components/admin/AdminShared';
import { formatAddisDateTime, formatEtb } from '../../lib/formatters';
import { adminRepository } from '../../services/adminRepository';
import type {
  Category,
  Product,
  PromotionComputedStatus,
  PromotionRecord,
  PromotionType,
} from '../../types/patisserie';

function toLocalDateTimeInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function ComputedPromoStatusTag({ status }: { status: PromotionComputedStatus }) {
  const styles: Record<PromotionComputedStatus, string> = {
    active: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    scheduled: 'border-sky-300 bg-sky-50 text-sky-900',
    expired: 'border-crimson/30 bg-crimson/5 text-crimson',
    inactive: 'border-espresso/20 bg-ivory text-espresso-soft',
  };
  return (
    <span
      className={`inline-block border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function AdminPromotionsView({
  onToast,
}: {
  onToast: (type: 'success' | 'error', message: string) => void;
}) {
  const [promos, setPromos] = useState<PromotionRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PromotionRecord | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [promotionType, setPromotionType] = useState<PromotionType>('promo_code');
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed_etb'>('percentage');
  const [discountValue, setDiscountValue] = useState('');
  const [minOrderEtb, setMinOrderEtb] = useState('0');
  const [maxDiscountEtb, setMaxDiscountEtb] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [maxUsesPerCustomer, setMaxUsesPerCustomer] = useState('');
  const [applicableProductIds, setApplicableProductIds] = useState<string[]>([]);
  const [applicableCategoryIds, setApplicableCategoryIds] = useState<string[]>([]);
  const [startsAtInput, setStartsAtInput] = useState('');
  const [endsAtInput, setEndsAtInput] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<PromotionRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, prodRes, catRes] = await Promise.all([
        adminRepository.listPromotions(),
        fetch('/api/products').then((r) => r.json()).catch(() => ({ data: [] })),
        fetch('/api/categories').then((r) => r.json()).catch(() => ({ data: [] })),
      ]);
      setPromos(list);
      setProducts(Array.isArray(prodRes?.data) ? prodRes.data : []);
      setCategories(Array.isArray(catRes?.data) ? catRes.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load promotions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, saving]);

  const kpis = useMemo(() => {
    return {
      total: promos.length,
      active: promos.filter((p) => p.computedStatus === 'active').length,
      scheduled: promos.filter((p) => p.computedStatus === 'scheduled').length,
      totalDiscountGrantedEtb: promos.reduce(
        (acc, p) => acc + (p.totalDiscountGrantedEtb || 0),
        0
      ),
    };
  }, [promos]);

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setName('');
    setDescription('');
    setPromotionType('promo_code');
    setDiscountType('percentage');
    setDiscountValue('10');
    setMinOrderEtb('0');
    setMaxDiscountEtb('');
    setMaxUses('');
    setMaxUsesPerCustomer('');
    setApplicableProductIds([]);
    setApplicableCategoryIds([]);
    setStartsAtInput('');
    setEndsAtInput('');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (p: PromotionRecord) => {
    setEditing(p);
    setCode(p.code);
    setName(p.name);
    setDescription(p.description || '');
    setPromotionType(p.promotionType || 'promo_code');
    setDiscountType(p.discountType);
    setDiscountValue(String(p.discountValue));
    setMinOrderEtb(String(p.minOrderEtb));
    setMaxDiscountEtb(p.maxDiscountEtb !== null ? String(p.maxDiscountEtb) : '');
    setMaxUses(p.maxUses !== null ? String(p.maxUses) : '');
    setMaxUsesPerCustomer(
      p.maxUsesPerCustomer !== null ? String(p.maxUsesPerCustomer) : ''
    );
    setApplicableProductIds(p.applicableProductIds || []);
    setApplicableCategoryIds(p.applicableCategoryIds || []);
    setStartsAtInput(toLocalDateTimeInput(p.startsAtIso));
    setEndsAtInput(toLocalDateTimeInput(p.endsAtIso));
    setIsActive(p.isActive);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        description: description.trim() || null,
        promotionType,
        discountType,
        discountValue: Number(discountValue),
        minOrderEtb: Number(minOrderEtb) || 0,
        maxDiscountEtb: maxDiscountEtb.trim() ? Number(maxDiscountEtb) : null,
        maxUses: maxUses.trim() ? Number(maxUses) : null,
        maxUsesPerCustomer: maxUsesPerCustomer.trim()
          ? Number(maxUsesPerCustomer)
          : null,
        applicableProductIds,
        applicableCategoryIds,
        startsAtIso: startsAtInput ? new Date(startsAtInput).toISOString() : null,
        endsAtIso: endsAtInput ? new Date(endsAtInput).toISOString() : null,
        isActive,
      };
      if (editing) {
        await adminRepository.updatePromotion(editing.id, payload);
        onToast('success', `Updated promotion "${payload.code}".`);
      } else {
        await adminRepository.createPromotion(payload);
        onToast('success', `Created promotion "${payload.code}".`);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save promotion.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await adminRepository.deletePromotion(deleteTarget.id);
      onToast('success', `Deleted promotion "${deleteTarget.code}".`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to delete promotion.');
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total Campaigns" value={kpis.total} />
        <StatCard label="Active Now" value={kpis.active} tone="emerald" />
        <StatCard label="Scheduled" value={kpis.scheduled} tone="gold" />
        <StatCard
          label="Total Discounts Granted"
          value={formatEtb(kpis.totalDiscountGrantedEtb)}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border border-espresso/12 bg-white p-4">
        <p className="text-xs text-espresso-soft">
          Promotions support product/category scoping, discount caps, per-customer usage limits,
          and server-side checkout validation via <span className="font-mono">POST /api/promotions/validate</span>.
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="lusso-tap inline-flex min-h-[40px] shrink-0 items-center gap-2 bg-crimson px-5 py-2 text-xs uppercase tracking-[0.14em] text-white hover:bg-crimson-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Promotion</span>
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <LoadingTableSkeleton rows={4} columns={6} />
      ) : promos.length === 0 ? (
        <EmptyState
          title="No Promotions Active"
          description="Create percentage, fixed ETB, or product/category-scoped campaigns for seasonal promotions."
          actionLabel="Create Promotion"
          onAction={openCreate}
        />
      ) : (
        <div className="border border-espresso/12 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Campaign &amp; Scope</th>
                  <th className="px-4 py-3">Discount &amp; Cap</th>
                  <th className="px-4 py-3 text-right">Uses / Granted</th>
                  <th className="px-4 py-3">Schedule &amp; State</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-espresso/8">
                {promos.map((p) => {
                  const scopeNote =
                    p.applicableProductIds.length > 0
                      ? `${p.applicableProductIds.length} product(s)`
                      : p.applicableCategoryIds.length > 0
                        ? `${p.applicableCategoryIds.length} category(s)`
                        : 'All menu items';
                  return (
                    <tr key={p.id} className="transition-colors hover:bg-ivory/40">
                      <td className="px-4 py-3 font-mono font-medium text-espresso">{p.code}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-espresso">{p.name}</p>
                        <p className="text-[11px] text-espresso-soft">
                          {p.promotionType.replace('_', ' ')} · {scopeNote}
                          {p.minOrderEtb > 0 ? ` · Min ${formatEtb(p.minOrderEtb)}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-espresso">
                        <p>
                          {p.discountType === 'percentage'
                            ? `${p.discountValue}%`
                            : formatEtb(p.discountValue)}
                        </p>
                        {p.maxDiscountEtb !== null && (
                          <p className="text-[11px] text-espresso-soft">
                            Cap {formatEtb(p.maxDiscountEtb)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-espresso-soft">
                        <p className="text-espresso">
                          {p.usesCount}
                          {p.maxUses ? ` / ${p.maxUses}` : ''}
                        </p>
                        <p className="text-[11px]">{formatEtb(p.totalDiscountGrantedEtb)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <ComputedPromoStatusTag status={p.computedStatus} />
                          <button
                            type="button"
                            onClick={() => {
                              const prev = promos;
                              const nextActive = !p.isActive;
                              setPromos((list) =>
                                list.map((item) =>
                                  item.id === p.id ? { ...item, isActive: nextActive } : item
                                )
                              );
                              void adminRepository
                                .updatePromotion(p.id, { isActive: nextActive })
                                .then(() => {
                                  onToast('success', `Updated ${p.code}.`);
                                  return load();
                                })
                                .catch((err) => {
                                  setPromos(prev);
                                  onToast(
                                    'error',
                                    err instanceof Error ? err.message : 'Unable to update promotion.'
                                  );
                                });
                            }}
                            className="lusso-tap min-h-[32px] border border-espresso/20 px-2.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-espresso hover:border-espresso"
                          >
                            {p.isActive ? 'Pause' : 'Enable'}
                          </button>
                        </div>
                        {(p.startsAtIso || p.endsAtIso) && (
                          <p className="mt-1 text-[10px] tabular-nums text-espresso-soft">
                            {p.startsAtIso ? formatAddisDateTime(p.startsAtIso) : 'Now'} →{' '}
                            {p.endsAtIso ? formatAddisDateTime(p.endsAtIso) : 'Open'}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            aria-label={`Edit ${p.code}`}
                            className="lusso-tap inline-flex min-h-[36px] items-center border border-espresso/20 px-2.5 text-espresso hover:border-espresso"
                          >
                            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            aria-label={`Delete ${p.code}`}
                            className="lusso-tap inline-flex min-h-[36px] items-center border border-crimson/30 px-2.5 text-crimson hover:bg-crimson hover:text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setModalOpen(false);
          }}
        >
          <div className="lusso-modal-enter max-h-[92vh] w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                {editing ? `Edit ${editing.code}` : 'New Promotion'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="LUSSO10"
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 font-mono text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Campaign Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Campaign Type
                  </label>
                  <select
                    value={promotionType}
                    onChange={(e) => setPromotionType(e.target.value as PromotionType)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-2.5 text-xs"
                  >
                    <option value="promo_code">Promo Code</option>
                    <option value="percentage">Percentage</option>
                    <option value="fixed_etb">Fixed ETB</option>
                    <option value="product_specific">Product Specific</option>
                    <option value="category_specific">Category Specific</option>
                  </select>
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Discount Basis
                  </label>
                  <select
                    value={discountType}
                    onChange={(e) =>
                      setDiscountType(e.target.value as 'percentage' | 'fixed_etb')
                    }
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-2.5 text-xs"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed_etb">Fixed (ETB)</option>
                  </select>
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">Value *</label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Max Cap (ETB)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={maxDiscountEtb}
                    onChange={(e) => setMaxDiscountEtb(e.target.value)}
                    placeholder="Optional"
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Min Order (ETB)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={minOrderEtb}
                    onChange={(e) => setMinOrderEtb(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Total Max Uses
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={maxUses}
                    onChange={(e) => setMaxUses(e.target.value)}
                    placeholder="Unlimited"
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Max Per Customer
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={maxUsesPerCustomer}
                    onChange={(e) => setMaxUsesPerCustomer(e.target.value)}
                    placeholder="Unlimited"
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Starts At
                  </label>
                  <input
                    type="datetime-local"
                    value={startsAtInput}
                    onChange={(e) => setStartsAtInput(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Ends At
                  </label>
                  <input
                    type="datetime-local"
                    value={endsAtInput}
                    onChange={(e) => setEndsAtInput(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  />
                </div>
              </div>

              {/* Scope Multi-Selects */}
              <div className="grid grid-cols-1 gap-4 border border-espresso/12 bg-ivory/30 p-3 sm:grid-cols-2">
                <div>
                  <p className="uppercase tracking-[0.12em] text-espresso">
                    Applicable Categories ({applicableCategoryIds.length || 'All'})
                  </p>
                  <div className="mt-2 max-h-32 space-y-1 overflow-y-auto">
                    {categories.map((cat) => {
                      const checked = applicableCategoryIds.includes(cat.id);
                      return (
                        <label key={cat.id} className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setApplicableCategoryIds((prev) =>
                                e.target.checked
                                  ? [...prev, cat.id]
                                  : prev.filter((id) => id !== cat.id)
                              )
                            }
                            className="h-3.5 w-3.5 accent-espresso"
                          />
                          <span>{cat.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <p className="uppercase tracking-[0.12em] text-espresso">
                    Applicable Products ({applicableProductIds.length || 'All'})
                  </p>
                  <div className="mt-2 max-h-32 space-y-1 overflow-y-auto">
                    {products.map((prod) => {
                      const checked = applicableProductIds.includes(prod.id);
                      return (
                        <label key={prod.id} className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setApplicableProductIds((prev) =>
                                e.target.checked
                                  ? [...prev, prod.id]
                                  : prev.filter((id) => id !== prod.id)
                              )
                            }
                            className="h-3.5 w-3.5 accent-espresso"
                          />
                          <span className="truncate">{prod.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-sm text-espresso">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 accent-espresso"
                />
                <span>Active Immediately</span>
              </label>

              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white"
                >
                  {saving ? 'Saving...' : 'Save Promotion'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete Promotion "${deleteTarget?.code || ''}"?`}
        message="Customers will no longer be able to apply this code at checkout."
        confirmLabel="Delete Promotion"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
