import React, { useCallback, useEffect, useState } from 'react';
import { Archive, Edit2, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import {
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingTableSkeleton,
} from '../../components/admin/AdminShared';
import { SafeImage } from '../../components/ui/SafeImage';
import { formatEtb, formatProductPrice } from '../../lib/formatters';
import { adminRepository } from '../../services/adminRepository';
import type { Category, Product } from '../../types/patisserie';

interface VariantDraft {
  id?: string;
  label: string;
  servingNote: string;
  priceEtb: string;
  isAvailable: boolean;
}

export function AdminProductsView({
  initialSearch = '',
  onToast,
}: {
  initialSearch?: string;
  onToast: (type: 'success' | 'error', message: string) => void;
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [salesByProduct, setSalesByProduct] = useState<
    Record<string, { unitsSold: number; orderRevenueEtb: number }>
  >({});
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState(initialSearch);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form fields
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [priceEtb, setPriceEtb] = useState('');
  const [isPriceConfirmed, setIsPriceConfirmed] = useState(true);
  const [isAvailable, setIsAvailable] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [ingredients, setIngredients] = useState('');
  const [allergensInput, setAllergensInput] = useState('');
  const [servingSuggestion, setServingSuggestion] = useState('');
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);

  const [confirmTarget, setConfirmTarget] = useState<{
    product: Product;
    mode: 'archive' | 'delete';
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setSearch(initialSearch);
  }, [initialSearch]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prods, cats, reports] = await Promise.all([
        adminRepository.listProducts({
          category: categoryFilter || undefined,
          search: search || undefined,
          includeArchived,
        }),
        adminRepository.listCategories(),
        adminRepository.getReports({ dataScope: 'all' }).catch(() => null),
      ]);
      setProducts(prods);
      setCategories(cats);
      const salesLookup: Record<string, { unitsSold: number; orderRevenueEtb: number }> = {};
      if (reports?.productsReport?.products) {
        for (const item of reports.productsReport.products) {
          const metric = {
            unitsSold: item.unitsSold,
            orderRevenueEtb: item.orderRevenueEtb,
          };
          if (item.productId) {
            salesLookup[item.productId] = metric;
          }
          salesLookup[`name:${item.productName.toLowerCase()}`] = metric;
        }
      }
      setSalesByProduct(salesLookup);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load products.');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, search, includeArchived]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, saving]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setName('');
    setCategoryId(categories[0]?.id || '');
    setShortDescription('');
    setDescription('');
    setPriceEtb('');
    setIsPriceConfirmed(true);
    setIsAvailable(true);
    setIsFeatured(false);
    setIngredients('');
    setAllergensInput('');
    setServingSuggestion('');
    setVariants([]);
    setPendingImageFile(null);
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setName(product.name);
    setCategoryId(product.categoryId);
    setShortDescription(product.shortDescription || '');
    setDescription(product.description);
    setPriceEtb(String(product.priceEtb));
    setIsPriceConfirmed(product.isPriceConfirmed !== false);
    setIsAvailable(product.isAvailable);
    setIsFeatured(product.isFeatured);
    setIngredients(product.ingredients || '');
    setAllergensInput((product.allergens || []).join(', '));
    setServingSuggestion(product.servingSuggestion || '');
    setVariants(
      (product.variants || []).map((v) => ({
        id: v.id,
        label: v.label,
        servingNote: v.servingNote || '',
        priceEtb: String(v.priceEtb),
        isAvailable: v.isAvailable,
      }))
    );
    setPendingImageFile(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const parsedVariants = variants
        .filter((v) => v.label.trim())
        .map((v, idx) => ({
          ...(v.id ? { id: v.id } : {}),
          label: v.label.trim(),
          servingNote: v.servingNote.trim() || null,
          priceEtb: Number(v.priceEtb) || 0,
          isAvailable: v.isAvailable,
          displayOrder: idx,
        }));

      const allergens = allergensInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload = {
        categoryId,
        name: name.trim(),
        shortDescription: shortDescription.trim(),
        description: description.trim(),
        priceEtb: Number(priceEtb) || 0,
        isPriceConfirmed,
        isAvailable,
        isFeatured,
        ingredients: ingredients.trim() || null,
        allergens,
        servingSuggestion: servingSuggestion.trim() || null,
        variants: parsedVariants,
      };

      let savedProduct: Product;
      if (editingProduct) {
        savedProduct = await adminRepository.updateProduct(editingProduct.id, payload);
      } else {
        savedProduct = await adminRepository.createProduct(payload);
      }

      if (pendingImageFile) {
        await adminRepository.uploadProductImage(savedProduct.id, pendingImageFile, savedProduct.name);
      }

      onToast(
        'success',
        editingProduct
          ? `Updated "${savedProduct.name}".`
          : `Created product "${savedProduct.name}".`
      );
      setModalOpen(false);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const toggleProductFlag = async (
    product: Product,
    field: 'isAvailable' | 'isFeatured'
  ) => {
    const nextVal = !product[field];
    const previousProducts = products;
    setProducts((prev) =>
      prev.map((item) => (item.id === product.id ? { ...item, [field]: nextVal } : item))
    );
    try {
      await adminRepository.updateProduct(product.id, {
        [field]: nextVal,
      });
      onToast('success', `Updated ${product.name}.`);
    } catch (err) {
      setProducts(previousProducts);
      onToast('error', err instanceof Error ? err.message : 'Unable to update flag.');
    }
  };

  const handleConfirmArchiveOrDelete = async () => {
    if (!confirmTarget) return;
    setDeleting(true);
    try {
      const res = await adminRepository.archiveOrDeleteProduct(
        confirmTarget.product.id,
        confirmTarget.mode
      );
      if (res.deleted) {
        onToast('success', `Deleted "${confirmTarget.product.name}".`);
      } else {
        onToast(
          'success',
          `Archived "${confirmTarget.product.name}" (preserved for historical order snapshots).`
        );
      }
      setConfirmTarget(null);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-espresso/12 bg-white p-4">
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
              placeholder="Search products..."
              className="min-h-[38px] w-56 border border-espresso/20 bg-ivory/40 pr-3 pl-9 text-xs text-espresso focus:border-espresso focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="min-h-[38px] border border-espresso/20 bg-ivory/40 px-3 text-xs text-espresso focus:border-espresso focus:outline-none"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-espresso-soft">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="h-4 w-4 accent-espresso"
            />
            <span>Show Archived</span>
          </label>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="lusso-tap inline-flex min-h-[40px] items-center gap-2 bg-crimson px-5 py-2 text-xs uppercase tracking-[0.14em] text-white transition-colors hover:bg-crimson-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add Product</span>
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

      {loading ? (
        <LoadingTableSkeleton rows={6} columns={9} />
      ) : products.length === 0 ? (
        search.trim() || categoryFilter || includeArchived ? (
          <EmptyState
            title="No Matching Products"
            description="No menu items match the active search or category filters."
            actionLabel="Clear Filters"
            onAction={() => {
              setSearch('');
              setCategoryFilter('');
              setIncludeArchived(false);
            }}
          />
        ) : (
          <EmptyState
            title="No Products Found"
            description="Create a new patisserie item to populate the Lusso storefront menu."
            actionLabel="Add Product"
            onAction={openCreateModal}
          />
        )
      ) : (
        <div className="border border-espresso/12 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Base Price</th>
                  <th className="px-4 py-3">Variants</th>
                  <th className="px-4 py-3 text-right">Units Sold</th>
                  <th className="px-4 py-3 text-right">Order Revenue</th>
                  <th className="px-4 py-3">Available</th>
                  <th className="px-4 py-3">Featured</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-espresso/8">
                {products.map((prod) => {
                  const sales =
                    salesByProduct[prod.id] ||
                    salesByProduct[`name:${prod.name.toLowerCase()}`] || {
                      unitsSold: 0,
                      orderRevenueEtb: 0,
                    };
                  return (
                  <tr
                    key={prod.id}
                    className={`transition-colors hover:bg-ivory/40 ${
                      prod.isArchived ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-11 w-9 shrink-0 overflow-hidden border border-espresso/10 bg-ivory-deep">
                          {prod.imageUrl && (
                            <SafeImage
                              src={prod.imageUrl}
                              alt={prod.name}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-espresso">
                            {prod.name}
                            {prod.isArchived && (
                              <span className="ml-2 text-[10px] uppercase text-crimson">
                                (Archived)
                              </span>
                            )}
                          </p>
                          <p className="max-w-xs truncate text-espresso-soft">
                            {prod.shortDescription || prod.slug}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-espresso-soft">{prod.categoryName}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums text-espresso">
                      {formatProductPrice(prod.priceEtb, prod.isPriceConfirmed !== false)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-espresso-soft">
                      {prod.variants.length}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-espresso">
                      {sales.unitsSold}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums text-espresso">
                      {formatEtb(sales.orderRevenueEtb)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void toggleProductFlag(prod, 'isAvailable')}
                        aria-pressed={prod.isAvailable}
                        className={`lusso-tap min-h-[34px] border px-2.5 py-1 text-[11px] uppercase tracking-[0.1em] ${
                          prod.isAvailable
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : 'border-crimson/35 bg-crimson/5 text-crimson'
                        }`}
                      >
                        {prod.isAvailable ? 'Available' : 'Sold Out'}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void toggleProductFlag(prod, 'isFeatured')}
                        aria-pressed={prod.isFeatured}
                        className={`lusso-tap min-h-[34px] border px-2.5 py-1 text-[11px] uppercase tracking-[0.1em] ${
                          prod.isFeatured
                            ? 'border-gold bg-gold/15 text-espresso'
                            : 'border-espresso/20 text-espresso-soft'
                        }`}
                      >
                        {prod.isFeatured ? 'Featured' : 'Standard'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(prod)}
                          aria-label={`Edit ${prod.name}`}
                          className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-espresso/20 px-2.5 text-[11px] text-espresso hover:border-espresso"
                        >
                          <Edit2 className="h-3 w-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        {!prod.isArchived && (
                          <button
                            type="button"
                            onClick={() => setConfirmTarget({ product: prod, mode: 'archive' })}
                            title="Archive product"
                            aria-label={`Archive ${prod.name}`}
                            className="lusso-tap inline-flex min-h-[36px] items-center border border-espresso/20 px-2.5 text-espresso-soft hover:border-espresso hover:text-espresso"
                          >
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmTarget({ product: prod, mode: 'delete' })}
                          title="Delete product"
                          aria-label={`Delete ${prod.name}`}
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

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setModalOpen(false);
          }}
        >
          <div className="lusso-modal-enter flex max-h-[92vh] w-full max-w-2xl flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 px-6 py-4">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                {editingProduct ? `Edit: ${editingProduct.name}` : 'Create Product'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 space-y-5 overflow-y-auto p-6 text-xs">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm text-espresso focus:border-espresso focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Category *
                  </label>
                  <select
                    required
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm text-espresso focus:border-espresso focus:outline-none"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Base Price (ETB) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    required
                    value={priceEtb}
                    onChange={(e) => setPriceEtb(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums text-espresso focus:border-espresso focus:outline-none"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 pt-6 text-sm text-espresso">
                  <input
                    type="checkbox"
                    checked={isPriceConfirmed}
                    onChange={(e) => setIsPriceConfirmed(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span>Confirmed ETB Price</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 pt-6 text-sm text-espresso">
                  <input
                    type="checkbox"
                    checked={isAvailable}
                    onChange={(e) => setIsAvailable(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span>Available for Sale</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 pt-6 text-sm text-espresso">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => setIsFeatured(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span>Featured Product</span>
                </label>
              </div>

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Short Description
                </label>
                <input
                  type="text"
                  value={shortDescription}
                  onChange={(e) => setShortDescription(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm text-espresso focus:border-espresso focus:outline-none"
                />
              </div>

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Full Description *
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-sm text-espresso focus:border-espresso focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Ingredients (Only Verified Kitchen Data)
                  </label>
                  <input
                    type="text"
                    value={ingredients}
                    onChange={(e) => setIngredients(e.target.value)}
                    placeholder="Leave blank if pending kitchen verification"
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs text-espresso focus:border-espresso focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Allergens (Comma-Separated)
                  </label>
                  <input
                    type="text"
                    value={allergensInput}
                    onChange={(e) => setAllergensInput(e.target.value)}
                    placeholder="Leave blank if pending verification"
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs text-espresso focus:border-espresso focus:outline-none"
                  />
                </div>
              </div>

              {/* Variants Editor */}
              <div className="border border-espresso/12 bg-ivory/40 p-4">
                <div className="flex items-center justify-between">
                  <span className="uppercase tracking-[0.14em] text-espresso">
                    Portion &amp; Size Variants
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setVariants((prev) => [
                        ...prev,
                        { label: '', servingNote: '', priceEtb: priceEtb || '0', isAvailable: true },
                      ])
                    }
                    className="inline-flex items-center gap-1 border border-espresso/25 bg-white px-2.5 py-1 text-[11px] uppercase tracking-[0.12em] text-espresso hover:border-espresso"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Add Variant</span>
                  </button>
                </div>

                {variants.length === 0 ? (
                  <p className="mt-2 text-espresso-soft">
                    No variants defined; customers order at base price.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {variants.map((v, idx) => (
                      <div key={idx} className="grid grid-cols-12 items-center gap-2">
                        <input
                          type="text"
                          placeholder="Label (e.g. Whole Cake 8 slices)"
                          value={v.label}
                          onChange={(e) =>
                            setVariants((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, label: e.target.value } : item
                              )
                            )
                          }
                          className="col-span-5 min-h-[36px] border border-espresso/20 bg-white px-2.5 text-xs"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="ETB"
                          value={v.priceEtb}
                          onChange={(e) =>
                            setVariants((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, priceEtb: e.target.value } : item
                              )
                            )
                          }
                          className="col-span-3 min-h-[36px] border border-espresso/20 bg-white px-2.5 text-xs tabular-nums"
                        />
                        <label className="col-span-3 flex items-center gap-1.5 text-[11px] text-espresso">
                          <input
                            type="checkbox"
                            checked={v.isAvailable}
                            onChange={(e) =>
                              setVariants((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, isAvailable: e.target.checked } : item
                                )
                              )
                            }
                          />
                          <span>Available</span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setVariants((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove variant"
                          className="col-span-1 text-crimson hover:underline"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Image Upload */}
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Upload Product Image (JPEG / PNG / WebP)
                </label>
                <div className="mt-2 flex items-center gap-3">
                  <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 border border-espresso/25 px-3.5 py-2 text-xs text-espresso hover:border-espresso">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{pendingImageFile ? pendingImageFile.name : 'Choose Image File'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(e) => setPendingImageFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  {pendingImageFile && (
                    <button
                      type="button"
                      onClick={() => setPendingImageFile(null)}
                      className="text-xs text-crimson hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[40px] border border-espresso/25 px-5 py-2 uppercase tracking-[0.14em] text-espresso"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] bg-crimson px-6 py-2 uppercase tracking-[0.14em] text-white hover:bg-crimson-hover disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={
          confirmTarget?.mode === 'delete'
            ? `Delete "${confirmTarget?.product.name}"?`
            : `Archive "${confirmTarget?.product.name}"?`
        }
        message={
          confirmTarget?.mode === 'delete'
            ? 'If this product appears in historical orders, it will be safely archived instead of permanently removed to preserve order snapshots.'
            : 'Archived products remain preserved for historical orders and are hidden from the customer menu.'
        }
        confirmLabel={confirmTarget?.mode === 'delete' ? 'Delete' : 'Archive'}
        tone="danger"
        isBusy={deleting}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => void handleConfirmArchiveOrDelete()}
      />
    </div>
  );
}
