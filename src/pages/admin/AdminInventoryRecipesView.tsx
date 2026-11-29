import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Copy,
  Edit2,
  Eye,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingTableSkeleton,
  StatCard,
  StockStatusLabel,
} from '../../components/admin/AdminShared';
import { formatAddisDateTime, formatEtb } from '../../lib/formatters';
import { adminRepository } from '../../services/adminRepository';
import { useAuth } from '../../state/AuthContext';
import type {
  DetailedRecipeRecord,
  IngredientCategoryRecord,
  IngredientRecord,
  InventoryTransactionRecord,
  InventoryTransactionType,
  Product,
  ProductRecipeRecord,
  RecipeStatus,
  SupplierRecord,
} from '../../types/patisserie';

const TRANSACTION_TYPE_OPTIONS: Array<{
  value: InventoryTransactionType;
  label: string;
  direction: 'in' | 'out' | 'signed';
}> = [
  { value: 'purchase', label: 'Purchase (+)', direction: 'in' },
  { value: 'received', label: 'Supplier Received (+)', direction: 'in' },
  { value: 'return', label: 'Stock Return (+)', direction: 'in' },
  { value: 'usage', label: 'Kitchen Usage (-)', direction: 'out' },
  { value: 'wastage', label: 'Spoilage / Wastage (-)', direction: 'out' },
  { value: 'damaged', label: 'Damaged (-)', direction: 'out' },
  { value: 'expired', label: 'Expired (-)', direction: 'out' },
  { value: 'adjustment', label: 'Audit Adjustment (+/-)', direction: 'signed' },
  { value: 'correction', label: 'Count Correction (+/-)', direction: 'signed' },
];

function getCompatibleUnits(baseUnit: string): string[] {
  const norm = baseUnit.trim().toLowerCase();
  if (norm === 'kg' || norm === 'g') return ['kg', 'g'];
  if (norm === 'l' || norm === 'ml') return ['L', 'ml'];
  return [baseUnit];
}

function RecipeStatusTag({ status }: { status: RecipeStatus }) {
  const styles: Record<RecipeStatus, string> = {
    draft: 'border-espresso/20 bg-ivory text-espresso-soft',
    pending_review: 'border-amber-300 bg-amber-50 text-amber-900',
    approved: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    archived: 'border-slate-300 bg-slate-100 text-slate-700',
  };
  const labels: Record<RecipeStatus, string> = {
    draft: 'Draft',
    pending_review: 'Pending Review',
    approved: 'Approved',
    archived: 'Archived',
  };
  return (
    <span
      className={`inline-block border px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.1em] whitespace-nowrap ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

export function AdminInventoryRecipesView({
  mode,
  initialSearch,
  onClearInitialSearch,
  onToast,
}: {
  mode: 'inventory' | 'recipes';
  initialSearch?: string;
  onClearInitialSearch?: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}) {
  const { user } = useAuth();
  const canEditInventory = Boolean(
    user?.roles.some((r) => ['owner_super_admin', 'manager', 'inventory_staff'].includes(r))
  );

  const [tab, setTab] = useState<
    'ingredients' | 'suppliers' | 'categories' | 'transactions' | 'recipes'
  >(mode === 'recipes' ? 'recipes' : 'ingredients');

  useEffect(() => {
    setTab(mode === 'recipes' ? 'recipes' : 'ingredients');
  }, [mode]);

  const [ingredients, setIngredients] = useState<IngredientRecord[]>([]);
  const [categories, setCategories] = useState<IngredientCategoryRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransactionRecord[]>([]);
  const [detailedRecipes, setDetailedRecipes] = useState<DetailedRecipeRecord[]>([]);
  const [flatRecipes, setFlatRecipes] = useState<ProductRecipeRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Inventory Filters
  const [ingSearch, setIngSearch] = useState('');
  const [ingCategoryFilter, setIngCategoryFilter] = useState('');
  const [ingStatusFilter, setIngStatusFilter] = useState('');
  const [showArchivedIng, setShowArchivedIng] = useState(false);

  useEffect(() => {
    if (initialSearch && mode === 'inventory') {
      setTab('ingredients');
      setIngCategoryFilter('');
      setIngStatusFilter('');
      setIngSearch(initialSearch);
      onClearInitialSearch?.();
    }
  }, [initialSearch, mode, onClearInitialSearch]);

  // Movement Filters
  const [txIngredientFilter, setTxIngredientFilter] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('');

  // Recipe Filters
  const [showArchivedRecipes, setShowArchivedRecipes] = useState(false);

  // Ingredient Detail Drawer
  const [inspectIng, setInspectIng] = useState<IngredientRecord | null>(null);

  // Ingredient Modal
  const [ingModalOpen, setIngModalOpen] = useState(false);
  const [editingIng, setEditingIng] = useState<IngredientRecord | null>(null);
  const [sku, setSku] = useState('');
  const [ingName, setIngName] = useState('');
  const [ingCategoryId, setIngCategoryId] = useState('');
  const [ingSupplierId, setIngSupplierId] = useState('');
  const [ingDescription, setIngDescription] = useState('');
  const [unit, setUnit] = useState('kg');
  const [initialStock, setInitialStock] = useState('0');
  const [reorderLevel, setReorderLevel] = useState('2');
  const [reorderQuantity, setReorderQuantity] = useState('');
  const [unitCostEtb, setUnitCostEtb] = useState('');
  const [storageInfo, setStorageInfo] = useState('');
  const [expirationDate, setExpirationDate] = useState('');
  const [ingIsActive, setIngIsActive] = useState(true);
  const [savingIng, setSavingIng] = useState(false);

  // Supplier Modal
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierRecord | null>(null);
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supNotes, setSupNotes] = useState('');
  const [supActive, setSupActive] = useState(true);
  const [savingSupplier, setSavingSupplier] = useState(false);

  // Ingredient Category Modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  // Stock Transaction Modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txIngredientId, setTxIngredientId] = useState('');
  const [txType, setTxType] = useState<InventoryTransactionType>('purchase');
  const [txUnit, setTxUnit] = useState('kg');
  const [txQty, setTxQty] = useState('');
  const [txReferenceNumber, setTxReferenceNumber] = useState('');
  const [txNotes, setTxNotes] = useState('');
  const [txIdempotencyKey, setTxIdempotencyKey] = useState('');
  const [savingTx, setSavingTx] = useState(false);

  // Detailed Recipe Detail & Version History Drawer
  const [inspectRecipe, setInspectRecipe] = useState<DetailedRecipeRecord | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);

  // Detailed Recipe Create / New Version Modal
  const [detailedModalOpen, setDetailedModalOpen] = useState(false);
  const [versionTargetRecipe, setVersionTargetRecipe] = useState<DetailedRecipeRecord | null>(null);
  const [recName, setRecName] = useState('');
  const [recProductId, setRecProductId] = useState('');
  const [recVariantId, setRecVariantId] = useState('');
  const [recYieldQty, setRecYieldQty] = useState('1');
  const [recYieldUnit, setRecYieldUnit] = useState('portion');
  const [recPortionSize, setRecPortionSize] = useState('');
  const [recPrepMinutes, setRecPrepMinutes] = useState('');
  const [recStatus, setRecStatus] = useState<RecipeStatus>('draft');
  const [recActivateVersion, setRecActivateVersion] = useState(true);
  const [recInstructions, setRecInstructions] = useState('');
  const [recNotes, setRecNotes] = useState('');
  const [recIngredients, setRecIngredients] = useState<
    Array<{ ingredientId: string; quantity: string; unit: string; notes: string }>
  >([]);
  const [savingDetailedRecipe, setSavingDetailedRecipe] = useState(false);

  // Legacy Flat Recipe Link Modal
  const [recipeModalOpen, setRecipeModalOpen] = useState(false);
  const [recipeProductId, setRecipeProductId] = useState('');
  const [recipeIngredientId, setRecipeIngredientId] = useState('');
  const [recipeQty, setRecipeQty] = useState('');
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [deleteRecipeTarget, setDeleteRecipeTarget] = useState<ProductRecipeRecord | null>(null);
  const [showLegacyFlatLinks, setShowLegacyFlatLinks] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detailedList, flatList, prodRes] = await Promise.all([
        adminRepository.listDetailedRecipes(showArchivedRecipes),
        adminRepository.listRecipes(),
        fetch('/api/products').then((r) => r.json()).catch(() => ({ data: [] })),
      ]);
      setDetailedRecipes(detailedList);
      setFlatRecipes(flatList);
      setProducts(Array.isArray(prodRes?.data) ? prodRes.data : []);

      // Refresh inspectRecipe if currently open
      setInspectRecipe((prev) =>
        prev ? detailedList.find((r) => r.id === prev.id) || null : null
      );

      if (canEditInventory) {
        const [ingList, catList, supList, txList] = await Promise.all([
          adminRepository.listIngredients(showArchivedIng),
          adminRepository.listIngredientCategories(),
          adminRepository.listSuppliers(true),
          adminRepository.listInventoryTransactions({
            ingredientId: txIngredientFilter || undefined,
            transactionType: txTypeFilter || undefined,
          }),
        ]);
        setIngredients(ingList);
        setCategories(catList);
        setSuppliers(supList);
        setTransactions(txList);
        setInspectIng((prev) => (prev ? ingList.find((i) => i.id === prev.id) || null : null));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load inventory & recipes.');
    } finally {
      setLoading(false);
    }
  }, [canEditInventory, showArchivedIng, showArchivedRecipes, txIngredientFilter, txTypeFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const hasOpenOverlay =
      Boolean(inspectIng) ||
      Boolean(inspectRecipe) ||
      ingModalOpen ||
      supplierModalOpen ||
      catModalOpen ||
      txModalOpen ||
      detailedModalOpen ||
      recipeModalOpen;
    if (!hasOpenOverlay) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (recipeModalOpen && !savingRecipe) setRecipeModalOpen(false);
      else if (detailedModalOpen && !savingDetailedRecipe) setDetailedModalOpen(false);
      else if (txModalOpen && !savingTx) setTxModalOpen(false);
      else if (catModalOpen && !savingCat) setCatModalOpen(false);
      else if (supplierModalOpen && !savingSupplier) setSupplierModalOpen(false);
      else if (ingModalOpen && !savingIng) setIngModalOpen(false);
      else if (inspectRecipe) setInspectRecipe(null);
      else if (inspectIng) setInspectIng(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    inspectIng,
    inspectRecipe,
    ingModalOpen,
    supplierModalOpen,
    catModalOpen,
    txModalOpen,
    detailedModalOpen,
    recipeModalOpen,
    savingIng,
    savingSupplier,
    savingCat,
    savingTx,
    savingDetailedRecipe,
    savingRecipe,
  ]);

  // Filtered ingredients
  const filteredIngredients = useMemo(() => {
    return ingredients.filter((ing) => {
      if (ingCategoryFilter && ing.categoryId !== ingCategoryFilter) return false;
      if (ingStatusFilter && ing.status !== ingStatusFilter) return false;
      if (ingSearch.trim()) {
        const q = ingSearch.trim().toLowerCase();
        const hay = `${ing.sku} ${ing.name} ${ing.supplierName || ''} ${ing.categoryName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ingredients, ingCategoryFilter, ingStatusFilter, ingSearch]);

  const inventoryStats = useMemo(() => {
    const active = ingredients.filter((i) => i.isActive);
    const estimatedStockValueEtb =
      Math.round(
        active.reduce(
          (sum, i) => sum + (i.unitCostEtb !== null ? i.currentStock * i.unitCostEtb : 0),
          0
        ) * 100
      ) / 100;
    return {
      totalActive: active.length,
      inStock: active.filter((i) => i.status === 'in_stock').length,
      lowStock: active.filter((i) => i.status === 'low_stock').length,
      outOfStock: active.filter((i) => i.status === 'out_of_stock').length,
      activeSuppliers: suppliers.filter((s) => s.isActive).length,
      estimatedStockValueEtb,
    };
  }, [ingredients, suppliers]);

  // Ingredient Handlers
  const openCreateIngredient = () => {
    setEditingIng(null);
    setSku('');
    setIngName('');
    setIngCategoryId(categories[0]?.id || '');
    setIngSupplierId('');
    setIngDescription('');
    setUnit('kg');
    setInitialStock('0');
    setReorderLevel('2');
    setReorderQuantity('');
    setUnitCostEtb('');
    setStorageInfo('');
    setExpirationDate('');
    setIngIsActive(true);
    setIngModalOpen(true);
  };

  const openEditIngredient = (ing: IngredientRecord) => {
    setEditingIng(ing);
    setSku(ing.sku);
    setIngName(ing.name);
    setIngCategoryId(ing.categoryId || '');
    setIngSupplierId(ing.supplierId || '');
    setIngDescription(ing.description || '');
    setUnit(ing.unit);
    setReorderLevel(String(ing.reorderLevel));
    setReorderQuantity(ing.reorderQuantity !== null ? String(ing.reorderQuantity) : '');
    setUnitCostEtb(ing.unitCostEtb !== null ? String(ing.unitCostEtb) : '');
    setStorageInfo(ing.storageInfo || '');
    setExpirationDate(ing.expirationDate || '');
    setIngIsActive(ing.isActive);
    setIngModalOpen(true);
  };

  const handleSaveIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingIng(true);
    try {
      const payload = {
        sku: sku.trim(),
        name: ingName.trim(),
        categoryId: ingCategoryId || null,
        supplierId: ingSupplierId || null,
        description: ingDescription.trim() || null,
        unit: unit.trim(),
        reorderLevel: Number(reorderLevel) || 0,
        reorderQuantity: reorderQuantity.trim() ? Number(reorderQuantity) : null,
        unitCostEtb: unitCostEtb.trim() ? Number(unitCostEtb) : null,
        storageInfo: storageInfo.trim() || null,
        expirationDate: expirationDate.trim() || null,
        isActive: ingIsActive,
      };
      if (editingIng) {
        await adminRepository.updateIngredient(editingIng.id, payload);
        onToast('success', `Updated ingredient "${payload.name}".`);
      } else {
        await adminRepository.createIngredient({
          ...payload,
          currentStock: Number(initialStock) || 0,
        });
        onToast('success', `Added ingredient "${payload.name}".`);
      }
      setIngModalOpen(false);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save ingredient.');
    } finally {
      setSavingIng(false);
    }
  };

  // Supplier Handlers
  const openCreateSupplier = () => {
    setEditingSupplier(null);
    setSupName('');
    setSupContact('');
    setSupPhone('');
    setSupEmail('');
    setSupAddress('');
    setSupNotes('');
    setSupActive(true);
    setSupplierModalOpen(true);
  };

  const openEditSupplier = (s: SupplierRecord) => {
    setEditingSupplier(s);
    setSupName(s.name);
    setSupContact(s.contactPerson || '');
    setSupPhone(s.phone || '');
    setSupEmail(s.email || '');
    setSupAddress(s.address || '');
    setSupNotes(s.notes || '');
    setSupActive(s.isActive);
    setSupplierModalOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSupplier(true);
    try {
      const payload = {
        name: supName.trim(),
        contactPerson: supContact.trim() || null,
        phone: supPhone.trim() || null,
        email: supEmail.trim() || null,
        address: supAddress.trim() || null,
        notes: supNotes.trim() || null,
        isActive: supActive,
      };
      if (editingSupplier) {
        await adminRepository.updateSupplier(editingSupplier.id, payload);
        onToast('success', `Updated supplier "${payload.name}".`);
      } else {
        await adminRepository.createSupplier(payload);
        onToast('success', `Added supplier "${payload.name}".`);
      }
      setSupplierModalOpen(false);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save supplier.');
    } finally {
      setSavingSupplier(false);
    }
  };

  // Category Handler
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCat(true);
    try {
      await adminRepository.createIngredientCategory({
        name: catName.trim(),
        description: catDesc.trim() || null,
      });
      onToast('success', `Created category "${catName.trim()}".`);
      setCatModalOpen(false);
      setCatName('');
      setCatDesc('');
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to create category.');
    } finally {
      setSavingCat(false);
    }
  };

  // Stock Movement Modal
  const openTxModal = (ingredientId?: string, presetReplenish = false) => {
    const activeIngs = ingredients.filter((i) => i.isActive);
    const chosenId = ingredientId || activeIngs[0]?.id || ingredients[0]?.id || '';
    const chosenIng = ingredients.find((i) => i.id === chosenId);
    setTxIngredientId(chosenId);
    setTxType('purchase');
    setTxUnit(chosenIng?.unit || 'kg');
    setTxQty(
      presetReplenish && chosenIng?.reorderQuantity ? String(chosenIng.reorderQuantity) : ''
    );
    setTxReferenceNumber('');
    setTxNotes(presetReplenish ? 'Low-stock replenishment order' : '');
    setTxIdempotencyKey(`inv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    setTxModalOpen(true);
  };

  const handleTxIngredientChange = (nextId: string) => {
    setTxIngredientId(nextId);
    const ing = ingredients.find((i) => i.id === nextId);
    if (ing) setTxUnit(ing.unit);
  };

  const handleRecordTx = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTx(true);
    try {
      const rawVal = Number(txQty);
      if (!rawVal || Number.isNaN(rawVal)) {
        throw new Error('Enter a valid non-zero quantity.');
      }
      const cfg = TRANSACTION_TYPE_OPTIONS.find((o) => o.value === txType);
      const delta =
        cfg?.direction === 'out'
          ? -Math.abs(rawVal)
          : cfg?.direction === 'in'
            ? Math.abs(rawVal)
            : rawVal;

      const res = await adminRepository.recordInventoryTransaction({
        ingredientId: txIngredientId,
        transactionType: txType,
        quantityDelta: delta,
        unit: txUnit,
        referenceNumber: txReferenceNumber.trim() || null,
        idempotencyKey: txIdempotencyKey || null,
        notes: txNotes.trim() || null,
      });
      onToast(
        'success',
        `Stock updated for ${res.ingredient.name}: ${res.ingredient.currentStock} ${res.ingredient.unit}.`
      );
      setTxModalOpen(false);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Transaction failed.');
    } finally {
      setSavingTx(false);
    }
  };

  // Detailed Recipe Handlers
  const openCreateDetailedRecipe = () => {
    const firstProd = products[0];
    const firstIng = ingredients.find((i) => i.isActive) || ingredients[0];
    setVersionTargetRecipe(null);
    setRecName(firstProd ? `${firstProd.name} Standard Recipe` : '');
    setRecProductId(firstProd?.id || '');
    setRecVariantId('');
    setRecYieldQty('1');
    setRecYieldUnit('portion');
    setRecPortionSize('');
    setRecPrepMinutes('');
    setRecStatus('draft');
    setRecActivateVersion(true);
    setRecInstructions('');
    setRecNotes('');
    setRecIngredients(
      firstIng
        ? [{ ingredientId: firstIng.id, quantity: '1', unit: firstIng.unit, notes: '' }]
        : []
    );
    setDetailedModalOpen(true);
  };

  const openNewVersionModal = (recipe: DetailedRecipeRecord) => {
    const baseVer =
      recipe.versions.find((v) => v.id === recipe.activeVersionId) || recipe.versions[0];
    setVersionTargetRecipe(recipe);
    setRecName(recipe.name);
    setRecProductId(recipe.productId);
    setRecVariantId(recipe.variantId || '');
    setRecYieldQty(String(baseVer?.yieldQuantity ?? 1));
    setRecYieldUnit(baseVer?.yieldUnit || 'portion');
    setRecPortionSize(baseVer?.portionSize || '');
    setRecPrepMinutes(
      baseVer?.estimatedPrepMinutes !== null && baseVer?.estimatedPrepMinutes !== undefined
        ? String(baseVer.estimatedPrepMinutes)
        : ''
    );
    setRecStatus(baseVer?.status || recipe.status);
    setRecActivateVersion(true);
    setRecInstructions(baseVer?.preparationInstructions || '');
    setRecNotes(baseVer?.notes || '');
    setRecIngredients(
      baseVer?.ingredients.map((line) => ({
        ingredientId: line.ingredientId,
        quantity: String(line.quantity),
        unit: line.unit,
        notes: line.notes || '',
      })) || []
    );
    setDetailedModalOpen(true);
  };

  const handleAddRecipeIngredientLine = () => {
    const defaultIng = ingredients.find((i) => i.isActive) || ingredients[0];
    if (!defaultIng) return;
    setRecIngredients((prev) => [
      ...prev,
      { ingredientId: defaultIng.id, quantity: '1', unit: defaultIng.unit, notes: '' },
    ]);
  };

  const handleSaveDetailedRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recIngredients.length === 0) {
      onToast('error', 'Add at least one ingredient to the recipe.');
      return;
    }
    setSavingDetailedRecipe(true);
    try {
      const parsedLines = recIngredients.map((line) => ({
        ingredientId: line.ingredientId,
        quantity: Number(line.quantity),
        unit: line.unit.trim(),
        notes: line.notes.trim() || null,
      }));
      if (parsedLines.some((l) => !l.quantity || l.quantity <= 0)) {
        throw new Error('All ingredient quantities must be greater than zero.');
      }

      if (versionTargetRecipe) {
        const updated = await adminRepository.createRecipeVersion(versionTargetRecipe.id, {
          preparationInstructions: recInstructions.trim(),
          yieldQuantity: Number(recYieldQty) || 1,
          yieldUnit: recYieldUnit.trim() || 'portion',
          portionSize: recPortionSize.trim() || null,
          estimatedPrepMinutes: recPrepMinutes.trim() ? Number(recPrepMinutes) : null,
          notes: recNotes.trim() || null,
          status: recStatus,
          activate: recActivateVersion,
          ingredients: parsedLines,
        });
        onToast('success', `Saved new version for "${updated.name}".`);
        setInspectRecipe(updated);
        setSelectedVersionId(updated.versions[0]?.id || null);
      } else {
        const created = await adminRepository.createDetailedRecipe({
          name: recName.trim(),
          productId: recProductId,
          variantId: recVariantId || null,
          preparationInstructions: recInstructions.trim(),
          yieldQuantity: Number(recYieldQty) || 1,
          yieldUnit: recYieldUnit.trim() || 'portion',
          portionSize: recPortionSize.trim() || null,
          estimatedPrepMinutes: recPrepMinutes.trim() ? Number(recPrepMinutes) : null,
          notes: recNotes.trim() || null,
          status: recStatus,
          ingredients: parsedLines,
        });
        onToast('success', `Created recipe "${created.name}".`);
      }
      setDetailedModalOpen(false);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save recipe.');
    } finally {
      setSavingDetailedRecipe(false);
    }
  };

  const handleActivateVersion = async (recipeId: string, versionId: string) => {
    try {
      const updated = await adminRepository.activateRecipeVersion(recipeId, versionId);
      setInspectRecipe(updated);
      setSelectedVersionId(versionId);
      onToast('success', 'Activated recipe version and synced product recipe links.');
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to activate version.');
    }
  };

  const handleUpdateRecipeStatus = async (
    recipe: DetailedRecipeRecord,
    nextStatus: RecipeStatus,
    isArchived?: boolean
  ) => {
    try {
      const updated = await adminRepository.updateDetailedRecipeMeta(recipe.id, {
        status: nextStatus,
        isArchived,
      });
      if (inspectRecipe?.id === recipe.id) {
        setInspectRecipe(updated);
      }
      onToast('success', `Updated recipe status to ${nextStatus.replace('_', ' ')}.`);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update recipe status.');
    }
  };

  const handleDuplicateRecipe = async (recipe: DetailedRecipeRecord) => {
    try {
      const copy = await adminRepository.duplicateDetailedRecipe(recipe.id, {
        name: `${recipe.name} (Copy)`,
      });
      onToast('success', `Duplicated recipe as "${copy.name}".`);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to duplicate recipe.');
    }
  };

  // Legacy flat link handlers
  const openRecipeModal = () => {
    setRecipeProductId(products[0]?.id || '');
    setRecipeIngredientId(ingredients[0]?.id || '');
    setRecipeQty('');
    setRecipeModalOpen(true);
  };

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRecipe(true);
    try {
      await adminRepository.upsertRecipe({
        productId: recipeProductId,
        ingredientId: recipeIngredientId,
        quantityRequired: Number(recipeQty),
      });
      onToast('success', 'Product recipe ingredient saved.');
      setRecipeModalOpen(false);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save recipe.');
    } finally {
      setSavingRecipe(false);
    }
  };

  const handleDeleteRecipe = async () => {
    if (!deleteRecipeTarget) return;
    try {
      await adminRepository.deleteRecipe(deleteRecipeTarget.id);
      onToast('success', 'Recipe link removed.');
      setDeleteRecipeTarget(null);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to remove recipe link.');
    }
  };

  const selectedTxIngredient = ingredients.find((i) => i.id === txIngredientId);
  const selectedProductForRecipe = products.find((p) => p.id === recProductId);
  const inspectedVersion = inspectRecipe
    ? inspectRecipe.versions.find((v) => v.id === selectedVersionId) ||
      inspectRecipe.versions.find((v) => v.id === inspectRecipe.activeVersionId) ||
      inspectRecipe.versions[0] ||
      null
    : null;

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      {mode === 'inventory' && canEditInventory ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
          <StatCard label="Active Ingredients" value={inventoryStats.totalActive} />
          <StatCard label="In Stock" value={inventoryStats.inStock} tone="emerald" />
          <StatCard
            label="Low Stock"
            value={inventoryStats.lowStock}
            tone={inventoryStats.lowStock > 0 ? 'gold' : 'default'}
          />
          <StatCard
            label="Out of Stock"
            value={inventoryStats.outOfStock}
            tone={inventoryStats.outOfStock > 0 ? 'crimson' : 'default'}
          />
          <StatCard label="Active Suppliers" value={inventoryStats.activeSuppliers} />
          <StatCard
            label="Est. Stock Value"
            value={formatEtb(inventoryStats.estimatedStockValueEtb)}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard label="Versioned Recipes" value={detailedRecipes.length} />
          <StatCard
            label="Approved Recipes"
            value={detailedRecipes.filter((r) => r.status === 'approved').length}
            tone="emerald"
          />
          <StatCard
            label="Incomplete Costing"
            value={
              detailedRecipes.filter((r) => {
                const ver =
                  r.versions.find((v) => v.id === r.activeVersionId) || r.versions[0];
                return ver ? !ver.costSummary.isCostComplete : true;
              }).length
            }
            tone="gold"
          />
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-espresso/12 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          {canEditInventory && mode === 'inventory' && (
            <>
              <button
                type="button"
                onClick={() => setTab('ingredients')}
                className={`min-h-[36px] px-4 py-1.5 text-xs uppercase tracking-[0.14em] transition-colors ${
                  tab === 'ingredients'
                    ? 'bg-espresso text-ivory'
                    : 'border border-espresso/20 text-espresso hover:border-espresso'
                }`}
              >
                Ingredients ({ingredients.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('suppliers')}
                className={`min-h-[36px] px-4 py-1.5 text-xs uppercase tracking-[0.14em] transition-colors ${
                  tab === 'suppliers'
                    ? 'bg-espresso text-ivory'
                    : 'border border-espresso/20 text-espresso hover:border-espresso'
                }`}
              >
                Suppliers ({suppliers.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('categories')}
                className={`min-h-[36px] px-4 py-1.5 text-xs uppercase tracking-[0.14em] transition-colors ${
                  tab === 'categories'
                    ? 'bg-espresso text-ivory'
                    : 'border border-espresso/20 text-espresso hover:border-espresso'
                }`}
              >
                Categories ({categories.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('transactions')}
                className={`min-h-[36px] px-4 py-1.5 text-xs uppercase tracking-[0.14em] transition-colors ${
                  tab === 'transactions'
                    ? 'bg-espresso text-ivory'
                    : 'border border-espresso/20 text-espresso hover:border-espresso'
                }`}
              >
                Stock Movements ({transactions.length})
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setTab('recipes')}
            className={`min-h-[36px] px-4 py-1.5 text-xs uppercase tracking-[0.14em] transition-colors ${
              tab === 'recipes'
                ? 'bg-espresso text-ivory'
                : 'border border-espresso/20 text-espresso hover:border-espresso'
            }`}
          >
            Recipes &amp; Costing ({detailedRecipes.length})
          </button>
        </div>

        {canEditInventory && (
          <div className="flex flex-wrap gap-2">
            {tab === 'ingredients' && (
              <>
                <button
                  type="button"
                  onClick={() => openTxModal()}
                  disabled={ingredients.length === 0}
                  className="lusso-tap inline-flex min-h-[38px] items-center gap-1.5 border border-espresso/25 px-4 py-1.5 text-xs uppercase tracking-[0.14em] text-espresso hover:border-espresso disabled:opacity-45"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Record Movement</span>
                </button>
                <button
                  type="button"
                  onClick={openCreateIngredient}
                  className="lusso-tap inline-flex min-h-[38px] items-center gap-1.5 bg-crimson px-4 py-1.5 text-xs uppercase tracking-[0.14em] text-white hover:bg-crimson-hover"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Ingredient</span>
                </button>
              </>
            )}
            {tab === 'suppliers' && (
              <button
                type="button"
                onClick={openCreateSupplier}
                className="lusso-tap inline-flex min-h-[38px] items-center gap-1.5 bg-crimson px-4 py-1.5 text-xs uppercase tracking-[0.14em] text-white hover:bg-crimson-hover"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Supplier</span>
              </button>
            )}
            {tab === 'categories' && (
              <button
                type="button"
                onClick={() => setCatModalOpen(true)}
                className="lusso-tap inline-flex min-h-[38px] items-center gap-1.5 bg-crimson px-4 py-1.5 text-xs uppercase tracking-[0.14em] text-white hover:bg-crimson-hover"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Category</span>
              </button>
            )}
            {tab === 'transactions' && (
              <button
                type="button"
                onClick={() => openTxModal()}
                disabled={ingredients.length === 0}
                className="lusso-tap inline-flex min-h-[38px] items-center gap-1.5 bg-crimson px-4 py-1.5 text-xs uppercase tracking-[0.14em] text-white hover:bg-crimson-hover disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Log Stock Movement</span>
              </button>
            )}
            {tab === 'recipes' && (
              <>
                <button
                  type="button"
                  onClick={openRecipeModal}
                  className="lusso-tap inline-flex min-h-[38px] items-center gap-1.5 border border-espresso/25 px-4 py-1.5 text-xs uppercase tracking-[0.14em] text-espresso hover:border-espresso"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Quick Flat Link</span>
                </button>
                <button
                  type="button"
                  onClick={openCreateDetailedRecipe}
                  className="lusso-tap inline-flex min-h-[38px] items-center gap-1.5 bg-crimson px-4 py-1.5 text-xs uppercase tracking-[0.14em] text-white hover:bg-crimson-hover"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>New Detailed Recipe</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div className="border border-gold/35 bg-white px-4 py-3 text-xs text-espresso-soft">
        <strong className="font-medium text-espresso">Operational Inventory Policy:</strong> Order-based
        stock consumption is configured under System Settings (defaults to manual-only until
        enabled). Unit conversions (`kg`↔`g`, `L`↔`ml`) are strictly validated server-side.
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

      {loading ? (
        <LoadingTableSkeleton
          rows={5}
          columns={tab === 'suppliers' ? 5 : tab === 'categories' ? 3 : 8}
        />
      ) : tab === 'ingredients' ? (
        <div className="space-y-4">
          {/* Quick Stock-State Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2 border border-espresso/12 bg-white px-4 py-3">
            {[
              { id: '', label: 'All Active', count: inventoryStats.totalActive },
              { id: 'low_stock', label: 'Low Stock', count: inventoryStats.lowStock },
              { id: 'out_of_stock', label: 'Out of Stock', count: inventoryStats.outOfStock },
              { id: 'in_stock', label: 'In Stock', count: inventoryStats.inStock },
            ].map((chip) => {
              const active = ingStatusFilter === chip.id;
              const isAlertChip =
                (chip.id === 'low_stock' || chip.id === 'out_of_stock') && chip.count > 0;
              return (
                <button
                  key={chip.id || 'all'}
                  type="button"
                  onClick={() => setIngStatusFilter(chip.id)}
                  aria-pressed={active}
                  className={`lusso-tap min-h-[36px] border px-3 py-1 text-[11px] uppercase tracking-[0.12em] whitespace-nowrap transition-colors ${
                    active
                      ? chip.id === 'out_of_stock'
                        ? 'border-crimson bg-crimson text-white'
                        : 'border-espresso bg-espresso text-ivory'
                      : isAlertChip
                        ? chip.id === 'out_of_stock'
                          ? 'border-crimson/35 bg-crimson/5 text-crimson hover:border-crimson'
                          : 'border-amber-300 bg-amber-50/70 text-amber-950 hover:border-amber-500'
                        : 'border-espresso/15 bg-ivory/40 text-espresso hover:border-espresso'
                  }`}
                >
                  {chip.label} ({chip.count})
                </button>
              );
            })}
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-3 border border-espresso/12 bg-white p-4 text-xs">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-espresso-soft"
                aria-hidden="true"
              />
              <input
                type="search"
                value={ingSearch}
                onChange={(e) => setIngSearch(e.target.value)}
                placeholder="Search SKU, ingredient, supplier..."
                className="min-h-[38px] w-64 border border-espresso/20 bg-ivory/40 pr-3 pl-9 text-xs text-espresso focus:border-espresso focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={ingCategoryFilter}
              onChange={(e) => setIngCategoryFilter(e.target.value)}
              aria-label="Filter by ingredient category"
              className="min-h-[38px] border border-espresso/20 px-3 text-xs"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={ingStatusFilter}
              onChange={(e) => setIngStatusFilter(e.target.value)}
              aria-label="Filter by stock status"
              className="min-h-[38px] border border-espresso/20 px-3 text-xs"
            >
              <option value="">All Stock States</option>
              <option value="in_stock">In Stock</option>
              <option value="low_stock">Low Stock</option>
              <option value="out_of_stock">Out of Stock</option>
              <option value="archived">Archived</option>
            </select>
            {(ingSearch.trim() || ingCategoryFilter || ingStatusFilter) && (
              <button
                type="button"
                onClick={() => {
                  setIngSearch('');
                  setIngCategoryFilter('');
                  setIngStatusFilter('');
                }}
                className="lusso-tap min-h-[38px] border border-espresso/20 px-3 text-[11px] uppercase tracking-[0.12em] text-espresso hover:border-espresso"
              >
                Clear Filters
              </button>
            )}
            <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-espresso">
              <input
                type="checkbox"
                checked={showArchivedIng}
                onChange={(e) => setShowArchivedIng(e.target.checked)}
                className="h-4 w-4 accent-espresso"
              />
              <span>Show Archived</span>
            </label>
          </div>

          {filteredIngredients.length === 0 ? (
            ingSearch.trim() || ingCategoryFilter || ingStatusFilter ? (
              <EmptyState
                title="No Matching Pantry Ingredients"
                description="No ingredients match your active search or stock status filter."
                actionLabel="Clear Filters"
                onAction={() => {
                  setIngSearch('');
                  setIngCategoryFilter('');
                  setIngStatusFilter('');
                }}
              />
            ) : (
              <EmptyState
                title="No Pantry Ingredients Yet"
                description="Add an ingredient with reorder thresholds, units, and supplier metadata."
                actionLabel="Add Ingredient"
                onAction={openCreateIngredient}
              />
            )
          ) : (
            <div className="border border-espresso/12 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Ingredient</th>
                      <th className="px-4 py-3">Category / Supplier</th>
                      <th className="px-4 py-3 text-right">In Stock</th>
                      <th className="px-4 py-3 text-right">Reorder At</th>
                      <th className="px-4 py-3 text-right">Unit Cost</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {filteredIngredients.map((ing) => (
                      <tr
                        key={ing.id}
                        className={`transition-colors hover:bg-ivory/40 ${
                          ing.status === 'out_of_stock'
                            ? 'bg-crimson/5'
                            : ing.status === 'low_stock'
                              ? 'bg-amber-50/35'
                              : ''
                        }`}
                      >
                        <td className="px-4 py-3 font-mono text-espresso-soft">{ing.sku}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-medium text-espresso">{ing.name}</p>
                            {ing.isDemo && (
                              <span className="border border-gold/40 bg-ivory px-1.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-espresso-soft">
                                Demo
                              </span>
                            )}
                          </div>
                          {ing.storageInfo && (
                            <p className="text-[11px] text-espresso-soft">{ing.storageInfo}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-espresso-soft">
                          <p>{ing.categoryName || 'Uncategorized'}</p>
                          {ing.supplierName && (
                            <p className="text-[11px] text-espresso-soft">{ing.supplierName}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-espresso">
                          {ing.currentStock} {ing.unit}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-espresso-soft">
                          {ing.reorderLevel} {ing.unit}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-espresso-soft">
                          {ing.unitCostEtb !== null ? formatEtb(ing.unitCostEtb) : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <StockStatusLabel status={ing.status} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setInspectIng(ing)}
                              className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-espresso/20 px-2.5 text-[11px] text-espresso hover:border-espresso"
                            >
                              <Eye className="h-3 w-3" aria-hidden="true" />
                              <span>View</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openTxModal(
                                  ing.id,
                                  ing.status === 'low_stock' || ing.status === 'out_of_stock'
                                )
                              }
                              disabled={!ing.isActive}
                              className="lusso-tap inline-flex min-h-[36px] items-center border border-espresso/20 px-2.5 text-[11px] text-espresso hover:border-espresso disabled:opacity-40"
                            >
                              {ing.status === 'low_stock' || ing.status === 'out_of_stock'
                                ? 'Replenish'
                                : 'Adjust'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditIngredient(ing)}
                              className="lusso-tap inline-flex min-h-[36px] items-center border border-espresso/20 px-2.5 text-espresso-soft hover:text-espresso"
                              aria-label={`Edit ${ing.name}`}
                            >
                              <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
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
        </div>
      ) : tab === 'suppliers' ? (
        suppliers.length === 0 ? (
          <EmptyState
            title="No Suppliers Configured"
            description="Register pastry ingredient suppliers to associate stock purchases and reorder metadata."
            actionLabel="Add Supplier"
            onAction={openCreateSupplier}
          />
        ) : (
          <div className="border border-espresso/12 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Contact Person</th>
                    <th className="px-4 py-3">Phone / Email</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {suppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-ivory/40">
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-medium text-espresso">{s.name}</p>
                          {s.isDemo && (
                            <span className="border border-gold/40 bg-ivory px-1.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-espresso-soft">
                              Demo
                            </span>
                          )}
                        </div>
                        {s.address && <p className="text-[11px] text-espresso-soft">{s.address}</p>}
                      </td>
                      <td className="px-4 py-3 text-espresso-soft">{s.contactPerson || '—'}</td>
                      <td className="px-4 py-3 text-espresso-soft tabular-nums">
                        <p>{s.phone || '—'}</p>
                        {s.email && <p className="text-[11px]">{s.email}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block border px-2 py-0.5 text-[11px] uppercase tracking-[0.1em] ${
                            s.isActive
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : 'border-espresso/20 bg-ivory text-espresso-soft'
                          }`}
                        >
                          {s.isActive ? 'Active' : 'Archived'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEditSupplier(s)}
                          className="inline-flex h-8 items-center gap-1 border border-espresso/20 px-2.5 text-[11px] text-espresso hover:border-espresso"
                        >
                          <Edit2 className="h-3 w-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : tab === 'categories' ? (
        categories.length === 0 ? (
          <EmptyState
            title="No Ingredient Categories"
            description="Organize pantry stock into categories such as Dairy, Chocolate & Cocoa, and Dry Goods."
            actionLabel="Add Category"
            onAction={() => setCatModalOpen(true)}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((cat) => (
              <div key={cat.id} className="border border-espresso/12 bg-white p-5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-base uppercase tracking-[0.06em] text-espresso">
                    {cat.name}
                  </h3>
                  <span className="border border-espresso/15 px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] text-espresso-soft">
                    {ingredients.filter((i) => i.categoryId === cat.id).length} items
                  </span>
                </div>
                <p className="mt-2 text-espresso-soft">
                  {cat.description || 'No description provided.'}
                </p>
              </div>
            ))}
          </div>
        )
      ) : tab === 'transactions' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 border border-espresso/12 bg-white p-4 text-xs">
            <select
              value={txIngredientFilter}
              onChange={(e) => setTxIngredientFilter(e.target.value)}
              aria-label="Filter movements by ingredient"
              className="min-h-[36px] border border-espresso/20 px-3 text-xs"
            >
              <option value="">All Ingredients</option>
              {ingredients.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.sku})
                </option>
              ))}
            </select>
            <select
              value={txTypeFilter}
              onChange={(e) => setTxTypeFilter(e.target.value)}
              aria-label="Filter movements by type"
              className="min-h-[36px] border border-espresso/20 px-3 text-xs"
            >
              <option value="">All Movement Types</option>
              {TRANSACTION_TYPE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.value}
                </option>
              ))}
            </select>
          </div>

          {transactions.length === 0 ? (
            txIngredientFilter || txTypeFilter ? (
              <EmptyState
                title="No Stock Movements Match Filters"
                description="No movement history records match the selected ingredient or movement type."
                actionLabel="Clear Filters"
                onAction={() => {
                  setTxIngredientFilter('');
                  setTxTypeFilter('');
                }}
              />
            ) : (
              <EmptyState
                title="No Stock Movements Recorded"
                description="All ingredient purchases, kitchen usage, wastage, damage, expiry, and audit counts appear here chronologically."
              />
            )
          ) : (
            <div className="border border-espresso/12 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-4 py-3">Date (EAT)</th>
                      <th className="px-4 py-3">Ingredient</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3 text-right">Delta</th>
                      <th className="px-4 py-3 text-right">Stock Trail</th>
                      <th className="px-4 py-3">Ref #</th>
                      <th className="px-4 py-3">Staff</th>
                      <th className="px-4 py-3">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="px-4 py-3 tabular-nums text-espresso-soft">
                          {formatAddisDateTime(tx.createdAtIso)}
                        </td>
                        <td className="px-4 py-3 font-medium text-espresso">
                          {tx.ingredientName || tx.ingredientId}
                        </td>
                        <td className="px-4 py-3 uppercase tracking-[0.1em] text-espresso-soft">
                          {tx.transactionType}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-medium tabular-nums ${
                            tx.quantityDelta >= 0 ? 'text-emerald-700' : 'text-crimson'
                          }`}
                        >
                          {tx.quantityDelta > 0 ? `+${tx.quantityDelta}` : tx.quantityDelta}{' '}
                          {tx.unit || tx.ingredientUnit || ''}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-espresso-soft">
                          {tx.previousStock !== null && tx.newStock !== null
                            ? `${tx.previousStock} → ${tx.newStock} ${tx.ingredientUnit || ''}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-espresso-soft">
                          {tx.referenceNumber || '—'}
                        </td>
                        <td className="px-4 py-3 text-espresso-soft">
                          {tx.performedByName || '—'}
                        </td>
                        <td className="px-4 py-3 text-espresso-soft">{tx.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border border-espresso/12 bg-white px-4 py-3 text-xs">
            <span className="text-espresso-soft">
              Versioned recipes compute ingredient costs server-side using compatible unit
              conversions. Recipes with missing ingredient unit costs flag incomplete costing.
            </span>
            <label className="inline-flex cursor-pointer items-center gap-2 text-espresso">
              <input
                type="checkbox"
                checked={showArchivedRecipes}
                onChange={(e) => setShowArchivedRecipes(e.target.checked)}
                className="h-4 w-4 accent-espresso"
              />
              <span>Show Archived Recipes</span>
            </label>
          </div>

          {detailedRecipes.length === 0 ? (
            <EmptyState
              title="No Versioned Recipes Configured"
              description="Create a versioned recipe with ingredients, yield, preparation steps, and unit-aware costing."
              actionLabel={canEditInventory ? 'New Detailed Recipe' : undefined}
              onAction={canEditInventory ? openCreateDetailedRecipe : undefined}
            />
          ) : (
            <div className="border border-espresso/12 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-4 py-3">Recipe</th>
                      <th className="px-4 py-3">Product / Variant</th>
                      <th className="px-4 py-3">Active Ver.</th>
                      <th className="px-4 py-3 text-right">Yield</th>
                      <th className="px-4 py-3 text-right">Unit Cost</th>
                      <th className="px-4 py-3 text-right">Selling / Margin</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {detailedRecipes.map((rec) => {
                      const activeVer =
                        rec.versions.find((v) => v.id === rec.activeVersionId) ||
                        rec.versions[0];
                      const cs = activeVer?.costSummary;
                      return (
                        <tr key={rec.id} className="hover:bg-ivory/40">
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-medium text-espresso">{rec.name}</p>
                              {rec.isDemo && (
                                <span className="border border-gold/40 bg-ivory px-1.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-espresso-soft">
                                  Demo
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-espresso-soft">
                              {rec.versions.length} version(s) ·{' '}
                              {activeVer?.ingredients.length ?? 0} ingredients
                            </p>
                          </td>
                          <td className="px-4 py-3 text-espresso">
                            <p>{rec.productName}</p>
                            {rec.variantLabel && (
                              <p className="text-[11px] text-espresso-soft">
                                {rec.variantLabel}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-espresso-soft">
                            {activeVer ? `v${activeVer.versionNumber}` : '—'}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-espresso">
                            {activeVer
                              ? `${activeVer.yieldQuantity} ${activeVer.yieldUnit}`
                              : '—'}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {cs?.isCostComplete && cs.costPerUnitEtb !== null ? (
                              <span className="font-medium text-espresso">
                                {formatEtb(cs.costPerUnitEtb)}
                              </span>
                            ) : (
                              <span
                                title={
                                  cs?.missingCostIngredientNames.length
                                    ? `Missing cost: ${cs.missingCostIngredientNames.join(', ')}`
                                    : 'Incomplete cost'
                                }
                                className="inline-block border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-amber-900"
                              >
                                Cost Incomplete
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {cs ? (
                              <div>
                                <p className="text-espresso">{formatEtb(cs.sellingPriceEtb)}</p>
                                {cs.isCostComplete && cs.estimatedGrossMarginEtb !== null ? (
                                  <p className="text-[11px] text-emerald-800">
                                    +{formatEtb(cs.estimatedGrossMarginEtb)} (
                                    {cs.estimatedMarginPercent}%)
                                  </p>
                                ) : (
                                  <p className="text-[11px] text-espresso-soft">Margin N/A</p>
                                )}
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <RecipeStatusTag status={rec.status} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectRecipe(rec);
                                  setSelectedVersionId(
                                    rec.activeVersionId || rec.versions[0]?.id || null
                                  );
                                }}
                                className="inline-flex h-8 items-center gap-1 border border-espresso/20 px-2.5 text-[11px] text-espresso hover:border-espresso"
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                <span>Inspect</span>
                              </button>
                              {canEditInventory && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleDuplicateRecipe(rec)}
                                    title="Duplicate recipe"
                                    className="inline-flex h-8 items-center border border-espresso/20 px-2 text-espresso-soft hover:text-espresso"
                                  >
                                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleUpdateRecipeStatus(
                                        rec,
                                        rec.isArchived ? 'draft' : 'archived',
                                        !rec.isArchived
                                      )
                                    }
                                    title={rec.isArchived ? 'Restore recipe' : 'Archive recipe'}
                                    className="inline-flex h-8 items-center border border-espresso/20 px-2 text-espresso-soft hover:text-espresso"
                                  >
                                    {rec.isArchived ? (
                                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                    ) : (
                                      <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                                    )}
                                  </button>
                                </>
                              )}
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

          {/* Preserved Flat Recipe Links (Collapsible) */}
          <div className="border border-espresso/12 bg-white">
            <button
              type="button"
              onClick={() => setShowLegacyFlatLinks((prev) => !prev)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs uppercase tracking-[0.14em] text-espresso hover:bg-ivory/40"
            >
              <span>
                Active Product Ingredient Links ({flatRecipes.length}) — Synced for Stock
                Consumption
              </span>
              <span>{showLegacyFlatLinks ? 'Hide' : 'Expand'}</span>
            </button>
            {showLegacyFlatLinks && (
              <div className="overflow-x-auto border-t border-espresso/12">
                {flatRecipes.length === 0 ? (
                  <p className="p-4 text-xs text-espresso-soft">
                    No active flat product ingredient links. Activating an approved versioned recipe
                    automatically populates these links.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                        <th className="px-4 py-2.5">Product</th>
                        <th className="px-4 py-2.5">Ingredient</th>
                        <th className="px-4 py-2.5 text-right">Quantity Required</th>
                        {canEditInventory && <th className="px-4 py-2.5 text-right">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-espresso/8">
                      {flatRecipes.map((rec) => (
                        <tr key={rec.id}>
                          <td className="px-4 py-2.5 font-medium text-espresso">
                            {rec.productName || rec.productId}
                          </td>
                          <td className="px-4 py-2.5 text-espresso">
                            {rec.ingredientName || rec.ingredientId}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-espresso">
                            {rec.quantityRequired} {rec.ingredientUnit || ''}
                          </td>
                          {canEditInventory && (
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => setDeleteRecipeTarget(rec)}
                                className="inline-flex h-7 items-center border border-crimson/30 px-2 text-crimson hover:bg-crimson hover:text-white"
                                aria-label="Remove recipe link"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Ingredient Detail Drawer */}
      {inspectIng && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-espresso/45"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectIng(null);
          }}
        >
          <div className="lusso-drawer-enter flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 px-6 py-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-gold-muted">
                  {inspectIng.sku}
                </p>
                <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                  {inspectIng.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectIng(null)}
                className="p-2 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto p-6 text-xs">
              <div className="flex items-center justify-between border border-espresso/12 bg-ivory/40 p-4">
                <div>
                  <p className="uppercase tracking-[0.12em] text-espresso-soft">Current Stock</p>
                  <p className="mt-1 font-display text-2xl tabular-nums text-espresso">
                    {inspectIng.currentStock} {inspectIng.unit}
                  </p>
                </div>
                <StockStatusLabel status={inspectIng.status} />
              </div>

              {(inspectIng.status === 'low_stock' || inspectIng.status === 'out_of_stock') &&
                inspectIng.isActive && (
                  <div className="flex items-center justify-between gap-3 border border-amber-300 bg-amber-50 p-3 text-amber-950">
                    <span>
                      Stock is at or below reorder threshold ({inspectIng.reorderLevel}{' '}
                      {inspectIng.unit}).
                    </span>
                    <button
                      type="button"
                      onClick={() => openTxModal(inspectIng.id, true)}
                      className="shrink-0 bg-espresso px-3 py-1.5 text-[11px] uppercase tracking-[0.12em] text-ivory hover:bg-crimson"
                    >
                      Replenish Stock
                    </button>
                  </div>
                )}

              <dl className="grid grid-cols-2 gap-4 border-t border-espresso/10 pt-4">
                <div>
                  <dt className="uppercase tracking-[0.12em] text-espresso-soft">Category</dt>
                  <dd className="mt-1 text-espresso">{inspectIng.categoryName || '—'}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.12em] text-espresso-soft">Supplier</dt>
                  <dd className="mt-1 text-espresso">{inspectIng.supplierName || '—'}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.12em] text-espresso-soft">Unit Cost</dt>
                  <dd className="mt-1 tabular-nums text-espresso">
                    {inspectIng.unitCostEtb !== null ? formatEtb(inspectIng.unitCostEtb) : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.12em] text-espresso-soft">Reorder Qty</dt>
                  <dd className="mt-1 tabular-nums text-espresso">
                    {inspectIng.reorderQuantity !== null
                      ? `${inspectIng.reorderQuantity} ${inspectIng.unit}`
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.12em] text-espresso-soft">Storage</dt>
                  <dd className="mt-1 text-espresso">{inspectIng.storageInfo || '—'}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.12em] text-espresso-soft">Expiration</dt>
                  <dd className="mt-1 tabular-nums text-espresso">
                    {inspectIng.expirationDate || '—'}
                  </dd>
                </div>
              </dl>

              {inspectIng.description && (
                <div>
                  <p className="uppercase tracking-[0.12em] text-espresso-soft">Description</p>
                  <p className="mt-1 text-espresso">{inspectIng.description}</p>
                </div>
              )}

              <div className="border-t border-espresso/12 pt-4">
                <h3 className="uppercase tracking-[0.14em] text-espresso">Recent Movements</h3>
                <div className="mt-3 space-y-2">
                  {transactions
                    .filter((t) => t.ingredientId === inspectIng.id)
                    .slice(0, 8)
                    .map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between border border-espresso/10 p-2.5"
                      >
                        <div>
                          <p className="font-medium uppercase text-espresso">{t.transactionType}</p>
                          <p className="text-[11px] text-espresso-soft">
                            {formatAddisDateTime(t.createdAtIso)}
                            {t.notes ? ` · ${t.notes}` : ''}
                          </p>
                        </div>
                        <span
                          className={`font-medium tabular-nums ${
                            t.quantityDelta >= 0 ? 'text-emerald-700' : 'text-crimson'
                          }`}
                        >
                          {t.quantityDelta > 0 ? `+${t.quantityDelta}` : t.quantityDelta} {t.unit}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Detailed Recipe Inspector & Version History Drawer */}
      {inspectRecipe && inspectedVersion && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-espresso/45"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectRecipe(null);
          }}
        >
          <div className="lusso-drawer-enter flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 px-6 py-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.16em] text-gold-muted">
                  Recipe Specification &amp; Version History
                </p>
                <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                  {inspectRecipe.name}
                </h2>
                <p className="text-xs text-espresso-soft">
                  {inspectRecipe.productName}
                  {inspectRecipe.variantLabel ? ` · ${inspectRecipe.variantLabel}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectRecipe(null)}
                className="p-2 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-6 text-xs">
              {/* Cost Completeness Warning */}
              {!inspectedVersion.costSummary.isCostComplete && (
                <div className="flex items-start gap-2.5 border border-amber-300 bg-amber-50 p-3.5 text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-medium uppercase tracking-[0.1em]">
                      Cost Incomplete — Missing Ingredient Unit Cost
                    </p>
                    <p className="mt-1">
                      Profit margin and full unit cost are withheld because the following ingredients
                      lack a configured unit cost (or have a unit mismatch):{' '}
                      <strong>
                        {inspectedVersion.costSummary.missingCostIngredientNames.join(', ') ||
                          'See ingredient rows'}
                      </strong>
                      .
                    </p>
                  </div>
                </div>
              )}

              {/* Actions Bar */}
              {canEditInventory && (
                <div className="flex flex-wrap items-center justify-between gap-3 border border-espresso/12 bg-ivory/40 p-3">
                  <div className="flex items-center gap-2">
                    <span className="uppercase tracking-[0.12em] text-espresso-soft">Status:</span>
                    <select
                      value={inspectRecipe.status}
                      onChange={(e) =>
                        void handleUpdateRecipeStatus(
                          inspectRecipe,
                          e.target.value as RecipeStatus,
                          e.target.value === 'archived'
                        )
                      }
                      aria-label="Recipe status"
                      className="min-h-[34px] border border-espresso/20 bg-white px-2.5 text-xs"
                    >
                      <option value="draft">Draft</option>
                      <option value="pending_review">Pending Review</option>
                      <option value="approved">Approved</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openNewVersionModal(inspectRecipe)}
                      className="min-h-[34px] bg-espresso px-3.5 py-1.5 text-[11px] uppercase tracking-[0.12em] text-ivory hover:bg-crimson"
                    >
                      + Create New Version
                    </button>
                  </div>
                </div>
              )}

              {/* Version Selector Tabs */}
              <div>
                <p className="uppercase tracking-[0.14em] text-espresso-soft">
                  Versions ({inspectRecipe.versions.length})
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {inspectRecipe.versions.map((ver) => {
                    const isViewing = ver.id === inspectedVersion.id;
                    const isActive = ver.id === inspectRecipe.activeVersionId;
                    return (
                      <button
                        key={ver.id}
                        type="button"
                        onClick={() => setSelectedVersionId(ver.id)}
                        className={`border px-3 py-1.5 text-xs ${
                          isViewing
                            ? 'border-espresso bg-espresso text-ivory'
                            : 'border-espresso/20 bg-white text-espresso hover:border-espresso'
                        }`}
                      >
                        v{ver.versionNumber} {isActive ? '· Active' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Costing & Yield KPIs */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="border border-espresso/12 p-3">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-espresso-soft">Yield</p>
                  <p className="mt-1 font-medium tabular-nums text-espresso">
                    {inspectedVersion.yieldQuantity} {inspectedVersion.yieldUnit}
                  </p>
                </div>
                <div className="border border-espresso/12 p-3">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-espresso-soft">
                    Known Batch Cost
                  </p>
                  <p className="mt-1 font-medium tabular-nums text-espresso">
                    {formatEtb(inspectedVersion.costSummary.totalKnownCostEtb)}
                  </p>
                </div>
                <div className="border border-espresso/12 p-3">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-espresso-soft">
                    Cost / Unit
                  </p>
                  <p className="mt-1 font-medium tabular-nums text-espresso">
                    {inspectedVersion.costSummary.isCostComplete &&
                    inspectedVersion.costSummary.costPerUnitEtb !== null
                      ? formatEtb(inspectedVersion.costSummary.costPerUnitEtb)
                      : 'Incomplete'}
                  </p>
                </div>
                <div className="border border-espresso/12 p-3">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-espresso-soft">
                    Est. Gross Margin
                  </p>
                  <p className="mt-1 font-medium tabular-nums text-espresso">
                    {inspectedVersion.costSummary.isCostComplete &&
                    inspectedVersion.costSummary.estimatedGrossMarginEtb !== null
                      ? `${formatEtb(inspectedVersion.costSummary.estimatedGrossMarginEtb)} (${inspectedVersion.costSummary.estimatedMarginPercent}%)`
                      : '—'}
                  </p>
                </div>
              </div>

              {canEditInventory && inspectedVersion.id !== inspectRecipe.activeVersionId && (
                <div className="flex items-center justify-between border border-espresso/15 bg-ivory/50 p-3">
                  <span>
                    Viewing archived/historical version v{inspectedVersion.versionNumber}.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleActivateVersion(inspectRecipe.id, inspectedVersion.id)
                    }
                    className="bg-crimson px-3.5 py-1.5 text-[11px] uppercase tracking-[0.12em] text-white hover:bg-crimson-hover"
                  >
                    Activate This Version
                  </button>
                </div>
              )}

              {/* Ingredients Table */}
              <div className="border border-espresso/12">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-3 py-2.5">Ingredient</th>
                      <th className="px-3 py-2.5 text-right">Qty</th>
                      <th className="px-3 py-2.5 text-right">Base Conv.</th>
                      <th className="px-3 py-2.5 text-right">Line Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {inspectedVersion.ingredients.map((line) => (
                      <tr key={line.id}>
                        <td className="px-3 py-2.5 font-medium text-espresso">
                          {line.ingredientName}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {line.quantity} {line.unit}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-espresso-soft">
                          {line.convertedQuantityInIngredientUnit !== null
                            ? `${line.convertedQuantityInIngredientUnit} ${line.ingredientUnit}`
                            : 'Mismatch'}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {line.isCostAvailable && line.lineCostEtb !== null ? (
                            formatEtb(line.lineCostEtb)
                          ) : (
                            <span className="text-amber-800">Missing Cost</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Preparation Instructions */}
              <div>
                <h3 className="uppercase tracking-[0.14em] text-espresso">
                  Preparation Instructions
                </h3>
                <div className="mt-2 border border-espresso/12 bg-ivory/30 p-4 whitespace-pre-wrap text-espresso">
                  {inspectedVersion.preparationInstructions || 'No instructions recorded.'}
                </div>
                {(inspectedVersion.portionSize || inspectedVersion.estimatedPrepMinutes) && (
                  <p className="mt-2 text-espresso-soft">
                    {inspectedVersion.portionSize ? `Portion: ${inspectedVersion.portionSize}` : ''}
                    {inspectedVersion.portionSize && inspectedVersion.estimatedPrepMinutes
                      ? ' · '
                      : ''}
                    {inspectedVersion.estimatedPrepMinutes
                      ? `Est. Prep: ${inspectedVersion.estimatedPrepMinutes} mins`
                      : ''}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Ingredient Create/Edit Modal */}
      {ingModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingIng) setIngModalOpen(false);
          }}
        >
          <div className="lusso-modal-enter max-h-[90vh] w-full max-w-xl overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                {editingIng ? `Edit ${editingIng.name}` : 'Add Pantry Ingredient'}
              </h2>
              <button
                type="button"
                onClick={() => setIngModalOpen(false)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSaveIngredient} className="mt-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">SKU *</label>
                  <input
                    type="text"
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="ING-007"
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">Unit *</label>
                  <input
                    type="text"
                    required
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="kg / g / L / ml / pcs"
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Ingredient Name *
                </label>
                <input
                  type="text"
                  required
                  value={ingName}
                  onChange={(e) => setIngName(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">Category</label>
                  <select
                    value={ingCategoryId}
                    onChange={(e) => setIngCategoryId(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">Supplier</label>
                  <select
                    value={ingSupplierId}
                    onChange={(e) => setIngSupplierId(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  >
                    <option value="">None Assigned</option>
                    {suppliers
                      .filter((s) => s.isActive || s.id === ingSupplierId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {!editingIng && (
                  <div>
                    <label className="block uppercase tracking-[0.14em] text-espresso">
                      Initial Stock
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={initialStock}
                      onChange={(e) => setInitialStock(e.target.value)}
                      className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs tabular-nums"
                    />
                  </div>
                )}
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Reorder Level
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={reorderLevel}
                    onChange={(e) => setReorderLevel(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Reorder Qty
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={reorderQuantity}
                    onChange={(e) => setReorderQuantity(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Unit Cost (ETB)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={unitCostEtb}
                    onChange={(e) => setUnitCostEtb(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Storage / Temp Info
                  </label>
                  <input
                    type="text"
                    value={storageInfo}
                    onChange={(e) => setStorageInfo(e.target.value)}
                    placeholder="Chilled 2–4°C / Dry pantry"
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Expiration Date
                  </label>
                  <input
                    type="date"
                    value={expirationDate}
                    onChange={(e) => setExpirationDate(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Description / Notes
                </label>
                <input
                  type="text"
                  value={ingDescription}
                  onChange={(e) => setIngDescription(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                />
              </div>
              {editingIng && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-espresso">
                  <input
                    type="checkbox"
                    checked={ingIsActive}
                    onChange={(e) => setIngIsActive(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span>Active Ingredient (Uncheck to Archive)</span>
                </label>
              )}
              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setIngModalOpen(false)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingIng}
                  className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white"
                >
                  {savingIng ? 'Saving...' : 'Save Ingredient'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Modal */}
      {supplierModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingSupplier) setSupplierModalOpen(false);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-md bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                {editingSupplier ? `Edit ${editingSupplier.name}` : 'Add Supplier'}
              </h2>
              <button
                type="button"
                onClick={() => setSupplierModalOpen(false)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSaveSupplier} className="mt-5 space-y-4 text-xs">
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Supplier Name *
                </label>
                <input
                  type="text"
                  required
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Contact Person
                  </label>
                  <input
                    type="text"
                    value={supContact}
                    onChange={(e) => setSupContact(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">Phone</label>
                  <input
                    type="text"
                    value={supPhone}
                    onChange={(e) => setSupPhone(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">Email</label>
                  <input
                    type="email"
                    value={supEmail}
                    onChange={(e) => setSupEmail(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">Address</label>
                  <input
                    type="text"
                    value={supAddress}
                    onChange={(e) => setSupAddress(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">Notes</label>
                <textarea
                  rows={2}
                  value={supNotes}
                  onChange={(e) => setSupNotes(e.target.value)}
                  className="mt-1.5 w-full border border-espresso/20 p-2.5 text-xs"
                />
              </div>
              {editingSupplier && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-espresso">
                  <input
                    type="checkbox"
                    checked={supActive}
                    onChange={(e) => setSupActive(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span>Active Supplier</span>
                </label>
              )}
              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setSupplierModalOpen(false)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSupplier}
                  className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white"
                >
                  {savingSupplier ? 'Saving...' : 'Save Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Ingredient Category Modal */}
      {catModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingCat) setCatModalOpen(false);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-md bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                Add Ingredient Category
              </h2>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSaveCategory} className="mt-5 space-y-4 text-xs">
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="e.g., Dairy & Eggs"
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="mt-1.5 w-full border border-espresso/20 p-2.5 text-xs"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCat}
                  className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white"
                >
                  {savingCat ? 'Creating...' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Transaction Modal */}
      {txModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingTx) setTxModalOpen(false);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-md bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                Record Stock Movement
              </h2>
              <button
                type="button"
                onClick={() => setTxModalOpen(false)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleRecordTx} className="mt-5 space-y-4 text-xs">
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Ingredient *
                </label>
                <select
                  required
                  value={txIngredientId}
                  onChange={(e) => handleTxIngredientChange(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                >
                  {ingredients
                    .filter((i) => i.isActive)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} (Current: {i.currentStock} {i.unit})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Movement Type *
                </label>
                <select
                  value={txType}
                  onChange={(e) => setTxType(e.target.value as InventoryTransactionType)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                >
                  {TRANSACTION_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Quantity *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    value={txQty}
                    onChange={(e) => setTxQty(e.target.value)}
                    placeholder={
                      txType === 'adjustment' || txType === 'correction' ? '-1.5 or 2' : '5'
                    }
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">Unit *</label>
                  <select
                    value={txUnit}
                    onChange={(e) => setTxUnit(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  >
                    {getCompatibleUnits(selectedTxIngredient?.unit || txUnit).map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Reference Number
                </label>
                <input
                  type="text"
                  value={txReferenceNumber}
                  onChange={(e) => setTxReferenceNumber(e.target.value)}
                  placeholder="PO-2026-014 or Batch #"
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">Notes</label>
                <input
                  type="text"
                  value={txNotes}
                  onChange={(e) => setTxNotes(e.target.value)}
                  placeholder="Supplier invoice # or spoilage note"
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setTxModalOpen(false)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTx}
                  className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white"
                >
                  {savingTx ? 'Recording...' : 'Record Movement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detailed Recipe Builder / New Version Modal */}
      {detailedModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingDetailedRecipe) setDetailedModalOpen(false);
          }}
        >
          <div className="lusso-modal-enter max-h-[92vh] w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                {versionTargetRecipe
                  ? `New Version · ${versionTargetRecipe.name}`
                  : 'Create Detailed Recipe'}
              </h2>
              <button
                type="button"
                onClick={() => setDetailedModalOpen(false)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSaveDetailedRecipe} className="mt-5 space-y-4 text-xs">
              {!versionTargetRecipe && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block uppercase tracking-[0.14em] text-espresso">
                      Recipe Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={recName}
                      onChange={(e) => setRecName(e.target.value)}
                      className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-[0.14em] text-espresso">
                      Product *
                    </label>
                    <select
                      required
                      value={recProductId}
                      onChange={(e) => {
                        setRecProductId(e.target.value);
                        setRecVariantId('');
                      }}
                      className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {selectedProductForRecipe && selectedProductForRecipe.variants.length > 0 && (
                    <div>
                      <label className="block uppercase tracking-[0.14em] text-espresso">
                        Variant (Optional)
                      </label>
                      <select
                        value={recVariantId}
                        onChange={(e) => setRecVariantId(e.target.value)}
                        className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                      >
                        <option value="">Base Product</option>
                        {selectedProductForRecipe.variants.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label} ({formatEtb(v.priceEtb)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Yield Qty *
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    step="0.01"
                    required
                    value={recYieldQty}
                    onChange={(e) => setRecYieldQty(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Yield Unit *
                  </label>
                  <input
                    type="text"
                    required
                    value={recYieldUnit}
                    onChange={(e) => setRecYieldUnit(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">
                    Prep Time (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={recPrepMinutes}
                    onChange={(e) => setRecPrepMinutes(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-[0.14em] text-espresso">Status</label>
                  <select
                    value={recStatus}
                    onChange={(e) => setRecStatus(e.target.value as RecipeStatus)}
                    className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                  >
                    <option value="draft">Draft</option>
                    <option value="pending_review">Pending Review</option>
                    <option value="approved">Approved</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="uppercase tracking-[0.14em] text-espresso">
                    Ingredients ({recIngredients.length}) *
                  </label>
                  <button
                    type="button"
                    onClick={handleAddRecipeIngredientLine}
                    className="border border-espresso/25 px-2.5 py-1 text-[11px] uppercase tracking-[0.12em] text-espresso hover:border-espresso"
                  >
                    + Add Line
                  </button>
                </div>
                <div className="mt-2 space-y-2">
                  {recIngredients.map((line, idx) => {
                    const ingObj = ingredients.find((i) => i.id === line.ingredientId);
                    const compatUnits = getCompatibleUnits(ingObj?.unit || line.unit);
                    return (
                      <div key={idx} className="grid grid-cols-12 items-center gap-2">
                        <select
                          value={line.ingredientId}
                          onChange={(e) => {
                            const nextIng = ingredients.find((i) => i.id === e.target.value);
                            setRecIngredients((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      ingredientId: e.target.value,
                                      unit: nextIng?.unit || row.unit,
                                    }
                                  : row
                              )
                            );
                          }}
                          className="col-span-5 min-h-[38px] border border-espresso/20 px-2.5 text-xs"
                        >
                          {ingredients
                            .filter((i) => i.isActive || i.id === line.ingredientId)
                            .map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.name} ({i.unit})
                              </option>
                            ))}
                        </select>
                        <input
                          type="number"
                          min={0.001}
                          step="0.001"
                          required
                          value={line.quantity}
                          onChange={(e) =>
                            setRecIngredients((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, quantity: e.target.value } : row
                              )
                            )
                          }
                          className="col-span-3 min-h-[38px] border border-espresso/20 px-2.5 text-xs tabular-nums"
                        />
                        <select
                          value={line.unit}
                          onChange={(e) =>
                            setRecIngredients((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, unit: e.target.value } : row
                              )
                            )
                          }
                          className="col-span-3 min-h-[38px] border border-espresso/20 px-2 text-xs"
                        >
                          {compatUnits.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setRecIngredients((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="col-span-1 flex h-[38px] items-center justify-center border border-crimson/25 text-crimson hover:bg-crimson hover:text-white"
                          aria-label="Remove line"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Preparation Instructions
                </label>
                <textarea
                  rows={3}
                  value={recInstructions}
                  onChange={(e) => setRecInstructions(e.target.value)}
                  placeholder="Step-by-step preparation, layering, and chilling instructions..."
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-xs"
                />
              </div>

              {versionTargetRecipe && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-espresso">
                  <input
                    type="checkbox"
                    checked={recActivateVersion}
                    onChange={(e) => setRecActivateVersion(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span>Activate this version immediately after saving</span>
                </label>
              )}

              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setDetailedModalOpen(false)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDetailedRecipe}
                  className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white"
                >
                  {savingDetailedRecipe ? 'Saving...' : 'Save Recipe'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Flat Recipe Link Modal */}
      {recipeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingRecipe) setRecipeModalOpen(false);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-md bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                Quick Link Ingredient to Product
              </h2>
              <button
                type="button"
                onClick={() => setRecipeModalOpen(false)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSaveRecipe} className="mt-5 space-y-4 text-xs">
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Product *
                </label>
                <select
                  required
                  value={recipeProductId}
                  onChange={(e) => setRecipeProductId(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Ingredient *
                </label>
                <select
                  required
                  value={recipeIngredientId}
                  onChange={(e) => setRecipeIngredientId(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                >
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Quantity Per Product *
                </label>
                <input
                  type="number"
                  min={0.001}
                  step="0.001"
                  required
                  value={recipeQty}
                  onChange={(e) => setRecipeQty(e.target.value)}
                  placeholder="e.g., 0.12"
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setRecipeModalOpen(false)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRecipe}
                  className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white"
                >
                  {savingRecipe ? 'Saving...' : 'Save Recipe Link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteRecipeTarget)}
        title="Remove Recipe Link?"
        message="This disconnects the ingredient quantity specification from the product recipe."
        confirmLabel="Remove"
        tone="danger"
        onCancel={() => setDeleteRecipeTarget(null)}
        onConfirm={() => void handleDeleteRecipe()}
      />
    </div>
  );
}
