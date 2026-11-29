import React, { useCallback, useEffect, useState } from 'react';
import { Edit2, Plus, Trash2, Upload, X } from 'lucide-react';
import {
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingTableSkeleton,
} from '../../components/admin/AdminShared';
import { SafeImage } from '../../components/ui/SafeImage';
import { adminRepository } from '../../services/adminRepository';
import type { Category } from '../../types/patisserie';

export function AdminCategoriesView({
  onToast,
}: {
  onToast: (type: 'success' | 'error', message: string) => void;
}) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [displayOrder, setDisplayOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await adminRepository.listCategories();
      setCategories(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load categories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, saving]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setDisplayOrder(String(categories.length + 1));
    setIsActive(true);
    setPendingFile(null);
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setDescription(cat.description || '');
    setDisplayOrder(String(cat.displayOrder));
    setIsActive(cat.isActive);
    setPendingFile(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let saved: Category;
      if (editing) {
        saved = await adminRepository.updateCategory(editing.id, {
          name: name.trim(),
          description: description.trim(),
          displayOrder: Number(displayOrder) || 0,
          isActive,
        });
      } else {
        saved = await adminRepository.createCategory({
          name: name.trim(),
          description: description.trim(),
          displayOrder: Number(displayOrder) || 0,
          isActive,
        });
      }

      if (pendingFile) {
        await adminRepository.uploadCategoryImage(saved.id, pendingFile);
      }

      onToast('success', editing ? `Updated "${saved.name}".` : `Created "${saved.name}".`);
      setModalOpen(false);
      await loadCategories();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save category.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await adminRepository.deleteCategory(deleteTarget.id);
      onToast('success', `Deleted category "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await loadCategories();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to delete category.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 border border-espresso/12 bg-white p-4">
        <p className="text-xs text-espresso-soft">
          Manage menu categories, storefront display order, and active visibility. Categories containing products cannot be deleted until products are reassigned or removed.
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="lusso-tap inline-flex min-h-[40px] shrink-0 items-center gap-2 bg-crimson px-5 py-2 text-xs uppercase tracking-[0.14em] text-white hover:bg-crimson-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add Category</span>
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadCategories()} />}

      {loading ? (
        <LoadingTableSkeleton rows={5} columns={5} />
      ) : categories.length === 0 ? (
        <EmptyState
          title="No Categories"
          description="Create your first patisserie category."
          actionLabel="Add Category"
          onAction={openCreate}
        />
      ) : (
        <div className="border border-espresso/12 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Products</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-espresso/8">
                {categories.map((cat) => (
                  <tr key={cat.id} className="transition-colors hover:bg-ivory/40">
                    <td className="px-4 py-3 font-mono tabular-nums text-espresso-soft">
                      {cat.displayOrder}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 shrink-0 overflow-hidden border border-espresso/10 bg-ivory-deep">
                          {cat.imageUrl && (
                            <SafeImage
                              src={cat.imageUrl}
                              alt={cat.name}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-espresso">{cat.name}</p>
                          <p className="max-w-md truncate text-espresso-soft">
                            {cat.description}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-espresso">
                      {cat.productCount ?? 0}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block border px-2 py-0.5 text-[11px] uppercase tracking-[0.1em] ${
                          cat.isActive
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : 'border-espresso/20 bg-ivory text-espresso-soft'
                        }`}
                      >
                        {cat.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(cat)}
                          className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-espresso/20 px-2.5 text-[11px] text-espresso hover:border-espresso"
                        >
                          <Edit2 className="h-3 w-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(cat)}
                          className="lusso-tap inline-flex min-h-[36px] items-center border border-crimson/30 px-2.5 text-crimson hover:bg-crimson hover:text-white"
                          aria-label={`Delete ${cat.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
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
          <div className="lusso-modal-enter w-full max-w-lg bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                {editing ? `Edit: ${editing.name}` : 'Create Category'}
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
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm text-espresso"
                />
              </div>

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-sm text-espresso"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Display Order
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 pt-6 text-sm text-espresso">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span>Active on Storefront</span>
                </label>
              </div>

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Category Image (Optional)
                </label>
                <label className="mt-2 inline-flex min-h-[38px] cursor-pointer items-center gap-2 border border-espresso/25 px-3.5 py-2 text-xs text-espresso hover:border-espresso">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{pendingFile ? pendingFile.name : 'Choose Image File'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => setPendingFile(e.target.files?.[0] || null)}
                  />
                </label>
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
                  {saving ? 'Saving...' : 'Save Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete Category "${deleteTarget?.name || ''}"?`}
        message="Deletion succeeds only if no products are assigned to this category."
        confirmLabel="Delete Category"
        tone="danger"
        isBusy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
