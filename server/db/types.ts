import type {
  ActivityLogFilter,
  ActivityLogRecord,
  AuthUserContext,
  CashierSessionRecord,
  CashMovementRecord,
  CashMovementType,
  CategoryRecord,
  ClosingReportStatus,
  ContactInquiryRecord,
  CustomerContactPreferences,
  CustomerRecord,
  CustomerSummaryRecord,
  DailyClosingReportRecord,
  DetailedRecipeRecord,
  ExpenseCategory,
  ExpenseRecord,
  FinancialAdjustmentRecord,
  FulfillmentMethod,
  IngredientCategoryRecord,
  IngredientRecord,
  InventoryTransactionRecord,
  InventoryTransactionType,
  NewsletterSubscriberRecord,
  NotificationRecord,
  OrderPaymentStatus,
  OrderRecordInternal,
  OrderStatus,
  PaymentCategory,
  PaymentProviderRecord,
  PaymentRecord,
  PaymentRefundRecord,
  PaymentVerificationStatus,
  ProductImageRecord,
  ProductRecipeRecord,
  ProductRecord,
  PromotionRecord,
  PromotionType,
  PromotionValidationResult,
  RecipeStatus,
  RoleCode,
  StaffMemberRecord,
  SupplierRecord,
  SystemSettingRecord,
} from '../types/domain.ts';

export interface AuthSessionResult {
  accessToken: string;
  refreshToken: string | null;
  expiresInSeconds: number;
  user: AuthUserContext;
}

export interface CreateOrderInput {
  idempotencyKey?: string;
  userId?: string | null;
  customerName: string;
  phoneNumber: string;
  email?: string | null;
  fulfillmentMethod: FulfillmentMethod;
  deliveryAddress?: string | null;
  preferredTime?: string | null;
  customerNotes?: string | null;
  promotionCode?: string | null;
  items: {
    productId: string;
    variantId?: string | null;
    quantity: number;
  }[];
}

export interface CreateOrderResult {
  order: OrderRecordInternal;
  deduplicated: boolean;
}

export interface ListOrdersFilter {
  userId?: string;
  customerId?: string;
  status?: OrderStatus;
  paymentStatus?: OrderPaymentStatus;
  fulfillmentMethod?: FulfillmentMethod;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  dataScope?: 'all' | 'real' | 'demo';
  limit?: number;
  offset?: number;
}

export interface RecordPaymentInput {
  orderId: string;
  providerId?: string;
  paymentMethod?: string;
  amountPaidEtb: number;
  paymentReference?: string;
  paymentDateIso?: string;
  recordedBy: string;
  notes?: string | null;
  autoConfirmCash?: boolean;
  isDemo?: boolean;
}

export interface VerifyPaymentInput {
  paymentId: string;
  verificationStatus: Exclude<PaymentVerificationStatus, 'pending'>;
  markAsFailed?: boolean;
  verifiedBy: string;
  verificationNotes?: string | null;
}

export interface RefundPaymentInput {
  paymentId: string;
  amountEtb: number;
  refundType: 'refund' | 'partial_refund' | 'reversal';
  reason: string;
  referenceNumber?: string | null;
  refundedBy: string;
}

export interface CreatePaymentProviderInput {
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
}

export interface UpdatePaymentProviderInput extends Partial<CreatePaymentProviderInput> {}

export interface CreateExpenseInput {
  expenseDate: string;
  category: ExpenseCategory;
  description: string;
  amountEtb: number;
  providerId?: string;
  paymentMethod?: string;
  referenceNumber?: string | null;
  notes?: string | null;
  recordedBy: string;
  isDemo?: boolean;
}

export interface DemoDataStatus {
  hasDemoData: boolean;
  demoCounts: {
    customers: number;
    orders: number;
    payments: number;
    refunds: number;
    expenses: number;
    sessions: number;
    closingReports: number;
    inventoryTransactions: number;
    promotions: number;
    suppliers?: number;
    ingredients?: number;
    recipes?: number;
  };
  realCounts: {
    customers: number;
    orders: number;
    payments: number;
    expenses: number;
    closingReports: number;
  };
  lastGeneratedAtIso: string | null;
}

export interface CreateProductInput {
  slug?: string;
  categoryId: string;
  name: string;
  shortDescription: string;
  description: string;
  priceEtb: number;
  isPriceConfirmed?: boolean;
  isAvailable: boolean;
  isFeatured: boolean;
  ingredients?: string | null;
  nutritionalInfo?: Record<string, string> | null;
  allergens?: string[];
  servingSuggestion?: string | null;
  variants?: Array<{
    label: string;
    servingNote?: string | null;
    priceEtb: number;
    isAvailable: boolean;
    displayOrder?: number;
  }>;
}

export interface UpdateProductInput extends Partial<CreateProductInput> {
  isArchived?: boolean;
  variants?: Array<{
    id?: string;
    label: string;
    servingNote?: string | null;
    priceEtb: number;
    isAvailable: boolean;
    displayOrder?: number;
  }>;
}

export interface CreateCategoryInput {
  slug?: string;
  name: string;
  description: string;
  imageUrl?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export interface UpdateCategoryInput extends Partial<CreateCategoryInput> {}

export interface RecipeVersionIngredientInput {
  ingredientId: string;
  quantity: number;
  unit: string;
  notes?: string | null;
}

export interface CreateDetailedRecipeInput {
  name: string;
  productId: string;
  variantId?: string | null;
  preparationInstructions: string;
  yieldQuantity: number;
  yieldUnit: string;
  portionSize?: string | null;
  estimatedPrepMinutes?: number | null;
  notes?: string | null;
  status?: RecipeStatus;
  ingredients: RecipeVersionIngredientInput[];
}

export interface CreateRecipeVersionInput {
  preparationInstructions: string;
  yieldQuantity: number;
  yieldUnit: string;
  portionSize?: string | null;
  estimatedPrepMinutes?: number | null;
  notes?: string | null;
  status?: RecipeStatus;
  activate?: boolean;
  ingredients: RecipeVersionIngredientInput[];
}

export interface DatabaseStore {
  readonly mode: 'supabase' | 'local_development_store';

  // Catalogue (Public + Admin)
  listCategories(includeInactive?: boolean): Promise<CategoryRecord[]>;
  createCategory(input: CreateCategoryInput, actorUserId: string): Promise<CategoryRecord>;
  updateCategory(id: string, input: UpdateCategoryInput, actorUserId: string): Promise<CategoryRecord>;
  deleteCategory(id: string, actorUserId: string): Promise<void>;

  listProducts(filters?: {
    category?: string;
    searchQuery?: string;
    includeArchived?: boolean;
  }): Promise<ProductRecord[]>;
  listProductsByCategoryId(categoryId: string): Promise<ProductRecord[]>;
  getProductByIdOrSlug(idOrSlug: string): Promise<ProductRecord | null>;
  createProduct(input: CreateProductInput, actorUserId: string): Promise<ProductRecord>;
  updateProduct(id: string, input: UpdateProductInput, actorUserId: string): Promise<ProductRecord>;
  archiveOrDeleteProduct(
    id: string,
    mode: 'archive' | 'delete',
    actorUserId: string
  ): Promise<{ archived: boolean; deleted: boolean }>;
  attachProductImage(params: {
    productId: string;
    storagePath: string;
    publicUrl: string;
    altText: string;
    isPrimary: boolean;
  }): Promise<ProductImageRecord>;

  // Auth & Profiles
  registerUser(params: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
  }): Promise<AuthSessionResult>;
  loginUser(params: { email: string; password: string }): Promise<AuthSessionResult>;
  logoutUser(accessToken: string): Promise<void>;
  requestPasswordReset(params: { email: string; redirectTo?: string }): Promise<void>;
  verifyAccessToken(accessToken: string): Promise<AuthUserContext | null>;
  getProfileByUserId(userId: string): Promise<AuthUserContext | null>;
  updateProfileByUserId(
    userId: string,
    updates: { fullName: string; phone: string | null }
  ): Promise<AuthUserContext>;

  // Staff & Roles
  listStaffMembers(): Promise<StaffMemberRecord[]>;
  createStaffMember(
    params: {
      email: string;
      password: string;
      fullName: string;
      phone?: string | null;
      roles: RoleCode[];
    },
    actorUserId: string
  ): Promise<StaffMemberRecord>;
  updateStaffMember(
    userId: string,
    updates: { roles?: RoleCode[]; isActive?: boolean; fullName?: string; phone?: string | null },
    actorUserId: string
  ): Promise<StaffMemberRecord>;

  // Customers
  createCustomer(input: {
    profileId?: string | null;
    fullName: string;
    phone: string;
    email?: string | null;
    notes?: string | null;
  }): Promise<CustomerRecord>;
  getCustomerById(id: string): Promise<CustomerRecord | null>;
  updateCustomer(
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
  ): Promise<CustomerRecord>;
  listCustomerSummaries(search?: string): Promise<CustomerSummaryRecord[]>;
  associateGuestCustomer(
    params: {
      guestCustomerId: string;
      targetCustomerId: string;
      verificationNote: string;
    },
    actorUserId: string
  ): Promise<{ targetCustomer: CustomerSummaryRecord; reassignedOrdersCount: number }>;

  // Orders
  createOrder(input: CreateOrderInput): Promise<CreateOrderResult>;
  getOrderById(id: string): Promise<OrderRecordInternal | null>;
  getOrderByTrackingToken(trackingToken: string): Promise<OrderRecordInternal | null>;
  listOrders(filter?: ListOrdersFilter): Promise<OrderRecordInternal[]>;
  updateOrderStatus(params: {
    orderId: string;
    toStatus: OrderStatus;
    changedBy: string;
    note?: string | null;
  }): Promise<OrderRecordInternal>;

  // Payment Providers, Payments & Refunds
  listPaymentProviders(includeInactive?: boolean): Promise<PaymentProviderRecord[]>;
  createPaymentProvider(
    input: CreatePaymentProviderInput,
    actorUserId: string
  ): Promise<PaymentProviderRecord>;
  updatePaymentProvider(
    id: string,
    input: UpdatePaymentProviderInput,
    actorUserId: string
  ): Promise<PaymentProviderRecord>;

  recordPayment(input: RecordPaymentInput): Promise<PaymentRecord>;
  getPaymentById(id: string): Promise<PaymentRecord | null>;
  listPayments(filter?: {
    orderId?: string;
    providerId?: string;
    paymentCategory?: PaymentCategory;
    status?: string;
    verificationStatus?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<PaymentRecord[]>;
  verifyPayment(input: VerifyPaymentInput): Promise<PaymentRecord>;
  refundPayment(input: RefundPaymentInput): Promise<{
    payment: PaymentRecord;
    refund: PaymentRefundRecord;
  }>;
  listPaymentRefunds(filter?: {
    paymentId?: string;
    orderId?: string;
    dateFrom?: string;
    dateTo?: string;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<PaymentRefundRecord[]>;

  // Expenses, Cashier Sessions, Cash Movements & Daily Closing
  listExpenses(filter?: {
    dateFrom?: string;
    dateTo?: string;
    paymentCategory?: PaymentCategory;
    category?: ExpenseCategory;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<ExpenseRecord[]>;
  createExpense(input: CreateExpenseInput): Promise<ExpenseRecord>;

  listCashierSessions(filter?: {
    businessDate?: string;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<CashierSessionRecord[]>;
  openCashierSession(
    input: {
      businessDate: string;
      openingFloatEtb: number;
      notes?: string | null;
      isDemo?: boolean;
    },
    actorUserId: string
  ): Promise<CashierSessionRecord>;
  listCashMovements(filter?: {
    sessionId?: string;
    businessDate?: string;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<CashMovementRecord[]>;
  createCashMovement(
    input: {
      sessionId: string;
      movementType: CashMovementType;
      amountEtb: number;
      reason: string;
      referenceNumber?: string | null;
      isDemo?: boolean;
    },
    actorUserId: string
  ): Promise<CashMovementRecord>;

  listDailyClosingReports(filter?: {
    businessDate?: string;
    status?: ClosingReportStatus;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<DailyClosingReportRecord[]>;
  getDailyClosingReportById(id: string): Promise<DailyClosingReportRecord | null>;
  saveDailyClosingReport(
    report: Omit<DailyClosingReportRecord, 'id' | 'createdAtIso' | 'updatedAtIso'> & { id?: string }
  ): Promise<DailyClosingReportRecord>;
  addFinancialAdjustment(
    input: {
      closingReportId: string;
      adjustmentType: FinancialAdjustmentRecord['adjustmentType'];
      amountEtb: number;
      reason: string;
      isDemo?: boolean;
    },
    actorUserId: string
  ): Promise<DailyClosingReportRecord>;

  // Demo Data Controls
  getDemoDataStatus(): Promise<DemoDataStatus>;
  generateDemoData(
    options: { days: number; targetOrders: number; targetCustomers: number; forceRegenerate: boolean },
    actorUserId: string
  ): Promise<DemoDataStatus>;
  resetDemoData(actorUserId: string): Promise<DemoDataStatus>;

  // Promotions
  listPromotions(): Promise<PromotionRecord[]>;
  validatePromotion(params: {
    code: string;
    items: { productId: string; variantId?: string | null; quantity: number }[];
    fulfillmentMethod?: FulfillmentMethod;
    customerId?: string | null;
    phoneNumber?: string | null;
  }): Promise<PromotionValidationResult>;
  createPromotion(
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
  ): Promise<PromotionRecord>;
  updatePromotion(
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
  ): Promise<PromotionRecord>;
  deletePromotion(id: string, actorUserId: string): Promise<void>;

  // Inventory & Suppliers & Ingredient Categories
  listIngredientCategories(): Promise<IngredientCategoryRecord[]>;
  createIngredientCategory(
    input: { name: string; description?: string | null; isActive?: boolean },
    actorUserId: string
  ): Promise<IngredientCategoryRecord>;
  listSuppliers(includeInactive?: boolean): Promise<SupplierRecord[]>;
  createSupplier(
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
  ): Promise<SupplierRecord>;
  updateSupplier(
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
  ): Promise<SupplierRecord>;

  listIngredients(includeArchived?: boolean): Promise<IngredientRecord[]>;
  createIngredient(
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
  ): Promise<IngredientRecord>;
  updateIngredient(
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
  ): Promise<IngredientRecord>;
  listInventoryTransactions(filter?: {
    ingredientId?: string;
    transactionType?: string;
  }): Promise<InventoryTransactionRecord[]>;
  recordInventoryTransaction(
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
  }>;

  // Legacy flat recipe links (preserved for Build 2/3 backward compatibility)
  listProductRecipes(productId?: string): Promise<ProductRecipeRecord[]>;
  upsertProductRecipe(
    input: {
      productId: string;
      variantId?: string | null;
      ingredientId: string;
      quantityRequired: number;
    },
    actorUserId: string
  ): Promise<ProductRecipeRecord>;
  deleteProductRecipe(id: string, actorUserId: string): Promise<void>;

  // Build 4 Versioned Recipes
  listDetailedRecipes(includeArchived?: boolean): Promise<DetailedRecipeRecord[]>;
  createDetailedRecipe(
    input: CreateDetailedRecipeInput,
    actorUserId: string
  ): Promise<DetailedRecipeRecord>;
  updateDetailedRecipeMeta(
    recipeId: string,
    input: Partial<{
      name: string;
      productId: string;
      variantId: string | null;
      status: RecipeStatus;
      isArchived: boolean;
    }>,
    actorUserId: string
  ): Promise<DetailedRecipeRecord>;
  createRecipeVersion(
    recipeId: string,
    input: CreateRecipeVersionInput,
    actorUserId: string
  ): Promise<DetailedRecipeRecord>;
  activateRecipeVersion(
    recipeId: string,
    versionId: string,
    actorUserId: string
  ): Promise<DetailedRecipeRecord>;
  duplicateDetailedRecipe(
    recipeId: string,
    params: { name?: string; productId?: string; variantId?: string | null },
    actorUserId: string
  ): Promise<DetailedRecipeRecord>;

  // Notifications & Audit
  listNotifications(userId: string): Promise<NotificationRecord[]>;
  createStaffNotification(params: {
    roles?: RoleCode[];
    recipientUserId?: string;
    title: string;
    body: string;
  }): Promise<void>;
  markNotificationRead(id: string, userId: string): Promise<void>;
  markAllNotificationsRead(userId: string): Promise<void>;

  logActivity(params: {
    actorUserId: string | null;
    action: string;
    module?: string;
    entityType: string;
    entityId: string;
    previousValue?: Record<string, unknown> | null;
    newValue?: Record<string, unknown> | null;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
  listActivityLogs(filter?: ActivityLogFilter): Promise<ActivityLogRecord[]>;
  listActivityLogsPaginated(filter?: ActivityLogFilter): Promise<{
    items: ActivityLogRecord[];
    total: number;
  }>;

  // Settings & CMS
  getPublicSettings(): Promise<Record<string, unknown>>;
  listAllSettings(): Promise<SystemSettingRecord[]>;
  upsertSetting(
    params: {
      settingKey: string;
      settingValue: Record<string, unknown>;
      isPublic: boolean;
      description?: string | null;
    },
    actorUserId: string
  ): Promise<SystemSettingRecord>;

  // Newsletter & Contact Inquiries
  subscribeNewsletter(input: {
    email: string;
    consentGiven: boolean;
    consentText: string;
    source: string;
    userId?: string | null;
  }): Promise<NewsletterSubscriberRecord>;
  unsubscribeNewsletter(input: {
    email: string;
    reason?: string | null;
  }): Promise<NewsletterSubscriberRecord | null>;
  listNewsletterSubscribers(): Promise<NewsletterSubscriberRecord[]>;

  createContactInquiry(input: {
    fullName: string;
    phone: string | null;
    email: string | null;
    subject: string;
    message: string;
    source?: string;
    userId?: string | null;
  }): Promise<ContactInquiryRecord>;
  listContactInquiries(): Promise<ContactInquiryRecord[]>;

  // Optional helper for automated tests in local mode
  assignRoleForTesting?(userId: string, role: RoleCode): Promise<void>;
}
