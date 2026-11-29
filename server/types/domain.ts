import type { Response } from 'express';

export type RoleCode =
  | 'owner_super_admin'
  | 'manager'
  | 'cashier'
  | 'kitchen_staff'
  | 'inventory_staff'
  | 'customer';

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

export const STAFF_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
  'cashier',
  'kitchen_staff',
  'inventory_staff',
];

export const ORDER_MANAGE_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
  'cashier',
  'kitchen_staff',
];

export const PAYMENT_RECORD_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
  'cashier',
];

export const PAYMENT_VERIFY_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
  'cashier',
];

export const ELECTRONIC_PAYMENT_VERIFY_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
];

export const PAYMENT_REFUND_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
];

export const PROVIDER_MANAGE_ROLES: RoleCode[] = ['owner_super_admin'];

export const CLOSING_ACCESS_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
  'cashier',
];

export const CLOSING_REVIEW_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
];

export const CLOSING_APPROVE_ROLES: RoleCode[] = ['owner_super_admin'];

export const DEMO_MANAGE_ROLES: RoleCode[] = ['owner_super_admin'];

export const PRODUCT_MANAGE_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
];

export const CUSTOMER_MANAGE_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
  'cashier',
];

export const INVENTORY_MANAGE_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
  'inventory_staff',
];

export const RECIPE_VIEW_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
  'inventory_staff',
  'kitchen_staff',
];

export const PROMOTION_MANAGE_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
];

export const REPORT_VIEW_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
  'inventory_staff',
];

export const AUDIT_VIEW_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
];

export const STAFF_VIEW_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
];

export const STAFF_MANAGE_ROLES: RoleCode[] = ['owner_super_admin'];

export const CMS_MANAGE_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
];

export const SETTINGS_MANAGE_ROLES: RoleCode[] = [
  'owner_super_admin',
  'manager',
];

export const ROLE_PERMISSION_MATRIX: Record<
  Exclude<RoleCode, 'customer'>,
  {
    label: string;
    summary: string;
    modules: AdminModuleKey[];
    capabilities: string[];
  }
> = {
  owner_super_admin: {
    label: 'Owner / Super Admin',
    summary: 'Full authority across operations, staff roles, settings, reports, and storefront.',
    modules: [
      'dashboard',
      'orders',
      'products',
      'categories',
      'inventory',
      'recipes',
      'customers',
      'payments',
      'closing',
      'promotions',
      'reports',
      'staff',
      'notifications',
      'content',
      'activityLogs',
      'settings',
    ],
    capabilities: [
      'Manage staff accounts and role assignments',
      'Configure payment providers and authorize financial adjustments',
      'Approve or reject daily cashier closing reports',
      'Generate or safely reset demo datasets',
      'Full access to financial reports, orders, payments, inventory, and CMS',
    ],
  },
  manager: {
    label: 'Manager',
    summary: 'Daily café operations, catalogue, orders, payments, closing review, and reporting.',
    modules: [
      'dashboard',
      'orders',
      'products',
      'categories',
      'inventory',
      'recipes',
      'customers',
      'payments',
      'closing',
      'promotions',
      'reports',
      'staff',
      'notifications',
      'content',
      'activityLogs',
      'settings',
    ],
    capabilities: [
      'Manage products, categories, promotions, and storefront content',
      'Verify electronic bank/mobile payments and process authorized refunds',
      'Review daily closing reports and request cashier corrections',
      'View staff roster, financial reports, and immutable activity logs',
    ],
  },
  cashier: {
    label: 'Cashier',
    summary: 'Front-counter register, manual payment recording, expenses, and daily closing submission.',
    modules: ['dashboard', 'orders', 'payments', 'closing', 'customers', 'notifications'],
    capabilities: [
      'Open cashier register and record Cash, CBE, Awash Bank, Telebirr, and configured payments',
      'Record permitted cash movements and expenses',
      'View payment verification status and submit daily closing reports',
      'View and update permitted customer contact details',
    ],
  },
  kitchen_staff: {
    label: 'Kitchen / Preparation Staff',
    summary: 'Pastry preparation workflow, readiness updates, and recipe reference.',
    modules: ['dashboard', 'orders', 'recipes', 'notifications'],
    capabilities: [
      'View active preparation queue and order item details',
      'Transition confirmed orders to preparing and ready',
      'Inspect product ingredient recipes',
    ],
  },
  inventory_staff: {
    label: 'Inventory Staff',
    summary: 'Ingredient stock levels, stock movements, recipes, and inventory reporting.',
    modules: ['dashboard', 'inventory', 'recipes', 'reports', 'notifications'],
    capabilities: [
      'Manage ingredients and minimum reorder thresholds',
      'Record purchases, usage, wastage, and stock adjustments',
      'Manage product recipes and view inventory reports',
    ],
  },
};

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'cancelled';

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'preparing', 'cancelled'],
  confirmed: ['preparing', 'ready', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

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

export type PaymentVerificationStatus = 'pending' | 'verified' | 'rejected';

export type PaymentCategory = 'cash' | 'bank_transfer' | 'mobile_money';

export type FulfillmentMethod = 'pickup' | 'delivery';

export interface AuthUserContext {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  roles: RoleCode[];
  isActive: boolean;
}

export interface StaffMemberRecord extends AuthUserContext {
  createdAtIso: string;
}

export interface CategoryRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  imageUrl: string | null;
  displayOrder: number;
  isActive: boolean;
  productCount?: number;
}

export interface ProductVariantRecord {
  id: string;
  productId: string;
  label: string;
  servingNote: string | null;
  priceEtb: number;
  isAvailable: boolean;
  displayOrder: number;
}

export interface ProductImageRecord {
  id: string;
  productId: string;
  storagePath: string;
  publicUrl: string;
  altText: string;
  isPrimary: boolean;
  displayOrder: number;
}

export interface ProductRecord {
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
  imageUrl: string | null;
  galleryImages?: string[];
  isAvailable: boolean;
  isFeatured: boolean;
  isArchived?: boolean;
  ingredients?: string | null;
  nutritionalInfo?: Record<string, string> | null;
  allergens: string[];
  servingSuggestion: string | null;
  variants: ProductVariantRecord[];
  images?: ProductImageRecord[];
  createdAtIso?: string;
  updatedAtIso?: string;
}

export interface CustomerAddressRecord {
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

export interface CustomerRecord {
  id: string;
  profileId: string | null;
  fullName: string;
  phone: string;
  email: string | null;
  notes: string | null;
  status: 'active' | 'inactive';
  contactPreferences: CustomerContactPreferences;
  addresses: CustomerAddressRecord[];
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface CustomerSummaryRecord extends CustomerRecord {
  isRegistered: boolean;
  customerSegment: 'new' | 'returning' | 'no_orders';
  totalOrders: number;
  totalSpendingEtb: number;
  lastOrderDateIso: string | null;
}

export interface OrderItemSnapshotRecord {
  id: string;
  productId: string | null;
  variantId: string | null;
  productName: string;
  variantLabel: string | null;
  unitPriceEtb: number;
  quantity: number;
  lineTotalEtb: number;
}

export interface OrderStatusHistoryRecord {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  label: string;
  changedBy: string | null;
  changedByName?: string | null;
  timestampIso: string;
  note: string | null;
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

export interface OrderRecordInternal {
  id: string;
  orderReference: string;
  trackingToken: string;
  idempotencyKey: string | null;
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
  promotionId?: string | null;
  promotionSnapshot?: OrderPromotionSnapshot | null;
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
  items: OrderItemSnapshotRecord[];
  statusHistory: OrderStatusHistoryRecord[];
  payments?: PaymentRecord[];
  paymentMethodsSummary?: string[];
}

export interface PublicOrderTrackingView {
  orderReference: string;
  trackingToken: string;
  createdAtIso: string;
  status: OrderStatus;
  paymentStatus: OrderPaymentStatus;
  fulfillmentMethod: FulfillmentMethod;
  fulfillmentLabel: string;
  preferredTime: string | null;
  promotionSnapshot?: OrderPromotionSnapshot | null;
  subtotalEtb: number;
  deliveryFeeEtb: number;
  discountEtb: number;
  totalEtb: number;
  currency: 'ETB';
  items: OrderItemSnapshotRecord[];
  statusHistory: OrderStatusHistoryRecord[];
}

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

export interface PaymentRecord {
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

export interface ActivityLogFilter {
  module?: string;
  entityType?: string;
  action?: string;
  actorUserId?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
}

export interface SystemSettingRecord {
  settingKey: string;
  settingValue: Record<string, unknown>;
  isPublic: boolean;
  description: string | null;
  updatedBy: string | null;
  updatedAtIso: string;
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

export interface NewsletterSubscriberRecord {
  id: string;
  email: string;
  status: 'subscribed' | 'unsubscribed';
  consentGiven: boolean;
  consentText: string;
  source: string;
  userId: string | null;
  subscribedAtIso: string;
  createdAtIso: string;
  updatedAtIso: string;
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

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode = 200,
  meta?: Record<string, unknown>
): void {
  res.status(statusCode).json({
    success: true,
    data,
    ...(meta ? { meta } : {}),
  });
}

export function formatStatusLabel(status: OrderStatus): string {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'confirmed':
      return 'Confirmed';
    case 'preparing':
      return 'Preparing';
    case 'ready':
      return 'Ready';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
  }
}

export function formatFulfillmentLabel(method: FulfillmentMethod): string {
  return method === 'pickup'
    ? 'Boutique Pickup · Summit Fiyel Bet'
    : 'Local Delivery Request · Addis Ababa';
}
