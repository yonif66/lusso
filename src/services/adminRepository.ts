import { API_CONFIG, API_ENDPOINTS } from '../config/api';
import { CATEGORY_IMAGE_MAP, PRODUCT_IMAGE_MAP } from '../data/sampleCatalogue';
import { getStoredAccessToken } from '../state/AuthContext';
import type {
  ActivityLogRecord,
  AdminDashboardOverview,
  AdminOrderRecord,
  AdminPaymentRecord,
  AdminPermissionsSummary,
  AdminReportsData,
  CashMovementRecord,
  CashMovementType,
  CashierSessionRecord,
  Category,
  ClosingReportStatus,
  ContactInquiryRecord,
  CustomerContactPreferences,
  CustomerSummary,
  DailyClosingReportRecord,
  DataScopeFilter,
  DemoDataStatus,
  DetailedRecipeRecord,
  ExpenseCategory,
  ExpenseRecord,
  FinancialAdjustmentRecord,
  IngredientCategoryRecord,
  IngredientRecord,
  InventoryTransactionRecord,
  InventoryTransactionType,
  LiveClosingPreview,
  NotificationRecord,
  OrderPaymentStatus,
  OrderStatus,
  PaymentCategory,
  PaymentProviderRecord,
  PaymentRefundRecord,
  PaymentVerificationStatus,
  Product,
  ProductRecipeRecord,
  PromotionRecord,
  PromotionType,
  RecipeStatus,
  StaffMemberRecord,
  SupplierRecord,
  SystemSettingRecord,
  UserRoleCode,
} from '../types/patisserie';

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  meta?: Record<string, unknown>;
  error?: {
    code?: string;
    message?: string;
  };
}

async function adminRequest<T>(
  path: string,
  options?: RequestInit
): Promise<{ data: T; meta?: Record<string, unknown> }> {
  const token = getStoredAccessToken();
  const isFormData = typeof FormData !== 'undefined' && options?.body instanceof FormData;

  const headers: Record<string, string> = {
    ...((options?.headers as Record<string, string> | undefined) || {}),
  };
  if (!isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_CONFIG.restApiBaseUrl}${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok || !payload.success || payload.data === undefined) {
    const err = new Error(
      payload.error?.message || `Admin request failed (${response.status}).`
    ) as Error & { status?: number; code?: string };
    err.status = response.status;
    err.code = payload.error?.code;
    throw err;
  }

  return { data: payload.data, meta: payload.meta };
}

function hydrateAdminProduct(p: Product): Product {
  return {
    ...p,
    imageUrl: p.imageUrl || PRODUCT_IMAGE_MAP[p.slug] || '',
  };
}

function hydrateAdminCategory(c: Category): Category {
  return {
    ...c,
    imageUrl: c.imageUrl || CATEGORY_IMAGE_MAP[c.slug] || '',
  };
}

export const adminRepository = {
  async getPermissions(): Promise<AdminPermissionsSummary> {
    const { data } = await adminRequest<AdminPermissionsSummary>(API_ENDPOINTS.adminPermissions);
    return data;
  },

  async getDashboardOverview(dataScope: DataScopeFilter = 'all'): Promise<AdminDashboardOverview> {
    const query = dataScope !== 'all' ? `?dataScope=${encodeURIComponent(dataScope)}` : '';
    const { data } = await adminRequest<AdminDashboardOverview>(
      `${API_ENDPOINTS.adminDashboard}${query}`
    );
    return data;
  },

  // Orders
  async listOrders(filters?: {
    status?: OrderStatus | '';
    paymentStatus?: OrderPaymentStatus | '';
    fulfillmentMethod?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    dataScope?: DataScopeFilter;
    limit?: number;
    offset?: number;
  }): Promise<{ orders: AdminOrderRecord[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.paymentStatus) params.set('paymentStatus', filters.paymentStatus);
    if (filters?.fulfillmentMethod) params.set('fulfillmentMethod', filters.fulfillmentMethod);
    if (filters?.search?.trim()) params.set('search', filters.search.trim());
    if (filters?.dateFrom) params.set('dateFrom', filters.dateFrom);
    if (filters?.dateTo) params.set('dateTo', filters.dateTo);
    if (filters?.dataScope) params.set('dataScope', filters.dataScope);
    if (filters?.limit !== undefined) params.set('limit', String(filters.limit));
    if (filters?.offset !== undefined) params.set('offset', String(filters.offset));

    const query = params.toString();
    const { data, meta } = await adminRequest<AdminOrderRecord[]>(
      `${API_ENDPOINTS.orders}${query ? `?${query}` : ''}`
    );
    return {
      orders: data,
      total: Number(meta?.total ?? data.length),
    };
  },

  async getOrderById(id: string): Promise<AdminOrderRecord> {
    const { data } = await adminRequest<AdminOrderRecord>(API_ENDPOINTS.orderById(id));
    return data;
  },

  async updateOrderStatus(
    orderId: string,
    status: OrderStatus,
    note?: string
  ): Promise<AdminOrderRecord> {
    const { data } = await adminRequest<AdminOrderRecord>(
      API_ENDPOINTS.orderStatus(orderId),
      {
        method: 'PATCH',
        body: JSON.stringify({ status, note: note?.trim() || undefined }),
      }
    );
    return data;
  },

  // Products
  async listProducts(filters?: {
    category?: string;
    search?: string;
    includeArchived?: boolean;
  }): Promise<Product[]> {
    const params = new URLSearchParams();
    if (filters?.category) params.set('category', filters.category);
    if (filters?.search?.trim()) params.set('search', filters.search.trim());
    if (filters?.includeArchived) params.set('includeArchived', 'true');
    const query = params.toString();
    const { data } = await adminRequest<Product[]>(
      `${API_ENDPOINTS.adminProducts}${query ? `?${query}` : ''}`
    );
    return data.map(hydrateAdminProduct);
  },

  async createProduct(input: {
    categoryId: string;
    name: string;
    slug?: string;
    shortDescription: string;
    description: string;
    priceEtb: number;
    isAvailable: boolean;
    isFeatured: boolean;
    ingredients?: string | null;
    allergens?: string[];
    servingSuggestion?: string | null;
    variants?: Array<{
      label: string;
      servingNote?: string | null;
      priceEtb: number;
      isAvailable: boolean;
    }>;
  }): Promise<Product> {
    const { data } = await adminRequest<Product>(API_ENDPOINTS.adminProducts, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return hydrateAdminProduct(data);
  },

  async updateProduct(
    id: string,
    input: Record<string, unknown>
  ): Promise<Product> {
    const { data } = await adminRequest<Product>(API_ENDPOINTS.adminProductById(id), {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return hydrateAdminProduct(data);
  },

  async archiveOrDeleteProduct(
    id: string,
    mode: 'archive' | 'delete'
  ): Promise<{ archived: boolean; deleted: boolean }> {
    const { data } = await adminRequest<{ archived: boolean; deleted: boolean }>(
      `${API_ENDPOINTS.adminProductById(id)}?mode=${mode}`,
      { method: 'DELETE' }
    );
    return data;
  },

  async uploadProductImage(productId: string, file: File, altText?: string) {
    const formData = new FormData();
    formData.append('image', file);
    if (altText) formData.append('altText', altText);
    formData.append('isPrimary', 'true');
    const { data } = await adminRequest<{ publicUrl: string }>(
      API_ENDPOINTS.productImageUpload(productId),
      {
        method: 'POST',
        body: formData,
      }
    );
    return data;
  },

  // Categories
  async listCategories(): Promise<Category[]> {
    const { data } = await adminRequest<Category[]>(API_ENDPOINTS.adminCategories);
    return data.map(hydrateAdminCategory);
  },

  async createCategory(input: {
    name: string;
    slug?: string;
    description: string;
    displayOrder: number;
    isActive: boolean;
  }): Promise<Category> {
    const { data } = await adminRequest<Category>(API_ENDPOINTS.adminCategories, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return hydrateAdminCategory(data);
  },

  async updateCategory(id: string, input: Partial<Category>): Promise<Category> {
    const { data } = await adminRequest<Category>(API_ENDPOINTS.adminCategoryById(id), {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return hydrateAdminCategory(data);
  },

  async deleteCategory(id: string): Promise<void> {
    await adminRequest(API_ENDPOINTS.adminCategoryById(id), { method: 'DELETE' });
  },

  async uploadCategoryImage(categoryId: string, file: File): Promise<Category> {
    const formData = new FormData();
    formData.append('image', file);
    const { data } = await adminRequest<Category>(
      API_ENDPOINTS.adminCategoryImageUpload(categoryId),
      {
        method: 'POST',
        body: formData,
      }
    );
    return hydrateAdminCategory(data);
  },

  // Payment Providers, Payments & Refunds
  async listPaymentProviders(includeInactive = true): Promise<PaymentProviderRecord[]> {
    const { data } = await adminRequest<PaymentProviderRecord[]>(
      `${API_ENDPOINTS.adminPaymentProviders}?includeInactive=${includeInactive ? 'true' : 'false'}`
    );
    return data;
  },

  async createPaymentProvider(input: {
    code: string;
    name: string;
    category: PaymentCategory;
    isActive?: boolean;
    requiresReference?: boolean;
    requiresVerification?: boolean;
    instructions?: string | null;
    notes?: string | null;
    displayOrder?: number;
    demoWeight?: number;
  }): Promise<PaymentProviderRecord> {
    const { data } = await adminRequest<PaymentProviderRecord>(
      API_ENDPOINTS.adminPaymentProviders,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async updatePaymentProvider(
    id: string,
    input: Partial<{
      code: string;
      name: string;
      category: PaymentCategory;
      isActive: boolean;
      requiresReference: boolean;
      requiresVerification: boolean;
      instructions: string | null;
      notes: string | null;
      displayOrder: number;
      demoWeight: number;
    }>
  ): Promise<PaymentProviderRecord> {
    const { data } = await adminRequest<PaymentProviderRecord>(
      API_ENDPOINTS.adminPaymentProviderById(id),
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async listPayments(filters?: {
    verificationStatus?: string;
    status?: string;
    providerId?: string;
    paymentCategory?: PaymentCategory;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    dataScope?: DataScopeFilter;
  }): Promise<AdminPaymentRecord[]> {
    const params = new URLSearchParams();
    if (filters?.verificationStatus) params.set('verificationStatus', filters.verificationStatus);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.providerId) params.set('providerId', filters.providerId);
    if (filters?.paymentCategory) params.set('paymentCategory', filters.paymentCategory);
    if (filters?.search?.trim()) params.set('search', filters.search.trim());
    if (filters?.dateFrom) params.set('dateFrom', filters.dateFrom);
    if (filters?.dateTo) params.set('dateTo', filters.dateTo);
    if (filters?.dataScope) params.set('dataScope', filters.dataScope);
    const query = params.toString();
    const { data } = await adminRequest<AdminPaymentRecord[]>(
      `${API_ENDPOINTS.adminPayments}${query ? `?${query}` : ''}`
    );
    return data;
  },

  async recordPayment(input: {
    orderId: string;
    providerId?: string;
    paymentMethod?: string;
    amountPaidEtb: number;
    paymentReference?: string;
    notes?: string;
    autoConfirmCash?: boolean;
  }): Promise<AdminPaymentRecord> {
    const { data } = await adminRequest<AdminPaymentRecord>(API_ENDPOINTS.payments, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data;
  },

  async verifyPayment(
    paymentId: string,
    verificationStatus: Exclude<PaymentVerificationStatus, 'pending'>,
    verificationNotes?: string,
    markAsFailed = false
  ): Promise<AdminPaymentRecord> {
    const { data } = await adminRequest<AdminPaymentRecord>(
      API_ENDPOINTS.paymentVerify(paymentId),
      {
        method: 'PATCH',
        body: JSON.stringify({
          verificationStatus,
          markAsFailed,
          verificationNotes: verificationNotes?.trim() || undefined,
        }),
      }
    );
    return data;
  },

  async refundPayment(
    paymentId: string,
    input: {
      amountEtb: number;
      refundType: 'refund' | 'partial_refund' | 'reversal';
      reason: string;
      referenceNumber?: string | null;
    }
  ): Promise<{ payment: AdminPaymentRecord; refund: PaymentRefundRecord }> {
    const { data } = await adminRequest<{
      payment: AdminPaymentRecord;
      refund: PaymentRefundRecord;
    }>(API_ENDPOINTS.paymentRefund(paymentId), {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data;
  },

  async listPaymentRefunds(filters?: {
    paymentId?: string;
    orderId?: string;
    dataScope?: DataScopeFilter;
  }): Promise<PaymentRefundRecord[]> {
    const params = new URLSearchParams();
    if (filters?.paymentId) params.set('paymentId', filters.paymentId);
    if (filters?.orderId) params.set('orderId', filters.orderId);
    if (filters?.dataScope) params.set('dataScope', filters.dataScope);
    const query = params.toString();
    const { data } = await adminRequest<PaymentRefundRecord[]>(
      `${API_ENDPOINTS.adminPaymentRefunds}${query ? `?${query}` : ''}`
    );
    return data;
  },

  // Customers
  async listCustomers(search?: string): Promise<CustomerSummary[]> {
    const query = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    const { data } = await adminRequest<CustomerSummary[]>(
      `${API_ENDPOINTS.adminCustomers}${query}`
    );
    return data;
  },

  async getCustomerOrders(customerId: string): Promise<{
    customer: CustomerSummary;
    orders: AdminOrderRecord[];
  }> {
    const { data } = await adminRequest<{
      customer: CustomerSummary;
      orders: AdminOrderRecord[];
    }>(API_ENDPOINTS.adminCustomerOrders(customerId));
    return data;
  },

  async updateCustomer(
    customerId: string,
    updates: {
      fullName?: string;
      phone?: string;
      email?: string | null;
      notes?: string | null;
      status?: 'active' | 'inactive';
      contactPreferences?: Partial<CustomerContactPreferences>;
    }
  ): Promise<CustomerSummary> {
    const { data } = await adminRequest<CustomerSummary>(
      API_ENDPOINTS.customerById(customerId),
      {
        method: 'PUT',
        body: JSON.stringify(updates),
      }
    );
    return data;
  },

  async associateGuestCustomer(input: {
    guestCustomerId: string;
    targetCustomerId: string;
    verificationNote: string;
  }): Promise<{
    associatedCustomer: CustomerSummary;
    reassignedOrdersCount: number;
  }> {
    const { data } = await adminRequest<{
      associatedCustomer: CustomerSummary;
      reassignedOrdersCount: number;
    }>(API_ENDPOINTS.adminCustomersAssociate, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data;
  },

  // Promotions
  async listPromotions(): Promise<PromotionRecord[]> {
    const { data } = await adminRequest<PromotionRecord[]>(API_ENDPOINTS.adminPromotions);
    return data;
  },

  async createPromotion(input: {
    code: string;
    name: string;
    description?: string | null;
    promotionType?: PromotionType;
    discountType: 'percentage' | 'fixed_etb';
    discountValue: number;
    minOrderEtb: number;
    maxDiscountEtb?: number | null;
    maxUses?: number | null;
    maxUsesPerCustomer?: number | null;
    applicableProductIds?: string[];
    applicableCategoryIds?: string[];
    startsAtIso?: string | null;
    endsAtIso?: string | null;
    isActive: boolean;
  }): Promise<PromotionRecord> {
    const { data } = await adminRequest<PromotionRecord>(API_ENDPOINTS.adminPromotions, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data;
  },

  async updatePromotion(id: string, input: Record<string, unknown>): Promise<PromotionRecord> {
    const { data } = await adminRequest<PromotionRecord>(
      API_ENDPOINTS.adminPromotionById(id),
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async deletePromotion(id: string): Promise<void> {
    await adminRequest(API_ENDPOINTS.adminPromotionById(id), { method: 'DELETE' });
  },

  // Inventory Categories, Suppliers, Ingredients & Recipes
  async listIngredientCategories(): Promise<IngredientCategoryRecord[]> {
    const { data } = await adminRequest<IngredientCategoryRecord[]>(
      API_ENDPOINTS.adminIngredientCategories
    );
    return data;
  },

  async createIngredientCategory(input: {
    name: string;
    description?: string | null;
    isActive?: boolean;
  }): Promise<IngredientCategoryRecord> {
    const { data } = await adminRequest<IngredientCategoryRecord>(
      API_ENDPOINTS.adminIngredientCategories,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async listSuppliers(includeInactive = true): Promise<SupplierRecord[]> {
    const { data } = await adminRequest<SupplierRecord[]>(
      `${API_ENDPOINTS.adminSuppliers}?includeInactive=${includeInactive ? 'true' : 'false'}`
    );
    return data;
  },

  async createSupplier(input: {
    name: string;
    contactPerson?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    notes?: string | null;
    isActive?: boolean;
  }): Promise<SupplierRecord> {
    const { data } = await adminRequest<SupplierRecord>(API_ENDPOINTS.adminSuppliers, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data;
  },

  async updateSupplier(
    id: string,
    input: Partial<Omit<SupplierRecord, 'id' | 'createdAtIso' | 'updatedAtIso'>>
  ): Promise<SupplierRecord> {
    const { data } = await adminRequest<SupplierRecord>(API_ENDPOINTS.adminSupplierById(id), {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return data;
  },

  async listIngredients(includeArchived = false): Promise<IngredientRecord[]> {
    const query = includeArchived ? '?includeArchived=true' : '';
    const { data } = await adminRequest<IngredientRecord[]>(
      `${API_ENDPOINTS.adminIngredients}${query}`
    );
    return data;
  },

  async createIngredient(input: {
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
  }): Promise<IngredientRecord> {
    const { data } = await adminRequest<IngredientRecord>(API_ENDPOINTS.adminIngredients, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data;
  },

  async updateIngredient(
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
    }>
  ): Promise<IngredientRecord> {
    const { data } = await adminRequest<IngredientRecord>(
      API_ENDPOINTS.adminIngredientById(id),
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async listInventoryTransactions(filters?: {
    ingredientId?: string;
    transactionType?: string;
  }): Promise<InventoryTransactionRecord[]> {
    const params = new URLSearchParams();
    if (filters?.ingredientId) params.set('ingredientId', filters.ingredientId);
    if (filters?.transactionType) params.set('transactionType', filters.transactionType);
    const query = params.toString();
    const { data } = await adminRequest<InventoryTransactionRecord[]>(
      `${API_ENDPOINTS.adminInventoryTransactions}${query ? `?${query}` : ''}`
    );
    return data;
  },

  async recordInventoryTransaction(input: {
    ingredientId: string;
    transactionType: InventoryTransactionType;
    quantityDelta: number;
    unit?: string;
    referenceOrderId?: string | null;
    referenceNumber?: string | null;
    idempotencyKey?: string | null;
    notes?: string | null;
  }): Promise<{ transaction: InventoryTransactionRecord; ingredient: IngredientRecord }> {
    const { data } = await adminRequest<{
      transaction: InventoryTransactionRecord;
      ingredient: IngredientRecord;
    }>(API_ENDPOINTS.adminInventoryTransactions, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data;
  },

  async listRecipes(productId?: string): Promise<ProductRecipeRecord[]> {
    const query = productId ? `?productId=${encodeURIComponent(productId)}` : '';
    const { data } = await adminRequest<ProductRecipeRecord[]>(
      `${API_ENDPOINTS.adminRecipes}${query}`
    );
    return data;
  },

  async upsertRecipe(input: {
    productId: string;
    variantId?: string | null;
    ingredientId: string;
    quantityRequired: number;
  }): Promise<ProductRecipeRecord> {
    const { data } = await adminRequest<ProductRecipeRecord>(API_ENDPOINTS.adminRecipes, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data;
  },

  async deleteRecipe(id: string): Promise<void> {
    await adminRequest(API_ENDPOINTS.adminRecipeById(id), { method: 'DELETE' });
  },

  async listDetailedRecipes(includeArchived = false): Promise<DetailedRecipeRecord[]> {
    const query = includeArchived ? '?includeArchived=true' : '';
    const { data } = await adminRequest<DetailedRecipeRecord[]>(
      `${API_ENDPOINTS.adminDetailedRecipes}${query}`
    );
    return data;
  },

  async createDetailedRecipe(input: {
    name: string;
    productId: string;
    variantId?: string | null;
    preparationInstructions: string;
    yieldQuantity: number;
    yieldUnit: string;
    portionSize?: string | null;
    estimatedPrepMinutes?: number | null;
    notes?: string | null;
    status: RecipeStatus;
    ingredients: Array<{
      ingredientId: string;
      quantity: number;
      unit: string;
      notes?: string | null;
    }>;
  }): Promise<DetailedRecipeRecord> {
    const { data } = await adminRequest<DetailedRecipeRecord>(
      API_ENDPOINTS.adminDetailedRecipes,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async updateDetailedRecipeMeta(
    id: string,
    input: {
      name?: string;
      productId?: string;
      variantId?: string | null;
      status?: RecipeStatus;
      isArchived?: boolean;
    }
  ): Promise<DetailedRecipeRecord> {
    const { data } = await adminRequest<DetailedRecipeRecord>(
      API_ENDPOINTS.adminDetailedRecipeById(id),
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async createRecipeVersion(
    recipeId: string,
    input: {
      preparationInstructions: string;
      yieldQuantity: number;
      yieldUnit: string;
      portionSize?: string | null;
      estimatedPrepMinutes?: number | null;
      notes?: string | null;
      status: RecipeStatus;
      activate?: boolean;
      ingredients: Array<{
        ingredientId: string;
        quantity: number;
        unit: string;
        notes?: string | null;
      }>;
    }
  ): Promise<DetailedRecipeRecord> {
    const { data } = await adminRequest<DetailedRecipeRecord>(
      API_ENDPOINTS.adminDetailedRecipeVersions(recipeId),
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async activateRecipeVersion(
    recipeId: string,
    versionId: string
  ): Promise<DetailedRecipeRecord> {
    const { data } = await adminRequest<DetailedRecipeRecord>(
      API_ENDPOINTS.adminDetailedRecipeActivateVersion(recipeId, versionId),
      { method: 'PATCH' }
    );
    return data;
  },

  async duplicateDetailedRecipe(
    recipeId: string,
    input?: {
      name?: string;
      productId?: string;
      variantId?: string | null;
    }
  ): Promise<DetailedRecipeRecord> {
    const { data } = await adminRequest<DetailedRecipeRecord>(
      API_ENDPOINTS.adminDetailedRecipeDuplicate(recipeId),
      {
        method: 'POST',
        body: JSON.stringify(input || {}),
      }
    );
    return data;
  },

  // Staff
  async listStaff(): Promise<StaffMemberRecord[]> {
    const { data } = await adminRequest<StaffMemberRecord[]>(API_ENDPOINTS.adminStaff);
    return data;
  },

  async createStaff(input: {
    email: string;
    password: string;
    fullName: string;
    phone?: string | null;
    roles: UserRoleCode[];
  }): Promise<StaffMemberRecord> {
    const { data } = await adminRequest<StaffMemberRecord>(API_ENDPOINTS.adminStaff, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data;
  },

  async updateStaff(
    userId: string,
    updates: { fullName?: string; phone?: string | null; roles?: UserRoleCode[]; isActive?: boolean }
  ): Promise<StaffMemberRecord> {
    const { data } = await adminRequest<StaffMemberRecord>(
      API_ENDPOINTS.adminStaffById(userId),
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      }
    );
    return data;
  },

  // Notifications & Activity Logs
  async listNotifications(): Promise<NotificationRecord[]> {
    const { data } = await adminRequest<NotificationRecord[]>(
      API_ENDPOINTS.adminNotifications
    );
    return data;
  },

  async markNotificationRead(id: string): Promise<void> {
    await adminRequest(API_ENDPOINTS.adminNotificationRead(id), { method: 'PATCH' });
  },

  async markAllNotificationsRead(): Promise<void> {
    await adminRequest(API_ENDPOINTS.adminNotificationsReadAll, { method: 'PATCH' });
  },

  async listActivityLogs(filters?: {
    module?: string;
    entityType?: string;
    action?: string;
    actorUserId?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
    offset?: number;
  }): Promise<ActivityLogRecord[]> {
    const { items } = await this.listActivityLogsPaginated(filters);
    return items;
  },

  async listActivityLogsPaginated(filters?: {
    module?: string;
    entityType?: string;
    action?: string;
    actorUserId?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ items: ActivityLogRecord[]; total: number; limit: number; offset: number }> {
    const params = new URLSearchParams();
    if (filters?.module) params.set('module', filters.module);
    if (filters?.entityType) params.set('entityType', filters.entityType);
    if (filters?.action) params.set('action', filters.action);
    if (filters?.actorUserId) params.set('actorUserId', filters.actorUserId);
    if (filters?.search?.trim()) params.set('search', filters.search.trim());
    if (filters?.dateFrom) params.set('dateFrom', filters.dateFrom);
    if (filters?.dateTo) params.set('dateTo', filters.dateTo);
    if (filters?.limit !== undefined) params.set('limit', String(filters.limit));
    if (filters?.offset !== undefined) params.set('offset', String(filters.offset));
    const query = params.toString();
    const { data, meta } = await adminRequest<ActivityLogRecord[]>(
      `${API_ENDPOINTS.adminActivityLogs}${query ? `?${query}` : ''}`
    );
    return {
      items: data,
      total: Number(meta?.total ?? data.length),
      limit: Number(meta?.limit ?? filters?.limit ?? 50),
      offset: Number(meta?.offset ?? filters?.offset ?? 0),
    };
  },

  // Reports
  async getReports(params: {
    dateFrom?: string;
    dateTo?: string;
    groupBy?: 'daily' | 'weekly' | 'monthly';
    dataScope?: DataScopeFilter;
    reportDate?: string;
  }): Promise<AdminReportsData> {
    const qs = new URLSearchParams();
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
    if (params.groupBy) qs.set('groupBy', params.groupBy);
    if (params.dataScope) qs.set('dataScope', params.dataScope);
    if (params.reportDate) qs.set('reportDate', params.reportDate);
    const query = qs.toString();
    const { data } = await adminRequest<AdminReportsData>(
      `${API_ENDPOINTS.adminReports}${query ? `?${query}` : ''}`
    );
    return data;
  },

  // Expenses, Daily Cash Closing & Demo Data Management
  async listExpenses(filters?: {
    dateFrom?: string;
    dateTo?: string;
    paymentCategory?: PaymentCategory;
    category?: ExpenseCategory;
    dataScope?: DataScopeFilter;
  }): Promise<ExpenseRecord[]> {
    const qs = new URLSearchParams();
    if (filters?.dateFrom) qs.set('dateFrom', filters.dateFrom);
    if (filters?.dateTo) qs.set('dateTo', filters.dateTo);
    if (filters?.paymentCategory) qs.set('paymentCategory', filters.paymentCategory);
    if (filters?.category) qs.set('category', filters.category);
    if (filters?.dataScope) qs.set('dataScope', filters.dataScope);
    const query = qs.toString();
    const { data } = await adminRequest<ExpenseRecord[]>(
      `${API_ENDPOINTS.adminExpenses}${query ? `?${query}` : ''}`
    );
    return data;
  },

  async createExpense(input: {
    expenseDate: string;
    category: ExpenseCategory;
    description: string;
    amountEtb: number;
    providerId?: string;
    paymentMethod?: string;
    referenceNumber?: string | null;
    notes?: string | null;
  }): Promise<ExpenseRecord> {
    const { data } = await adminRequest<ExpenseRecord>(API_ENDPOINTS.adminExpenses, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data;
  },

  async listCashierSessions(filters?: {
    businessDate?: string;
    dataScope?: DataScopeFilter;
  }): Promise<CashierSessionRecord[]> {
    const qs = new URLSearchParams();
    if (filters?.businessDate) qs.set('businessDate', filters.businessDate);
    if (filters?.dataScope) qs.set('dataScope', filters.dataScope);
    const query = qs.toString();
    const { data } = await adminRequest<CashierSessionRecord[]>(
      `${API_ENDPOINTS.adminClosingSessions}${query ? `?${query}` : ''}`
    );
    return data;
  },

  async openCashierSession(input: {
    businessDate?: string;
    openingFloatEtb: number;
    notes?: string | null;
  }): Promise<CashierSessionRecord> {
    const { data } = await adminRequest<CashierSessionRecord>(
      API_ENDPOINTS.adminClosingSessions,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async createCashMovement(input: {
    sessionId: string;
    movementType: CashMovementType;
    amountEtb: number;
    reason: string;
    referenceNumber?: string | null;
  }): Promise<CashMovementRecord> {
    const { data } = await adminRequest<CashMovementRecord>(
      API_ENDPOINTS.adminClosingCashMovements,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async getLiveClosingPreview(filters?: {
    businessDate?: string;
    sessionId?: string;
    dataScope?: DataScopeFilter;
  }): Promise<LiveClosingPreview> {
    const qs = new URLSearchParams();
    if (filters?.businessDate) qs.set('businessDate', filters.businessDate);
    if (filters?.sessionId) qs.set('sessionId', filters.sessionId);
    if (filters?.dataScope) qs.set('dataScope', filters.dataScope);
    const query = qs.toString();
    const { data } = await adminRequest<LiveClosingPreview>(
      `${API_ENDPOINTS.adminClosingLive}${query ? `?${query}` : ''}`
    );
    return data;
  },

  async listClosingReports(filters?: {
    businessDate?: string;
    status?: ClosingReportStatus;
    dataScope?: DataScopeFilter;
  }): Promise<DailyClosingReportRecord[]> {
    const qs = new URLSearchParams();
    if (filters?.businessDate) qs.set('businessDate', filters.businessDate);
    if (filters?.status) qs.set('status', filters.status);
    if (filters?.dataScope) qs.set('dataScope', filters.dataScope);
    const query = qs.toString();
    const { data } = await adminRequest<DailyClosingReportRecord[]>(
      `${API_ENDPOINTS.adminClosingReports}${query ? `?${query}` : ''}`
    );
    return data;
  },

  async generateClosingDraft(input: {
    businessDate?: string;
    sessionId?: string | null;
    cashierNotes?: string | null;
    dataScope?: DataScopeFilter;
  }): Promise<DailyClosingReportRecord> {
    const { data } = await adminRequest<DailyClosingReportRecord>(
      API_ENDPOINTS.adminClosingGenerate,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async submitClosingReport(
    closingId: string,
    input: { actualCountedCashEtb: number; cashierNotes?: string | null }
  ): Promise<DailyClosingReportRecord> {
    const { data } = await adminRequest<DailyClosingReportRecord>(
      API_ENDPOINTS.adminClosingSubmit(closingId),
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async reviewClosingReport(
    closingId: string,
    input: {
      decision: 'approved' | 'rejected' | 'correction_requested';
      reviewNotes?: string | null;
    }
  ): Promise<DailyClosingReportRecord> {
    const { data } = await adminRequest<DailyClosingReportRecord>(
      API_ENDPOINTS.adminClosingReview(closingId),
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async authorizeFinancialAdjustment(
    closingId: string,
    input: {
      adjustmentType: FinancialAdjustmentRecord['adjustmentType'];
      amountEtb: number;
      reason: string;
    }
  ): Promise<DailyClosingReportRecord> {
    const { data } = await adminRequest<DailyClosingReportRecord>(
      API_ENDPOINTS.adminClosingAdjustments(closingId),
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return data;
  },

  async getProviderTransactionsDrilldown(filters: {
    dateFrom?: string;
    dateTo?: string;
    providerId?: string;
    providerCode?: string;
    category?: PaymentCategory;
    dataScope?: DataScopeFilter;
  }): Promise<{
    provider: PaymentProviderRecord | null;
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
  }> {
    const qs = new URLSearchParams();
    if (filters.dateFrom) qs.set('dateFrom', filters.dateFrom);
    if (filters.dateTo) qs.set('dateTo', filters.dateTo);
    if (filters.providerId) qs.set('providerId', filters.providerId);
    if (filters.providerCode) qs.set('providerCode', filters.providerCode);
    if (filters.category) qs.set('category', filters.category);
    if (filters.dataScope) qs.set('dataScope', filters.dataScope);
    const query = qs.toString();
    const { data } = await adminRequest<{
      provider: PaymentProviderRecord | null;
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
    }>(`${API_ENDPOINTS.adminClosingTransactions}${query ? `?${query}` : ''}`);
    return data;
  },

  async getDemoDataStatus(): Promise<DemoDataStatus> {
    const { data } = await adminRequest<DemoDataStatus>(API_ENDPOINTS.adminDemoStatus);
    return data;
  },

  async generateDemoData(options?: {
    days?: number;
    targetOrders?: number;
    targetCustomers?: number;
    forceRegenerate?: boolean;
  }): Promise<DemoDataStatus> {
    const { data } = await adminRequest<DemoDataStatus>(API_ENDPOINTS.adminDemoGenerate, {
      method: 'POST',
      body: JSON.stringify(options || {}),
    });
    return data;
  },

  async resetDemoData(): Promise<DemoDataStatus> {
    const { data } = await adminRequest<DemoDataStatus>(API_ENDPOINTS.adminDemoReset, {
      method: 'POST',
    });
    return data;
  },

  // CMS & Settings
  async getCms(): Promise<{
    publicSettings: Record<string, unknown>;
    categories: Category[];
    products: Product[];
  }> {
    const { data } = await adminRequest<{
      publicSettings: Record<string, unknown>;
      categories: Category[];
      products: Product[];
    }>(API_ENDPOINTS.adminCms);
    return {
      ...data,
      products: data.products.map(hydrateAdminProduct),
      categories: data.categories.map(hydrateAdminCategory),
    };
  },

  async updateCms(payload: {
    contactInfo?: Record<string, unknown>;
    cmsContent?: Record<string, unknown>;
    businessProfile?: Record<string, unknown>;
    featuredProductIds?: string[];
  }) {
    const { data } = await adminRequest<{ publicSettings: Record<string, unknown> }>(
      API_ENDPOINTS.adminCms,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
    return data;
  },

  async listSettings(): Promise<SystemSettingRecord[]> {
    const { data } = await adminRequest<SystemSettingRecord[]>(API_ENDPOINTS.adminSettings);
    return data;
  },

  async upsertSetting(input: {
    settingKey: string;
    settingValue: Record<string, unknown>;
    isPublic?: boolean;
    description?: string | null;
  }): Promise<SystemSettingRecord> {
    const { data } = await adminRequest<SystemSettingRecord>(API_ENDPOINTS.adminSettings, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return data;
  },

  async listContactInquiries(): Promise<ContactInquiryRecord[]> {
    const { data } = await adminRequest<ContactInquiryRecord[]>(API_ENDPOINTS.adminInquiries);
    return data;
  },
};
