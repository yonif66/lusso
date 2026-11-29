export type UserRoleCode =
  | 'owner_super_admin'
  | 'manager'
  | 'cashier'
  | 'kitchen_staff'
  | 'inventory_staff'
  | 'customer';

export type StaffRoleCode = Exclude<UserRoleCode, 'customer'>;

export type AdminModuleKey =
  | 'dashboard'
  | 'orders'
  | 'products'
  | 'categories'
  | 'inventory'
  | 'recipes'
  | 'customers'
  | 'payments'
  | 'closing'
  | 'promotions'
  | 'reports'
  | 'staff'
  | 'notifications'
  | 'content'
  | 'activityLogs'
  | 'settings';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'cancelled';

export type OrderPaymentStatus =
  | 'unpaid'
  | 'pending'
  | 'partially_paid'
  | 'paid'
  | 'rejected'
  | 'failed'
  | 'refunded'
  | 'partially_refunded'
  | 'reversed';

export type PaymentLifecycleStatus =
  | 'pending'
  | 'pending_verification'
  | 'verified'
  | 'partially_paid'
  | 'paid'
  | 'rejected'
  | 'failed'
  | 'refunded'
  | 'partially_refunded'
  | 'reversed';

export type PaymentCategory = 'cash' | 'bank_transfer' | 'mobile_money';
export type DataScopeFilter = 'all' | 'real' | 'demo';

export type PaymentVerificationStatus = 'pending' | 'verified' | 'rejected';

export type FulfillmentMethod = 'pickup' | 'delivery';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  roles: UserRoleCode[];
  isActive: boolean;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string | null;
  expiresInSeconds: number;
  user: AuthUser;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  imageUrl: string;
  displayOrder: number;
  isActive: boolean;
  productCount?: number;
}

export interface ProductVariant {
  id: string;
  label: string;
  servingNote?: string | null;
  priceEtb: number;
  isAvailable: boolean;
  displayOrder?: number;
}

export interface Product {
  id: string;
  slug: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  name: string;
  shortDescription: string;
  description: string;
  priceEtb: number;
  isPriceConfirmed?: boolean;
  imageUrl: string;
  hoverImageUrl?: string;
  galleryImages?: string[];
  isAvailable: boolean;
  isFeatured: boolean;
  isArchived?: boolean;
  variants: ProductVariant[];
  ingredients?: string | null;
  nutritionalInfo?: Record<string, string> | null;
  allergens?: string[];
  servingSuggestion?: string | null;
  createdAtIso?: string;
  updatedAtIso?: string;
}

export interface CartItemData {
  cartKey: string;
  productId: string;
  productSlug: string;
  productName: string;
  categoryName: string;
  imageUrl: string;
  variantId?: string;
  variantLabel?: string;
  unitPriceEtb: number;
  isPriceConfirmed?: boolean;
  quantity: number;
}

export interface CheckoutFormData {
  customerName: string;
  phoneNumber: string;
  email: string;
  fulfillmentMethod: FulfillmentMethod;
  deliveryAddress: string;
  preferredTime: string;
  customerNotes: string;
  promotionCode?: string;
}

export interface OrderItemSnapshot {
  id: string;
  productId?: string | null;
  variantId?: string | null;
  productName: string;
  variantLabel?: string | null;
  unitPriceEtb: number;
  quantity: number;
  lineTotalEtb: number;
}

export interface OrderStatusHistoryEntry {
  id?: string;
  status: OrderStatus;
  fromStatus?: OrderStatus | null;
  toStatus?: OrderStatus;
  label: string;
  changedBy?: string | null;
  changedByName?: string | null;
  timestampIso?: string;
  note?: string | null;
}

export interface OrderPromotionSnapshot {
  promotionId: string;
  code: string;
  name: string;
  promotionType: PromotionType;
  discountType: 'percentage' | 'fixed_etb';
  discountValue: number;
  discountAppliedEtb: number;
}

export interface OrderRecord {
  id?: string;
  orderReference: string;
  trackingToken?: string;
  createdAtIso: string;
  status: OrderStatus;
  paymentStatus?: OrderPaymentStatus;
  fulfillmentMethod: FulfillmentMethod;
  fulfillmentLabel: string;
  customerName?: string;
  phoneMasked?: string;
  deliveryAddress?: string | null;
  preferredTime?: string | null;
  customerNotes?: string | null;
  promotionSnapshot?: OrderPromotionSnapshot | null;
  items: OrderItemSnapshot[];
  provisionalSubtotalEtb: number;
  subtotalEtb?: number;
  deliveryFeeEtb?: number;
  discountEtb?: number;
  totalEtb?: number;
  currency?: 'ETB';
  deduplicated?: boolean;
  isDevelopmentPreview?: boolean;
  statusHistory: OrderStatusHistoryEntry[];
}

export interface FulfillmentConfigOption {
  id: FulfillmentMethod;
  title: string;
  subtitle: string;
  policyNote: string;
  enabled: boolean;
  requiresAddress: boolean;
}

export interface CmsContentConfig {
  announcementEnabled: boolean;
  announcementText: string;
  aboutHeadline: string;
  aboutIntro: string;
  aboutStoryParagraph1: string;
  aboutStoryParagraph2: string;
}

export type OpeningHoursDayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export interface OpeningHoursDayEntry {
  day: OpeningHoursDayKey;
  label: string;
  isClosed: boolean;
  openTime: string | null;
  closeTime: string | null;
}

export interface OpeningHoursConfig {
  isConfirmed: boolean;
  timezone: 'Africa/Addis_Ababa';
  note?: string;
  days: OpeningHoursDayEntry[];
}

export interface NewsletterSubscriptionInput {
  email: string;
  consentGiven: boolean;
  consentText?: string;
  source?: string;
  website?: string;
}

export interface NewsletterUnsubscribeInput {
  email: string;
  reason?: string;
  website?: string;
}

export interface NewsletterSubscriptionResponse {
  id: string;
  email: string;
  status: 'subscribed' | 'unsubscribed';
  subscribedAtIso: string;
  message: string;
}

export interface ContactInquiryInput {
  fullName: string;
  phone?: string;
  email?: string;
  subject: string;
  message: string;
  website?: string;
}

export interface ContactInquiryResponse {
  id: string;
  createdAtIso: string;
  message: string;
}

export interface ContactInquiryRecord {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  subject: string;
  message: string;
  source: string;
  status: 'new' | 'reviewed' | 'archived';
  userId: string | null;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface LegalSettingsConfig {
  legalEntityName: string;
  registeredAddress: string;
  privacyContactEmail: string;
  privacyReviewStatus: 'requires_legal_review' | 'confirmed';
  orderDataRetentionNote: string;
  inquiryRetentionNote: string;
  cancellationAndRefundNotice: string;
  deliveryCoordinationNotice: string;
}

export interface BusinessProfile {
  brandName: string;
  tagline: string;
  branchName: string;
  addressLine: string;
  cityCountry: string;
  timezone: string;
  currency: 'ETB';
  contactPlaceholders: {
    phoneLabel: string;
    emailLabel: string;
    hoursSummary: string;
    hoursWeekend: string;
    instagramHandle: string;
    tiktokHandle: string;
  };
  openingHours: OpeningHoursConfig;
  fulfillmentOptions: FulfillmentConfigOption[];
  cmsContent?: CmsContentConfig;
  legalSettings?: LegalSettingsConfig;
}

// ============================================================================
// BUILD 3 ADMIN DOMAIN TYPES
// ============================================================================

export interface PaymentProviderRecord {
  id: string;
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
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PaymentRefundRecord {
  id: string;
  paymentId: string;
  orderId: string;
  orderReference?: string;
  providerId: string | null;
  paymentMethod: string;
  paymentCategory: PaymentCategory;
  amountEtb: number;
  refundType: 'refund' | 'partial_refund' | 'reversal';
  reason: string;
  referenceNumber: string | null;
  refundedBy: string | null;
  refundedByName?: string | null;
  refundedAtIso: string;
  isDemo?: boolean;
}

export interface AdminPaymentRecord {
  id: string;
  orderId: string;
  orderReference?: string;
  customerName?: string;
  orderTotalEtb?: number;
  providerId: string | null;
  paymentMethod: string;
  paymentCategory: PaymentCategory;
  amountPaidEtb: number;
  refundedAmountEtb: number;
  paymentReference: string;
  paymentDateIso: string;
  paymentStatus: PaymentLifecycleStatus;
  recordedBy: string | null;
  recordedByName?: string | null;
  notes: string | null;
  isDemo?: boolean;
  createdAtIso: string;
  verification: {
    id: string;
    verificationStatus: PaymentVerificationStatus;
    verifiedBy: string | null;
    verifiedByName?: string | null;
    verifiedAtIso: string | null;
    verificationNotes: string | null;
  } | null;
  refunds?: PaymentRefundRecord[];
}

export interface AdminOrderRecord {
  id: string;
  orderReference: string;
  trackingToken: string;
  customerId: string | null;
  userId: string | null;
  guestName: string;
  guestPhone: string;
  guestEmail: string | null;
  fulfillmentMethod: FulfillmentMethod;
  fulfillmentLabel: string;
  deliveryAddress: string | null;
  preferredTime: string | null;
  customerNotes: string | null;
  subtotalEtb: number;
  deliveryFeeEtb: number;
  discountEtb: number;
  totalEtb: number;
  currency: 'ETB';
  status: OrderStatus;
  paymentStatus: OrderPaymentStatus;
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
  items: OrderItemSnapshot[];
  statusHistory: OrderStatusHistoryEntry[];
  payments?: AdminPaymentRecord[];
  paymentMethodsSummary?: string[];
}

export interface ClosingProviderSummary {
  providerId: string | null;
  providerCode: string;
  providerName: string;
  category: PaymentCategory;
  recordedCount: number;
  recordedEtb: number;
  verifiedCount: number;
  verifiedEtb: number;
  pendingCount: number;
  pendingEtb: number;
  rejectedCount: number;
  rejectedEtb: number;
  failedCount: number;
  failedEtb: number;
  refundedCount: number;
  refundedEtb: number;
  netVerifiedEtb: number;
}

export type ExpenseCategory =
  | 'ingredients'
  | 'packaging'
  | 'utilities'
  | 'delivery'
  | 'maintenance'
  | 'staff_allowance'
  | 'other';

export interface ExpenseRecord {
  id: string;
  expenseDate: string;
  category: ExpenseCategory;
  description: string;
  amountEtb: number;
  providerId: string | null;
  paymentMethod: string;
  paymentCategory: PaymentCategory;
  referenceNumber: string | null;
  recordedBy: string | null;
  recordedByName?: string | null;
  approvedBy: string | null;
  notes: string | null;
  isDemo?: boolean;
  createdAtIso: string;
}

export type CashMovementType = 'other_cash_in' | 'cash_drop' | 'cash_withdrawal' | 'petty_cash';

export interface CashierSessionRecord {
  id: string;
  businessDate: string;
  openedBy: string | null;
  openedByName?: string | null;
  openedAtIso: string;
  openingFloatEtb: number;
  status: 'open' | 'closing_submitted' | 'approved' | 'rejected' | 'correction_requested';
  notes: string | null;
  isDemo?: boolean;
}

export interface CashMovementRecord {
  id: string;
  sessionId: string;
  businessDate: string;
  movementType: CashMovementType;
  amountEtb: number;
  reason: string;
  referenceNumber: string | null;
  performedBy: string | null;
  performedByName?: string | null;
  performedAtIso: string;
  isDemo?: boolean;
}

export type ClosingReportStatus =
  | 'draft'
  | 'submitted'
  | 'approved'
  | 'rejected'
  | 'correction_requested';

export interface FinancialAdjustmentRecord {
  id: string;
  closingReportId: string;
  adjustmentType: 'cash_correction' | 'provider_correction' | 'fee_adjustment' | 'write_off' | 'other';
  amountEtb: number;
  reason: string;
  authorizedBy: string | null;
  authorizedByName?: string | null;
  createdAtIso: string;
  isDemo?: boolean;
}

export interface DailyClosingReportRecord {
  id: string;
  businessDate: string;
  sessionId: string | null;
  cashierId: string | null;
  cashierName?: string | null;
  status: ClosingReportStatus;
  openingFloatEtb: number;
  verifiedCashSalesEtb: number;
  otherCashInEtb: number;
  cashRefundsEtb: number;
  cashExpensesEtb: number;
  cashDropsWithdrawalsEtb: number;
  expectedClosingCashEtb: number;
  actualCountedCashEtb: number | null;
  cashDifferenceEtb: number | null;
  completedOrderSalesEtb: number;
  totalVerifiedCollectionsEtb: number;
  providerBreakdown: ClosingProviderSummary[];
  cashierNotes: string | null;
  submittedAtIso: string | null;
  reviewedBy: string | null;
  reviewedByName?: string | null;
  reviewedAtIso: string | null;
  reviewNotes: string | null;
  snapshotLockedAtIso: string | null;
  adjustments?: FinancialAdjustmentRecord[];
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface LiveClosingPreview {
  businessDate: string;
  timezone: 'Africa/Addis_Ababa';
  currency: 'ETB';
  session: CashierSessionRecord | null;
  sessionsForDate: CashierSessionRecord[];
  existingReport: DailyClosingReportRecord | null;
  calculations: {
    businessDate: string;
    sessionId: string | null;
    openingFloatEtb: number;
    verifiedCashSalesEtb: number;
    otherCashInEtb: number;
    cashRefundsEtb: number;
    cashExpensesEtb: number;
    cashDropsWithdrawalsEtb: number;
    expectedClosingCashEtb: number;
    completedOrderSalesEtb: number;
    totalVerifiedCollectionsEtb: number;
    providerBreakdown: ClosingProviderSummary[];
    adjustments: FinancialAdjustmentRecord[];
  };
  pendingElectronicPayments: AdminPaymentRecord[];
  cashMovements: CashMovementRecord[];
  expenses: ExpenseRecord[];
  refunds: PaymentRefundRecord[];
  ordersCount: number;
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

export interface ProviderDistributionSlice {
  providerId: string | null;
  providerCode: string;
  providerName: string;
  category: PaymentCategory;
  verifiedEtb: number;
  pendingEtb: number;
  refundedEtb: number;
  netVerifiedEtb: number;
  count: number;
  percentage: number;
}

export interface RolePermissionEntry {
  label: string;
  summary: string;
  modules: AdminModuleKey[];
  capabilities: string[];
}

export interface AdminPermissionsSummary {
  userRoles: UserRoleCode[];
  allowedModules: AdminModuleKey[];
  matrix: Record<StaffRoleCode, RolePermissionEntry>;
}

export interface AdminDashboardOverview {
  todayBusinessDate: string;
  timezone: 'Africa/Addis_Ababa';
  dataScope: DataScopeFilter;
  demoStatus: DemoDataStatus;
  stats: {
    totalOrders: number;
    todaysOrders: number;
    todaysOrderSalesEtb: number;
    todaysVerifiedCollectionsEtb: number;
    todaysCashCollectionsEtb: number;
    todaysBankCollectionsEtb: number;
    todaysMobileMoneyCollectionsEtb: number;
    pendingOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    totalOrderValueEtb: number;
    verifiedRevenueEtb: number;
    pendingPaymentsCount: number;
    pendingPaymentsEtb: number;
    pendingElectronicCount: number;
    pendingElectronicEtb: number;
    outstandingBalancesEtb: number;
    todayClosingVarianceEtb: number | null;
    todayClosingStatus: ClosingReportStatus | null;
    pendingClosingReportsCount: number;
    lowStockIngredientsCount: number;
    totalCustomers: number;
    newCustomersToday?: number;
    newCustomers30d?: number;
    activeProductsCount: number;
    averageOrderValueEtb?: number;
    verifiedPaymentsCount?: number;
  };
  todayProviderCollections: ClosingProviderSummary[];
  charts: {
    hasOrderData: boolean;
    hasPaymentData: boolean;
    salesOverTime: Array<{
      date: string;
      ordersCount: number;
      orderTotalsEtb: number;
      verifiedRevenueEtb: number;
    }>;
    ordersByStatus: Array<{
      status: OrderStatus;
      label: string;
      count: number;
    }>;
    popularProducts: Array<{
      productKey: string;
      productName: string;
      quantitySold: number;
      revenueEtb: number;
    }>;
    paymentMethodDistribution: ProviderDistributionSlice[];
    todayPaymentMethodDistribution: ProviderDistributionSlice[];
  };
  recentOrders: Array<{
    id: string;
    orderReference: string;
    guestName: string;
    status: OrderStatus;
    paymentStatus: OrderPaymentStatus;
    fulfillmentMethod: FulfillmentMethod;
    totalEtb: number;
    isDemo?: boolean;
    createdAtIso: string;
  }>;
  recentTransactions?: AdminPaymentRecord[];
  pendingPayments: AdminPaymentRecord[];
  lowStockIngredients: IngredientRecord[];
  recentActivity: ActivityLogRecord[];
}

export interface CustomerAddress {
  id: string;
  label: string;
  addressLine: string;
  landmark: string | null;
  city: string;
  isDefault: boolean;
}

export interface CustomerContactPreferences {
  allowPhoneContact: boolean;
  allowEmailContact: boolean;
}

export interface CustomerSummary {
  id: string;
  profileId: string | null;
  fullName: string;
  phone: string;
  email: string | null;
  notes: string | null;
  status: 'active' | 'inactive';
  contactPreferences: CustomerContactPreferences;
  addresses: CustomerAddress[];
  createdAtIso: string;
  updatedAtIso: string;
  isRegistered: boolean;
  customerSegment: 'new' | 'returning' | 'no_orders';
  totalOrders: number;
  totalSpendingEtb: number;
  lastOrderDateIso: string | null;
  isDemo?: boolean;
}

export interface StaffMemberRecord {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  roles: UserRoleCode[];
  isActive: boolean;
  createdAtIso: string;
}

export type PromotionType =
  | 'percentage'
  | 'fixed_etb'
  | 'product_specific'
  | 'category_specific'
  | 'promo_code';

export type PromotionComputedStatus = 'active' | 'scheduled' | 'expired' | 'inactive';

export interface PromotionRecord {
  id: string;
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
  usesCount: number;
  applicableProductIds: string[];
  applicableCategoryIds: string[];
  startsAtIso: string | null;
  endsAtIso: string | null;
  isActive: boolean;
  computedStatus: PromotionComputedStatus;
  totalDiscountGrantedEtb: number;
  isDemo?: boolean;
  createdAtIso: string;
}

export interface PromotionValidationResult {
  valid: boolean;
  promotionId: string | null;
  code: string;
  name: string | null;
  promotionType: PromotionType | null;
  discountType: 'percentage' | 'fixed_etb' | null;
  discountValue: number | null;
  subtotalEtb: number;
  eligibleSubtotalEtb: number;
  discountEtb: number;
  deliveryFeeEtb: number;
  estimatedTotalEtb: number;
  message: string;
}

export interface IngredientCategoryRecord {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdAtIso: string;
}

export interface SupplierRecord {
  id: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface IngredientRecord {
  id: string;
  sku: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  description: string | null;
  unit: string;
  currentStock: number;
  reorderLevel: number;
  reorderQuantity: number | null;
  unitCostEtb: number | null;
  supplierId: string | null;
  supplierName: string | null;
  storageInfo: string | null;
  expirationDate: string | null;
  isActive: boolean;
  status: 'in_stock' | 'low_stock' | 'out_of_stock' | 'archived';
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export type InventoryTransactionType =
  | 'purchase'
  | 'received'
  | 'usage'
  | 'wastage'
  | 'damaged'
  | 'expired'
  | 'return'
  | 'adjustment'
  | 'correction';

export interface InventoryTransactionRecord {
  id: string;
  ingredientId: string;
  ingredientName?: string;
  ingredientUnit?: string;
  transactionType: InventoryTransactionType;
  quantityDelta: number;
  unit: string;
  previousStock: number | null;
  newStock: number | null;
  referenceOrderId: string | null;
  referenceNumber: string | null;
  idempotencyKey?: string | null;
  performedBy: string | null;
  performedByName?: string | null;
  notes: string | null;
  isDemo?: boolean;
  createdAtIso: string;
}

export interface ProductRecipeRecord {
  id: string;
  productId: string;
  productName?: string;
  variantId: string | null;
  variantLabel?: string | null;
  ingredientId: string;
  ingredientName?: string;
  ingredientUnit?: string;
  quantityRequired: number;
  isDemo?: boolean;
}

export type RecipeStatus = 'draft' | 'pending_review' | 'approved' | 'archived';

export interface RecipeVersionIngredientRecord {
  id: string;
  recipeVersionId: string;
  ingredientId: string;
  ingredientName: string;
  ingredientUnit: string;
  ingredientUnitCostEtb: number | null;
  quantity: number;
  unit: string;
  convertedQuantityInIngredientUnit: number | null;
  lineCostEtb: number | null;
  isCostAvailable: boolean;
  notes: string | null;
}

export interface RecipeCostSummary {
  totalKnownCostEtb: number;
  costPerUnitEtb: number | null;
  isCostComplete: boolean;
  missingCostIngredientNames: string[];
  hasUnitMismatch: boolean;
  sellingPriceEtb: number;
  estimatedGrossMarginEtb: number | null;
  estimatedMarginPercent: number | null;
}

export interface RecipeVersionRecord {
  id: string;
  recipeId: string;
  versionNumber: number;
  preparationInstructions: string;
  yieldQuantity: number;
  yieldUnit: string;
  portionSize: string | null;
  estimatedPrepMinutes: number | null;
  notes: string | null;
  status: RecipeStatus;
  isActive: boolean;
  createdBy: string | null;
  createdByName?: string | null;
  createdAtIso: string;
  ingredients: RecipeVersionIngredientRecord[];
  costSummary: RecipeCostSummary;
}

export interface DetailedRecipeRecord {
  id: string;
  name: string;
  productId: string;
  productName: string;
  variantId: string | null;
  variantLabel: string | null;
  status: RecipeStatus;
  activeVersionId: string | null;
  isArchived: boolean;
  isDemo?: boolean;
  createdBy: string | null;
  createdAtIso: string;
  updatedAtIso: string;
  versions: RecipeVersionRecord[];
}

export interface NotificationRecord {
  id: string;
  recipientUserId: string;
  channel: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAtIso: string;
}

export interface ActivityLogRecord {
  id: string;
  actorUserId: string | null;
  actorName?: string | null;
  action: string;
  module: string | null;
  entityType: string;
  entityId: string;
  previousValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  createdAtIso: string;
}

export interface SystemSettingRecord {
  settingKey: string;
  settingValue: Record<string, unknown>;
  isPublic: boolean;
  description: string | null;
  updatedBy: string | null;
  updatedAtIso: string;
}

export interface AdminReportsData {
  timezone: 'Africa/Addis_Ababa';
  currency: 'ETB';
  dataScope: DataScopeFilter;
  restrictedToInventoryScope: boolean;
  filters: {
    dateFrom: string | null;
    dateTo: string | null;
    groupBy: 'daily' | 'weekly' | 'monthly';
    reportDate: string;
  };
  salesReport: {
    summary: {
      totalOrders: number;
      nonCancelledOrders: number;
      grossOrderValueEtb?: number;
      totalOrderValueEtb: number;
      totalDiscountEtb: number;
      recordedPaymentsEtb: number;
      verifiedRevenueEtb: number;
      refundedAmountEtb: number;
      refundedCount: number;
    };
    previousPeriod?: {
      dateFrom: string;
      dateTo: string;
      netSalesEtb: number;
      ordersCount: number;
      growthPercent: number | null;
    } | null;
    hourlySeries?: Array<{
      hour: number;
      label: string;
      ordersCount: number;
      salesEtb: number;
    }> | null;
    series: Array<{
      period: string;
      ordersCount: number;
      orderTotalsEtb: number;
      recordedPaymentsEtb: number;
      verifiedRevenueEtb: number;
    }>;
  } | null;
  ordersReport: {
    totalOrders: number;
    completedOrders?: number;
    pendingOrders?: number;
    cancelledOrders?: number;
    refundedOrders?: number;
    averageOrderValueEtb: number;
    byStatus: Array<{
      status: OrderStatus;
      label: string;
      count: number;
      orderValueEtb: number;
    }>;
    byFulfillment: Array<{
      fulfillmentMethod: FulfillmentMethod;
      count: number;
      orderValueEtb: number;
    }>;
    orders?: Array<{
      id: string;
      orderReference: string;
      guestName: string;
      guestPhone: string;
      status: OrderStatus;
      paymentStatus: OrderPaymentStatus;
      fulfillmentMethod: FulfillmentMethod;
      totalEtb: number;
      itemsCount: number;
      paymentMethodsSummary: string[];
      createdAtIso: string;
      isDemo?: boolean;
    }>;
  } | null;
  productsReport: {
    products: Array<{
      productId: string | null;
      productName: string;
      categoryName: string;
      unitsSold: number;
      orderRevenueEtb: number;
    }>;
    lowestSellingProducts?: Array<{
      productId: string;
      productName: string;
      categoryName: string;
      priceEtb: number;
      isAvailable: boolean;
      unitsSold: number;
      orderRevenueEtb: number;
    }>;
    availabilitySummary?: {
      totalActiveCatalog: number;
      availableCount: number;
      unavailableCount: number;
      archivedCount: number;
    };
    categories: Array<{
      categoryName: string;
      unitsSold: number;
      orderRevenueEtb: number;
    }>;
  } | null;
  paymentsReport: {
    totalRecordedCount: number;
    recordedAmountEtb: number;
    verifiedAmountEtb: number;
    pendingAmountEtb?: number;
    rejectedCount?: number;
    rejectedAmountEtb?: number;
    refundedAmountEtb: number;
    refundedCount: number;
    pendingVerificationCount: number;
    outstandingBalancesEtb?: number;
    cashSummary?: {
      recordedCount: number;
      verifiedEtb: number;
      pendingEtb: number;
      refundedEtb: number;
      netVerifiedEtb: number;
    };
    electronicSummary?: {
      recordedCount: number;
      verifiedEtb: number;
      pendingEtb: number;
      refundedEtb: number;
      netVerifiedEtb: number;
    };
    splitPaymentAnalysis?: {
      totalOrdersAnalyzed: number;
      unpaidOrdersCount: number;
      singlePaymentOrdersCount: number;
      splitPaymentOrdersCount: number;
      splitPaymentTotalEtb: number;
      splitOrders: Array<{
        orderId: string;
        orderReference: string;
        guestName: string;
        totalEtb: number;
        paidEtb: number;
        paymentMethods: string[];
        createdAtIso: string;
      }>;
    };
    byMethod: Array<{
      paymentMethod: string;
      recordedCount: number;
      recordedAmountEtb: number;
      verifiedCount: number;
      verifiedAmountEtb: number;
      pendingCount: number;
      rejectedCount: number;
      refundedCount: number;
    }>;
    byProvider?: ClosingProviderSummary[];
  } | null;
  customersReport: {
    totalCustomers: number;
    registeredCount: number;
    guestCount: number;
    newSegmentCount: number;
    returningSegmentCount: number;
    newCustomersInRangeCount?: number;
    activeCustomersInRangeCount?: number;
    averageOrdersPerCustomer?: number;
    averageSpendPerCustomerEtb?: number;
    frequencyDistribution?: Array<{
      bucket: string;
      count: number;
    }>;
    topCustomers: CustomerSummary[];
    recentActiveCustomers?: Array<
      CustomerSummary & {
        ordersInRangeCount: number;
        spendInRangeEtb: number;
      }
    >;
  } | null;
  promotionsReport: {
    totalPromotions: number;
    activeCount: number;
    totalDiscountGrantedInRangeEtb: number;
    items: Array<{
      promotionId: string;
      code: string;
      name: string;
      promotionType: PromotionType;
      computedStatus: PromotionComputedStatus;
      usesInRange: number;
      totalUses: number;
      discountGrantedInRangeEtb: number;
      totalDiscountGrantedEtb: number;
      orderRevenueGeneratedEtb: number;
    }>;
  } | null;
  dailyReport: {
    businessDate: string;
    totalOrders: number;
    completedOrders: number;
    pendingOrders: number;
    cancelledOrders: number;
    refundedOrders: number;
    grossSalesEtb: number;
    discountsGrantedEtb: number;
    netSalesEtb: number;
    averageOrderValueEtb: number;
    unitsSold: number;
    recordedPaymentsEtb: number;
    verifiedPaymentsEtb: number;
    pendingVerificationEtb: number;
    outstandingUnpaidEtb: number;
    refundsEtb: number;
    expensesEtb: number;
    hourlySales: Array<{
      hour: number;
      label: string;
      ordersCount: number;
      salesEtb: number;
    }>;
    bestSellingProducts: Array<{
      productName: string;
      categoryName: string;
      unitsSold: number;
      revenueEtb: number;
    }>;
    salesByCategory: Array<{
      categoryName: string;
      unitsSold: number;
      revenueEtb: number;
    }>;
    providerBreakdown: ClosingProviderSummary[];
  } | null;
  weeklySummary: {
    startDate: string;
    endDate: string;
    totalOrders: number;
    netSalesEtb: number;
    verifiedCollectionsEtb: number;
    refundsEtb: number;
    expensesEtb: number;
    providerBreakdown: ClosingProviderSummary[];
  } | null;
  monthlySummary: {
    month: string;
    previousMonth: string;
    totalOrders: number;
    netSalesEtb: number;
    previousMonthNetSalesEtb: number;
    monthOverMonthGrowthPercent: number | null;
    verifiedCollectionsEtb: number;
    refundsEtb: number;
    expensesEtb: number;
    totalCashVarianceEtb: number;
    closingLog: Array<{
      id: string;
      businessDate: string;
      status: ClosingReportStatus;
      expectedClosingCashEtb: number;
      actualCountedCashEtb: number | null;
      cashDifferenceEtb: number | null;
      totalVerifiedCollectionsEtb: number;
    }>;
    providerBreakdown: ClosingProviderSummary[];
  } | null;
  financialReport: {
    grossOrderRevenueEtb: number;
    discountsEtb: number;
    netOrderRevenueEtb: number;
    totalVerifiedCollectionsEtb?: number;
    refundsEtb: number;
    estimatedCogsEtb: number;
    cogsCoveragePercent: number;
    grossProfitEtb: number;
    totalOperatingExpensesEtb: number;
    cashExpensesEtb: number;
    electronicExpensesEtb: number;
    netOperatingProfitEtb: number;
    outstandingCustomerBalancesEtb: number;
    reconciliationByChannel: {
      physicalCash: {
        netVerifiedEtb: number;
        pendingEtb: number;
        expensesPaidEtb: number;
        netCashFlowEtb: number;
      };
      bankTransfers: {
        netVerifiedEtb: number;
        pendingEtb: number;
        providers: ClosingProviderSummary[];
      };
      mobileMoney: {
        netVerifiedEtb: number;
        pendingEtb: number;
        providers: ClosingProviderSummary[];
      };
      pendingElectronicTotalEtb: number;
      electronicExpensesEtb: number;
    };
    expensesByCategory: Array<{
      category: string;
      amountEtb: number;
      count: number;
    }>;
    expensesLedger?: ExpenseRecord[];
    providerBreakdown: ClosingProviderSummary[];
    cashReconciliationSummary?: {
      reportsCount: number;
      approvedCount: number;
      pendingReviewCount: number;
      totalExpectedCashEtb: number;
      totalCountedCashEtb: number;
      totalCashVarianceEtb: number;
      closingLog: Array<{
        id: string;
        businessDate: string;
        status: ClosingReportStatus;
        expectedClosingCashEtb: number;
        actualCountedCashEtb: number | null;
        cashDifferenceEtb: number | null;
        totalVerifiedCollectionsEtb: number;
      }>;
    };
    trendsSeries?: Array<{
      period: string;
      netSalesEtb: number;
      verifiedCollectionsEtb: number;
      refundsEtb: number;
      expensesEtb: number;
      netCashPositionEtb: number;
    }>;
  } | null;
  overviewReport?: {
    recentActivity: ActivityLogRecord[];
  } | null;
  inventoryReport: {
    totalIngredients: number;
    archivedIngredients: number;
    lowStockCount: number;
    outOfStockCount: number;
    transactionsInRangeCount: number;
    totalEstimatedStockValueEtb?: number;
    damagedExpiredSummary: {
      totalLossEvents: number;
      wastageEvents: number;
      damagedEvents: number;
      expiredEvents: number;
      movements: InventoryTransactionRecord[];
    };
    movementsSummary?: {
      purchasesCount: number;
      purchasesQtySum: number;
      usageCount: number;
      usageQtySum: number;
      adjustmentsCount: number;
      adjustmentsQtyDeltaSum: number;
      lossCount: number;
    };
    ingredientUsage?: Array<{
      ingredientId: string;
      ingredientName: string;
      unit: string;
      purchaseQty: number;
      usageQty: number;
      adjustmentDelta: number;
      lossQty: number;
    }>;
    stockMovements?: InventoryTransactionRecord[];
    ingredients: Array<IngredientRecord & { estimatedValueEtb: number | null }>;
  };
  recipesReport: {
    totalRecipes: number;
    approvedCount: number;
    incompleteCostCount: number;
    items: Array<{
      recipeId: string;
      name: string;
      productName: string;
      variantLabel: string | null;
      status: RecipeStatus;
      versionNumber: number;
      yieldQuantity: number;
      yieldUnit: string;
      ingredientCount: number;
      totalKnownCostEtb: number;
      costPerUnitEtb: number | null;
      isCostComplete: boolean;
      missingCostIngredientNames: string[];
      sellingPriceEtb: number;
      estimatedGrossMarginEtb: number | null;
      estimatedMarginPercent: number | null;
    }>;
  };
}
