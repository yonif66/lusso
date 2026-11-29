import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin, getSupabasePublicAuth } from '../config/supabase.ts';
import {
  type ActivityLogFilter,
  type ActivityLogRecord,
  ALLOWED_ORDER_TRANSITIONS,
  AppError,
  type AuthUserContext,
  type CashierSessionRecord,
  type CashMovementRecord,
  type CashMovementType,
  type CategoryRecord,
  type ClosingProviderSummary,
  type ClosingReportStatus,
  type ContactInquiryRecord,
  type CustomerAddressRecord,
  type CustomerContactPreferences,
  type CustomerRecord,
  type CustomerSummaryRecord,
  type DailyClosingReportRecord,
  type DetailedRecipeRecord,
  type ExpenseCategory,
  type ExpenseRecord,
  type FinancialAdjustmentRecord,
  formatFulfillmentLabel,
  formatStatusLabel,
  type FulfillmentMethod,
  type IngredientCategoryRecord,
  type IngredientRecord,
  type InventoryTransactionRecord,
  type InventoryTransactionType,
  type NewsletterSubscriberRecord,
  type NotificationRecord,
  type OrderItemSnapshotRecord,
  type OrderPaymentStatus,
  type OrderPromotionSnapshot,
  type OrderRecordInternal,
  type OrderStatus,
  type OrderStatusHistoryRecord,
  type PaymentCategory,
  type PaymentLifecycleStatus,
  type PaymentProviderRecord,
  type PaymentRecord,
  type PaymentRefundRecord,
  type PaymentVerificationStatus,
  type ProductImageRecord,
  type ProductRecipeRecord,
  type ProductRecord,
  type ProductVariantRecord,
  type PromotionComputedStatus,
  type PromotionRecord,
  type PromotionType,
  type PromotionValidationResult,
  type RecipeCostSummary,
  type RecipeStatus,
  type RecipeVersionIngredientRecord,
  type RecipeVersionRecord,
  type RoleCode,
  STAFF_ROLES,
  type StaffMemberRecord,
  type SupplierRecord,
  type SystemSettingRecord,
} from '../types/domain.ts';
import {
  computeOrderPaymentSummary,
  inferPaymentCategory,
  resolveProviderMatch,
  round2,
} from '../services/closingMath.ts';
import { buildEthiopianDemoDataset } from '../services/demoDataBuilder.ts';
import { sanitizeAuditPayload } from '../utils/sanitize.ts';
import { computeConvertedCost, convertUnitQuantity, normalizeUnit } from '../utils/unitConversion.ts';
import { CATEGORY_SLUG_ALIASES, PRODUCT_SLUG_ALIASES } from './seedCatalogData.ts';
import type {
  AuthSessionResult,
  CreateCategoryInput,
  CreateDetailedRecipeInput,
  CreateExpenseInput,
  CreateOrderInput,
  CreateOrderResult,
  CreatePaymentProviderInput,
  CreateProductInput,
  CreateRecipeVersionInput,
  DatabaseStore,
  DemoDataStatus,
  ListOrdersFilter,
  RecordPaymentInput,
  RefundPaymentInput,
  UpdateCategoryInput,
  UpdatePaymentProviderInput,
  UpdateProductInput,
  VerifyPaymentInput,
} from './types.ts';

function slugifyText(input: string): string {
  return (
    input
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `item-${Date.now()}`
  );
}

function computeIngredientStatus(
  currentStock: number,
  reorderLevel: number,
  isActive = true
): IngredientRecord['status'] {
  if (!isActive) return 'archived';
  if (currentStock <= 0) return 'out_of_stock';
  if (currentStock <= reorderLevel) return 'low_stock';
  return 'in_stock';
}

function computePromotionStatus(promo: {
  isActive: boolean;
  startsAtIso: string | null;
  endsAtIso: string | null;
  maxUses: number | null;
  usesCount: number;
}): PromotionComputedStatus {
  if (!promo.isActive) return 'inactive';
  const now = Date.now();
  if (promo.startsAtIso && new Date(promo.startsAtIso).getTime() > now) return 'scheduled';
  if (promo.endsAtIso && new Date(promo.endsAtIso).getTime() < now) return 'expired';
  if (promo.maxUses !== null && promo.usesCount >= promo.maxUses) return 'expired';
  return 'active';
}

function deriveAuditModule(entityType: string): string {
  switch (entityType) {
    case 'order':
      return 'orders';
    case 'payment':
    case 'payment_provider':
      return 'payments';
    case 'expense':
    case 'cashier_session':
    case 'cash_movement':
    case 'daily_closing_report':
      return 'closing';
    case 'product':
    case 'category':
      return 'catalogue';
    case 'ingredient':
    case 'supplier':
    case 'ingredient_category':
      return 'inventory';
    case 'product_recipe':
    case 'recipe':
      return 'recipes';
    case 'customer':
      return 'customers';
    case 'promotion':
      return 'promotions';
    case 'system_setting':
    case 'cms':
    case 'demo_dataset':
      return 'settings';
    case 'profile':
      return 'staff';
    default:
      return 'system';
  }
}

function formatDateFilterIso(value: string, edge: 'start' | 'end'): string {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return edge === 'start' ? `${trimmed}T00:00:00.000+03:00` : `${trimmed}T23:59:59.999+03:00`;
  }
  return trimmed;
}

function computePaymentMethodsSummary(payments: PaymentRecord[]): string[] {
  const methods = new Set<string>();
  for (const p of payments) {
    if (p.paymentStatus === 'failed' || p.paymentStatus === 'rejected') continue;
    if (p.paymentMethod?.trim()) methods.add(p.paymentMethod.trim());
  }
  return Array.from(methods);
}

export class SupabaseDataStore implements DatabaseStore {
  public readonly mode = 'supabase' as const;

  private requireAdmin(): SupabaseClient {
    const client = getSupabaseAdmin();
    if (!client) {
      throw new AppError(
        503,
        'SUPABASE_NOT_CONFIGURED',
        'Supabase service role client is not configured.'
      );
    }
    return client;
  }

  private requireAuthClient(): SupabaseClient {
    const client = getSupabasePublicAuth() || getSupabaseAdmin();
    if (!client) {
      throw new AppError(
        503,
        'SUPABASE_AUTH_NOT_CONFIGURED',
        'Supabase authentication client is not configured.'
      );
    }
    return client;
  }

  // -------------------------------------------------------------------------
  // Categories
  // -------------------------------------------------------------------------
  public async listCategories(includeInactive = false): Promise<CategoryRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('categories')
      .select('id, slug, name, description, image_url, display_order, is_active')
      .order('display_order', { ascending: true });

    if (!includeInactive) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to fetch categories.', error.message);
    }

    const { data: prodCounts } = await supabase
      .from('products')
      .select('category_id, is_archived');

    const countByCat = new Map<string, number>();
    for (const row of prodCounts || []) {
      if (!row.is_archived) {
        const cid = row.category_id as string;
        countByCat.set(cid, (countByCat.get(cid) || 0) + 1);
      }
    }

    return (data || []).map((row) => ({
      id: row.id as string,
      slug: row.slug as string,
      name: row.name as string,
      description: (row.description as string) || '',
      imageUrl: (row.image_url as string | null) ?? null,
      displayOrder: Number(row.display_order ?? 0),
      isActive: Boolean(row.is_active),
      productCount: countByCat.get(row.id as string) || 0,
    }));
  }

  public async createCategory(
    input: CreateCategoryInput,
    actorUserId: string
  ): Promise<CategoryRecord> {
    const supabase = this.requireAdmin();
    const slug = slugifyText(input.slug || input.name);
    const { data, error } = await supabase
      .from('categories')
      .insert({
        slug,
        name: input.name.trim(),
        description: input.description.trim(),
        image_url: input.imageUrl?.trim() || null,
        display_order: input.displayOrder ?? 0,
        is_active: input.isActive ?? true,
      })
      .select('id, slug, name, description, image_url, display_order, is_active')
      .single();

    if (error || !data) {
      const status = error?.code === '23505' ? 409 : 500;
      throw new AppError(status, 'CATEGORY_CREATE_FAILED', error?.message || 'Unable to create category.');
    }

    await this.logActivity({
      actorUserId,
      action: 'category.created',
      entityType: 'category',
      entityId: data.id as string,
      metadata: { name: data.name, slug: data.slug },
    });

    return {
      id: data.id as string,
      slug: data.slug as string,
      name: data.name as string,
      description: (data.description as string) || '',
      imageUrl: (data.image_url as string | null) ?? null,
      displayOrder: Number(data.display_order ?? 0),
      isActive: Boolean(data.is_active),
      productCount: 0,
    };
  }

  public async updateCategory(
    id: string,
    input: UpdateCategoryInput,
    actorUserId: string
  ): Promise<CategoryRecord> {
    const supabase = this.requireAdmin();
    const patch: Record<string, unknown> = {};
    if (input.slug !== undefined) patch.slug = slugifyText(input.slug);
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.description !== undefined) patch.description = input.description.trim();
    if (input.imageUrl !== undefined) patch.image_url = input.imageUrl?.trim() || null;
    if (input.displayOrder !== undefined) patch.display_order = input.displayOrder;
    if (input.isActive !== undefined) patch.is_active = input.isActive;

    const { data, error } = await supabase
      .from('categories')
      .update(patch)
      .eq('id', id)
      .select('id, slug, name, description, image_url, display_order, is_active')
      .maybeSingle();

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to update category.', error.message);
    }
    if (!data) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category was not found.');
    }

    await this.logActivity({
      actorUserId,
      action: 'category.updated',
      entityType: 'category',
      entityId: id,
      metadata: { name: data.name, isActive: data.is_active },
    });

    return {
      id: data.id as string,
      slug: data.slug as string,
      name: data.name as string,
      description: (data.description as string) || '',
      imageUrl: (data.image_url as string | null) ?? null,
      displayOrder: Number(data.display_order ?? 0),
      isActive: Boolean(data.is_active),
    };
  }

  public async deleteCategory(id: string, actorUserId: string): Promise<void> {
    const supabase = this.requireAdmin();
    const { data: linked } = await supabase
      .from('products')
      .select('id')
      .eq('category_id', id)
      .limit(1);

    if (linked && linked.length > 0) {
      throw new AppError(
        409,
        'CATEGORY_HAS_PRODUCTS',
        'Cannot delete category while products belong to it. Deactivate it or move products first.'
      );
    }

    const { error } = await supabase.from('categories').delete().eq('id', id);
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to delete category.', error.message);
    }

    await this.logActivity({
      actorUserId,
      action: 'category.deleted',
      entityType: 'category',
      entityId: id,
      metadata: {},
    });
  }

  // -------------------------------------------------------------------------
  // Products
  // -------------------------------------------------------------------------
  private mapProductRow(
    row: Record<string, unknown>,
    variantsByProduct: Map<string, ProductVariantRecord[]>,
    imagesByProduct: Map<string, ProductImageRecord[]>
  ): ProductRecord {
    const cat = row.categories as Record<string, unknown> | null;
    const productId = row.id as string;
    const images = imagesByProduct.get(productId) || [];
    const primaryImage = images.find((img) => img.isPrimary) || images[0];

    return {
      id: productId,
      slug: row.slug as string,
      categoryId: row.category_id as string,
      categorySlug: (cat?.slug as string) || '',
      categoryName: (cat?.name as string) || '',
      name: row.name as string,
      shortDescription: (row.short_description as string) || '',
      description: (row.description as string) || '',
      priceEtb: Number(row.base_price_etb),
      isPriceConfirmed: row.is_price_confirmed !== false,
      imageUrl: primaryImage?.publicUrl || null,
      galleryImages: images.map((img) => img.publicUrl),
      isAvailable: Boolean(row.is_available),
      isFeatured: Boolean(row.is_featured),
      isArchived: Boolean(row.is_archived ?? false),
      ingredients: (row.ingredients as string | null) ?? null,
      nutritionalInfo: (row.nutritional_info as Record<string, string> | null) ?? null,
      allergens: Array.isArray(row.allergens) ? (row.allergens as string[]) : [],
      servingSuggestion: (row.serving_suggestion as string | null) ?? null,
      variants: variantsByProduct.get(productId) || [],
      images,
      createdAtIso: (row.created_at as string | undefined) || undefined,
      updatedAtIso: (row.updated_at as string | undefined) || undefined,
    };
  }

  private async hydrateProducts(
    productRows: Record<string, unknown>[]
  ): Promise<ProductRecord[]> {
    if (productRows.length === 0) return [];
    const supabase = this.requireAdmin();
    const productIds = productRows.map((p) => p.id as string);

    const [{ data: variantRows, error: varErr }, { data: imageRows, error: imgErr }] =
      await Promise.all([
        supabase
          .from('product_variants')
          .select('id, product_id, label, serving_note, price_etb, is_available, display_order')
          .in('product_id', productIds)
          .order('display_order', { ascending: true }),
        supabase
          .from('product_images')
          .select('id, product_id, storage_path, public_url, alt_text, is_primary, display_order')
          .in('product_id', productIds)
          .order('display_order', { ascending: true }),
      ]);

    if (varErr) {
      throw new AppError(500, 'DB_ERROR', 'Unable to fetch product variants.', varErr.message);
    }
    if (imgErr) {
      throw new AppError(500, 'DB_ERROR', 'Unable to fetch product images.', imgErr.message);
    }

    const variantsByProduct = new Map<string, ProductVariantRecord[]>();
    for (const v of variantRows || []) {
      const pid = v.product_id as string;
      const list = variantsByProduct.get(pid) || [];
      list.push({
        id: v.id as string,
        productId: pid,
        label: v.label as string,
        servingNote: (v.serving_note as string | null) ?? null,
        priceEtb: Number(v.price_etb),
        isAvailable: Boolean(v.is_available),
        displayOrder: Number(v.display_order ?? 0),
      });
      variantsByProduct.set(pid, list);
    }

    const imagesByProduct = new Map<string, ProductImageRecord[]>();
    for (const img of imageRows || []) {
      const pid = img.product_id as string;
      const list = imagesByProduct.get(pid) || [];
      list.push({
        id: img.id as string,
        productId: pid,
        storagePath: img.storage_path as string,
        publicUrl: img.public_url as string,
        altText: (img.alt_text as string) || '',
        isPrimary: Boolean(img.is_primary),
        displayOrder: Number(img.display_order ?? 0),
      });
      imagesByProduct.set(pid, list);
    }

    return productRows.map((row) =>
      this.mapProductRow(row, variantsByProduct, imagesByProduct)
    );
  }

  public async listProducts(filters?: {
    category?: string;
    searchQuery?: string;
    includeArchived?: boolean;
  }): Promise<ProductRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('products')
      .select(
        'id, category_id, slug, name, short_description, description, base_price_etb, is_price_confirmed, is_available, is_featured, is_archived, ingredients, nutritional_info, allergens, serving_suggestion, created_at, updated_at, categories(slug, name)'
      )
      .order('is_featured', { ascending: false })
      .order('name', { ascending: true });

    if (!filters?.includeArchived) {
      query = query.eq('is_archived', false);
    }

    if (filters?.searchQuery?.trim()) {
      const q = filters.searchQuery.trim();
      query = query.or(`name.ilike.%${q}%,short_description.ilike.%${q}%`);
    }

    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to fetch products.', error.message);
    }

    let products = await this.hydrateProducts((data || []) as Record<string, unknown>[]);
    if (filters?.category && filters.category !== 'all') {
      const rawTarget = filters.category.trim().toLowerCase();
      const target = CATEGORY_SLUG_ALIASES[rawTarget] || rawTarget;
      products = products.filter(
        (p) =>
          p.categorySlug.toLowerCase() === target ||
          p.categoryId.toLowerCase() === target
      );
    }

    return products;
  }

  public async listProductsByCategoryId(categoryId: string): Promise<ProductRecord[]> {
    const supabase = this.requireAdmin();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(categoryId);
    const resolvedSlug = CATEGORY_SLUG_ALIASES[categoryId.trim().toLowerCase()] || categoryId;
    const { data: catRow } = await supabase
      .from('categories')
      .select('id, slug')
      .eq(isUuid ? 'id' : 'slug', isUuid ? categoryId : resolvedSlug)
      .maybeSingle();

    if (!catRow) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Requested product category was not found.');
    }

    return this.listProducts({ category: catRow.slug as string });
  }

  public async getProductByIdOrSlug(idOrSlug: string): Promise<ProductRecord | null> {
    const supabase = this.requireAdmin();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(idOrSlug);
    const target = isUuid
      ? idOrSlug
      : PRODUCT_SLUG_ALIASES[idOrSlug.trim().toLowerCase()] || idOrSlug.trim().toLowerCase();

    const { data, error } = await supabase
      .from('products')
      .select(
        'id, category_id, slug, name, short_description, description, base_price_etb, is_price_confirmed, is_available, is_featured, is_archived, ingredients, nutritional_info, allergens, serving_suggestion, created_at, updated_at, categories(slug, name)'
      )
      .eq(isUuid ? 'id' : 'slug', target)
      .maybeSingle();

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to fetch product details.', error.message);
    }
    if (!data) return null;

    const hydrated = await this.hydrateProducts([data as Record<string, unknown>]);
    return hydrated[0] || null;
  }

  public async createProduct(
    input: CreateProductInput,
    actorUserId: string
  ): Promise<ProductRecord> {
    const supabase = this.requireAdmin();
    const slug = slugifyText(input.slug || input.name);

    const { data, error } = await supabase
      .from('products')
      .insert({
        category_id: input.categoryId,
        slug,
        name: input.name.trim(),
        short_description: input.shortDescription.trim(),
        description: input.description.trim(),
        base_price_etb: Number(input.priceEtb.toFixed(2)),
        is_price_confirmed: input.isPriceConfirmed ?? true,
        is_available: input.isAvailable,
        is_featured: input.isFeatured,
        is_archived: false,
        ingredients: input.ingredients?.trim() || null,
        nutritional_info: input.nutritionalInfo ?? null,
        allergens: input.allergens || [],
        serving_suggestion: input.servingSuggestion?.trim() || null,
      })
      .select('id')
      .single();

    if (error || !data) {
      const status = error?.code === '23505' ? 409 : 500;
      throw new AppError(status, 'PRODUCT_CREATE_FAILED', error?.message || 'Unable to create product.');
    }

    const productId = data.id as string;
    if (input.variants && input.variants.length > 0) {
      await supabase.from('product_variants').insert(
        input.variants.map((v, idx) => ({
          product_id: productId,
          label: v.label.trim(),
          serving_note: v.servingNote?.trim() || null,
          price_etb: Number(v.priceEtb.toFixed(2)),
          is_available: v.isAvailable,
          display_order: v.displayOrder ?? idx + 1,
        }))
      );
    }

    await this.logActivity({
      actorUserId,
      action: 'product.created',
      entityType: 'product',
      entityId: productId,
      metadata: { name: input.name, priceEtb: input.priceEtb },
    });

    const loaded = await this.getProductByIdOrSlug(productId);
    return loaded!;
  }

  public async updateProduct(
    id: string,
    input: UpdateProductInput,
    actorUserId: string
  ): Promise<ProductRecord> {
    const supabase = this.requireAdmin();
    const patch: Record<string, unknown> = {};
    if (input.categoryId !== undefined) patch.category_id = input.categoryId;
    if (input.slug !== undefined) patch.slug = slugifyText(input.slug);
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.shortDescription !== undefined) patch.short_description = input.shortDescription.trim();
    if (input.description !== undefined) patch.description = input.description.trim();
    if (input.priceEtb !== undefined) patch.base_price_etb = Number(input.priceEtb.toFixed(2));
    if (input.isPriceConfirmed !== undefined) patch.is_price_confirmed = input.isPriceConfirmed;
    if (input.isAvailable !== undefined) patch.is_available = input.isAvailable;
    if (input.isFeatured !== undefined) patch.is_featured = input.isFeatured;
    if (input.isArchived !== undefined) patch.is_archived = input.isArchived;
    if (input.ingredients !== undefined) patch.ingredients = input.ingredients?.trim() || null;
    if (input.nutritionalInfo !== undefined) patch.nutritional_info = input.nutritionalInfo ?? null;
    if (input.allergens !== undefined) patch.allergens = input.allergens;
    if (input.servingSuggestion !== undefined) {
      patch.serving_suggestion = input.servingSuggestion?.trim() || null;
    }

    if (Object.keys(patch).length > 0) {
      const { error } = await supabase.from('products').update(patch).eq('id', id);
      if (error) {
        throw new AppError(500, 'DB_ERROR', 'Unable to update product.', error.message);
      }
    }

    if (input.variants !== undefined) {
      await supabase.from('product_variants').delete().eq('product_id', id);
      if (input.variants.length > 0) {
        await supabase.from('product_variants').insert(
          input.variants.map((v, idx) => ({
            product_id: id,
            label: v.label.trim(),
            serving_note: v.servingNote?.trim() || null,
            price_etb: Number(v.priceEtb.toFixed(2)),
            is_available: v.isAvailable,
            display_order: v.displayOrder ?? idx + 1,
          }))
        );
      }
    }

    await this.logActivity({
      actorUserId,
      action: 'product.updated',
      entityType: 'product',
      entityId: id,
      metadata: patch,
    });

    const loaded = await this.getProductByIdOrSlug(id);
    if (!loaded) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
    }
    return loaded;
  }

  public async archiveOrDeleteProduct(
    id: string,
    mode: 'archive' | 'delete',
    actorUserId: string
  ): Promise<{ archived: boolean; deleted: boolean }> {
    const supabase = this.requireAdmin();
    const { data: usedRows } = await supabase
      .from('order_items')
      .select('id')
      .eq('product_id', id)
      .limit(1);

    const isReferenced = Boolean(usedRows && usedRows.length > 0);
    if (mode === 'archive' || isReferenced) {
      await supabase
        .from('products')
        .update({ is_archived: true, is_available: false, is_featured: false })
        .eq('id', id);

      await this.logActivity({
        actorUserId,
        action: 'product.archived',
        entityType: 'product',
        entityId: id,
        metadata: { reason: isReferenced ? 'referenced_by_orders' : 'manual_archive' },
      });
      return { archived: true, deleted: false };
    }

    const { error } = await supabase.from('products').delete().eq('id', id);
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to delete product.', error.message);
    }

    await this.logActivity({
      actorUserId,
      action: 'product.deleted',
      entityType: 'product',
      entityId: id,
      metadata: {},
    });
    return { archived: false, deleted: true };
  }

  public async attachProductImage(params: {
    productId: string;
    storagePath: string;
    publicUrl: string;
    altText: string;
    isPrimary: boolean;
  }): Promise<ProductImageRecord> {
    const supabase = this.requireAdmin();
    if (params.isPrimary) {
      await supabase
        .from('product_images')
        .update({ is_primary: false })
        .eq('product_id', params.productId);
    }

    const { data, error } = await supabase
      .from('product_images')
      .insert({
        product_id: params.productId,
        storage_path: params.storagePath,
        public_url: params.publicUrl,
        alt_text: params.altText,
        is_primary: params.isPrimary,
      })
      .select('id, product_id, storage_path, public_url, alt_text, is_primary, display_order')
      .single();

    if (error || !data) {
      throw new AppError(500, 'DB_ERROR', 'Unable to save product image metadata.', error?.message);
    }

    return {
      id: data.id as string,
      productId: data.product_id as string,
      storagePath: data.storage_path as string,
      publicUrl: data.public_url as string,
      altText: (data.alt_text as string) || '',
      isPrimary: Boolean(data.is_primary),
      displayOrder: Number(data.display_order ?? 0),
    };
  }

  // -------------------------------------------------------------------------
  // Auth & Staff
  // -------------------------------------------------------------------------
  private async fetchUserContextById(userId: string): Promise<AuthUserContext | null> {
    const supabase = this.requireAdmin();
    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('id, email, full_name, phone, is_active')
      .eq('id', userId)
      .maybeSingle();

    if (profErr) {
      throw new AppError(500, 'DB_ERROR', 'Unable to load user profile.', profErr.message);
    }
    if (!profile) return null;

    const { data: roleRows, error: roleErr } = await supabase
      .from('user_roles')
      .select('roles(code)')
      .eq('user_id', userId);

    if (roleErr) {
      throw new AppError(500, 'DB_ERROR', 'Unable to load user roles.', roleErr.message);
    }

    const roles: RoleCode[] = [];
    for (const r of roleRows || []) {
      const code = (r.roles as { code?: RoleCode } | null)?.code;
      if (code && !roles.includes(code)) {
        roles.push(code);
      }
    }
    if (roles.length === 0) roles.push('customer');

    return {
      id: profile.id as string,
      email: profile.email as string,
      fullName: (profile.full_name as string) || '',
      phone: (profile.phone as string | null) ?? null,
      roles,
      isActive: Boolean(profile.is_active),
    };
  }

  public async registerUser(params: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
  }): Promise<AuthSessionResult> {
    const authClient = this.requireAuthClient();
    const { data, error } = await authClient.auth.signUp({
      email: params.email.trim().toLowerCase(),
      password: params.password,
      options: {
        data: {
          full_name: params.fullName.trim(),
          phone: params.phone?.trim() || null,
        },
      },
    });

    if (error) {
      const status = error.message.toLowerCase().includes('already') ? 409 : 400;
      throw new AppError(status, 'AUTH_REGISTER_FAILED', error.message);
    }
    if (!data.user) {
      throw new AppError(500, 'AUTH_REGISTER_FAILED', 'User registration failed.');
    }

    if (params.phone) {
      const admin = this.requireAdmin();
      await admin
        .from('profiles')
        .update({ phone: params.phone.trim(), full_name: params.fullName.trim() })
        .eq('id', data.user.id);
    }

    const profileContext = (await this.fetchUserContextById(data.user.id)) || {
      id: data.user.id,
      email: data.user.email || params.email.trim().toLowerCase(),
      fullName: params.fullName.trim(),
      phone: params.phone?.trim() || null,
      roles: ['customer'],
      isActive: true,
    };

    return {
      accessToken: data.session?.access_token || '',
      refreshToken: data.session?.refresh_token || null,
      expiresInSeconds: data.session?.expires_in || 3600,
      user: profileContext,
    };
  }

  public async loginUser(params: {
    email: string;
    password: string;
  }): Promise<AuthSessionResult> {
    const authClient = this.requireAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({
      email: params.email.trim().toLowerCase(),
      password: params.password,
    });

    if (error || !data.user || !data.session) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email address or password.');
    }

    const context = await this.fetchUserContextById(data.user.id);
    if (!context || !context.isActive) {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'Account is inactive or unavailable.');
    }

    return {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token || null,
      expiresInSeconds: data.session.expires_in || 3600,
      user: context,
    };
  }

  public async logoutUser(accessToken: string): Promise<void> {
    const admin = this.requireAdmin();
    const { data } = await admin.auth.getUser(accessToken);
    if (data.user) {
      await admin.auth.admin.signOut(data.user.id, 'local').catch(() => undefined);
    }
  }

  public async requestPasswordReset(params: {
    email: string;
    redirectTo?: string;
  }): Promise<void> {
    const authClient = this.requireAuthClient();
    await authClient.auth.resetPasswordForEmail(
      params.email.trim().toLowerCase(),
      params.redirectTo ? { redirectTo: params.redirectTo } : undefined
    );
  }

  public async verifyAccessToken(accessToken: string): Promise<AuthUserContext | null> {
    const admin = this.requireAdmin();
    const { data, error } = await admin.auth.getUser(accessToken);
    if (error || !data.user) return null;
    const context = await this.fetchUserContextById(data.user.id);
    if (!context || !context.isActive) return null;
    return context;
  }

  public async getProfileByUserId(userId: string): Promise<AuthUserContext | null> {
    return this.fetchUserContextById(userId);
  }

  public async updateProfileByUserId(
    userId: string,
    updates: { fullName: string; phone: string | null }
  ): Promise<AuthUserContext> {
    const supabase = this.requireAdmin();
    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: updates.fullName.trim(),
        phone: updates.phone ? updates.phone.trim() : null,
      })
      .eq('id', userId);

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to update profile.', error.message);
    }

    const updated = await this.fetchUserContextById(userId);
    if (!updated) {
      throw new AppError(404, 'PROFILE_NOT_FOUND', 'Profile not found.');
    }
    return updated;
  }

  public async listStaffMembers(): Promise<StaffMemberRecord[]> {
    const supabase = this.requireAdmin();
    const { data: profiles, error } = await supabase
      .from('profiles')
      .select('id, email, full_name, phone, is_active, created_at')
      .order('created_at', { ascending: true });

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to load staff roster.', error.message);
    }

    const { data: userRoles } = await supabase
      .from('user_roles')
      .select('user_id, roles(code)');

    const roleMap = new Map<string, RoleCode[]>();
    for (const ur of userRoles || []) {
      const uid = ur.user_id as string;
      const code = (ur.roles as { code?: RoleCode } | null)?.code;
      if (code) {
        const arr = roleMap.get(uid) || [];
        if (!arr.includes(code)) arr.push(code);
        roleMap.set(uid, arr);
      }
    }

    return (profiles || []).map((p) => ({
      id: p.id as string,
      email: p.email as string,
      fullName: (p.full_name as string) || '',
      phone: (p.phone as string | null) ?? null,
      roles: roleMap.get(p.id as string) || ['customer'],
      isActive: Boolean(p.is_active),
      createdAtIso: p.created_at as string,
    }));
  }

  public async createStaffMember(
    params: {
      email: string;
      password: string;
      fullName: string;
      phone?: string | null;
      roles: RoleCode[];
    },
    actorUserId: string
  ): Promise<StaffMemberRecord> {
    const admin = this.requireAdmin();
    const { data, error } = await admin.auth.admin.createUser({
      email: params.email.trim().toLowerCase(),
      password: params.password,
      email_confirm: true,
      user_metadata: {
        full_name: params.fullName.trim(),
        phone: params.phone?.trim() || null,
      },
    });

    if (error || !data.user) {
      throw new AppError(400, 'STAFF_CREATE_FAILED', error?.message || 'Unable to create staff account.');
    }

    const updated = await this.updateStaffMember(
      data.user.id,
      {
        fullName: params.fullName,
        phone: params.phone ?? null,
        roles: params.roles,
        isActive: true,
      },
      actorUserId
    );
    return updated;
  }

  public async updateStaffMember(
    userId: string,
    updates: { roles?: RoleCode[]; isActive?: boolean; fullName?: string; phone?: string | null },
    actorUserId: string
  ): Promise<StaffMemberRecord> {
    if (
      userId === actorUserId &&
      updates.roles &&
      !updates.roles.includes('owner_super_admin')
    ) {
      throw new AppError(
        409,
        'CANNOT_DEMOTE_SELF',
        'Owner / Super Admin cannot remove their own owner role.'
      );
    }
    if (userId === actorUserId && updates.isActive === false) {
      throw new AppError(409, 'CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own active account.');
    }

    const supabase = this.requireAdmin();
    const patch: Record<string, unknown> = {};
    if (updates.fullName !== undefined) patch.full_name = updates.fullName.trim();
    if (updates.phone !== undefined) patch.phone = updates.phone ? updates.phone.trim() : null;
    if (updates.isActive !== undefined) patch.is_active = updates.isActive;

    if (Object.keys(patch).length > 0) {
      await supabase.from('profiles').update(patch).eq('id', userId);
    }

    if (updates.roles && updates.roles.length > 0) {
      const { data: roleRows } = await supabase
        .from('roles')
        .select('id, code')
        .in('code', updates.roles);

      await supabase.from('user_roles').delete().eq('user_id', userId);
      if (roleRows && roleRows.length > 0) {
        await supabase.from('user_roles').insert(
          roleRows.map((r) => ({
            user_id: userId,
            role_id: r.id,
            assigned_by: actorUserId,
          }))
        );
      }
    }

    await this.logActivity({
      actorUserId,
      action: 'staff.updated',
      entityType: 'profile',
      entityId: userId,
      metadata: updates,
    });

    const roster = await this.listStaffMembers();
    const found = roster.find((s) => s.id === userId);
    if (!found) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Staff member was not found.');
    }
    return found;
  }

  // -------------------------------------------------------------------------
  // Customers
  // -------------------------------------------------------------------------
  private mapCustomerRow(
    row: Record<string, unknown>,
    addresses: CustomerAddressRecord[] = []
  ): CustomerRecord {
    const rawPrefs = (row.contact_preferences as Record<string, unknown> | null) || {};
    return {
      id: row.id as string,
      profileId: (row.profile_id as string | null) ?? null,
      fullName: row.full_name as string,
      phone: row.phone as string,
      email: (row.email as string | null) ?? null,
      notes: (row.notes as string | null) ?? null,
      status: ((row.status as string) === 'inactive' ? 'inactive' : 'active'),
      contactPreferences: {
        allowPhoneContact: rawPrefs.allowPhoneContact !== false,
        allowEmailContact: Boolean(rawPrefs.allowEmailContact),
      },
      addresses,
      isDemo: Boolean(row.is_demo),
      createdAtIso: row.created_at as string,
      updatedAtIso: row.updated_at as string,
    };
  }

  public async createCustomer(input: {
    profileId?: string | null;
    fullName: string;
    phone: string;
    email?: string | null;
    notes?: string | null;
  }): Promise<CustomerRecord> {
    const supabase = this.requireAdmin();
    const { data, error } = await supabase
      .from('customers')
      .insert({
        profile_id: input.profileId ?? null,
        full_name: input.fullName.trim(),
        phone: input.phone.trim(),
        email: input.email ? input.email.trim().toLowerCase() : null,
        notes: input.notes?.trim() || null,
        status: 'active',
        contact_preferences: {
          allowPhoneContact: true,
          allowEmailContact: Boolean(input.email),
        },
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(500, 'DB_ERROR', 'Unable to create customer record.', error?.message);
    }

    return this.mapCustomerRow(data as Record<string, unknown>, []);
  }

  public async getCustomerById(id: string): Promise<CustomerRecord | null> {
    const supabase = this.requireAdmin();
    const [{ data, error }, { data: addrRows }] = await Promise.all([
      supabase.from('customers').select('*').eq('id', id).maybeSingle(),
      supabase.from('customer_addresses').select('*').eq('customer_id', id),
    ]);

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to retrieve customer.', error.message);
    }
    if (!data) return null;

    const addresses: CustomerAddressRecord[] = (addrRows || []).map((a) => ({
      id: a.id as string,
      label: (a.label as string) || 'Address',
      addressLine: a.address_line as string,
      landmark: (a.landmark as string | null) ?? null,
      city: (a.city as string) || 'Addis Ababa',
      isDefault: Boolean(a.is_default),
    }));

    return this.mapCustomerRow(data as Record<string, unknown>, addresses);
  }

  public async updateCustomer(
    id: string,
    updates: Partial<{
      fullName: string;
      phone: string;
      email: string | null;
      notes: string | null;
      status: 'active' | 'inactive';
      contactPreferences: Partial<CustomerContactPreferences>;
    }>,
    actorUserId?: string
  ): Promise<CustomerRecord> {
    const supabase = this.requireAdmin();
    const existing = await this.getCustomerById(id);
    if (!existing) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer record not found.');
    }

    const patch: Record<string, unknown> = {};
    if (updates.fullName !== undefined) patch.full_name = updates.fullName.trim();
    if (updates.phone !== undefined) patch.phone = updates.phone.trim();
    if (updates.email !== undefined) {
      patch.email = updates.email ? updates.email.trim().toLowerCase() : null;
    }
    if (updates.notes !== undefined) patch.notes = updates.notes?.trim() || null;
    if (updates.status !== undefined) patch.status = updates.status;
    if (updates.contactPreferences !== undefined) {
      patch.contact_preferences = {
        ...existing.contactPreferences,
        ...updates.contactPreferences,
      };
    }

    const { data, error } = await supabase
      .from('customers')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to update customer record.', error.message);
    }
    if (!data) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer record not found.');
    }

    const updated = this.mapCustomerRow(data as Record<string, unknown>, existing.addresses);
    if (actorUserId) {
      await this.logActivity({
        actorUserId,
        action: 'customer.updated',
        module: 'customers',
        entityType: 'customer',
        entityId: id,
        previousValue: {
          fullName: existing.fullName,
          phone: existing.phone,
          email: existing.email,
          status: existing.status,
          contactPreferences: existing.contactPreferences,
        },
        newValue: {
          fullName: updated.fullName,
          phone: updated.phone,
          email: updated.email,
          status: updated.status,
          contactPreferences: updated.contactPreferences,
        },
      });
    }
    return updated;
  }

  public async listCustomerSummaries(search?: string): Promise<CustomerSummaryRecord[]> {
    const supabase = this.requireAdmin();
    const [{ data: custRows, error }, { data: orderRows }, { data: addrRows }] = await Promise.all([
      supabase.from('customers').select('*').order('created_at', { ascending: false }),
      supabase.from('orders').select('customer_id, user_id, total_etb, status, created_at'),
      supabase.from('customer_addresses').select('*'),
    ]);

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to list customers.', error.message);
    }

    const addrMap = new Map<string, CustomerAddressRecord[]>();
    for (const a of addrRows || []) {
      const cid = a.customer_id as string;
      const list = addrMap.get(cid) || [];
      list.push({
        id: a.id as string,
        label: (a.label as string) || 'Address',
        addressLine: a.address_line as string,
        landmark: (a.landmark as string | null) ?? null,
        city: (a.city as string) || 'Addis Ababa',
        isDefault: Boolean(a.is_default),
      });
      addrMap.set(cid, list);
    }

    let summaries: CustomerSummaryRecord[] = (custRows || []).map((c) => {
      const base = this.mapCustomerRow(c as Record<string, unknown>, addrMap.get(c.id as string) || []);
      const custOrders = (orderRows || []).filter(
        (o) => o.customer_id === c.id || (c.profile_id && o.user_id === c.profile_id)
      );
      const totalSpendingEtb = Number(
        custOrders
          .filter((o) => o.status !== 'cancelled')
          .reduce((sum, o) => sum + Number(o.total_etb || 0), 0)
          .toFixed(2)
      );
      const dates = custOrders.map((o) => o.created_at as string).sort((a, b) => b.localeCompare(a));
      const customerSegment: CustomerSummaryRecord['customerSegment'] =
        custOrders.length === 0 ? 'no_orders' : custOrders.length === 1 ? 'new' : 'returning';

      return {
        ...base,
        isRegistered: Boolean(c.profile_id),
        customerSegment,
        totalOrders: custOrders.length,
        totalSpendingEtb,
        lastOrderDateIso: dates[0] || null,
      };
    });

    if (search?.trim()) {
      const q = search.trim().toLowerCase();
      summaries = summaries.filter(
        (c) =>
          c.id.toLowerCase().includes(q) ||
          c.fullName.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.email && c.email.toLowerCase().includes(q))
      );
    }

    return summaries;
  }

  public async associateGuestCustomer(
    params: {
      guestCustomerId: string;
      targetCustomerId: string;
      verificationNote: string;
    },
    actorUserId: string
  ): Promise<{ targetCustomer: CustomerSummaryRecord; reassignedOrdersCount: number }> {
    const supabase = this.requireAdmin();
    if (params.guestCustomerId === params.targetCustomerId) {
      throw new AppError(400, 'INVALID_ASSOCIATION', 'Source and target customer cannot be identical.');
    }

    const [guest, target] = await Promise.all([
      this.getCustomerById(params.guestCustomerId),
      this.getCustomerById(params.targetCustomerId),
    ]);

    if (!guest || !target) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer record not found.');
    }
    if (guest.profileId) {
      throw new AppError(
        409,
        'SOURCE_IS_REGISTERED',
        'Only guest customer records without a registered profile can be associated into another account.'
      );
    }

    const { data: reassignedOrders } = await supabase
      .from('orders')
      .update({
        customer_id: target.id,
        ...(target.profileId ? { user_id: target.profileId } : {}),
      })
      .eq('customer_id', guest.id)
      .select('id');

    await supabase
      .from('promotion_usage')
      .update({ customer_id: target.id })
      .eq('customer_id', guest.id);

    for (const addr of guest.addresses) {
      if (!target.addresses.some((a) => a.addressLine === addr.addressLine)) {
        await supabase.from('customer_addresses').insert({
          customer_id: target.id,
          label: addr.label,
          address_line: addr.addressLine,
          landmark: addr.landmark,
          city: addr.city,
          is_default: false,
        });
      }
    }

    const updatedNote = [
      guest.notes,
      `[Associated into customer ${target.id} (${target.fullName}) — ${params.verificationNote.trim()}]`,
    ]
      .filter(Boolean)
      .join(' ');

    await supabase
      .from('customers')
      .update({ status: 'inactive', notes: updatedNote })
      .eq('id', guest.id);

    const reassignedOrdersCount = reassignedOrders?.length ?? 0;

    await this.logActivity({
      actorUserId,
      action: 'customer.guest_associated',
      module: 'customers',
      entityType: 'customer',
      entityId: target.id,
      previousValue: { guestCustomerId: guest.id, guestPhone: guest.phone },
      newValue: {
        targetCustomerId: target.id,
        reassignedOrdersCount,
        verificationNote: params.verificationNote.trim(),
      },
    });

    const summaries = await this.listCustomerSummaries();
    const updatedTarget = summaries.find((s) => s.id === target.id)!;
    return { targetCustomer: updatedTarget, reassignedOrdersCount };
  }

  // -------------------------------------------------------------------------
  // Orders
  // -------------------------------------------------------------------------
  private async hydrateOrder(row: Record<string, unknown>): Promise<OrderRecordInternal> {
    const supabase = this.requireAdmin();
    const orderId = row.id as string;

    const [{ data: itemRows, error: itemErr }, { data: historyRows, error: histErr }, payments] =
      await Promise.all([
        supabase
          .from('order_items')
          .select(
            'id, product_id, variant_id, product_name_snapshot, variant_label_snapshot, unit_price_etb_snapshot, quantity, line_total_etb'
          )
          .eq('order_id', orderId)
          .order('created_at', { ascending: true }),
        supabase
          .from('order_status_history')
          .select('id, from_status, to_status, changed_by, note, created_at')
          .eq('order_id', orderId)
          .order('created_at', { ascending: true }),
        this.listPayments({ orderId }),
      ]);

    if (itemErr) {
      throw new AppError(500, 'DB_ERROR', 'Unable to fetch order items.', itemErr.message);
    }
    if (histErr) {
      throw new AppError(500, 'DB_ERROR', 'Unable to fetch order status history.', histErr.message);
    }

    const fulfillmentMethod = row.fulfillment_method as 'pickup' | 'delivery';

    const items: OrderItemSnapshotRecord[] = (itemRows || []).map((it) => ({
      id: it.id as string,
      productId: (it.product_id as string | null) ?? null,
      variantId: (it.variant_id as string | null) ?? null,
      productName: it.product_name_snapshot as string,
      variantLabel: (it.variant_label_snapshot as string | null) ?? null,
      unitPriceEtb: Number(it.unit_price_etb_snapshot),
      quantity: Number(it.quantity),
      lineTotalEtb: Number(it.line_total_etb),
    }));

    const statusHistory: OrderStatusHistoryRecord[] = (historyRows || []).map((h) => {
      const toStatus = h.to_status as OrderStatus;
      return {
        id: h.id as string,
        fromStatus: (h.from_status as OrderStatus | null) ?? null,
        toStatus,
        label: formatStatusLabel(toStatus),
        changedBy: (h.changed_by as string | null) ?? null,
        timestampIso: h.created_at as string,
        note: (h.note as string | null) ?? null,
      };
    });

    return {
      id: orderId,
      orderReference: row.order_reference as string,
      trackingToken: row.tracking_token as string,
      idempotencyKey: (row.idempotency_key as string | null) ?? null,
      customerId: (row.customer_id as string | null) ?? null,
      userId: (row.user_id as string | null) ?? null,
      guestName: row.guest_name as string,
      guestPhone: row.guest_phone as string,
      guestEmail: (row.guest_email as string | null) ?? null,
      fulfillmentMethod,
      fulfillmentLabel: formatFulfillmentLabel(fulfillmentMethod),
      deliveryAddress: (row.delivery_address as string | null) ?? null,
      preferredTime: (row.preferred_time as string | null) ?? null,
      customerNotes: (row.customer_notes as string | null) ?? null,
      promotionId: (row.promotion_id as string | null) ?? null,
      promotionSnapshot: (row.promotion_snapshot as OrderPromotionSnapshot | null) ?? null,
      subtotalEtb: Number(row.subtotal_etb),
      deliveryFeeEtb: Number(row.delivery_fee_etb),
      discountEtb: Number(row.discount_etb),
      totalEtb: Number(row.total_etb),
      currency: 'ETB',
      status: row.status as OrderStatus,
      paymentStatus: row.payment_status as OrderPaymentStatus,
      isDemo: Boolean(row.is_demo),
      createdAtIso: row.created_at as string,
      updatedAtIso: row.updated_at as string,
      items,
      statusHistory,
      payments,
      paymentMethodsSummary: computePaymentMethodsSummary(payments),
    };
  }

  public async validatePromotion(params: {
    code: string;
    items: { productId: string; variantId?: string | null; quantity: number }[];
    fulfillmentMethod?: FulfillmentMethod;
    customerId?: string | null;
    phoneNumber?: string | null;
  }): Promise<PromotionValidationResult> {
    const supabase = this.requireAdmin();
    const products = await this.listProducts({ includeArchived: false });
    const resolvedItems: Array<{
      product: ProductRecord;
      unitPriceEtb: number;
      quantity: number;
      lineTotalEtb: number;
    }> = [];
    let subtotalEtb = 0;

    for (const item of params.items) {
      const target = item.productId.trim().toLowerCase();
      const aliased = PRODUCT_SLUG_ALIASES[target] || target;
      const product = products.find(
        (p) => p.id.toLowerCase() === target || p.slug.toLowerCase() === aliased
      );
      if (!product || !product.isAvailable) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', `Product "${item.productId}" is unavailable.`);
      }
      let unitPriceEtb = product.priceEtb;
      if (item.variantId) {
        const variant = product.variants.find((v) => v.id === item.variantId);
        if (!variant || !variant.isAvailable) {
          throw new AppError(404, 'VARIANT_NOT_FOUND', `Option for ${product.name} is unavailable.`);
        }
        unitPriceEtb = variant.priceEtb;
      }
      const lineTotalEtb = Number((unitPriceEtb * item.quantity).toFixed(2));
      subtotalEtb = Number((subtotalEtb + lineTotalEtb).toFixed(2));
      resolvedItems.push({ product, unitPriceEtb, quantity: item.quantity, lineTotalEtb });
    }

    const { data: orderSettingRow } = await supabase
      .from('system_settings')
      .select('setting_value')
      .eq('setting_key', 'order_settings')
      .maybeSingle();
    const configuredDeliveryFee = Number(
      (orderSettingRow?.setting_value as Record<string, unknown> | null)?.defaultDeliveryFeeEtb ?? 0
    );
    const deliveryFeeEtb = params.fulfillmentMethod === 'delivery' ? configuredDeliveryFee : 0;

    const code = params.code.trim().toUpperCase();
    const promos = await this.listPromotions();
    const promo = promos.find((p) => p.code.toUpperCase() === code && p.isActive);
    const nowMs = Date.now();

    const fail = (message: string): PromotionValidationResult => ({
      valid: false,
      promotionId: null,
      code,
      name: null,
      promotionType: null,
      discountType: null,
      discountValue: null,
      subtotalEtb,
      eligibleSubtotalEtb: 0,
      discountEtb: 0,
      deliveryFeeEtb,
      estimatedTotalEtb: Number((subtotalEtb + deliveryFeeEtb).toFixed(2)),
      message,
    });

    if (
      !promo ||
      (promo.startsAtIso && new Date(promo.startsAtIso).getTime() > nowMs) ||
      (promo.endsAtIso && new Date(promo.endsAtIso).getTime() < nowMs) ||
      (promo.maxUses !== null && promo.usesCount >= promo.maxUses)
    ) {
      return fail('Promotion code is invalid or expired.');
    }

    if (subtotalEtb < promo.minOrderEtb) {
      return fail(`Minimum order of ${promo.minOrderEtb} ETB is required for code ${promo.code}.`);
    }

    if (promo.maxUsesPerCustomer !== null) {
      let targetCustomerId = params.customerId ?? null;
      if (!targetCustomerId && params.phoneNumber?.trim()) {
        const { data: custRow } = await supabase
          .from('customers')
          .select('id')
          .eq('phone', params.phoneNumber.trim())
          .limit(1)
          .maybeSingle();
        targetCustomerId = (custRow?.id as string | undefined) ?? null;
      }
      if (targetCustomerId) {
        const { count } = await supabase
          .from('promotion_usage')
          .select('id', { count: 'exact', head: true })
          .eq('promotion_id', promo.id)
          .eq('customer_id', targetCustomerId);
        if ((count ?? 0) >= promo.maxUsesPerCustomer) {
          return fail(
            `This promotion can only be used ${promo.maxUsesPerCustomer} time(s) per customer.`
          );
        }
      }
    }

    let eligibleSubtotalEtb = subtotalEtb;
    if (promo.applicableProductIds.length > 0 || promo.applicableCategoryIds.length > 0) {
      eligibleSubtotalEtb = Number(
        resolvedItems
          .filter(
            (row) =>
              promo.applicableProductIds.includes(row.product.id) ||
              promo.applicableCategoryIds.includes(row.product.categoryId)
          )
          .reduce((acc, row) => acc + row.lineTotalEtb, 0)
          .toFixed(2)
      );
      if (eligibleSubtotalEtb <= 0) {
        return fail(`Promotion ${promo.code} does not apply to the items in your bag.`);
      }
    }

    let discountEtb =
      promo.discountType === 'percentage'
        ? Number(((eligibleSubtotalEtb * promo.discountValue) / 100).toFixed(2))
        : Number(Math.min(eligibleSubtotalEtb, promo.discountValue).toFixed(2));

    if (promo.maxDiscountEtb !== null && promo.maxDiscountEtb >= 0) {
      discountEtb = Math.min(discountEtb, promo.maxDiscountEtb);
    }
    discountEtb = Math.min(subtotalEtb, Math.max(0, Number(discountEtb.toFixed(2))));

    return {
      valid: true,
      promotionId: promo.id,
      code: promo.code,
      name: promo.name,
      promotionType: promo.promotionType,
      discountType: promo.discountType,
      discountValue: promo.discountValue,
      subtotalEtb,
      eligibleSubtotalEtb,
      discountEtb,
      deliveryFeeEtb,
      estimatedTotalEtb: Math.max(0, Number((subtotalEtb - discountEtb + deliveryFeeEtb).toFixed(2))),
      message: `Promotion "${promo.code}" applied (-${discountEtb.toFixed(2)} ETB).`,
    };
  }

  public async createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
    const supabase = this.requireAdmin();

    let customerId: string | null = null;
    if (input.userId) {
      const { data: existingCust } = await supabase
        .from('customers')
        .select('id')
        .eq('profile_id', input.userId)
        .maybeSingle();
      if (existingCust) {
        customerId = existingCust.id as string;
      }
    }
    if (!customerId) {
      const { data: guestCust } = await supabase
        .from('customers')
        .select('id')
        .is('profile_id', null)
        .eq('phone', input.phoneNumber.trim())
        .limit(1)
        .maybeSingle();
      if (guestCust) {
        customerId = guestCust.id as string;
      }
    }
    if (!customerId) {
      const customer = await this.createCustomer({
        profileId: input.userId ?? null,
        fullName: input.customerName,
        phone: input.phoneNumber,
        email: input.email ?? null,
      });
      customerId = customer.id;
    }

    if (input.fulfillmentMethod === 'delivery' && input.deliveryAddress?.trim()) {
      const { data: existingAddrs } = await supabase
        .from('customer_addresses')
        .select('id, address_line')
        .eq('customer_id', customerId);
      const trimmedAddr = input.deliveryAddress.trim();
      if (!existingAddrs?.some((a) => a.address_line === trimmedAddr)) {
        await supabase.from('customer_addresses').insert({
          customer_id: customerId,
          label: !existingAddrs || existingAddrs.length === 0 ? 'Primary Delivery Address' : 'Saved Address',
          address_line: trimmedAddr,
          city: 'Addis Ababa',
          is_default: !existingAddrs || existingAddrs.length === 0,
        });
      }
    }

    const year = new Date().getUTCFullYear();
    const randomSuffix = crypto.randomInt(100000, 999999);
    const orderReference = `LSO-${year}-${randomSuffix}`;
    const trackingToken = crypto.randomBytes(16).toString('hex');

    const { data: rpcResult, error: rpcErr } = await supabase.rpc('create_lusso_order_tx', {
      p_order_reference: orderReference,
      p_tracking_token: trackingToken,
      p_idempotency_key: input.idempotencyKey || null,
      p_user_id: input.userId || null,
      p_customer_id: customerId,
      p_guest_name: input.customerName.trim(),
      p_guest_phone: input.phoneNumber.trim(),
      p_guest_email: input.email || null,
      p_fulfillment_method: input.fulfillmentMethod,
      p_delivery_address:
        input.fulfillmentMethod === 'delivery' ? input.deliveryAddress || null : null,
      p_preferred_time: input.preferredTime || null,
      p_customer_notes: input.customerNotes || null,
      p_promotion_code: input.promotionCode || null,
      p_items: input.items.map((item) => ({
        productId: item.productId,
        variantId: item.variantId || null,
        quantity: item.quantity,
      })),
    });

    if (rpcErr) {
      const msg = rpcErr.message || 'Unable to process order.';
      if (msg.includes('PRODUCT_NOT_FOUND') || msg.includes('VARIANT_NOT_FOUND')) {
        throw new AppError(404, 'ITEM_NOT_FOUND', msg);
      }
      if (msg.includes('PRODUCT_UNAVAILABLE') || msg.includes('VARIANT_UNAVAILABLE')) {
        throw new AppError(409, 'ITEM_UNAVAILABLE', msg);
      }
      if (
        msg.includes('INVALID_QUANTITY') ||
        msg.includes('ORDER_EMPTY') ||
        msg.includes('INVALID_PROMOTION') ||
        msg.includes('PROMOTION_MIN_ORDER') ||
        msg.includes('PROMOTION_CUSTOMER_LIMIT') ||
        msg.includes('PROMOTION_NOT_APPLICABLE')
      ) {
        throw new AppError(400, 'ORDER_VALIDATION_ERROR', msg);
      }
      throw new AppError(500, 'ORDER_TRANSACTION_FAILED', msg);
    }

    const payload = rpcResult as {
      deduplicated: boolean;
      order_id: string;
    };

    const createdOrder = await this.getOrderById(payload.order_id);
    if (!createdOrder) {
      throw new AppError(500, 'ORDER_LOAD_FAILED', 'Order created but could not be reloaded.');
    }

    if (!payload.deduplicated) {
      await this.logActivity({
        actorUserId: input.userId ?? null,
        action: 'order.created',
        entityType: 'order',
        entityId: createdOrder.id,
        metadata: {
          orderReference: createdOrder.orderReference,
          totalEtb: createdOrder.totalEtb,
        },
      });

      await this.createStaffNotification({
        roles: ['owner_super_admin', 'manager', 'cashier', 'kitchen_staff'],
        title: `New Order ${createdOrder.orderReference}`,
        body: `${createdOrder.guestName} placed a ${createdOrder.fulfillmentMethod} order totaling ${createdOrder.totalEtb} ETB.`,
      });
    }

    return {
      order: createdOrder,
      deduplicated: Boolean(payload.deduplicated),
    };
  }

  public async getOrderById(id: string): Promise<OrderRecordInternal | null> {
    const supabase = this.requireAdmin();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id);
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq(isUuid ? 'id' : 'order_reference', id)
      .maybeSingle();

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to retrieve order.', error.message);
    }
    if (!data) return null;
    return this.hydrateOrder(data as Record<string, unknown>);
  }

  public async getOrderByTrackingToken(trackingToken: string): Promise<OrderRecordInternal | null> {
    const supabase = this.requireAdmin();
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('tracking_token', trackingToken.trim())
      .maybeSingle();

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to track order.', error.message);
    }
    if (!data) return null;
    return this.hydrateOrder(data as Record<string, unknown>);
  }

  public async listOrders(filter?: ListOrdersFilter): Promise<OrderRecordInternal[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (filter?.dataScope === 'demo') query = query.eq('is_demo', true);
    else if (filter?.dataScope === 'real') query = query.eq('is_demo', false);
    if (filter?.userId) query = query.eq('user_id', filter.userId);
    if (filter?.customerId) query = query.eq('customer_id', filter.customerId);
    if (filter?.status) query = query.eq('status', filter.status);
    if (filter?.paymentStatus) query = query.eq('payment_status', filter.paymentStatus);
    if (filter?.fulfillmentMethod) query = query.eq('fulfillment_method', filter.fulfillmentMethod);
    if (filter?.dateFrom) query = query.gte('created_at', formatDateFilterIso(filter.dateFrom, 'start'));
    if (filter?.dateTo) query = query.lte('created_at', formatDateFilterIso(filter.dateTo, 'end'));
    if (filter?.search?.trim()) {
      const q = filter.search.trim();
      query = query.or(
        `order_reference.ilike.%${q}%,guest_name.ilike.%${q}%,guest_phone.ilike.%${q}%,guest_email.ilike.%${q}%`
      );
    }

    const offset = filter?.offset ?? 0;
    const limit = filter?.limit ?? 100;
    query = query.range(offset, offset + limit - 1);

    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to list orders.', error.message);
    }

    const rows = data || [];
    if (rows.length === 0) return [];
    const orderIds = rows.map((r) => r.id as string);

    const [{ data: itemRows }, { data: historyRows }, allPayments] = await Promise.all([
      supabase
        .from('order_items')
        .select(
          'id, order_id, product_id, variant_id, product_name_snapshot, variant_label_snapshot, unit_price_etb_snapshot, quantity, line_total_etb'
        )
        .in('order_id', orderIds)
        .order('created_at', { ascending: true }),
      supabase
        .from('order_status_history')
        .select('id, order_id, from_status, to_status, changed_by, note, created_at')
        .in('order_id', orderIds)
        .order('created_at', { ascending: true }),
      this.listPayments({ dataScope: filter?.dataScope }),
    ]);

    const itemsByOrder = new Map<string, OrderItemSnapshotRecord[]>();
    for (const it of itemRows || []) {
      const oid = it.order_id as string;
      const list = itemsByOrder.get(oid) || [];
      list.push({
        id: it.id as string,
        productId: (it.product_id as string | null) ?? null,
        variantId: (it.variant_id as string | null) ?? null,
        productName: it.product_name_snapshot as string,
        variantLabel: (it.variant_label_snapshot as string | null) ?? null,
        unitPriceEtb: Number(it.unit_price_etb_snapshot),
        quantity: Number(it.quantity),
        lineTotalEtb: Number(it.line_total_etb),
      });
      itemsByOrder.set(oid, list);
    }

    const historyByOrder = new Map<string, OrderStatusHistoryRecord[]>();
    for (const h of historyRows || []) {
      const oid = h.order_id as string;
      const toStatus = h.to_status as OrderStatus;
      const list = historyByOrder.get(oid) || [];
      list.push({
        id: h.id as string,
        fromStatus: (h.from_status as OrderStatus | null) ?? null,
        toStatus,
        label: formatStatusLabel(toStatus),
        changedBy: (h.changed_by as string | null) ?? null,
        timestampIso: h.created_at as string,
        note: (h.note as string | null) ?? null,
      });
      historyByOrder.set(oid, list);
    }

    const paymentsByOrder = new Map<string, PaymentRecord[]>();
    for (const p of allPayments) {
      const list = paymentsByOrder.get(p.orderId) || [];
      list.push(p);
      paymentsByOrder.set(p.orderId, list);
    }

    return rows.map((row) => {
      const oid = row.id as string;
      const fulfillmentMethod = row.fulfillment_method as 'pickup' | 'delivery';
      const orderPayments = paymentsByOrder.get(oid) || [];
      return {
        id: oid,
        orderReference: row.order_reference as string,
        trackingToken: row.tracking_token as string,
        idempotencyKey: (row.idempotency_key as string | null) ?? null,
        customerId: (row.customer_id as string | null) ?? null,
        userId: (row.user_id as string | null) ?? null,
        guestName: row.guest_name as string,
        guestPhone: row.guest_phone as string,
        guestEmail: (row.guest_email as string | null) ?? null,
        fulfillmentMethod,
        fulfillmentLabel: formatFulfillmentLabel(fulfillmentMethod),
        deliveryAddress: (row.delivery_address as string | null) ?? null,
        preferredTime: (row.preferred_time as string | null) ?? null,
        customerNotes: (row.customer_notes as string | null) ?? null,
        promotionId: (row.promotion_id as string | null) ?? null,
        promotionSnapshot: (row.promotion_snapshot as OrderPromotionSnapshot | null) ?? null,
        subtotalEtb: Number(row.subtotal_etb),
        deliveryFeeEtb: Number(row.delivery_fee_etb),
        discountEtb: Number(row.discount_etb),
        totalEtb: Number(row.total_etb),
        currency: 'ETB',
        status: row.status as OrderStatus,
        paymentStatus: row.payment_status as OrderPaymentStatus,
        isDemo: Boolean(row.is_demo),
        createdAtIso: row.created_at as string,
        updatedAtIso: row.updated_at as string,
        items: itemsByOrder.get(oid) || [],
        statusHistory: historyByOrder.get(oid) || [],
        payments: orderPayments,
        paymentMethodsSummary: computePaymentMethodsSummary(orderPayments),
      };
    });
  }

  public async updateOrderStatus(params: {
    orderId: string;
    toStatus: OrderStatus;
    changedBy: string;
    note?: string | null;
  }): Promise<OrderRecordInternal> {
    const supabase = this.requireAdmin();
    const existing = await this.getOrderById(params.orderId);
    if (!existing) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order was not found.');
    }
    if (existing.status === 'cancelled' && params.toStatus !== 'cancelled') {
      throw new AppError(
        409,
        'ORDER_CANCELLED',
        'A cancelled order cannot be transitioned back to active fulfillment.'
      );
    }
    if (
      existing.status !== params.toStatus &&
      !ALLOWED_ORDER_TRANSITIONS[existing.status].includes(params.toStatus)
    ) {
      throw new AppError(
        409,
        'INVALID_STATUS_TRANSITION',
        `Cannot transition order from "${existing.status}" to "${params.toStatus}".`
      );
    }

    const { error: updErr } = await supabase
      .from('orders')
      .update({ status: params.toStatus })
      .eq('id', existing.id);

    if (updErr) {
      throw new AppError(500, 'DB_ERROR', 'Unable to update order status.', updErr.message);
    }

    const { error: histErr } = await supabase.from('order_status_history').insert({
      order_id: existing.id,
      from_status: existing.status,
      to_status: params.toStatus,
      changed_by: params.changedBy,
      note: params.note?.trim() || null,
    });

    if (histErr) {
      throw new AppError(500, 'DB_ERROR', 'Unable to record status history.', histErr.message);
    }

    await this.handleOrderInventoryAutomation(existing, params.toStatus, params.changedBy);

    await this.logActivity({
      actorUserId: params.changedBy,
      action: 'order.status_updated',
      module: 'orders',
      entityType: 'order',
      entityId: existing.id,
      previousValue: { status: existing.status },
      newValue: { status: params.toStatus, note: params.note || null },
      metadata: {
        orderReference: existing.orderReference,
        fromStatus: existing.status,
        toStatus: params.toStatus,
        note: params.note || null,
      },
    });

    await this.createStaffNotification({
      roles: ['owner_super_admin', 'manager', 'cashier', 'kitchen_staff'],
      title: `Order ${existing.orderReference} → ${formatStatusLabel(params.toStatus)}`,
      body: `Status changed from ${formatStatusLabel(existing.status)} to ${formatStatusLabel(params.toStatus)}.`,
    });

    const updated = await this.getOrderById(existing.id);
    if (!updated) {
      throw new AppError(500, 'DB_ERROR', 'Order updated but could not be reloaded.');
    }
    return updated;
  }

  private async handleOrderInventoryAutomation(
    order: OrderRecordInternal,
    toStatus: OrderStatus,
    actorUserId: string
  ): Promise<void> {
    const supabase = this.requireAdmin();
    const { data: settingRow } = await supabase
      .from('system_settings')
      .select('setting_value')
      .eq('setting_key', 'inventory_settings')
      .maybeSingle();

    const invSettings = (settingRow?.setting_value as Record<string, unknown> | null) || {};
    const trigger = String(invSettings.stockDeductionTrigger ?? 'disabled');
    const reverseOnCancel = invSettings.reverseStockOnOrderCancel !== false;

    const triggerMap: Partial<Record<OrderStatus, string>> = {
      confirmed: 'order_confirmed',
      preparing: 'order_preparing',
      completed: 'order_completed',
    };

    if (trigger !== 'disabled' && triggerMap[toStatus] === trigger) {
      const [detailedRecipes, flatRecipes, ingredients] = await Promise.all([
        this.listDetailedRecipes(false),
        this.listProductRecipes(),
        this.listIngredients(true),
      ]);
      const ingById = new Map(ingredients.map((i) => [i.id, i]));

      for (const item of order.items) {
        if (!item.productId) continue;
        const matchingDetailed = detailedRecipes.find(
          (r) =>
            !r.isArchived &&
            r.productId === item.productId &&
            r.status === 'approved' &&
            r.activeVersionId &&
            ((r.variantId || null) === (item.variantId || null) || r.variantId === null)
        );
        if (matchingDetailed && matchingDetailed.activeVersionId) {
          const activeVer = matchingDetailed.versions.find(
            (v) => v.id === matchingDetailed.activeVersionId
          );
          if (activeVer && activeVer.yieldQuantity > 0) {
            for (const line of activeVer.ingredients) {
              const ing = ingById.get(line.ingredientId);
              if (!ing) continue;
              const converted = convertUnitQuantity(line.quantity, line.unit, ing.unit);
              const qtyToConsume = Number(
                ((converted / activeVer.yieldQuantity) * item.quantity).toFixed(3)
              );
              if (qtyToConsume <= 0) continue;
              const idempKey = `consume:${order.id}:${item.id}:${ing.id}`;
              if (ing.currentStock >= qtyToConsume) {
                await this.recordInventoryTransaction(
                  {
                    ingredientId: ing.id,
                    transactionType: 'usage',
                    quantityDelta: -qtyToConsume,
                    unit: ing.unit,
                    referenceOrderId: order.id,
                    referenceNumber: order.orderReference,
                    idempotencyKey: idempKey,
                    notes: `Auto consumption for ${order.orderReference} (${item.productName} × ${item.quantity})`,
                  },
                  actorUserId
                );
              } else {
                await this.createStaffNotification({
                  roles: ['owner_super_admin', 'manager', 'inventory_staff'],
                  title: `Insufficient Stock for Auto-Consumption · ${order.orderReference}`,
                  body: `Could not auto-deduct ${qtyToConsume} ${ing.unit} of ${ing.name} (available: ${ing.currentStock} ${ing.unit}).`,
                });
              }
            }
          }
          continue;
        }

        const flatLines = flatRecipes.filter(
          (r) =>
            r.productId === item.productId &&
            ((r.variantId || null) === (item.variantId || null) || r.variantId === null)
        );
        for (const line of flatLines) {
          const ing = ingById.get(line.ingredientId);
          if (!ing) continue;
          const qtyToConsume = Number((line.quantityRequired * item.quantity).toFixed(3));
          if (qtyToConsume <= 0) continue;
          const idempKey = `consume:${order.id}:${item.id}:${ing.id}`;
          if (ing.currentStock >= qtyToConsume) {
            await this.recordInventoryTransaction(
              {
                ingredientId: ing.id,
                transactionType: 'usage',
                quantityDelta: -qtyToConsume,
                unit: ing.unit,
                referenceOrderId: order.id,
                referenceNumber: order.orderReference,
                idempotencyKey: idempKey,
                notes: `Auto consumption for ${order.orderReference} (${item.productName} × ${item.quantity})`,
              },
              actorUserId
            );
          } else {
            await this.createStaffNotification({
              roles: ['owner_super_admin', 'manager', 'inventory_staff'],
              title: `Insufficient Stock for Auto-Consumption · ${order.orderReference}`,
              body: `Could not auto-deduct ${qtyToConsume} ${ing.unit} of ${ing.name} (available: ${ing.currentStock} ${ing.unit}).`,
            });
          }
        }
      }
    }

    if (toStatus === 'cancelled' && reverseOnCancel) {
      const { data: priorConsumptions } = await supabase
        .from('inventory_transactions')
        .select('*')
        .eq('reference_order_id', order.id)
        .eq('transaction_type', 'usage');

      for (const tx of priorConsumptions || []) {
        const key = (tx.idempotency_key as string | null) || '';
        if (!key.startsWith(`consume:${order.id}:`)) continue;
        await this.recordInventoryTransaction(
          {
            ingredientId: tx.ingredient_id as string,
            transactionType: 'return',
            quantityDelta: Math.abs(Number(tx.quantity_delta)),
            unit: (tx.unit as string | null) ?? undefined,
            referenceOrderId: order.id,
            referenceNumber: order.orderReference,
            idempotencyKey: `reverse:${tx.id as string}`,
            notes: `Stock reversal on cancelled order ${order.orderReference}`,
          },
          actorUserId
        );
      }
    }
  }

  // -------------------------------------------------------------------------
  // Payment Providers, Payments & Refunds
  // -------------------------------------------------------------------------
  private mapPaymentProviderRow(row: Record<string, unknown>): PaymentProviderRecord {
    return {
      id: row.id as string,
      code: row.code as string,
      name: row.name as string,
      category: row.category as PaymentCategory,
      isActive: Boolean(row.is_active),
      requiresReference: Boolean(row.requires_reference),
      requiresVerification: Boolean(row.requires_verification),
      instructions: (row.instructions as string | null) ?? null,
      notes: (row.notes as string | null) ?? null,
      displayOrder: Number(row.display_order ?? 0),
      demoWeight: Number(row.demo_weight ?? 0),
      createdAtIso: row.created_at as string,
      updatedAtIso: row.updated_at as string,
    };
  }

  public async listPaymentProviders(includeInactive = true): Promise<PaymentProviderRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('payment_providers')
      .select('*')
      .order('display_order', { ascending: true });
    if (!includeInactive) {
      query = query.eq('is_active', true);
    }
    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to load payment providers.', error.message);
    }
    return (data || []).map((r) => this.mapPaymentProviderRow(r as Record<string, unknown>));
  }

  public async createPaymentProvider(
    input: CreatePaymentProviderInput,
    actorUserId: string
  ): Promise<PaymentProviderRecord> {
    const supabase = this.requireAdmin();
    const code = input.code.trim().toLowerCase();
    const { data, error } = await supabase
      .from('payment_providers')
      .insert({
        code,
        name: input.name.trim(),
        category: input.category,
        is_active: input.isActive ?? true,
        requires_reference: input.requiresReference ?? input.category !== 'cash',
        requires_verification: input.requiresVerification ?? input.category !== 'cash',
        instructions: input.instructions?.trim() || null,
        notes: input.notes?.trim() || null,
        display_order: input.displayOrder ?? 10,
        demo_weight: input.demoWeight ?? 10,
      })
      .select('*')
      .single();

    if (error || !data) {
      const status = error?.code === '23505' ? 409 : 500;
      throw new AppError(
        status,
        'PROVIDER_CREATE_FAILED',
        error?.message || 'Unable to create payment provider.'
      );
    }
    await this.logActivity({
      actorUserId,
      action: 'payment_provider.created',
      module: 'payments',
      entityType: 'payment_provider',
      entityId: data.id as string,
      newValue: { code: data.code, name: data.name, category: data.category },
    });
    return this.mapPaymentProviderRow(data as Record<string, unknown>);
  }

  public async updatePaymentProvider(
    id: string,
    input: UpdatePaymentProviderInput,
    actorUserId: string
  ): Promise<PaymentProviderRecord> {
    const supabase = this.requireAdmin();
    const { data: existing } = await supabase
      .from('payment_providers')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (!existing) {
      throw new AppError(404, 'PROVIDER_NOT_FOUND', 'Payment provider was not found.');
    }
    if (existing.code === 'cash' && input.isActive === false) {
      throw new AppError(409, 'CORE_PROVIDER_REQUIRED', 'Physical Cash provider cannot be deactivated.');
    }

    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.code !== undefined && existing.code !== 'cash') {
      patch.code = input.code.trim().toLowerCase();
    }
    if (input.category !== undefined && existing.code !== 'cash') patch.category = input.category;
    if (input.isActive !== undefined) patch.is_active = input.isActive;
    if (input.requiresReference !== undefined) patch.requires_reference = input.requiresReference;
    if (input.requiresVerification !== undefined) {
      patch.requires_verification = input.requiresVerification;
    }
    if (input.instructions !== undefined) patch.instructions = input.instructions?.trim() || null;
    if (input.notes !== undefined) patch.notes = input.notes?.trim() || null;
    if (input.displayOrder !== undefined) patch.display_order = input.displayOrder;
    if (input.demoWeight !== undefined) patch.demo_weight = input.demoWeight;

    const { data, error } = await supabase
      .from('payment_providers')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(500, 'DB_ERROR', 'Unable to update payment provider.', error?.message);
    }
    await this.logActivity({
      actorUserId,
      action: 'payment_provider.updated',
      module: 'payments',
      entityType: 'payment_provider',
      entityId: id,
      previousValue: { name: existing.name, isActive: existing.is_active },
      newValue: { name: data.name, isActive: data.is_active },
    });
    return this.mapPaymentProviderRow(data as Record<string, unknown>);
  }

  public async recordPayment(input: RecordPaymentInput): Promise<PaymentRecord> {
    const supabase = this.requireAdmin();
    const order = await this.getOrderById(input.orderId);
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found for payment recording.');
    }
    if (order.status === 'cancelled') {
      throw new AppError(409, 'ORDER_CANCELLED', 'Cannot record payment for a cancelled order.');
    }

    const providers = await this.listPaymentProviders(true);
    const matchedProvider = resolveProviderMatch(providers, input.providerId, input.paymentMethod);
    if (input.providerId && !matchedProvider) {
      throw new AppError(404, 'PROVIDER_NOT_FOUND', 'Selected payment provider was not found.');
    }
    if (matchedProvider && !matchedProvider.isActive) {
      throw new AppError(
        409,
        'PROVIDER_INACTIVE',
        `Payment provider "${matchedProvider.name}" is currently inactive.`
      );
    }

    const providerCategory: PaymentCategory =
      matchedProvider?.category || inferPaymentCategory(input.paymentMethod || '');
    const methodName = matchedProvider?.name || (input.paymentMethod || 'Cash').trim();
    const requiresReference = matchedProvider
      ? matchedProvider.requiresReference
      : providerCategory !== 'cash';
    const cleanedRef = (input.paymentReference || '').trim();
    if (requiresReference && cleanedRef.length < 2) {
      throw new AppError(
        400,
        'PAYMENT_REFERENCE_REQUIRED',
        `A transaction reference number is required for ${methodName}.`
      );
    }

    const existingOrderPayments = order.payments || [];
    const currentSummary = computeOrderPaymentSummary(order.totalEtb, existingOrderPayments);
    const amountPaidEtb = round2(input.amountPaidEtb);
    if (amountPaidEtb > currentSummary.remainingAllocatableEtb + 0.01) {
      throw new AppError(
        409,
        'OVERPAYMENT_NOT_ALLOWED',
        `Payment of ${amountPaidEtb} ETB exceeds remaining unpaid balance (${currentSummary.remainingAllocatableEtb.toFixed(2)} ETB).`
      );
    }

    const { data: paySettingRow } = await supabase
      .from('system_settings')
      .select('setting_value')
      .eq('setting_key', 'payment_settings')
      .maybeSingle();
    const paySettings = (paySettingRow?.setting_value as Record<string, unknown> | null) || {};
    const autoConfirmCashEnabled = paySettings.autoConfirmCashPayments !== false;
    const shouldAutoConfirm =
      providerCategory === 'cash' &&
      (!matchedProvider || !matchedProvider.requiresVerification) &&
      input.autoConfirmCash !== false &&
      autoConfirmCashEnabled;

    const nowIso = new Date().toISOString();
    const paymentDateIso = input.paymentDateIso || nowIso;
    const finalRef = cleanedRef || `CASH-${Date.now().toString(36).toUpperCase()}`;

    const { data: payRow, error: payErr } = await supabase
      .from('payments')
      .insert({
        order_id: order.id,
        provider_id: matchedProvider?.id ?? null,
        payment_method: methodName,
        payment_category: providerCategory,
        amount_paid_etb: amountPaidEtb,
        refunded_amount_etb: 0,
        payment_reference: finalRef,
        payment_date: paymentDateIso,
        payment_status: shouldAutoConfirm ? 'paid' : 'pending',
        recorded_by: input.recordedBy,
        notes: input.notes?.trim() || null,
        is_demo: Boolean(input.isDemo ?? order.isDemo),
      })
      .select('*')
      .single();

    if (payErr || !payRow) {
      throw new AppError(500, 'DB_ERROR', 'Unable to record payment.', payErr?.message);
    }

    const { error: verErr } = await supabase.from('payment_verifications').insert({
      payment_id: payRow.id,
      verification_status: shouldAutoConfirm ? 'verified' : 'pending',
      verified_by: shouldAutoConfirm ? input.recordedBy : null,
      verified_at: shouldAutoConfirm ? nowIso : null,
      verification_notes: shouldAutoConfirm
        ? 'Auto-confirmed physical cash collected at counter.'
        : null,
    });

    if (verErr) {
      throw new AppError(
        500,
        'DB_ERROR',
        'Unable to create payment verification record.',
        verErr.message
      );
    }

    const updatedPayments = await this.listPayments({ orderId: order.id });
    const nextSummary = computeOrderPaymentSummary(order.totalEtb, updatedPayments);
    if (shouldAutoConfirm && nextSummary.orderPaymentStatus !== 'paid') {
      await supabase
        .from('payments')
        .update({ payment_status: 'partially_paid' })
        .eq('id', payRow.id as string);
    }

    await supabase
      .from('orders')
      .update({ payment_status: nextSummary.orderPaymentStatus })
      .eq('id', order.id);

    await this.logActivity({
      actorUserId: input.recordedBy,
      action: 'payment.recorded',
      module: 'payments',
      entityType: 'payment',
      entityId: payRow.id as string,
      metadata: {
        orderId: order.id,
        orderReference: order.orderReference,
        providerId: matchedProvider?.id ?? null,
        paymentCategory: providerCategory,
        amountPaidEtb,
        paymentMethod: methodName,
        autoConfirmed: shouldAutoConfirm,
      },
    });

    await this.createStaffNotification({
      roles: ['owner_super_admin', 'manager', 'cashier'],
      title: `Payment Recorded · ${order.orderReference}`,
      body: shouldAutoConfirm
        ? `${amountPaidEtb} ETB physical cash confirmed at counter.`
        : `${amountPaidEtb} ETB via ${methodName} awaits verification.`,
    });

    const created = await this.getPaymentById(payRow.id as string);
    return created!;
  }

  public async getPaymentById(id: string): Promise<PaymentRecord | null> {
    const all = await this.listPayments();
    return all.find((p) => p.id === id) || null;
  }

  public async listPayments(filter?: {
    orderId?: string;
    providerId?: string;
    paymentCategory?: PaymentCategory;
    status?: string;
    verificationStatus?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<PaymentRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('payments')
      .select('*, orders(order_reference, guest_name, total_etb)')
      .order('payment_date', { ascending: false });

    if (filter?.dataScope === 'demo') query = query.eq('is_demo', true);
    else if (filter?.dataScope === 'real') query = query.eq('is_demo', false);
    if (filter?.orderId) query = query.eq('order_id', filter.orderId);
    if (filter?.providerId) query = query.eq('provider_id', filter.providerId);
    if (filter?.paymentCategory) query = query.eq('payment_category', filter.paymentCategory);
    if (filter?.status) query = query.eq('payment_status', filter.status);
    if (filter?.dateFrom) query = query.gte('payment_date', formatDateFilterIso(filter.dateFrom, 'start'));
    if (filter?.dateTo) query = query.lte('payment_date', formatDateFilterIso(filter.dateTo, 'end'));

    const { data: payRows, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to list payments.', error.message);
    }

    const payIds = (payRows || []).map((p) => p.id as string);
    const [{ data: verRows }, refundList] = await Promise.all([
      payIds.length > 0
        ? supabase.from('payment_verifications').select('*').in('payment_id', payIds)
        : Promise.resolve({ data: [] }),
      this.listPaymentRefunds({
        orderId: filter?.orderId,
        dataScope: filter?.dataScope,
      }),
    ]);

    const verMap = new Map<string, Record<string, unknown>>();
    for (const v of verRows || []) {
      verMap.set(v.payment_id as string, v as Record<string, unknown>);
    }

    const refundsByPay = new Map<string, PaymentRefundRecord[]>();
    for (const r of refundList) {
      const list = refundsByPay.get(r.paymentId) || [];
      list.push(r);
      refundsByPay.set(r.paymentId, list);
    }

    let records: PaymentRecord[] = (payRows || []).map((row) => {
      const ord = row.orders as Record<string, unknown> | null;
      const ver = verMap.get(row.id as string);
      const methodName = row.payment_method as string;
      return {
        id: row.id as string,
        orderId: row.order_id as string,
        orderReference: (ord?.order_reference as string | undefined) || undefined,
        customerName: (ord?.guest_name as string | undefined) || undefined,
        orderTotalEtb: ord?.total_etb !== undefined ? Number(ord.total_etb) : undefined,
        providerId: (row.provider_id as string | null) ?? null,
        paymentMethod: methodName,
        paymentCategory:
          (row.payment_category as PaymentCategory) || inferPaymentCategory(methodName),
        amountPaidEtb: Number(row.amount_paid_etb),
        refundedAmountEtb: Number(row.refunded_amount_etb ?? 0),
        paymentReference: row.payment_reference as string,
        paymentDateIso: row.payment_date as string,
        paymentStatus: row.payment_status as PaymentLifecycleStatus,
        recordedBy: (row.recorded_by as string | null) ?? null,
        notes: (row.notes as string | null) ?? null,
        isDemo: Boolean(row.is_demo),
        createdAtIso: row.created_at as string,
        verification: ver
          ? {
              id: ver.id as string,
              verificationStatus: ver.verification_status as PaymentVerificationStatus,
              verifiedBy: (ver.verified_by as string | null) ?? null,
              verifiedAtIso: (ver.verified_at as string | null) ?? null,
              verificationNotes: (ver.verification_notes as string | null) ?? null,
            }
          : null,
        refunds: refundsByPay.get(row.id as string) || [],
      };
    });

    if (filter?.verificationStatus) {
      records = records.filter(
        (r) => r.verification?.verificationStatus === filter.verificationStatus
      );
    }
    if (filter?.search?.trim()) {
      const q = filter.search.trim().toLowerCase();
      records = records.filter(
        (r) =>
          r.paymentReference.toLowerCase().includes(q) ||
          (r.orderReference && r.orderReference.toLowerCase().includes(q)) ||
          (r.customerName && r.customerName.toLowerCase().includes(q)) ||
          r.paymentMethod.toLowerCase().includes(q)
      );
    }

    return records;
  }

  public async verifyPayment(input: VerifyPaymentInput): Promise<PaymentRecord> {
    const supabase = this.requireAdmin();
    const existing = await this.getPaymentById(input.paymentId);
    if (!existing) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment record was not found.');
    }
    if (existing.refundedAmountEtb > 0 || existing.paymentStatus === 'reversed') {
      throw new AppError(
        409,
        'PAYMENT_ALREADY_REFUNDED',
        'Cannot modify verification status of a refunded or reversed payment.'
      );
    }

    const order = await this.getOrderById(existing.orderId);
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Associated order was not found.');
    }

    const nowIso = new Date().toISOString();
    const nextVerificationStatus = input.markAsFailed ? 'rejected' : input.verificationStatus;

    if (existing.verification) {
      await supabase
        .from('payment_verifications')
        .update({
          verification_status: nextVerificationStatus,
          verified_by: input.verifiedBy,
          verified_at: nowIso,
          verification_notes: input.verificationNotes?.trim() || null,
        })
        .eq('id', existing.verification.id);
    } else {
      await supabase.from('payment_verifications').insert({
        payment_id: existing.id,
        verification_status: nextVerificationStatus,
        verified_by: input.verifiedBy,
        verified_at: nowIso,
        verification_notes: input.verificationNotes?.trim() || null,
      });
    }

    const updatedOrderPayments = (await this.listPayments({ orderId: order.id })).map((p) =>
      p.id === existing.id
        ? {
            ...p,
            paymentStatus: input.markAsFailed
              ? ('failed' as const)
              : input.verificationStatus === 'rejected'
                ? ('rejected' as const)
                : p.paymentStatus,
            verification: {
              id: p.verification?.id || existing.id,
              verificationStatus: nextVerificationStatus,
              verifiedBy: input.verifiedBy,
              verifiedAtIso: nowIso,
              verificationNotes: input.verificationNotes?.trim() || null,
            },
          }
        : p
    );

    const summary = computeOrderPaymentSummary(order.totalEtb, updatedOrderPayments);
    const nextPaymentRowStatus: PaymentLifecycleStatus = input.markAsFailed
      ? 'failed'
      : input.verificationStatus === 'rejected'
        ? 'rejected'
        : summary.orderPaymentStatus === 'paid'
          ? 'paid'
          : 'partially_paid';

    await supabase
      .from('payments')
      .update({ payment_status: nextPaymentRowStatus })
      .eq('id', existing.id);

    await supabase
      .from('orders')
      .update({ payment_status: summary.orderPaymentStatus })
      .eq('id', order.id);

    await this.logActivity({
      actorUserId: input.verifiedBy,
      action: input.markAsFailed ? 'payment.marked_failed' : 'payment.verified',
      module: 'payments',
      entityType: 'payment',
      entityId: existing.id,
      metadata: {
        orderId: order.id,
        verificationStatus: nextVerificationStatus,
        markAsFailed: Boolean(input.markAsFailed),
        orderPaymentStatus: summary.orderPaymentStatus,
      },
    });

    const updated = await this.getPaymentById(existing.id);
    if (!updated) {
      throw new AppError(500, 'DB_ERROR', 'Payment updated but could not be reloaded.');
    }
    return updated;
  }

  public async refundPayment(input: RefundPaymentInput): Promise<{
    payment: PaymentRecord;
    refund: PaymentRefundRecord;
  }> {
    const supabase = this.requireAdmin();
    const payment = await this.getPaymentById(input.paymentId);
    if (!payment) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment record was not found.');
    }
    if (payment.verification?.verificationStatus !== 'verified') {
      throw new AppError(
        409,
        'PAYMENT_NOT_VERIFIED',
        'Only verified payments can be refunded or reversed.'
      );
    }
    const order = await this.getOrderById(payment.orderId);
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Associated order was not found.');
    }

    const refundableRemaining = round2(payment.amountPaidEtb - payment.refundedAmountEtb);
    const refundAmt = round2(input.amountEtb);
    if (refundAmt > refundableRemaining + 0.01) {
      throw new AppError(
        409,
        'REFUND_EXCEEDS_PAYMENT',
        `Refund amount (${refundAmt} ETB) exceeds remaining refundable amount (${refundableRemaining.toFixed(2)} ETB).`
      );
    }

    const nowIso = new Date().toISOString();
    const { data: refundRow, error: refErr } = await supabase
      .from('payment_refunds')
      .insert({
        payment_id: payment.id,
        order_id: order.id,
        provider_id: payment.providerId,
        payment_method: payment.paymentMethod,
        payment_category: payment.paymentCategory,
        amount_etb: refundAmt,
        refund_type: input.refundType,
        reason: input.reason.trim(),
        reference_number: input.referenceNumber?.trim() || null,
        refunded_by: input.refundedBy,
        refunded_at: nowIso,
        is_demo: Boolean(payment.isDemo),
      })
      .select('*')
      .single();

    if (refErr || !refundRow) {
      throw new AppError(500, 'DB_ERROR', 'Unable to record refund.', refErr?.message);
    }

    const nextRefundedTotal = round2(payment.refundedAmountEtb + refundAmt);
    const nextPaymentStatus: PaymentLifecycleStatus =
      nextRefundedTotal >= payment.amountPaidEtb - 0.01
        ? input.refundType === 'reversal'
          ? 'reversed'
          : 'refunded'
        : 'partially_refunded';

    await supabase
      .from('payments')
      .update({
        refunded_amount_etb: nextRefundedTotal,
        payment_status: nextPaymentStatus,
      })
      .eq('id', payment.id);

    const updatedOrderPayments = await this.listPayments({ orderId: order.id });
    const summary = computeOrderPaymentSummary(order.totalEtb, updatedOrderPayments);
    await supabase
      .from('orders')
      .update({ payment_status: summary.orderPaymentStatus })
      .eq('id', order.id);

    await this.logActivity({
      actorUserId: input.refundedBy,
      action: 'payment.refunded',
      module: 'payments',
      entityType: 'payment',
      entityId: payment.id,
      newValue: {
        refundId: refundRow.id,
        refundType: input.refundType,
        amountEtb: refundAmt,
        paymentCategory: payment.paymentCategory,
      },
    });

    const refreshedPayment = (await this.getPaymentById(payment.id))!;
    return {
      payment: refreshedPayment,
      refund: {
        id: refundRow.id as string,
        paymentId: refundRow.payment_id as string,
        orderId: refundRow.order_id as string,
        orderReference: order.orderReference,
        providerId: (refundRow.provider_id as string | null) ?? null,
        paymentMethod: refundRow.payment_method as string,
        paymentCategory: refundRow.payment_category as PaymentCategory,
        amountEtb: Number(refundRow.amount_etb),
        refundType: refundRow.refund_type as PaymentRefundRecord['refundType'],
        reason: refundRow.reason as string,
        referenceNumber: (refundRow.reference_number as string | null) ?? null,
        refundedBy: (refundRow.refunded_by as string | null) ?? null,
        refundedAtIso: refundRow.refunded_at as string,
        isDemo: Boolean(refundRow.is_demo),
      },
    };
  }

  public async listPaymentRefunds(filter?: {
    paymentId?: string;
    orderId?: string;
    dateFrom?: string;
    dateTo?: string;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<PaymentRefundRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('payment_refunds')
      .select('*, orders(order_reference)')
      .order('refunded_at', { ascending: false });

    if (filter?.dataScope === 'demo') query = query.eq('is_demo', true);
    else if (filter?.dataScope === 'real') query = query.eq('is_demo', false);
    if (filter?.paymentId) query = query.eq('payment_id', filter.paymentId);
    if (filter?.orderId) query = query.eq('order_id', filter.orderId);
    if (filter?.dateFrom) query = query.gte('refunded_at', formatDateFilterIso(filter.dateFrom, 'start'));
    if (filter?.dateTo) query = query.lte('refunded_at', formatDateFilterIso(filter.dateTo, 'end'));

    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to list payment refunds.', error.message);
    }
    return (data || []).map((r) => {
      const ord = r.orders as { order_reference?: string } | null;
      return {
        id: r.id as string,
        paymentId: r.payment_id as string,
        orderId: r.order_id as string,
        orderReference: ord?.order_reference,
        providerId: (r.provider_id as string | null) ?? null,
        paymentMethod: r.payment_method as string,
        paymentCategory: r.payment_category as PaymentCategory,
        amountEtb: Number(r.amount_etb),
        refundType: r.refund_type as PaymentRefundRecord['refundType'],
        reason: r.reason as string,
        referenceNumber: (r.reference_number as string | null) ?? null,
        refundedBy: (r.refunded_by as string | null) ?? null,
        refundedAtIso: r.refunded_at as string,
        isDemo: Boolean(r.is_demo),
      };
    });
  }

  // -------------------------------------------------------------------------
  // Expenses, Cashier Sessions, Cash Movements & Daily Closing
  // -------------------------------------------------------------------------
  public async listExpenses(filter?: {
    dateFrom?: string;
    dateTo?: string;
    paymentCategory?: PaymentCategory;
    category?: ExpenseCategory;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<ExpenseRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('expenses')
      .select('*, profiles:recorded_by(full_name)')
      .order('expense_date', { ascending: false });

    if (filter?.dataScope === 'demo') query = query.eq('is_demo', true);
    else if (filter?.dataScope === 'real') query = query.eq('is_demo', false);
    if (filter?.dateFrom) query = query.gte('expense_date', filter.dateFrom.slice(0, 10));
    if (filter?.dateTo) query = query.lte('expense_date', filter.dateTo.slice(0, 10));
    if (filter?.paymentCategory) query = query.eq('payment_category', filter.paymentCategory);
    if (filter?.category) query = query.eq('category', filter.category);

    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to list expenses.', error.message);
    }
    return (data || []).map((r) => {
      const prof = r.profiles as { full_name?: string } | null;
      return {
        id: r.id as string,
        expenseDate: r.expense_date as string,
        category: r.category as ExpenseCategory,
        description: r.description as string,
        amountEtb: Number(r.amount_etb),
        providerId: (r.provider_id as string | null) ?? null,
        paymentMethod: r.payment_method as string,
        paymentCategory: r.payment_category as PaymentCategory,
        referenceNumber: (r.reference_number as string | null) ?? null,
        recordedBy: (r.recorded_by as string | null) ?? null,
        recordedByName: prof?.full_name ?? null,
        approvedBy: (r.approved_by as string | null) ?? null,
        notes: (r.notes as string | null) ?? null,
        isDemo: Boolean(r.is_demo),
        createdAtIso: r.created_at as string,
      };
    });
  }

  public async createExpense(input: CreateExpenseInput): Promise<ExpenseRecord> {
    const supabase = this.requireAdmin();
    const providers = await this.listPaymentProviders(true);
    const matched = resolveProviderMatch(providers, input.providerId, input.paymentMethod);
    const paymentCategory = matched?.category || inferPaymentCategory(input.paymentMethod || 'cash');
    const paymentMethod = matched?.name || (input.paymentMethod || 'Cash').trim();

    const { data, error } = await supabase
      .from('expenses')
      .insert({
        expense_date: input.expenseDate,
        category: input.category,
        description: input.description.trim(),
        amount_etb: round2(input.amountEtb),
        provider_id: matched?.id ?? null,
        payment_method: paymentMethod,
        payment_category: paymentCategory,
        reference_number: input.referenceNumber?.trim() || null,
        recorded_by: input.recordedBy,
        notes: input.notes?.trim() || null,
        is_demo: Boolean(input.isDemo),
      })
      .select('*, profiles:recorded_by(full_name)')
      .single();

    if (error || !data) {
      throw new AppError(500, 'DB_ERROR', 'Unable to create expense.', error?.message);
    }
    await this.logActivity({
      actorUserId: input.recordedBy,
      action: 'expense.created',
      module: 'closing',
      entityType: 'expense',
      entityId: data.id as string,
      newValue: {
        expenseDate: data.expense_date,
        category: data.category,
        amountEtb: data.amount_etb,
        paymentCategory: data.payment_category,
      },
    });
    const prof = data.profiles as { full_name?: string } | null;
    return {
      id: data.id as string,
      expenseDate: data.expense_date as string,
      category: data.category as ExpenseCategory,
      description: data.description as string,
      amountEtb: Number(data.amount_etb),
      providerId: (data.provider_id as string | null) ?? null,
      paymentMethod: data.payment_method as string,
      paymentCategory: data.payment_category as PaymentCategory,
      referenceNumber: (data.reference_number as string | null) ?? null,
      recordedBy: (data.recorded_by as string | null) ?? null,
      recordedByName: prof?.full_name ?? null,
      approvedBy: (data.approved_by as string | null) ?? null,
      notes: (data.notes as string | null) ?? null,
      isDemo: Boolean(data.is_demo),
      createdAtIso: data.created_at as string,
    };
  }

  public async listCashierSessions(filter?: {
    businessDate?: string;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<CashierSessionRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('cashier_sessions')
      .select('*, profiles:opened_by(full_name)')
      .order('business_date', { ascending: false });

    if (filter?.dataScope === 'demo') query = query.eq('is_demo', true);
    else if (filter?.dataScope === 'real') query = query.eq('is_demo', false);
    if (filter?.businessDate) query = query.eq('business_date', filter.businessDate);

    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to list cashier sessions.', error.message);
    }
    return (data || []).map((r) => {
      const prof = r.profiles as { full_name?: string } | null;
      return {
        id: r.id as string,
        businessDate: r.business_date as string,
        openedBy: (r.opened_by as string | null) ?? null,
        openedByName: prof?.full_name ?? null,
        openedAtIso: r.opened_at as string,
        openingFloatEtb: Number(r.opening_float_etb),
        status: r.status as CashierSessionRecord['status'],
        notes: (r.notes as string | null) ?? null,
        isDemo: Boolean(r.is_demo),
      };
    });
  }

  public async openCashierSession(
    input: {
      businessDate: string;
      openingFloatEtb: number;
      notes?: string | null;
      isDemo?: boolean;
    },
    actorUserId: string
  ): Promise<CashierSessionRecord> {
    const supabase = this.requireAdmin();
    const { data: existingOpen } = await supabase
      .from('cashier_sessions')
      .select('id')
      .eq('business_date', input.businessDate)
      .eq('status', 'open')
      .eq('is_demo', Boolean(input.isDemo))
      .maybeSingle();

    if (existingOpen) {
      throw new AppError(
        409,
        'SESSION_ALREADY_OPEN',
        `An open cashier session already exists for ${input.businessDate}.`
      );
    }

    const { data, error } = await supabase
      .from('cashier_sessions')
      .insert({
        business_date: input.businessDate,
        opened_by: actorUserId,
        opening_float_etb: round2(input.openingFloatEtb),
        status: 'open',
        notes: input.notes?.trim() || null,
        is_demo: Boolean(input.isDemo),
      })
      .select('*, profiles:opened_by(full_name)')
      .single();

    if (error || !data) {
      throw new AppError(500, 'DB_ERROR', 'Unable to open cashier session.', error?.message);
    }
    await this.logActivity({
      actorUserId,
      action: 'cashier_session.opened',
      module: 'closing',
      entityType: 'cashier_session',
      entityId: data.id as string,
      newValue: { businessDate: data.business_date, openingFloatEtb: data.opening_float_etb },
    });
    const prof = data.profiles as { full_name?: string } | null;
    return {
      id: data.id as string,
      businessDate: data.business_date as string,
      openedBy: (data.opened_by as string | null) ?? null,
      openedByName: prof?.full_name ?? null,
      openedAtIso: data.opened_at as string,
      openingFloatEtb: Number(data.opening_float_etb),
      status: data.status as CashierSessionRecord['status'],
      notes: (data.notes as string | null) ?? null,
      isDemo: Boolean(data.is_demo),
    };
  }

  public async listCashMovements(filter?: {
    sessionId?: string;
    businessDate?: string;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<CashMovementRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('cash_movements')
      .select('*, profiles:performed_by(full_name)')
      .order('performed_at', { ascending: false });

    if (filter?.dataScope === 'demo') query = query.eq('is_demo', true);
    else if (filter?.dataScope === 'real') query = query.eq('is_demo', false);
    if (filter?.sessionId) query = query.eq('session_id', filter.sessionId);
    if (filter?.businessDate) query = query.eq('business_date', filter.businessDate);

    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to list cash movements.', error.message);
    }
    return (data || []).map((r) => {
      const prof = r.profiles as { full_name?: string } | null;
      return {
        id: r.id as string,
        sessionId: r.session_id as string,
        businessDate: r.business_date as string,
        movementType: r.movement_type as CashMovementType,
        amountEtb: Number(r.amount_etb),
        reason: r.reason as string,
        referenceNumber: (r.reference_number as string | null) ?? null,
        performedBy: (r.performed_by as string | null) ?? null,
        performedByName: prof?.full_name ?? null,
        performedAtIso: r.performed_at as string,
        isDemo: Boolean(r.is_demo),
      };
    });
  }

  public async createCashMovement(
    input: {
      sessionId: string;
      movementType: CashMovementType;
      amountEtb: number;
      reason: string;
      referenceNumber?: string | null;
      isDemo?: boolean;
    },
    actorUserId: string
  ): Promise<CashMovementRecord> {
    const supabase = this.requireAdmin();
    const { data: session } = await supabase
      .from('cashier_sessions')
      .select('*')
      .eq('id', input.sessionId)
      .maybeSingle();

    if (!session) {
      throw new AppError(404, 'SESSION_NOT_FOUND', 'Cashier session was not found.');
    }
    if (session.status === 'approved') {
      throw new AppError(
        409,
        'SESSION_LOCKED',
        'Cannot add cash movements to an approved closed session.'
      );
    }

    const { data, error } = await supabase
      .from('cash_movements')
      .insert({
        session_id: session.id,
        business_date: session.business_date,
        movement_type: input.movementType,
        amount_etb: round2(input.amountEtb),
        reason: input.reason.trim(),
        reference_number: input.referenceNumber?.trim() || null,
        performed_by: actorUserId,
        is_demo: Boolean(input.isDemo ?? session.is_demo),
      })
      .select('*, profiles:performed_by(full_name)')
      .single();

    if (error || !data) {
      throw new AppError(500, 'DB_ERROR', 'Unable to record cash movement.', error?.message);
    }
    await this.logActivity({
      actorUserId,
      action: 'cash_movement.recorded',
      module: 'closing',
      entityType: 'cash_movement',
      entityId: data.id as string,
      newValue: {
        businessDate: data.business_date,
        movementType: data.movement_type,
        amountEtb: data.amount_etb,
      },
    });
    const prof = data.profiles as { full_name?: string } | null;
    return {
      id: data.id as string,
      sessionId: data.session_id as string,
      businessDate: data.business_date as string,
      movementType: data.movement_type as CashMovementType,
      amountEtb: Number(data.amount_etb),
      reason: data.reason as string,
      referenceNumber: (data.reference_number as string | null) ?? null,
      performedBy: (data.performed_by as string | null) ?? null,
      performedByName: prof?.full_name ?? null,
      performedAtIso: data.performed_at as string,
      isDemo: Boolean(data.is_demo),
    };
  }

  private mapClosingReportRow(
    row: Record<string, unknown>,
    adjustments: FinancialAdjustmentRecord[]
  ): DailyClosingReportRecord {
    return {
      id: row.id as string,
      businessDate: row.business_date as string,
      sessionId: (row.session_id as string | null) ?? null,
      cashierId: (row.cashier_id as string | null) ?? null,
      cashierName: (row.cashier as { full_name?: string } | null)?.full_name ?? null,
      status: row.status as ClosingReportStatus,
      openingFloatEtb: Number(row.opening_float_etb),
      verifiedCashSalesEtb: Number(row.verified_cash_sales_etb),
      otherCashInEtb: Number(row.other_cash_in_etb),
      cashRefundsEtb: Number(row.cash_refunds_etb),
      cashExpensesEtb: Number(row.cash_expenses_etb),
      cashDropsWithdrawalsEtb: Number(row.cash_drops_withdrawals_etb),
      expectedClosingCashEtb: Number(row.expected_closing_cash_etb),
      actualCountedCashEtb:
        row.actual_counted_cash_etb !== null && row.actual_counted_cash_etb !== undefined
          ? Number(row.actual_counted_cash_etb)
          : null,
      cashDifferenceEtb:
        row.cash_difference_etb !== null && row.cash_difference_etb !== undefined
          ? Number(row.cash_difference_etb)
          : null,
      completedOrderSalesEtb: Number(row.completed_order_sales_etb),
      totalVerifiedCollectionsEtb: Number(row.total_verified_collections_etb),
      providerBreakdown: Array.isArray(row.provider_breakdown_json)
        ? (row.provider_breakdown_json as ClosingProviderSummary[])
        : [],
      cashierNotes: (row.cashier_notes as string | null) ?? null,
      submittedAtIso: (row.submitted_at as string | null) ?? null,
      reviewedBy: (row.reviewed_by as string | null) ?? null,
      reviewedByName: (row.reviewer as { full_name?: string } | null)?.full_name ?? null,
      reviewedAtIso: (row.reviewed_at as string | null) ?? null,
      reviewNotes: (row.review_notes as string | null) ?? null,
      snapshotLockedAtIso: (row.snapshot_locked_at as string | null) ?? null,
      adjustments,
      isDemo: Boolean(row.is_demo),
      createdAtIso: row.created_at as string,
      updatedAtIso: row.updated_at as string,
    };
  }

  public async listDailyClosingReports(filter?: {
    businessDate?: string;
    status?: ClosingReportStatus;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<DailyClosingReportRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('daily_closing_reports')
      .select('*, cashier:cashier_id(full_name), reviewer:reviewed_by(full_name)')
      .order('business_date', { ascending: false });

    if (filter?.dataScope === 'demo') query = query.eq('is_demo', true);
    else if (filter?.dataScope === 'real') query = query.eq('is_demo', false);
    if (filter?.businessDate) query = query.eq('business_date', filter.businessDate);
    if (filter?.status) query = query.eq('status', filter.status);

    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to list daily closing reports.', error.message);
    }
    const reportIds = (data || []).map((r) => r.id as string);
    const { data: adjRows } =
      reportIds.length > 0
        ? await supabase
            .from('financial_adjustments')
            .select('*, authorizer:authorized_by(full_name)')
            .in('closing_report_id', reportIds)
        : { data: [] };

    const adjMap = new Map<string, FinancialAdjustmentRecord[]>();
    for (const a of adjRows || []) {
      const cid = a.closing_report_id as string;
      const list = adjMap.get(cid) || [];
      list.push({
        id: a.id as string,
        closingReportId: cid,
        adjustmentType: a.adjustment_type as FinancialAdjustmentRecord['adjustmentType'],
        amountEtb: Number(a.amount_etb),
        reason: a.reason as string,
        authorizedBy: (a.authorized_by as string | null) ?? null,
        authorizedByName: (a.authorizer as { full_name?: string } | null)?.full_name ?? null,
        createdAtIso: a.created_at as string,
        isDemo: Boolean(a.is_demo),
      });
      adjMap.set(cid, list);
    }

    return (data || []).map((row) =>
      this.mapClosingReportRow(row as Record<string, unknown>, adjMap.get(row.id as string) || [])
    );
  }

  public async getDailyClosingReportById(id: string): Promise<DailyClosingReportRecord | null> {
    const all = await this.listDailyClosingReports();
    return all.find((r) => r.id === id) || null;
  }

  public async saveDailyClosingReport(
    report: Omit<DailyClosingReportRecord, 'id' | 'createdAtIso' | 'updatedAtIso'> & { id?: string }
  ): Promise<DailyClosingReportRecord> {
    const supabase = this.requireAdmin();
    const payload = {
      business_date: report.businessDate,
      session_id: report.sessionId,
      cashier_id: report.cashierId,
      status: report.status,
      opening_float_etb: report.openingFloatEtb,
      verified_cash_sales_etb: report.verifiedCashSalesEtb,
      other_cash_in_etb: report.otherCashInEtb,
      cash_refunds_etb: report.cashRefundsEtb,
      cash_expenses_etb: report.cashExpensesEtb,
      cash_drops_withdrawals_etb: report.cashDropsWithdrawalsEtb,
      expected_closing_cash_etb: report.expectedClosingCashEtb,
      actual_counted_cash_etb: report.actualCountedCashEtb,
      cash_difference_etb: report.cashDifferenceEtb,
      completed_order_sales_etb: report.completedOrderSalesEtb,
      total_verified_collections_etb: report.totalVerifiedCollectionsEtb,
      provider_breakdown_json: report.providerBreakdown,
      cashier_notes: report.cashierNotes,
      submitted_at: report.submittedAtIso,
      reviewed_by: report.reviewedBy,
      reviewed_at: report.reviewedAtIso,
      review_notes: report.reviewNotes,
      snapshot_locked_at: report.snapshotLockedAtIso,
      is_demo: Boolean(report.isDemo),
    };

    const { data, error } = report.id
      ? await supabase
          .from('daily_closing_reports')
          .update(payload)
          .eq('id', report.id)
          .select('*')
          .single()
      : await supabase.from('daily_closing_reports').insert(payload).select('*').single();

    if (error || !data) {
      throw new AppError(500, 'DB_ERROR', 'Unable to save daily closing report.', error?.message);
    }

    if (report.sessionId) {
      const nextSessionStatus =
        report.status === 'submitted'
          ? 'closing_submitted'
          : report.status === 'approved'
            ? 'approved'
            : report.status === 'rejected'
              ? 'rejected'
              : report.status === 'correction_requested'
                ? 'correction_requested'
                : 'open';
      await supabase
        .from('cashier_sessions')
        .update({ status: nextSessionStatus })
        .eq('id', report.sessionId);
    }

    return (await this.getDailyClosingReportById(data.id as string))!;
  }

  public async addFinancialAdjustment(
    input: {
      closingReportId: string;
      adjustmentType: FinancialAdjustmentRecord['adjustmentType'];
      amountEtb: number;
      reason: string;
      isDemo?: boolean;
    },
    actorUserId: string
  ): Promise<DailyClosingReportRecord> {
    const supabase = this.requireAdmin();
    const existing = await this.getDailyClosingReportById(input.closingReportId);
    if (!existing) {
      throw new AppError(404, 'CLOSING_REPORT_NOT_FOUND', 'Daily closing report was not found.');
    }

    const { error } = await supabase.from('financial_adjustments').insert({
      closing_report_id: existing.id,
      adjustment_type: input.adjustmentType,
      amount_etb: round2(input.amountEtb),
      reason: input.reason.trim(),
      authorized_by: actorUserId,
      is_demo: Boolean(input.isDemo ?? existing.isDemo),
    });

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to add financial adjustment.', error.message);
    }

    if (input.adjustmentType === 'cash_correction') {
      const nextExpected = round2(existing.expectedClosingCashEtb + input.amountEtb);
      const nextDiff =
        existing.actualCountedCashEtb !== null
          ? round2(existing.actualCountedCashEtb - nextExpected)
          : null;
      await supabase
        .from('daily_closing_reports')
        .update({
          expected_closing_cash_etb: nextExpected,
          cash_difference_etb: nextDiff,
        })
        .eq('id', existing.id);
    }

    await this.logActivity({
      actorUserId,
      action: 'closing.adjustment_authorized',
      module: 'closing',
      entityType: 'daily_closing_report',
      entityId: existing.id,
      newValue: {
        adjustmentType: input.adjustmentType,
        amountEtb: input.amountEtb,
        reason: input.reason,
      },
    });

    return (await this.getDailyClosingReportById(existing.id))!;
  }

  // -------------------------------------------------------------------------
  // Demo Data Isolation, Idempotent Generation & Non-Destructive Reset
  // -------------------------------------------------------------------------
  public async getDemoDataStatus(): Promise<DemoDataStatus> {
    const supabase = this.requireAdmin();
    const countRows = async (table: string, isDemo: boolean): Promise<number> => {
      const { count } = await supabase
        .from(table)
        .select('id', { count: 'exact', head: true })
        .eq('is_demo', isDemo);
      return count ?? 0;
    };

    const [
      demoCustomers,
      demoOrders,
      demoPayments,
      demoRefunds,
      demoExpenses,
      demoSessions,
      demoClosing,
      demoInvTx,
      demoPromos,
      demoSuppliers,
      demoIngredients,
      demoRecipes,
      realCustomers,
      realOrders,
      realPayments,
      realExpenses,
      realClosing,
      latestDemoOrder,
    ] = await Promise.all([
      countRows('customers', true),
      countRows('orders', true),
      countRows('payments', true),
      countRows('payment_refunds', true),
      countRows('expenses', true),
      countRows('cashier_sessions', true),
      countRows('daily_closing_reports', true),
      countRows('inventory_transactions', true),
      countRows('promotions', true),
      countRows('suppliers', true),
      countRows('ingredients', true),
      countRows('recipes', true),
      countRows('customers', false),
      countRows('orders', false),
      countRows('payments', false),
      countRows('expenses', false),
      countRows('daily_closing_reports', false),
      supabase
        .from('orders')
        .select('created_at')
        .eq('is_demo', true)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    return {
      hasDemoData:
        demoOrders > 0 ||
        demoCustomers > 0 ||
        demoExpenses > 0 ||
        demoSuppliers > 0 ||
        demoIngredients > 0 ||
        demoRecipes > 0,
      demoCounts: {
        customers: demoCustomers,
        orders: demoOrders,
        payments: demoPayments,
        refunds: demoRefunds,
        expenses: demoExpenses,
        sessions: demoSessions,
        closingReports: demoClosing,
        inventoryTransactions: demoInvTx,
        promotions: demoPromos,
        suppliers: demoSuppliers,
        ingredients: demoIngredients,
        recipes: demoRecipes,
      },
      realCounts: {
        customers: realCustomers,
        orders: realOrders,
        payments: realPayments,
        expenses: realExpenses,
        closingReports: realClosing,
      },
      lastGeneratedAtIso: (latestDemoOrder.data?.created_at as string | undefined) ?? null,
    };
  }

  private async clearDemoRecordsOnly(): Promise<void> {
    const supabase = this.requireAdmin();
    await supabase.from('financial_adjustments').delete().eq('is_demo', true);
    await supabase.from('daily_closing_reports').delete().eq('is_demo', true);
    await supabase.from('cash_movements').delete().eq('is_demo', true);
    await supabase.from('cashier_sessions').delete().eq('is_demo', true);
    await supabase.from('expenses').delete().eq('is_demo', true);
    await supabase.from('payment_refunds').delete().eq('is_demo', true);
    await supabase.from('payments').delete().eq('is_demo', true);
    await supabase.from('inventory_transactions').delete().eq('is_demo', true);
    await supabase.from('product_recipes').delete().eq('is_demo', true);
    await supabase.from('recipes').delete().eq('is_demo', true);
    await supabase.from('ingredients').delete().eq('is_demo', true);
    await supabase.from('suppliers').delete().eq('is_demo', true);
    await supabase.from('orders').delete().eq('is_demo', true);
    await supabase.from('promotions').delete().eq('is_demo', true);
    await supabase.from('customers').delete().eq('is_demo', true);
  }

  public async generateDemoData(
    options: { days: number; targetOrders: number; targetCustomers: number; forceRegenerate: boolean },
    actorUserId: string
  ): Promise<DemoDataStatus> {
    const supabase = this.requireAdmin();
    const current = await this.getDemoDataStatus();
    if (current.hasDemoData && !options.forceRegenerate) {
      return current;
    }
    if (options.forceRegenerate) {
      await this.clearDemoRecordsOnly();
    }

    const [staff, providers, products, allIngredients, ingredientCategories] = await Promise.all([
      this.listStaffMembers(),
      this.listPaymentProviders(true),
      this.listProducts({ includeArchived: false }),
      this.listIngredients(false),
      this.listIngredientCategories(),
    ]);
    const realIngredients = allIngredients.filter((ing) => !ing.isDemo);

    const ownerId =
      staff.find((u) => u.roles.includes('owner_super_admin'))?.id || actorUserId;
    const managerId = staff.find((u) => u.roles.includes('manager'))?.id || ownerId;
    const cashierId = staff.find((u) => u.roles.includes('cashier'))?.id || managerId;

    const dataset = buildEthiopianDemoDataset({
      providers,
      products,
      ingredients: realIngredients,
      ingredientCategories,
      ownerId,
      managerId,
      cashierId,
      days: options.days,
      targetOrders: options.targetOrders,
      targetCustomers: options.targetCustomers,
      orderSequenceStart: Math.floor(Date.now() / 1000) % 100000,
    });

    const insertChunked = async (table: string, rows: Record<string, unknown>[]) => {
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        if (chunk.length === 0) continue;
        const { error } = await supabase.from(table).insert(chunk);
        if (error) {
          throw new AppError(500, 'DEMO_INSERT_FAILED', `Failed inserting demo ${table}: ${error.message}`);
        }
      }
    };

    await insertChunked(
      'suppliers',
      dataset.suppliers.map((s) => ({
        id: s.id,
        name: s.name,
        contact_person: s.contactPerson,
        phone: s.phone,
        email: s.email,
        address: s.address,
        notes: s.notes,
        is_active: s.isActive,
        is_demo: true,
        created_at: s.createdAtIso,
        updated_at: s.updatedAtIso,
      }))
    );

    await insertChunked(
      'ingredients',
      dataset.ingredients.map((i) => ({
        id: i.id,
        sku: i.sku,
        name: i.name,
        category_id: i.categoryId,
        description: i.description,
        unit: i.unit,
        current_stock: i.currentStock,
        reorder_level: i.reorderLevel,
        reorder_quantity: i.reorderQuantity,
        unit_cost_etb: i.unitCostEtb,
        supplier_id: i.supplierId,
        storage_info: i.storageInfo,
        expiration_date: i.expirationDate,
        is_active: i.isActive,
        is_demo: true,
        created_at: i.createdAtIso,
        updated_at: i.updatedAtIso,
      }))
    );

    await insertChunked(
      'customers',
      dataset.customers.map((c) => ({
        id: c.id,
        full_name: c.fullName,
        phone: c.phone,
        email: c.email,
        notes: c.notes,
        status: c.status,
        contact_preferences: c.contactPreferences,
        is_demo: true,
        created_at: c.createdAtIso,
        updated_at: c.updatedAtIso,
      }))
    );

    await insertChunked(
      'promotions',
      dataset.promotions.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        description: p.description,
        promotion_type: p.promotionType,
        discount_type: p.discountType,
        discount_value: p.discountValue,
        min_order_etb: p.minOrderEtb,
        max_discount_etb: p.maxDiscountEtb,
        uses_count: p.usesCount,
        starts_at: p.startsAtIso,
        ends_at: p.endsAtIso,
        is_active: p.isActive,
        is_demo: true,
        created_at: p.createdAtIso,
      }))
    );

    await insertChunked(
      'orders',
      dataset.orders.map((o) => ({
        id: o.id,
        order_reference: o.orderReference,
        tracking_token: o.trackingToken,
        customer_id: o.customerId,
        guest_name: o.guestName,
        guest_phone: o.guestPhone,
        guest_email: o.guestEmail,
        fulfillment_method: o.fulfillmentMethod,
        delivery_address: o.deliveryAddress,
        preferred_time: o.preferredTime,
        promotion_id: o.promotionId,
        promotion_snapshot: o.promotionSnapshot,
        subtotal_etb: o.subtotalEtb,
        delivery_fee_etb: o.deliveryFeeEtb,
        discount_etb: o.discountEtb,
        total_etb: o.totalEtb,
        currency: 'ETB',
        status: o.status,
        payment_status: o.paymentStatus,
        is_demo: true,
        created_at: o.createdAtIso,
        updated_at: o.updatedAtIso,
      }))
    );

    const itemRows: Record<string, unknown>[] = [];
    for (const o of dataset.orders) {
      for (const it of o.items) {
        itemRows.push({
          id: it.id,
          order_id: o.id,
          product_id: it.productId,
          variant_id: it.variantId,
          product_name_snapshot: it.productName,
          variant_label_snapshot: it.variantLabel,
          unit_price_etb_snapshot: it.unitPriceEtb,
          quantity: it.quantity,
          line_total_etb: it.lineTotalEtb,
          created_at: o.createdAtIso,
        });
      }
    }
    await insertChunked('order_items', itemRows);

    await insertChunked(
      'payments',
      dataset.payments.map((p) => ({
        id: p.id,
        order_id: p.orderId,
        provider_id: p.providerId,
        payment_method: p.paymentMethod,
        payment_category: p.paymentCategory,
        amount_paid_etb: p.amountPaidEtb,
        refunded_amount_etb: p.refundedAmountEtb,
        payment_reference: p.paymentReference,
        payment_date: p.paymentDateIso,
        payment_status: p.paymentStatus,
        recorded_by: p.recordedBy,
        notes: p.notes,
        is_demo: true,
        created_at: p.createdAtIso,
      }))
    );

    await insertChunked(
      'payment_verifications',
      dataset.payments
        .filter((p) => p.verification)
        .map((p) => ({
          id: p.verification!.id,
          payment_id: p.id,
          verification_status: p.verification!.verificationStatus,
          verified_by: p.verification!.verifiedBy,
          verified_at: p.verification!.verifiedAtIso,
          verification_notes: p.verification!.verificationNotes,
        }))
    );

    await insertChunked(
      'payment_refunds',
      dataset.refunds.map((r) => ({
        id: r.id,
        payment_id: r.paymentId,
        order_id: r.orderId,
        provider_id: r.providerId,
        payment_method: r.paymentMethod,
        payment_category: r.paymentCategory,
        amount_etb: r.amountEtb,
        refund_type: r.refundType,
        reason: r.reason,
        reference_number: r.referenceNumber,
        refunded_by: r.refundedBy,
        refunded_at: r.refundedAtIso,
        is_demo: true,
      }))
    );

    await insertChunked(
      'expenses',
      dataset.expenses.map((e) => ({
        id: e.id,
        expense_date: e.expenseDate,
        category: e.category,
        description: e.description,
        amount_etb: e.amountEtb,
        provider_id: e.providerId,
        payment_method: e.paymentMethod,
        payment_category: e.paymentCategory,
        reference_number: e.referenceNumber,
        recorded_by: e.recordedBy,
        approved_by: e.approvedBy,
        notes: e.notes,
        is_demo: true,
        created_at: e.createdAtIso,
      }))
    );

    await insertChunked(
      'cashier_sessions',
      dataset.sessions.map((s) => ({
        id: s.id,
        business_date: s.businessDate,
        opened_by: s.openedBy,
        opened_at: s.openedAtIso,
        opening_float_etb: s.openingFloatEtb,
        status: s.status,
        notes: s.notes,
        is_demo: true,
      }))
    );

    await insertChunked(
      'cash_movements',
      dataset.cashMovements.map((m) => ({
        id: m.id,
        session_id: m.sessionId,
        business_date: m.businessDate,
        movement_type: m.movementType,
        amount_etb: m.amountEtb,
        reason: m.reason,
        reference_number: m.referenceNumber,
        performed_by: m.performedBy,
        performed_at: m.performedAtIso,
        is_demo: true,
      }))
    );

    await insertChunked(
      'daily_closing_reports',
      dataset.closingReports.map((c) => ({
        id: c.id,
        business_date: c.businessDate,
        session_id: c.sessionId,
        cashier_id: c.cashierId,
        status: c.status,
        opening_float_etb: c.openingFloatEtb,
        verified_cash_sales_etb: c.verifiedCashSalesEtb,
        other_cash_in_etb: c.otherCashInEtb,
        cash_refunds_etb: c.cashRefundsEtb,
        cash_expenses_etb: c.cashExpensesEtb,
        cash_drops_withdrawals_etb: c.cashDropsWithdrawalsEtb,
        expected_closing_cash_etb: c.expectedClosingCashEtb,
        actual_counted_cash_etb: c.actualCountedCashEtb,
        cash_difference_etb: c.cashDifferenceEtb,
        completed_order_sales_etb: c.completedOrderSalesEtb,
        total_verified_collections_etb: c.totalVerifiedCollectionsEtb,
        provider_breakdown_json: c.providerBreakdown,
        cashier_notes: c.cashierNotes,
        submitted_at: c.submittedAtIso,
        reviewed_by: c.reviewedBy,
        reviewed_at: c.reviewedAtIso,
        review_notes: c.reviewNotes,
        snapshot_locked_at: c.snapshotLockedAtIso,
        is_demo: true,
        created_at: c.createdAtIso,
        updated_at: c.updatedAtIso,
      }))
    );

    await insertChunked(
      'inventory_transactions',
      dataset.inventoryTransactions.map((t) => ({
        id: t.id,
        ingredient_id: t.ingredientId,
        transaction_type: t.transactionType,
        quantity_delta: t.quantityDelta,
        unit: t.unit,
        previous_stock: t.previousStock,
        new_stock: t.newStock,
        reference_number: t.referenceNumber,
        idempotency_key: t.idempotencyKey,
        performed_by: t.performedBy,
        notes: t.notes,
        is_demo: true,
        created_at: t.createdAtIso,
      }))
    );

    if (dataset.detailedRecipes.length > 0) {
      await insertChunked(
        'recipes',
        dataset.detailedRecipes.map((r) => ({
          id: r.id,
          name: r.name,
          product_id: r.productId,
          variant_id: r.variantId,
          status: r.status,
          active_version_id: null,
          is_archived: r.isArchived,
          is_demo: true,
          created_by: r.createdBy,
          created_at: r.createdAtIso,
          updated_at: r.updatedAtIso,
        }))
      );

      const verRows: Record<string, unknown>[] = [];
      const lineRows: Record<string, unknown>[] = [];
      for (const r of dataset.detailedRecipes) {
        for (const v of r.versions) {
          verRows.push({
            id: v.id,
            recipe_id: r.id,
            version_number: v.versionNumber,
            preparation_instructions: v.preparationInstructions,
            yield_quantity: v.yieldQuantity,
            yield_unit: v.yieldUnit,
            portion_size: v.portionSize,
            estimated_prep_minutes: v.estimatedPrepMinutes,
            notes: v.notes,
            status: v.status,
            is_active: v.isActive,
            created_by: v.createdBy,
            created_at: v.createdAtIso,
          });
          for (const l of v.ingredients) {
            lineRows.push({
              id: l.id,
              recipe_version_id: v.id,
              ingredient_id: l.ingredientId,
              quantity: l.quantity,
              unit: l.unit,
              notes: l.notes,
            });
          }
        }
      }
      await insertChunked('recipe_versions', verRows);
      await insertChunked('recipe_version_ingredients', lineRows);

      for (const r of dataset.detailedRecipes) {
        if (r.activeVersionId) {
          await supabase
            .from('recipes')
            .update({ active_version_id: r.activeVersionId })
            .eq('id', r.id);
        }
      }
    }

    await insertChunked(
      'product_recipes',
      dataset.productRecipes.map((pr) => ({
        id: pr.id,
        product_id: pr.productId,
        variant_id: pr.variantId ?? null,
        ingredient_id: pr.ingredientId,
        quantity_required: pr.quantityRequired,
        is_demo: true,
      }))
    );

    await this.logActivity({
      actorUserId,
      action: 'demo_data.generated',
      module: 'settings',
      entityType: 'demo_dataset',
      entityId: 'ethiopian_cafe_demo',
      newValue: {
        orders: dataset.orders.length,
        customers: dataset.customers.length,
        payments: dataset.payments.length,
        suppliers: dataset.suppliers.length,
        ingredients: dataset.ingredients.length,
        recipes: dataset.detailedRecipes.length,
      },
    });

    return this.getDemoDataStatus();
  }

  public async resetDemoData(actorUserId: string): Promise<DemoDataStatus> {
    const before = await this.getDemoDataStatus();
    await this.clearDemoRecordsOnly();
    await this.logActivity({
      actorUserId,
      action: 'demo_data.reset',
      module: 'settings',
      entityType: 'demo_dataset',
      entityId: 'ethiopian_cafe_demo',
      previousValue: before.demoCounts,
      newValue: { realPreservedOrders: before.realCounts.orders },
    });
    return this.getDemoDataStatus();
  }

  // -------------------------------------------------------------------------
  // Promotions
  // -------------------------------------------------------------------------
  private mapPromotionRow(
    row: Record<string, unknown>,
    discountTotalsByPromoId: Map<string, number>
  ): PromotionRecord {
    const base = {
      id: row.id as string,
      code: row.code as string,
      name: row.name as string,
      description: (row.description as string | null) ?? null,
      promotionType: ((row.promotion_type as PromotionType) || 'promo_code'),
      discountType: row.discount_type as 'percentage' | 'fixed_etb',
      discountValue: Number(row.discount_value),
      minOrderEtb: Number(row.min_order_etb ?? 0),
      maxDiscountEtb: row.max_discount_etb !== null && row.max_discount_etb !== undefined
        ? Number(row.max_discount_etb)
        : null,
      maxUses: row.max_uses !== null && row.max_uses !== undefined ? Number(row.max_uses) : null,
      maxUsesPerCustomer:
        row.max_uses_per_customer !== null && row.max_uses_per_customer !== undefined
          ? Number(row.max_uses_per_customer)
          : null,
      usesCount: Number(row.uses_count ?? 0),
      applicableProductIds: Array.isArray(row.applicable_product_ids)
        ? (row.applicable_product_ids as string[])
        : [],
      applicableCategoryIds: Array.isArray(row.applicable_category_ids)
        ? (row.applicable_category_ids as string[])
        : [],
      startsAtIso: (row.starts_at as string | null) ?? null,
      endsAtIso: (row.ends_at as string | null) ?? null,
      isActive: Boolean(row.is_active),
      isDemo: Boolean(row.is_demo),
      createdAtIso: row.created_at as string,
    };
    return {
      ...base,
      computedStatus: computePromotionStatus(base),
      totalDiscountGrantedEtb: Number(
        (discountTotalsByPromoId.get(base.id) ?? 0).toFixed(2)
      ),
    };
  }

  public async listPromotions(): Promise<PromotionRecord[]> {
    const supabase = this.requireAdmin();
    const [{ data, error }, { data: usageRows }] = await Promise.all([
      supabase.from('promotions').select('*').order('created_at', { ascending: false }),
      supabase.from('promotion_usage').select('promotion_id, discount_applied_etb, orders(status)'),
    ]);

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to list promotions.', error.message);
    }

    const totalsMap = new Map<string, number>();
    for (const u of usageRows || []) {
      const ord = u.orders as { status?: string } | null;
      if (ord?.status === 'cancelled') continue;
      const pid = u.promotion_id as string;
      totalsMap.set(pid, (totalsMap.get(pid) || 0) + Number(u.discount_applied_etb || 0));
    }

    return (data || []).map((row) => this.mapPromotionRow(row as Record<string, unknown>, totalsMap));
  }

  public async createPromotion(
    input: {
      code: string;
      name: string;
      description?: string | null;
      promotionType?: PromotionType;
      discountType: 'percentage' | 'fixed_etb';
      discountValue: number;
      minOrderEtb?: number;
      maxDiscountEtb?: number | null;
      maxUses?: number | null;
      maxUsesPerCustomer?: number | null;
      applicableProductIds?: string[];
      applicableCategoryIds?: string[];
      startsAtIso?: string | null;
      endsAtIso?: string | null;
      isActive?: boolean;
    },
    actorUserId: string
  ): Promise<PromotionRecord> {
    const supabase = this.requireAdmin();
    if (input.discountType === 'percentage' && input.discountValue > 100) {
      throw new AppError(400, 'INVALID_PERCENTAGE', 'Percentage discount cannot exceed 100%.');
    }
    if (
      input.startsAtIso &&
      input.endsAtIso &&
      new Date(input.endsAtIso).getTime() <= new Date(input.startsAtIso).getTime()
    ) {
      throw new AppError(400, 'INVALID_DATE_RANGE', 'Promotion end date must be after start date.');
    }

    const { data, error } = await supabase
      .from('promotions')
      .insert({
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        description: input.description?.trim() || null,
        promotion_type: input.promotionType ?? 'promo_code',
        discount_type: input.discountType,
        discount_value: input.discountValue,
        min_order_etb: input.minOrderEtb ?? 0,
        max_discount_etb: input.maxDiscountEtb ?? null,
        max_uses: input.maxUses ?? null,
        max_uses_per_customer: input.maxUsesPerCustomer ?? null,
        applicable_product_ids: input.applicableProductIds ?? [],
        applicable_category_ids: input.applicableCategoryIds ?? [],
        starts_at: input.startsAtIso ?? null,
        ends_at: input.endsAtIso ?? null,
        is_active: input.isActive ?? true,
      })
      .select('*')
      .single();

    if (error || !data) {
      const status = error?.code === '23505' ? 409 : 500;
      throw new AppError(status, 'PROMOTION_CREATE_FAILED', error?.message || 'Unable to create promotion.');
    }

    await this.logActivity({
      actorUserId,
      action: 'promotion.created',
      module: 'promotions',
      entityType: 'promotion',
      entityId: data.id as string,
      newValue: {
        code: data.code,
        promotionType: data.promotion_type,
        discountType: data.discount_type,
        discountValue: data.discount_value,
      },
      metadata: { code: data.code },
    });

    return this.mapPromotionRow(data as Record<string, unknown>, new Map());
  }

  public async updatePromotion(
    id: string,
    input: Partial<{
      code: string;
      name: string;
      description: string | null;
      promotionType: PromotionType;
      discountType: 'percentage' | 'fixed_etb';
      discountValue: number;
      minOrderEtb: number;
      maxDiscountEtb: number | null;
      maxUses: number | null;
      maxUsesPerCustomer: number | null;
      applicableProductIds: string[];
      applicableCategoryIds: string[];
      startsAtIso: string | null;
      endsAtIso: string | null;
      isActive: boolean;
    }>,
    actorUserId: string
  ): Promise<PromotionRecord> {
    const supabase = this.requireAdmin();
    const { data: prevRow } = await supabase.from('promotions').select('*').eq('id', id).maybeSingle();
    if (!prevRow) {
      throw new AppError(404, 'PROMOTION_NOT_FOUND', 'Promotion was not found.');
    }

    const patch: Record<string, unknown> = {};
    if (input.code !== undefined) patch.code = input.code.trim().toUpperCase();
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.description !== undefined) patch.description = input.description?.trim() || null;
    if (input.promotionType !== undefined) patch.promotion_type = input.promotionType;
    if (input.discountType !== undefined) patch.discount_type = input.discountType;
    if (input.discountValue !== undefined) patch.discount_value = input.discountValue;
    if (input.minOrderEtb !== undefined) patch.min_order_etb = input.minOrderEtb;
    if (input.maxDiscountEtb !== undefined) patch.max_discount_etb = input.maxDiscountEtb;
    if (input.maxUses !== undefined) patch.max_uses = input.maxUses;
    if (input.maxUsesPerCustomer !== undefined) patch.max_uses_per_customer = input.maxUsesPerCustomer;
    if (input.applicableProductIds !== undefined) patch.applicable_product_ids = input.applicableProductIds;
    if (input.applicableCategoryIds !== undefined) patch.applicable_category_ids = input.applicableCategoryIds;
    if (input.startsAtIso !== undefined) patch.starts_at = input.startsAtIso;
    if (input.endsAtIso !== undefined) patch.ends_at = input.endsAtIso;
    if (input.isActive !== undefined) patch.is_active = input.isActive;

    const { data, error } = await supabase
      .from('promotions')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to update promotion.', error.message);
    }
    if (!data) {
      throw new AppError(404, 'PROMOTION_NOT_FOUND', 'Promotion was not found.');
    }

    await this.logActivity({
      actorUserId,
      action: 'promotion.updated',
      module: 'promotions',
      entityType: 'promotion',
      entityId: id,
      previousValue: {
        code: prevRow.code,
        discountValue: prevRow.discount_value,
        isActive: prevRow.is_active,
      },
      newValue: {
        code: data.code,
        discountValue: data.discount_value,
        isActive: data.is_active,
      },
      metadata: patch,
    });

    const refreshed = await this.listPromotions();
    return refreshed.find((p) => p.id === id) || this.mapPromotionRow(data as Record<string, unknown>, new Map());
  }

  public async deletePromotion(id: string, actorUserId: string): Promise<void> {
    const supabase = this.requireAdmin();
    const { data: prev } = await supabase.from('promotions').select('code').eq('id', id).maybeSingle();
    const { error } = await supabase.from('promotions').delete().eq('id', id);
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to delete promotion.', error.message);
    }
    await this.logActivity({
      actorUserId,
      action: 'promotion.deleted',
      module: 'promotions',
      entityType: 'promotion',
      entityId: id,
      previousValue: prev ? { code: prev.code } : null,
      metadata: {},
    });
  }

  // -------------------------------------------------------------------------
  // Inventory Categories, Suppliers, Ingredients, Transactions & Recipes
  // -------------------------------------------------------------------------
  public async listIngredientCategories(): Promise<IngredientCategoryRecord[]> {
    const supabase = this.requireAdmin();
    const { data, error } = await supabase
      .from('ingredient_categories')
      .select('*')
      .order('name', { ascending: true });

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to fetch ingredient categories.', error.message);
    }
    return (data || []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      description: (row.description as string | null) ?? null,
      isActive: Boolean(row.is_active),
      createdAtIso: row.created_at as string,
    }));
  }

  public async createIngredientCategory(
    input: { name: string; description?: string | null; isActive?: boolean },
    actorUserId: string
  ): Promise<IngredientCategoryRecord> {
    const supabase = this.requireAdmin();
    const { data, error } = await supabase
      .from('ingredient_categories')
      .insert({
        name: input.name.trim(),
        description: input.description?.trim() || null,
        is_active: input.isActive ?? true,
      })
      .select('*')
      .single();

    if (error || !data) {
      const status = error?.code === '23505' ? 409 : 500;
      throw new AppError(status, 'CATEGORY_CREATE_FAILED', error?.message || 'Unable to create ingredient category.');
    }

    await this.logActivity({
      actorUserId,
      action: 'ingredient_category.created',
      module: 'inventory',
      entityType: 'ingredient_category',
      entityId: data.id as string,
      newValue: { name: data.name },
    });

    return {
      id: data.id as string,
      name: data.name as string,
      description: (data.description as string | null) ?? null,
      isActive: Boolean(data.is_active),
      createdAtIso: data.created_at as string,
    };
  }

  public async listSuppliers(includeInactive = true): Promise<SupplierRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase.from('suppliers').select('*').order('name', { ascending: true });
    if (!includeInactive) {
      query = query.eq('is_active', true);
    }
    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to fetch suppliers.', error.message);
    }
    return (data || []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      contactPerson: (row.contact_person as string | null) ?? null,
      phone: (row.phone as string | null) ?? null,
      email: (row.email as string | null) ?? null,
      address: (row.address as string | null) ?? null,
      notes: (row.notes as string | null) ?? null,
      isActive: Boolean(row.is_active),
      isDemo: Boolean(row.is_demo),
      createdAtIso: row.created_at as string,
      updatedAtIso: row.updated_at as string,
    }));
  }

  public async createSupplier(
    input: {
      name: string;
      contactPerson?: string | null;
      phone?: string | null;
      email?: string | null;
      address?: string | null;
      notes?: string | null;
      isActive?: boolean;
    },
    actorUserId: string
  ): Promise<SupplierRecord> {
    const supabase = this.requireAdmin();
    const { data, error } = await supabase
      .from('suppliers')
      .insert({
        name: input.name.trim(),
        contact_person: input.contactPerson?.trim() || null,
        phone: input.phone?.trim() || null,
        email: input.email?.trim() || null,
        address: input.address?.trim() || null,
        notes: input.notes?.trim() || null,
        is_active: input.isActive ?? true,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(500, 'DB_ERROR', 'Unable to create supplier.', error?.message);
    }

    await this.logActivity({
      actorUserId,
      action: 'supplier.created',
      module: 'inventory',
      entityType: 'supplier',
      entityId: data.id as string,
      newValue: { name: data.name, phone: data.phone },
    });

    return {
      id: data.id as string,
      name: data.name as string,
      contactPerson: (data.contact_person as string | null) ?? null,
      phone: (data.phone as string | null) ?? null,
      email: (data.email as string | null) ?? null,
      address: (data.address as string | null) ?? null,
      notes: (data.notes as string | null) ?? null,
      isActive: Boolean(data.is_active),
      isDemo: Boolean(data.is_demo),
      createdAtIso: data.created_at as string,
      updatedAtIso: data.updated_at as string,
    };
  }

  public async updateSupplier(
    id: string,
    input: Partial<{
      name: string;
      contactPerson: string | null;
      phone: string | null;
      email: string | null;
      address: string | null;
      notes: string | null;
      isActive: boolean;
    }>,
    actorUserId: string
  ): Promise<SupplierRecord> {
    const supabase = this.requireAdmin();
    const { data: prev } = await supabase.from('suppliers').select('name, is_active').eq('id', id).maybeSingle();
    if (!prev) {
      throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Supplier record was not found.');
    }

    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.contactPerson !== undefined) patch.contact_person = input.contactPerson?.trim() || null;
    if (input.phone !== undefined) patch.phone = input.phone?.trim() || null;
    if (input.email !== undefined) patch.email = input.email?.trim() || null;
    if (input.address !== undefined) patch.address = input.address?.trim() || null;
    if (input.notes !== undefined) patch.notes = input.notes?.trim() || null;
    if (input.isActive !== undefined) patch.is_active = input.isActive;

    const { data, error } = await supabase
      .from('suppliers')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(500, 'DB_ERROR', 'Unable to update supplier.', error?.message);
    }

    await this.logActivity({
      actorUserId,
      action: 'supplier.updated',
      module: 'inventory',
      entityType: 'supplier',
      entityId: id,
      previousValue: { name: prev.name, isActive: prev.is_active },
      newValue: { name: data.name, isActive: data.is_active },
    });

    return {
      id: data.id as string,
      name: data.name as string,
      contactPerson: (data.contact_person as string | null) ?? null,
      phone: (data.phone as string | null) ?? null,
      email: (data.email as string | null) ?? null,
      address: (data.address as string | null) ?? null,
      notes: (data.notes as string | null) ?? null,
      isActive: Boolean(data.is_active),
      isDemo: Boolean(data.is_demo),
      createdAtIso: data.created_at as string,
      updatedAtIso: data.updated_at as string,
    };
  }

  private mapIngredientRow(row: Record<string, unknown>): IngredientRecord {
    const currentStock = Number(row.current_stock);
    const reorderLevel = Number(row.reorder_level);
    const isActive = Boolean(row.is_active);
    const cat = row.ingredient_categories as { name?: string } | null;
    const sup = row.suppliers as { name?: string } | null;

    return {
      id: row.id as string,
      sku: row.sku as string,
      name: row.name as string,
      categoryId: (row.category_id as string | null) ?? null,
      categoryName: cat?.name ?? null,
      description: (row.description as string | null) ?? null,
      unit: row.unit as string,
      currentStock,
      reorderLevel,
      reorderQuantity:
        row.reorder_quantity !== null && row.reorder_quantity !== undefined
          ? Number(row.reorder_quantity)
          : null,
      unitCostEtb:
        row.unit_cost_etb !== null && row.unit_cost_etb !== undefined
          ? Number(row.unit_cost_etb)
          : null,
      supplierId: (row.supplier_id as string | null) ?? null,
      supplierName: sup?.name ?? null,
      storageInfo: (row.storage_info as string | null) ?? null,
      expirationDate: (row.expiration_date as string | null) ?? null,
      isActive,
      isDemo: Boolean(row.is_demo),
      status: computeIngredientStatus(currentStock, reorderLevel, isActive),
      createdAtIso: row.created_at as string,
      updatedAtIso: row.updated_at as string,
    };
  }

  public async listIngredients(includeArchived = false): Promise<IngredientRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('ingredients')
      .select('*, ingredient_categories(name), suppliers(name)')
      .order('name', { ascending: true });
    if (!includeArchived) {
      query = query.eq('is_active', true);
    }
    const { data, error } = await query;

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to fetch ingredients.', error.message);
    }

    return (data || []).map((row) => this.mapIngredientRow(row as Record<string, unknown>));
  }

  public async createIngredient(
    input: {
      sku: string;
      name: string;
      categoryId?: string | null;
      description?: string | null;
      unit: string;
      currentStock: number;
      reorderLevel: number;
      reorderQuantity?: number | null;
      unitCostEtb?: number | null;
      supplierId?: string | null;
      storageInfo?: string | null;
      expirationDate?: string | null;
      isActive?: boolean;
    },
    actorUserId: string
  ): Promise<IngredientRecord> {
    const supabase = this.requireAdmin();
    const { data, error } = await supabase
      .from('ingredients')
      .insert({
        sku: input.sku.trim().toUpperCase(),
        name: input.name.trim(),
        category_id: input.categoryId ?? null,
        description: input.description?.trim() || null,
        unit: normalizeUnit(input.unit) || input.unit.trim(),
        current_stock: input.currentStock,
        reorder_level: input.reorderLevel,
        reorder_quantity: input.reorderQuantity ?? null,
        unit_cost_etb: input.unitCostEtb ?? null,
        supplier_id: input.supplierId ?? null,
        storage_info: input.storageInfo?.trim() || null,
        expiration_date: input.expirationDate?.trim() || null,
        is_active: input.isActive ?? true,
      })
      .select('*, ingredient_categories(name), suppliers(name)')
      .single();

    if (error || !data) {
      const status = error?.code === '23505' ? 409 : 500;
      throw new AppError(status, 'INGREDIENT_CREATE_FAILED', error?.message || 'Unable to create ingredient.');
    }

    await this.logActivity({
      actorUserId,
      action: 'ingredient.created',
      module: 'inventory',
      entityType: 'ingredient',
      entityId: data.id as string,
      newValue: { sku: data.sku, name: data.name, currentStock: data.current_stock },
      metadata: { sku: data.sku, name: data.name },
    });

    return this.mapIngredientRow(data as Record<string, unknown>);
  }

  public async updateIngredient(
    id: string,
    input: Partial<{
      sku: string;
      name: string;
      categoryId: string | null;
      description: string | null;
      unit: string;
      reorderLevel: number;
      reorderQuantity: number | null;
      unitCostEtb: number | null;
      supplierId: string | null;
      storageInfo: string | null;
      expirationDate: string | null;
      isActive: boolean;
    }>,
    actorUserId: string
  ): Promise<IngredientRecord> {
    const supabase = this.requireAdmin();
    const { data: prev } = await supabase.from('ingredients').select('*').eq('id', id).maybeSingle();
    if (!prev) {
      throw new AppError(404, 'INGREDIENT_NOT_FOUND', 'Ingredient was not found.');
    }

    const patch: Record<string, unknown> = {};
    if (input.sku !== undefined) patch.sku = input.sku.trim().toUpperCase();
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.categoryId !== undefined) patch.category_id = input.categoryId;
    if (input.description !== undefined) patch.description = input.description?.trim() || null;
    if (input.unit !== undefined) patch.unit = normalizeUnit(input.unit) || input.unit.trim();
    if (input.reorderLevel !== undefined) patch.reorder_level = input.reorderLevel;
    if (input.reorderQuantity !== undefined) patch.reorder_quantity = input.reorderQuantity;
    if (input.unitCostEtb !== undefined) patch.unit_cost_etb = input.unitCostEtb;
    if (input.supplierId !== undefined) patch.supplier_id = input.supplierId;
    if (input.storageInfo !== undefined) patch.storage_info = input.storageInfo?.trim() || null;
    if (input.expirationDate !== undefined) patch.expiration_date = input.expirationDate?.trim() || null;
    if (input.isActive !== undefined) patch.is_active = input.isActive;

    const { data, error } = await supabase
      .from('ingredients')
      .update(patch)
      .eq('id', id)
      .select('*, ingredient_categories(name), suppliers(name)')
      .maybeSingle();

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to update ingredient.', error.message);
    }
    if (!data) {
      throw new AppError(404, 'INGREDIENT_NOT_FOUND', 'Ingredient was not found.');
    }

    await this.logActivity({
      actorUserId,
      action: input.isActive === false && prev.is_active ? 'ingredient.archived' : 'ingredient.updated',
      module: 'inventory',
      entityType: 'ingredient',
      entityId: id,
      previousValue: {
        sku: prev.sku,
        name: prev.name,
        reorderLevel: prev.reorder_level,
        unitCostEtb: prev.unit_cost_etb,
        isActive: prev.is_active,
      },
      newValue: {
        sku: data.sku,
        name: data.name,
        reorderLevel: data.reorder_level,
        unitCostEtb: data.unit_cost_etb,
        isActive: data.is_active,
      },
      metadata: patch,
    });

    return this.mapIngredientRow(data as Record<string, unknown>);
  }

  public async listInventoryTransactions(filter?: {
    ingredientId?: string;
    transactionType?: string;
  }): Promise<InventoryTransactionRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('inventory_transactions')
      .select('*, ingredients(name, unit), profiles(full_name)')
      .order('created_at', { ascending: false })
      .limit(300);

    if (filter?.ingredientId) {
      query = query.eq('ingredient_id', filter.ingredientId);
    }
    if (filter?.transactionType) {
      query = query.eq('transaction_type', filter.transactionType);
    }

    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to load inventory transactions.', error.message);
    }

    return (data || []).map((row) => {
      const ing = row.ingredients as { name?: string; unit?: string } | null;
      const prof = row.profiles as { full_name?: string } | null;
      return {
        id: row.id as string,
        ingredientId: row.ingredient_id as string,
        ingredientName: ing?.name,
        ingredientUnit: ing?.unit,
        transactionType: row.transaction_type as InventoryTransactionType,
        quantityDelta: Number(row.quantity_delta),
        unit: (row.unit as string | null) || ing?.unit || '',
        previousStock:
          row.previous_stock !== null && row.previous_stock !== undefined
            ? Number(row.previous_stock)
            : null,
        newStock:
          row.new_stock !== null && row.new_stock !== undefined ? Number(row.new_stock) : null,
        referenceOrderId: (row.reference_order_id as string | null) ?? null,
        referenceNumber: (row.reference_number as string | null) ?? null,
        idempotencyKey: (row.idempotency_key as string | null) ?? null,
        performedBy: (row.performed_by as string | null) ?? null,
        performedByName: prof?.full_name || null,
        notes: (row.notes as string | null) ?? null,
        isDemo: Boolean(row.is_demo),
        createdAtIso: row.created_at as string,
      };
    });
  }

  public async recordInventoryTransaction(
    input: {
      ingredientId: string;
      transactionType: InventoryTransactionType;
      quantityDelta: number;
      unit?: string;
      referenceOrderId?: string | null;
      referenceNumber?: string | null;
      idempotencyKey?: string | null;
      notes?: string | null;
    },
    actorUserId: string
  ): Promise<{
    transaction: InventoryTransactionRecord;
    ingredient: IngredientRecord;
    deduplicated?: boolean;
  }> {
    const supabase = this.requireAdmin();
    const idempKey = input.idempotencyKey?.trim() || null;

    if (idempKey) {
      const { data: existingTx } = await supabase
        .from('inventory_transactions')
        .select('*, ingredients(name, unit)')
        .eq('idempotency_key', idempKey)
        .maybeSingle();

      if (existingTx) {
        const ingredients = await this.listIngredients(true);
        const ing = ingredients.find((i) => i.id === existingTx.ingredient_id)!;
        return {
          deduplicated: true,
          ingredient: ing,
          transaction: {
            id: existingTx.id as string,
            ingredientId: existingTx.ingredient_id as string,
            ingredientName: ing?.name,
            ingredientUnit: ing?.unit,
            transactionType: existingTx.transaction_type as InventoryTransactionType,
            quantityDelta: Number(existingTx.quantity_delta),
            unit: (existingTx.unit as string | null) || ing?.unit || '',
            previousStock:
              existingTx.previous_stock !== null ? Number(existingTx.previous_stock) : null,
            newStock: existingTx.new_stock !== null ? Number(existingTx.new_stock) : null,
            referenceOrderId: (existingTx.reference_order_id as string | null) ?? null,
            referenceNumber: (existingTx.reference_number as string | null) ?? null,
            idempotencyKey: idempKey,
            performedBy: (existingTx.performed_by as string | null) ?? null,
            notes: (existingTx.notes as string | null) ?? null,
            createdAtIso: existingTx.created_at as string,
          },
        };
      }
    }

    const ingredients = await this.listIngredients(true);
    const ing = ingredients.find((i) => i.id === input.ingredientId);
    if (!ing) {
      throw new AppError(404, 'INGREDIENT_NOT_FOUND', 'Ingredient was not found.');
    }

    const convertedMagnitude = input.unit
      ? convertUnitQuantity(Math.abs(input.quantityDelta), input.unit, ing.unit)
      : Math.abs(input.quantityDelta);

    const isDeductionType = ['usage', 'wastage', 'damaged', 'expired'].includes(
      input.transactionType
    );
    const isAdditionType = ['purchase', 'received', 'return'].includes(input.transactionType);

    const signedDelta = isAdditionType
      ? convertedMagnitude
      : isDeductionType
        ? -convertedMagnitude
        : input.unit
          ? convertUnitQuantity(input.quantityDelta, input.unit, ing.unit)
          : input.quantityDelta;

    const previousStock = ing.currentStock;
    const nextStock = Number((previousStock + signedDelta).toFixed(3));
    if (nextStock < 0) {
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK',
        `Stock cannot fall below zero (${ing.currentStock} ${ing.unit} available).`
      );
    }

    await supabase.from('ingredients').update({ current_stock: nextStock }).eq('id', ing.id);

    const { data: txRow, error: txErr } = await supabase
      .from('inventory_transactions')
      .insert({
        ingredient_id: ing.id,
        transaction_type: input.transactionType,
        quantity_delta: Number(signedDelta.toFixed(3)),
        unit: ing.unit,
        previous_stock: previousStock,
        new_stock: nextStock,
        reference_order_id: input.referenceOrderId ?? null,
        reference_number: input.referenceNumber?.trim() || null,
        idempotency_key: idempKey,
        performed_by: actorUserId,
        notes: input.notes?.trim() || null,
      })
      .select('*')
      .single();

    if (txErr || !txRow) {
      throw new AppError(500, 'DB_ERROR', 'Unable to record inventory transaction.', txErr?.message);
    }

    await this.logActivity({
      actorUserId,
      action: 'inventory.transaction_recorded',
      module: 'inventory',
      entityType: 'ingredient',
      entityId: ing.id,
      previousValue: { currentStock: previousStock },
      newValue: {
        currentStock: nextStock,
        transactionType: input.transactionType,
        quantityDelta: Number(signedDelta.toFixed(3)),
        referenceNumber: input.referenceNumber?.trim() || null,
      },
      metadata: {
        sku: ing.sku,
        transactionType: input.transactionType,
        quantityDelta: Number(signedDelta.toFixed(3)),
        resultingStock: nextStock,
      },
    });

    if (nextStock <= ing.reorderLevel && ing.isActive) {
      await this.createStaffNotification({
        roles: ['owner_super_admin', 'manager', 'inventory_staff'],
        title: `Low Stock Alert · ${ing.name}`,
        body: `${ing.name} (${ing.sku}) is at ${nextStock} ${ing.unit} (reorder level: ${ing.reorderLevel} ${ing.unit}).`,
      });
    }

    const updatedIng: IngredientRecord = {
      ...ing,
      currentStock: nextStock,
      status: computeIngredientStatus(nextStock, ing.reorderLevel, ing.isActive),
      updatedAtIso: new Date().toISOString(),
    };

    return {
      ingredient: updatedIng,
      transaction: {
        id: txRow.id as string,
        ingredientId: ing.id,
        ingredientName: ing.name,
        ingredientUnit: ing.unit,
        transactionType: input.transactionType,
        quantityDelta: Number(signedDelta.toFixed(3)),
        unit: ing.unit,
        previousStock,
        newStock: nextStock,
        referenceOrderId: (txRow.reference_order_id as string | null) ?? null,
        referenceNumber: (txRow.reference_number as string | null) ?? null,
        idempotencyKey: idempKey,
        performedBy: actorUserId,
        notes: (txRow.notes as string | null) ?? null,
        createdAtIso: txRow.created_at as string,
      },
    };
  }

  public async listProductRecipes(productId?: string): Promise<ProductRecipeRecord[]> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('product_recipes')
      .select('id, product_id, variant_id, ingredient_id, quantity_required, is_demo, products(name), product_variants(label), ingredients(name, unit)');

    if (productId) {
      query = query.eq('product_id', productId);
    }

    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to load product recipes.', error.message);
    }

    return (data || []).map((row) => {
      const prod = row.products as { name?: string } | null;
      const variant = row.product_variants as { label?: string } | null;
      const ing = row.ingredients as { name?: string; unit?: string } | null;
      return {
        id: row.id as string,
        productId: row.product_id as string,
        productName: prod?.name,
        variantId: (row.variant_id as string | null) ?? null,
        variantLabel: variant?.label || null,
        ingredientId: row.ingredient_id as string,
        ingredientName: ing?.name,
        ingredientUnit: ing?.unit,
        quantityRequired: Number(row.quantity_required),
        isDemo: Boolean((row as Record<string, unknown>).is_demo),
      };
    });
  }

  public async upsertProductRecipe(
    input: {
      productId: string;
      variantId?: string | null;
      ingredientId: string;
      quantityRequired: number;
    },
    actorUserId: string
  ): Promise<ProductRecipeRecord> {
    const supabase = this.requireAdmin();
    const existingList = await this.listProductRecipes(input.productId);
    const existing = existingList.find(
      (r) =>
        r.ingredientId === input.ingredientId &&
        (r.variantId || null) === (input.variantId || null)
    );

    if (existing) {
      await supabase
        .from('product_recipes')
        .update({ quantity_required: input.quantityRequired })
        .eq('id', existing.id);

      await this.logActivity({
        actorUserId,
        action: 'recipe.updated',
        module: 'recipes',
        entityType: 'product_recipe',
        entityId: existing.id,
        metadata: { productId: input.productId, ingredientId: input.ingredientId, quantityRequired: input.quantityRequired },
      });

      return { ...existing, quantityRequired: input.quantityRequired };
    }

    const { data, error } = await supabase
      .from('product_recipes')
      .insert({
        product_id: input.productId,
        variant_id: input.variantId ?? null,
        ingredient_id: input.ingredientId,
        quantity_required: input.quantityRequired,
      })
      .select('id')
      .single();

    if (error || !data) {
      throw new AppError(500, 'DB_ERROR', 'Unable to save product recipe.', error?.message);
    }

    await this.logActivity({
      actorUserId,
      action: 'recipe.created',
      module: 'recipes',
      entityType: 'product_recipe',
      entityId: data.id as string,
      metadata: { productId: input.productId, ingredientId: input.ingredientId, quantityRequired: input.quantityRequired },
    });

    const refreshed = await this.listProductRecipes(input.productId);
    return refreshed.find((r) => r.id === (data.id as string))!;
  }

  public async deleteProductRecipe(id: string, actorUserId: string): Promise<void> {
    const supabase = this.requireAdmin();
    const { error } = await supabase.from('product_recipes').delete().eq('id', id);
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to delete product recipe line.', error.message);
    }
    await this.logActivity({
      actorUserId,
      action: 'recipe.deleted',
      module: 'recipes',
      entityType: 'product_recipe',
      entityId: id,
      metadata: {},
    });
  }

  // -------------------------------------------------------------------------
  // Build 4 Versioned Recipes + Unit-Aware Costing
  // -------------------------------------------------------------------------
  private async validateRecipeIngredientsCompatibility(
    ingredients: Array<{ ingredientId: string; quantity: number; unit: string }>
  ): Promise<void> {
    const allIngredients = await this.listIngredients(true);
    const byId = new Map(allIngredients.map((i) => [i.id, i]));
    const seen = new Set<string>();
    for (const line of ingredients) {
      if (seen.has(line.ingredientId)) {
        throw new AppError(
          400,
          'DUPLICATE_RECIPE_INGREDIENT',
          'Each ingredient may appear only once per recipe version.'
        );
      }
      seen.add(line.ingredientId);
      const ing = byId.get(line.ingredientId);
      if (!ing) {
        throw new AppError(404, 'INGREDIENT_NOT_FOUND', `Ingredient "${line.ingredientId}" was not found.`);
      }
      convertUnitQuantity(line.quantity, line.unit, ing.unit);
    }
  }

  private async syncLegacyProductRecipesFromVersion(params: {
    productId: string;
    variantId: string | null;
    yieldQuantity: number;
    ingredients: Array<{ ingredientId: string; quantity: number; unit: string }>;
  }): Promise<void> {
    const supabase = this.requireAdmin();
    let delQuery = supabase.from('product_recipes').delete().eq('product_id', params.productId);
    if (params.variantId) {
      delQuery = delQuery.eq('variant_id', params.variantId);
    } else {
      delQuery = delQuery.is('variant_id', null);
    }
    await delQuery;

    const allIngs = await this.listIngredients(true);
    const byId = new Map(allIngs.map((i) => [i.id, i]));
    const yieldDiv = params.yieldQuantity > 0 ? params.yieldQuantity : 1;

    const rows = params.ingredients
      .map((line) => {
        const ing = byId.get(line.ingredientId);
        if (!ing) return null;
        const converted = convertUnitQuantity(line.quantity, line.unit, ing.unit);
        return {
          product_id: params.productId,
          variant_id: params.variantId,
          ingredient_id: ing.id,
          quantity_required: Number((converted / yieldDiv).toFixed(3)),
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (rows.length > 0) {
      await supabase.from('product_recipes').insert(rows);
    }
  }

  public async listDetailedRecipes(includeArchived = false): Promise<DetailedRecipeRecord[]> {
    const supabase = this.requireAdmin();
    let recipeQuery = supabase
      .from('recipes')
      .select('*, products(name, base_price_etb), product_variants(label, price_etb)')
      .order('updated_at', { ascending: false });
    if (!includeArchived) {
      recipeQuery = recipeQuery.eq('is_archived', false);
    }

    const [{ data: recipeRows, error }, { data: verRows }, { data: lineRows }, allIngredients] =
      await Promise.all([
        recipeQuery,
        supabase
          .from('recipe_versions')
          .select('*, profiles(full_name)')
          .order('version_number', { ascending: false }),
        supabase.from('recipe_version_ingredients').select('*'),
        this.listIngredients(true),
      ]);

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to load recipes.', error.message);
    }

    const ingMap = new Map(allIngredients.map((i) => [i.id, i]));
    const linesByVersion = new Map<string, Array<Record<string, unknown>>>();
    for (const l of lineRows || []) {
      const vid = l.recipe_version_id as string;
      const arr = linesByVersion.get(vid) || [];
      arr.push(l as Record<string, unknown>);
      linesByVersion.set(vid, arr);
    }

    const versByRecipe = new Map<string, Array<Record<string, unknown>>>();
    for (const v of verRows || []) {
      const rid = v.recipe_id as string;
      const arr = versByRecipe.get(rid) || [];
      arr.push(v as Record<string, unknown>);
      versByRecipe.set(rid, arr);
    }

    return (recipeRows || []).map((row) => {
      const prod = row.products as { name?: string; base_price_etb?: number } | null;
      const variant = row.product_variants as { label?: string; price_etb?: number } | null;
      const sellingPriceEtb = Number(variant?.price_etb ?? prod?.base_price_etb ?? 0);

      const versions: RecipeVersionRecord[] = (versByRecipe.get(row.id as string) || []).map((ver) => {
        const prof = ver.profiles as { full_name?: string } | null;
        let totalKnownCostEtb = 0;
        const missingCostIngredientNames: string[] = [];
        let hasUnitMismatch = false;
        const yieldQty = Number(ver.yield_quantity || 1);

        const hydratedLines: RecipeVersionIngredientRecord[] = (
          linesByVersion.get(ver.id as string) || []
        ).map((line) => {
          const ing = ingMap.get(line.ingredient_id as string);
          const qty = Number(line.quantity);
          const unit = line.unit as string;
          if (!ing) {
            missingCostIngredientNames.push('Unknown Ingredient');
            return {
              id: line.id as string,
              recipeVersionId: ver.id as string,
              ingredientId: line.ingredient_id as string,
              ingredientName: 'Unknown Ingredient',
              ingredientUnit: unit,
              ingredientUnitCostEtb: null,
              quantity: qty,
              unit,
              convertedQuantityInIngredientUnit: null,
              lineCostEtb: null,
              isCostAvailable: false,
              notes: (line.notes as string | null) ?? null,
            };
          }

          let convertedQuantity: number | null = null;
          let lineCostEtb: number | null = null;
          try {
            const costRes = computeConvertedCost({
              quantity: qty,
              recipeUnit: unit,
              ingredientUnit: ing.unit,
              ingredientUnitCostEtb: ing.unitCostEtb,
            });
            convertedQuantity = costRes.convertedQuantity;
            lineCostEtb = costRes.lineCostEtb;
            if (lineCostEtb !== null) {
              totalKnownCostEtb = Number((totalKnownCostEtb + lineCostEtb).toFixed(2));
            } else {
              missingCostIngredientNames.push(ing.name);
            }
          } catch {
            hasUnitMismatch = true;
            missingCostIngredientNames.push(`${ing.name} (incompatible unit)`);
          }

          return {
            id: line.id as string,
            recipeVersionId: ver.id as string,
            ingredientId: ing.id,
            ingredientName: ing.name,
            ingredientUnit: ing.unit,
            ingredientUnitCostEtb: ing.unitCostEtb,
            quantity: qty,
            unit,
            convertedQuantityInIngredientUnit: convertedQuantity,
            lineCostEtb,
            isCostAvailable: lineCostEtb !== null,
            notes: (line.notes as string | null) ?? null,
          };
        });

        const isCostComplete =
          hydratedLines.length > 0 && missingCostIngredientNames.length === 0 && !hasUnitMismatch;
        const costPerUnitEtb =
          isCostComplete && yieldQty > 0
            ? Number((totalKnownCostEtb / yieldQty).toFixed(2))
            : null;
        const estimatedGrossMarginEtb =
          costPerUnitEtb !== null ? Number((sellingPriceEtb - costPerUnitEtb).toFixed(2)) : null;
        const estimatedMarginPercent =
          costPerUnitEtb !== null && sellingPriceEtb > 0
            ? Number((((sellingPriceEtb - costPerUnitEtb) / sellingPriceEtb) * 100).toFixed(1))
            : null;

        const costSummary: RecipeCostSummary = {
          totalKnownCostEtb: Number(totalKnownCostEtb.toFixed(2)),
          costPerUnitEtb,
          isCostComplete,
          missingCostIngredientNames,
          hasUnitMismatch,
          sellingPriceEtb,
          estimatedGrossMarginEtb,
          estimatedMarginPercent,
        };

        return {
          id: ver.id as string,
          recipeId: row.id as string,
          versionNumber: Number(ver.version_number),
          preparationInstructions: (ver.preparation_instructions as string) || '',
          yieldQuantity: yieldQty,
          yieldUnit: (ver.yield_unit as string) || 'portion',
          portionSize: (ver.portion_size as string | null) ?? null,
          estimatedPrepMinutes:
            ver.estimated_prep_minutes !== null && ver.estimated_prep_minutes !== undefined
              ? Number(ver.estimated_prep_minutes)
              : null,
          notes: (ver.notes as string | null) ?? null,
          status: ver.status as RecipeStatus,
          isActive: Boolean(ver.is_active),
          createdBy: (ver.created_by as string | null) ?? null,
          createdByName: prof?.full_name || null,
          createdAtIso: ver.created_at as string,
          ingredients: hydratedLines,
          costSummary,
        };
      });

      return {
        id: row.id as string,
        name: row.name as string,
        productId: row.product_id as string,
        productName: prod?.name || 'Unknown Product',
        variantId: (row.variant_id as string | null) ?? null,
        variantLabel: variant?.label ?? null,
        status: row.status as RecipeStatus,
        activeVersionId: (row.active_version_id as string | null) ?? null,
        isArchived: Boolean(row.is_archived),
        isDemo: Boolean(row.is_demo),
        createdBy: (row.created_by as string | null) ?? null,
        createdAtIso: row.created_at as string,
        updatedAtIso: row.updated_at as string,
        versions,
      };
    });
  }

  public async createDetailedRecipe(
    input: CreateDetailedRecipeInput,
    actorUserId: string
  ): Promise<DetailedRecipeRecord> {
    const supabase = this.requireAdmin();
    await this.validateRecipeIngredientsCompatibility(input.ingredients);
    const status: RecipeStatus = input.status ?? 'draft';

    const { data: recipeRow, error: recErr } = await supabase
      .from('recipes')
      .insert({
        name: input.name.trim(),
        product_id: input.productId,
        variant_id: input.variantId ?? null,
        status,
        is_archived: status === 'archived',
        created_by: actorUserId,
      })
      .select('id')
      .single();

    if (recErr || !recipeRow) {
      throw new AppError(500, 'DB_ERROR', 'Unable to create recipe.', recErr?.message);
    }

    const { data: verRow, error: verErr } = await supabase
      .from('recipe_versions')
      .insert({
        recipe_id: recipeRow.id,
        version_number: 1,
        preparation_instructions: input.preparationInstructions.trim(),
        yield_quantity: input.yieldQuantity,
        yield_unit: input.yieldUnit.trim(),
        portion_size: input.portionSize?.trim() || null,
        estimated_prep_minutes: input.estimatedPrepMinutes ?? null,
        notes: input.notes?.trim() || null,
        status,
        is_active: true,
        created_by: actorUserId,
      })
      .select('id')
      .single();

    if (verErr || !verRow) {
      throw new AppError(500, 'DB_ERROR', 'Unable to create recipe version.', verErr?.message);
    }

    await supabase
      .from('recipes')
      .update({ active_version_id: verRow.id })
      .eq('id', recipeRow.id);

    await supabase.from('recipe_version_ingredients').insert(
      input.ingredients.map((line) => ({
        recipe_version_id: verRow.id,
        ingredient_id: line.ingredientId,
        quantity: line.quantity,
        unit: normalizeUnit(line.unit) || line.unit.trim(),
        notes: line.notes?.trim() || null,
      }))
    );

    if (status === 'approved') {
      await this.syncLegacyProductRecipesFromVersion({
        productId: input.productId,
        variantId: input.variantId ?? null,
        yieldQuantity: input.yieldQuantity,
        ingredients: input.ingredients,
      });
    }

    await this.logActivity({
      actorUserId,
      action: 'recipe.detailed_created',
      module: 'recipes',
      entityType: 'recipe',
      entityId: recipeRow.id as string,
      newValue: { name: input.name.trim(), productId: input.productId, versionNumber: 1, status },
    });

    const all = await this.listDetailedRecipes(true);
    return all.find((r) => r.id === (recipeRow.id as string))!;
  }

  public async updateDetailedRecipeMeta(
    recipeId: string,
    input: Partial<{
      name: string;
      productId: string;
      variantId: string | null;
      status: RecipeStatus;
      isArchived: boolean;
    }>,
    actorUserId: string
  ): Promise<DetailedRecipeRecord> {
    const supabase = this.requireAdmin();
    const { data: prev } = await supabase.from('recipes').select('*').eq('id', recipeId).maybeSingle();
    if (!prev) {
      throw new AppError(404, 'RECIPE_NOT_FOUND', 'Recipe was not found.');
    }

    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.productId !== undefined) patch.product_id = input.productId;
    if (input.variantId !== undefined) patch.variant_id = input.variantId;
    if (input.status !== undefined) {
      patch.status = input.status;
      if (input.status === 'archived') patch.is_archived = true;
    }
    if (input.isArchived !== undefined) {
      patch.is_archived = input.isArchived;
      if (input.isArchived) patch.status = 'archived';
    }

    await supabase.from('recipes').update(patch).eq('id', recipeId);

    if (input.status !== undefined && prev.active_version_id) {
      await supabase
        .from('recipe_versions')
        .update({ status: input.status })
        .eq('id', prev.active_version_id);

      if (input.status === 'approved') {
        const all = await this.listDetailedRecipes(true);
        const target = all.find((r) => r.id === recipeId);
        const activeVer = target?.versions.find((v) => v.id === target.activeVersionId);
        if (target && activeVer) {
          await this.syncLegacyProductRecipesFromVersion({
            productId: target.productId,
            variantId: target.variantId,
            yieldQuantity: activeVer.yieldQuantity,
            ingredients: activeVer.ingredients,
          });
        }
      }
    }

    await this.logActivity({
      actorUserId,
      action: 'recipe.meta_updated',
      module: 'recipes',
      entityType: 'recipe',
      entityId: recipeId,
      previousValue: { name: prev.name, status: prev.status, isArchived: prev.is_archived },
      newValue: patch,
    });

    const refreshed = await this.listDetailedRecipes(true);
    return refreshed.find((r) => r.id === recipeId)!;
  }

  public async createRecipeVersion(
    recipeId: string,
    input: CreateRecipeVersionInput,
    actorUserId: string
  ): Promise<DetailedRecipeRecord> {
    const supabase = this.requireAdmin();
    const { data: recipe } = await supabase.from('recipes').select('*').eq('id', recipeId).maybeSingle();
    if (!recipe) {
      throw new AppError(404, 'RECIPE_NOT_FOUND', 'Recipe was not found.');
    }

    await this.validateRecipeIngredientsCompatibility(input.ingredients);

    const { data: existingVers } = await supabase
      .from('recipe_versions')
      .select('version_number')
      .eq('recipe_id', recipeId);

    const maxVer = (existingVers || []).reduce(
      (max, v) => Math.max(max, Number(v.version_number)),
      0
    );
    const nextVerNumber = maxVer + 1;
    const shouldActivate = input.activate ?? false;
    const status: RecipeStatus = input.status ?? 'draft';

    if (shouldActivate) {
      await supabase.from('recipe_versions').update({ is_active: false }).eq('recipe_id', recipeId);
    }

    const { data: newVer, error: verErr } = await supabase
      .from('recipe_versions')
      .insert({
        recipe_id: recipeId,
        version_number: nextVerNumber,
        preparation_instructions: input.preparationInstructions.trim(),
        yield_quantity: input.yieldQuantity,
        yield_unit: input.yieldUnit.trim(),
        portion_size: input.portionSize?.trim() || null,
        estimated_prep_minutes: input.estimatedPrepMinutes ?? null,
        notes: input.notes?.trim() || null,
        status,
        is_active: shouldActivate,
        created_by: actorUserId,
      })
      .select('id')
      .single();

    if (verErr || !newVer) {
      throw new AppError(500, 'DB_ERROR', 'Unable to save new recipe version.', verErr?.message);
    }

    await supabase.from('recipe_version_ingredients').insert(
      input.ingredients.map((line) => ({
        recipe_version_id: newVer.id,
        ingredient_id: line.ingredientId,
        quantity: line.quantity,
        unit: normalizeUnit(line.unit) || line.unit.trim(),
        notes: line.notes?.trim() || null,
      }))
    );

    if (shouldActivate) {
      await supabase
        .from('recipes')
        .update({ active_version_id: newVer.id, status })
        .eq('id', recipeId);

      if (status === 'approved') {
        await this.syncLegacyProductRecipesFromVersion({
          productId: recipe.product_id as string,
          variantId: (recipe.variant_id as string | null) ?? null,
          yieldQuantity: input.yieldQuantity,
          ingredients: input.ingredients,
        });
      }
    }

    await this.logActivity({
      actorUserId,
      action: 'recipe.version_created',
      module: 'recipes',
      entityType: 'recipe',
      entityId: recipeId,
      newValue: { versionNumber: nextVerNumber, status, activated: shouldActivate },
    });

    const all = await this.listDetailedRecipes(true);
    return all.find((r) => r.id === recipeId)!;
  }

  public async activateRecipeVersion(
    recipeId: string,
    versionId: string,
    actorUserId: string
  ): Promise<DetailedRecipeRecord> {
    const supabase = this.requireAdmin();
    const { data: recipe } = await supabase.from('recipes').select('*').eq('id', recipeId).maybeSingle();
    if (!recipe) {
      throw new AppError(404, 'RECIPE_NOT_FOUND', 'Recipe was not found.');
    }

    const { data: targetVer } = await supabase
      .from('recipe_versions')
      .select('*')
      .eq('id', versionId)
      .eq('recipe_id', recipeId)
      .maybeSingle();

    if (!targetVer) {
      throw new AppError(404, 'RECIPE_VERSION_NOT_FOUND', 'Recipe version was not found.');
    }

    await supabase.from('recipe_versions').update({ is_active: false }).eq('recipe_id', recipeId);
    await supabase
      .from('recipe_versions')
      .update({ is_active: true, status: 'approved' })
      .eq('id', versionId);

    await supabase
      .from('recipes')
      .update({ active_version_id: versionId, status: 'approved', is_archived: false })
      .eq('id', recipeId);

    const { data: lines } = await supabase
      .from('recipe_version_ingredients')
      .select('*')
      .eq('recipe_version_id', versionId);

    await this.syncLegacyProductRecipesFromVersion({
      productId: recipe.product_id as string,
      variantId: (recipe.variant_id as string | null) ?? null,
      yieldQuantity: Number(targetVer.yield_quantity || 1),
      ingredients: (lines || []).map((l) => ({
        ingredientId: l.ingredient_id as string,
        quantity: Number(l.quantity),
        unit: l.unit as string,
      })),
    });

    await this.logActivity({
      actorUserId,
      action: 'recipe.version_activated',
      module: 'recipes',
      entityType: 'recipe',
      entityId: recipeId,
      previousValue: { activeVersionId: recipe.active_version_id },
      newValue: { activeVersionId: versionId, versionNumber: targetVer.version_number },
    });

    const all = await this.listDetailedRecipes(true);
    return all.find((r) => r.id === recipeId)!;
  }

  public async duplicateDetailedRecipe(
    recipeId: string,
    params: { name?: string; productId?: string; variantId?: string | null },
    actorUserId: string
  ): Promise<DetailedRecipeRecord> {
    const all = await this.listDetailedRecipes(true);
    const source = all.find((r) => r.id === recipeId);
    if (!source) {
      throw new AppError(404, 'RECIPE_NOT_FOUND', 'Source recipe was not found.');
    }
    const baseVersion =
      source.versions.find((v) => v.id === source.activeVersionId) || source.versions[0];
    if (!baseVersion) {
      throw new AppError(400, 'NO_RECIPE_VERSION', 'Source recipe has no versions to duplicate.');
    }

    return this.createDetailedRecipe(
      {
        name: params.name?.trim() || `${source.name} (Copy)`,
        productId: params.productId ?? source.productId,
        variantId: params.variantId !== undefined ? params.variantId : source.variantId,
        preparationInstructions: baseVersion.preparationInstructions,
        yieldQuantity: baseVersion.yieldQuantity,
        yieldUnit: baseVersion.yieldUnit,
        portionSize: baseVersion.portionSize,
        estimatedPrepMinutes: baseVersion.estimatedPrepMinutes,
        notes: baseVersion.notes,
        status: 'draft',
        ingredients: baseVersion.ingredients.map((l) => ({
          ingredientId: l.ingredientId,
          quantity: l.quantity,
          unit: l.unit,
          notes: l.notes,
        })),
      },
      actorUserId
    );
  }

  // -------------------------------------------------------------------------
  // Notifications & Audit
  // -------------------------------------------------------------------------
  public async listNotifications(userId: string): Promise<NotificationRecord[]> {
    const supabase = this.requireAdmin();
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to load notifications.', error.message);
    }

    return (data || []).map((n) => ({
      id: n.id as string,
      recipientUserId: n.recipient_user_id as string,
      channel: (n.channel as string) || 'in_app',
      title: n.title as string,
      body: n.body as string,
      isRead: Boolean(n.is_read),
      createdAtIso: n.created_at as string,
    }));
  }

  public async createStaffNotification(params: {
    roles?: RoleCode[];
    recipientUserId?: string;
    title: string;
    body: string;
  }): Promise<void> {
    const supabase = this.requireAdmin();
    const recipientIds = new Set<string>();
    if (params.recipientUserId) {
      recipientIds.add(params.recipientUserId);
    } else {
      const targetRoles = params.roles || STAFF_ROLES;
      const roster = await this.listStaffMembers();
      for (const member of roster) {
        if (member.isActive && member.roles.some((r) => targetRoles.includes(r))) {
          recipientIds.add(member.id);
        }
      }
    }
    if (recipientIds.size === 0) return;

    await supabase.from('notifications').insert(
      Array.from(recipientIds).map((rid) => ({
        recipient_user_id: rid,
        channel: 'in_app',
        title: params.title,
        body: params.body,
        is_read: false,
      }))
    );
  }

  public async markNotificationRead(id: string, userId: string): Promise<void> {
    const supabase = this.requireAdmin();
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
      .eq('recipient_user_id', userId);
  }

  public async markAllNotificationsRead(userId: string): Promise<void> {
    const supabase = this.requireAdmin();
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_user_id', userId)
      .eq('is_read', false);
  }

  public async logActivity(params: {
    actorUserId: string | null;
    action: string;
    module?: string;
    entityType: string;
    entityId: string;
    previousValue?: Record<string, unknown> | null;
    newValue?: Record<string, unknown> | null;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const supabase = this.requireAdmin();
    await supabase.from('activity_logs').insert({
      actor_user_id: params.actorUserId,
      action: params.action,
      module: params.module || deriveAuditModule(params.entityType),
      entity_type: params.entityType,
      entity_id: params.entityId,
      previous_value: sanitizeAuditPayload(params.previousValue ?? null),
      new_value: sanitizeAuditPayload(params.newValue ?? null),
      metadata: sanitizeAuditPayload(params.metadata || {}) || {},
    });
  }

  public async listActivityLogsPaginated(filter?: ActivityLogFilter): Promise<{
    items: ActivityLogRecord[];
    total: number;
  }> {
    const supabase = this.requireAdmin();
    let query = supabase
      .from('activity_logs')
      .select('*, profiles(full_name)', { count: 'exact' })
      .order('created_at', { ascending: false });

    if (filter?.module) query = query.eq('module', filter.module);
    if (filter?.entityType) query = query.eq('entity_type', filter.entityType);
    if (filter?.action) query = query.ilike('action', `%${filter.action}%`);
    if (filter?.actorUserId) query = query.eq('actor_user_id', filter.actorUserId);
    if (filter?.dateFrom) query = query.gte('created_at', formatDateFilterIso(filter.dateFrom, 'start'));
    if (filter?.dateTo) query = query.lte('created_at', formatDateFilterIso(filter.dateTo, 'end'));

    const offset = filter?.offset ?? 0;
    const limit = filter?.limit ?? 100;

    if (!filter?.search?.trim()) {
      query = query.range(offset, offset + limit - 1);
      const { data, count, error } = await query;
      if (error) {
        throw new AppError(500, 'DB_ERROR', 'Unable to load activity logs.', error.message);
      }
      return {
        items: (data || []).map((row) => {
          const prof = row.profiles as { full_name?: string } | null;
          return {
            id: row.id as string,
            actorUserId: (row.actor_user_id as string | null) ?? null,
            actorName: prof?.full_name || 'System / Guest',
            action: row.action as string,
            module: (row.module as string | null) || deriveAuditModule(row.entity_type as string),
            entityType: row.entity_type as string,
            entityId: row.entity_id as string,
            previousValue: (row.previous_value as Record<string, unknown> | null) ?? null,
            newValue: (row.new_value as Record<string, unknown> | null) ?? null,
            metadata: (row.metadata as Record<string, unknown>) || {},
            createdAtIso: row.created_at as string,
          };
        }),
        total: count ?? (data || []).length,
      };
    }

    const { data, error } = await query.limit(500);
    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to load activity logs.', error.message);
    }
    const q = filter.search.trim().toLowerCase();
    const mapped = (data || [])
      .map((row) => {
        const prof = row.profiles as { full_name?: string } | null;
        return {
          id: row.id as string,
          actorUserId: (row.actor_user_id as string | null) ?? null,
          actorName: prof?.full_name || 'System / Guest',
          action: row.action as string,
          module: (row.module as string | null) || deriveAuditModule(row.entity_type as string),
          entityType: row.entity_type as string,
          entityId: row.entity_id as string,
          previousValue: (row.previous_value as Record<string, unknown> | null) ?? null,
          newValue: (row.new_value as Record<string, unknown> | null) ?? null,
          metadata: (row.metadata as Record<string, unknown>) || {},
          createdAtIso: row.created_at as string,
        };
      })
      .filter(
        (l) =>
          l.action.toLowerCase().includes(q) ||
          (l.module && l.module.toLowerCase().includes(q)) ||
          l.entityType.toLowerCase().includes(q) ||
          l.entityId.toLowerCase().includes(q) ||
          (l.actorName && l.actorName.toLowerCase().includes(q)) ||
          JSON.stringify(l.metadata).toLowerCase().includes(q)
      );

    return {
      items: mapped.slice(offset, offset + limit),
      total: mapped.length,
    };
  }

  public async listActivityLogs(filter?: ActivityLogFilter): Promise<ActivityLogRecord[]> {
    const res = await this.listActivityLogsPaginated(filter);
    return res.items;
  }

  // -------------------------------------------------------------------------
  // Settings & CMS
  // -------------------------------------------------------------------------
  public async getPublicSettings(): Promise<Record<string, unknown>> {
    const supabase = this.requireAdmin();
    const { data } = await supabase
      .from('system_settings')
      .select('setting_key, setting_value')
      .eq('is_public', true);

    const result: Record<string, unknown> = {};
    for (const row of data || []) {
      result[row.setting_key as string] = row.setting_value;
    }
    if (!result.legal_settings) {
      result.legal_settings = {
        legalEntityName: 'Lusso Pastry [Requires Business Confirmation & Legal Review]',
        registeredAddress: 'Summit Fiyel Bet, Addis Ababa, Ethiopia [Street/Building Details Require Confirmation]',
        privacyContactEmail: 'Pending confirmation via 0911153845 / 0920654828 [Requires Legal Review]',
        privacyReviewStatus: 'requires_legal_review',
        orderDataRetentionNote:
          'Retained for order fulfillment, financial reconciliation, and accounting audit integrity unless deletion is requested and permitted by law [Requires Legal Review].',
        inquiryRetentionNote:
          'Contact inquiries are retained only as long as needed to respond and coordinate customer requests [Requires Legal Review].',
        cancellationAndRefundNotice:
          'Order modifications, cancellations, or refund requests must be coordinated directly with Lusso Pastry staff via 0911153845 or 0920654828 prior to preparation [Requires Business/Legal Review].',
        deliveryCoordinationNotice:
          'Addis Ababa delivery availability, dispatch timing, and applicable delivery fees are confirmed directly by our team upon order review [Requires Business Confirmation].',
      };
    }
    return result;
  }

  public async listAllSettings(): Promise<SystemSettingRecord[]> {
    const supabase = this.requireAdmin();
    const { data, error } = await supabase
      .from('system_settings')
      .select('*')
      .order('setting_key', { ascending: true });

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to fetch system settings.', error.message);
    }

    return (data || []).map((row) => ({
      settingKey: row.setting_key as string,
      settingValue: (row.setting_value as Record<string, unknown>) || {},
      isPublic: Boolean(row.is_public),
      description: (row.description as string | null) ?? null,
      updatedBy: (row.updated_by as string | null) ?? null,
      updatedAtIso: row.updated_at as string,
    }));
  }

  public async upsertSetting(
    params: {
      settingKey: string;
      settingValue: Record<string, unknown>;
      isPublic: boolean;
      description?: string | null;
    },
    actorUserId: string
  ): Promise<SystemSettingRecord> {
    const supabase = this.requireAdmin();
    const { data: existing } = await supabase
      .from('system_settings')
      .select('setting_value, description')
      .eq('setting_key', params.settingKey)
      .maybeSingle();

    const prevValue = (existing?.setting_value as Record<string, unknown> | undefined) ?? null;
    const mergedValue = {
      ...(prevValue || {}),
      ...params.settingValue,
    };

    const { data, error } = await supabase
      .from('system_settings')
      .upsert(
        {
          setting_key: params.settingKey,
          setting_value: mergedValue,
          is_public: params.isPublic,
          description: params.description ?? (existing?.description as string | null) ?? null,
          updated_by: actorUserId,
        },
        { onConflict: 'setting_key' }
      )
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(500, 'DB_ERROR', 'Unable to save system setting.', error?.message);
    }

    await this.logActivity({
      actorUserId,
      action: 'settings.updated',
      module: 'settings',
      entityType: 'system_setting',
      entityId: params.settingKey,
      previousValue: prevValue,
      newValue: mergedValue,
      metadata: { isPublic: params.isPublic, settingKey: params.settingKey },
    });

    return {
      settingKey: data.setting_key as string,
      settingValue: (data.setting_value as Record<string, unknown>) || {},
      isPublic: Boolean(data.is_public),
      description: (data.description as string | null) ?? null,
      updatedBy: (data.updated_by as string | null) ?? null,
      updatedAtIso: data.updated_at as string,
    };
  }

  // -------------------------------------------------------------------------
  // Newsletter
  // -------------------------------------------------------------------------
  private mapNewsletterRow(row: Record<string, unknown>): NewsletterSubscriberRecord {
    return {
      id: row.id as string,
      email: row.email as string,
      status: (row.status as 'subscribed' | 'unsubscribed') || 'subscribed',
      consentGiven: Boolean(row.consent_given),
      consentText: (row.consent_text as string) || '',
      source: (row.source as string) || 'footer',
      userId: (row.user_id as string | null) ?? null,
      subscribedAtIso: row.subscribed_at as string,
      createdAtIso: row.created_at as string,
      updatedAtIso: row.updated_at as string,
    };
  }

  public async subscribeNewsletter(input: {
    email: string;
    consentGiven: boolean;
    consentText: string;
    source: string;
    userId?: string | null;
  }): Promise<NewsletterSubscriberRecord> {
    if (!input.consentGiven) {
      throw new AppError(
        400,
        'CONSENT_REQUIRED',
        'Please confirm your consent before subscribing to updates.'
      );
    }

    const supabase = this.requireAdmin();
    const normalizedEmail = input.email.trim().toLowerCase();

    const { data: existing, error: lookupError } = await supabase
      .from('newsletter_subscribers')
      .select('*')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (lookupError) {
      throw new AppError(500, 'DB_ERROR', 'Unable to verify newsletter status.', lookupError.message);
    }

    if (existing && existing.status === 'subscribed') {
      throw new AppError(
        409,
        'ALREADY_SUBSCRIBED',
        'This email address is already subscribed to Lusso Pastry updates.'
      );
    }

    if (existing) {
      const { data: updated, error: updateError } = await supabase
        .from('newsletter_subscribers')
        .update({
          status: 'subscribed',
          consent_given: true,
          consent_text: input.consentText,
          source: input.source || (existing.source as string) || 'footer',
          user_id: input.userId ?? (existing.user_id as string | null) ?? null,
          subscribed_at: new Date().toISOString(),
        })
        .eq('id', existing.id as string)
        .select('*')
        .single();

      if (updateError || !updated) {
        throw new AppError(500, 'DB_ERROR', 'Unable to renew newsletter subscription.', updateError?.message);
      }

      await this.logActivity({
        actorUserId: input.userId ?? null,
        action: 'newsletter.subscribed',
        module: 'cms',
        entityType: 'newsletter_subscriber',
        entityId: updated.id as string,
        newValue: { source: updated.source, status: updated.status },
        metadata: { source: updated.source },
      });

      return this.mapNewsletterRow(updated as Record<string, unknown>);
    }

    const { data: inserted, error: insertError } = await supabase
      .from('newsletter_subscribers')
      .insert({
        email: normalizedEmail,
        status: 'subscribed',
        consent_given: true,
        consent_text: input.consentText,
        source: input.source || 'footer',
        user_id: input.userId ?? null,
        subscribed_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (insertError) {
      if (insertError.code === '23505') {
        throw new AppError(
          409,
          'ALREADY_SUBSCRIBED',
          'This email address is already subscribed to Lusso Pastry updates.'
        );
      }
      throw new AppError(500, 'DB_ERROR', 'Unable to save newsletter subscription.', insertError.message);
    }

    if (!inserted) {
      throw new AppError(500, 'DB_ERROR', 'Unable to save newsletter subscription.');
    }

    await this.logActivity({
      actorUserId: input.userId ?? null,
      action: 'newsletter.subscribed',
      module: 'cms',
      entityType: 'newsletter_subscriber',
      entityId: inserted.id as string,
      newValue: { source: inserted.source, status: inserted.status },
      metadata: { source: inserted.source },
    });

    return this.mapNewsletterRow(inserted as Record<string, unknown>);
  }

  public async listNewsletterSubscribers(): Promise<NewsletterSubscriberRecord[]> {
    const supabase = this.requireAdmin();
    const { data, error } = await supabase
      .from('newsletter_subscribers')
      .select('*')
      .order('subscribed_at', { ascending: false });

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to load newsletter subscribers.', error.message);
    }

    return (data || []).map((row) => this.mapNewsletterRow(row as Record<string, unknown>));
  }

  public async unsubscribeNewsletter(input: {
    email: string;
    reason?: string | null;
  }): Promise<NewsletterSubscriberRecord | null> {
    const supabase = this.requireAdmin();
    const normalizedEmail = input.email.trim().toLowerCase();

    const { data: existing, error: lookupError } = await supabase
      .from('newsletter_subscribers')
      .select('*')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (lookupError) {
      throw new AppError(500, 'DB_ERROR', 'Unable to process unsubscribe request.', lookupError.message);
    }

    if (!existing) {
      return null;
    }

    const { data: updated, error: updateError } = await supabase
      .from('newsletter_subscribers')
      .update({
        status: 'unsubscribed',
      })
      .eq('id', existing.id as string)
      .select('*')
      .single();

    if (updateError || !updated) {
      throw new AppError(500, 'DB_ERROR', 'Unable to update newsletter status.', updateError?.message);
    }

    await this.logActivity({
      actorUserId: (existing.user_id as string | null) ?? null,
      action: 'newsletter.unsubscribed',
      module: 'cms',
      entityType: 'newsletter_subscriber',
      entityId: updated.id as string,
      newValue: { status: 'unsubscribed' },
      metadata: { hasReason: Boolean(input.reason?.trim()) },
    });

    return this.mapNewsletterRow(updated as Record<string, unknown>);
  }

  // -------------------------------------------------------------------------
  // Contact Inquiries
  // -------------------------------------------------------------------------
  private mapContactInquiryRow(row: Record<string, unknown>): ContactInquiryRecord {
    return {
      id: row.id as string,
      fullName: row.full_name as string,
      phone: (row.phone as string | null) ?? null,
      email: (row.email as string | null) ?? null,
      subject: row.subject as string,
      message: row.message as string,
      source: (row.source as string) || 'contact_page',
      status: (row.status as 'new' | 'reviewed' | 'archived') || 'new',
      userId: (row.user_id as string | null) ?? null,
      createdAtIso: row.created_at as string,
      updatedAtIso: row.updated_at as string,
    };
  }

  public async createContactInquiry(input: {
    fullName: string;
    phone: string | null;
    email: string | null;
    subject: string;
    message: string;
    source?: string;
    userId?: string | null;
  }): Promise<ContactInquiryRecord> {
    const supabase = this.requireAdmin();
    const { data, error } = await supabase
      .from('contact_inquiries')
      .insert({
        full_name: input.fullName.trim(),
        phone: input.phone ? input.phone.trim() : null,
        email: input.email ? input.email.trim().toLowerCase() : null,
        subject: input.subject.trim(),
        message: input.message.trim(),
        source: input.source?.trim() || 'contact_page',
        status: 'new',
        user_id: input.userId ?? null,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(500, 'DB_ERROR', 'Unable to save inquiry message.', error?.message);
    }

    await this.logActivity({
      actorUserId: input.userId ?? null,
      action: 'contact.inquiry_submitted',
      module: 'cms',
      entityType: 'contact_inquiry',
      entityId: data.id as string,
      newValue: { subject: data.subject, source: data.source },
      metadata: { source: data.source },
    });

    return this.mapContactInquiryRow(data as Record<string, unknown>);
  }

  public async listContactInquiries(): Promise<ContactInquiryRecord[]> {
    const supabase = this.requireAdmin();
    const { data, error } = await supabase
      .from('contact_inquiries')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Unable to load contact inquiries.', error.message);
    }

    return (data || []).map((row) => this.mapContactInquiryRow(row as Record<string, unknown>));
  }
}
