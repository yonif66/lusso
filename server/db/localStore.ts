import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.ts';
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
  type ClosingReportStatus,
  type ContactInquiryRecord,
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
  type IngredientCategoryRecord,
  type IngredientRecord,
  type InventoryTransactionRecord,
  type InventoryTransactionType,
  type NewsletterSubscriberRecord,
  type NotificationRecord,
  type OrderItemSnapshotRecord,
  type OrderPromotionSnapshot,
  type OrderRecordInternal,
  type OrderStatus,
  type PaymentCategory,
  type PaymentProviderRecord,
  type PaymentRecord,
  type PaymentRefundRecord,
  type ProductImageRecord,
  type ProductRecipeRecord,
  type ProductRecord,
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
  defaultSeededPaymentProviders,
  inferPaymentCategory,
  resolveProviderMatch,
  round2,
} from '../services/closingMath.ts';
import { buildEthiopianDemoDataset } from '../services/demoDataBuilder.ts';
import { sanitizeAuditPayload } from '../utils/sanitize.ts';
import { computeConvertedCost, convertUnitQuantity, normalizeUnit } from '../utils/unitConversion.ts';
import {
  CATEGORY_SLUG_ALIASES,
  PRODUCT_SLUG_ALIASES,
  SEED_CATEGORIES,
  SEED_PRODUCTS,
} from './seedCatalogData.ts';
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

interface StoredLocalUser {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string | null;
  roles: RoleCode[];
  isActive: boolean;
  createdAtIso: string;
}

interface SignedTokenPayload {
  sub: string;
  email: string;
  exp: number;
  jti: string;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function signToken(payload: SignedTokenPayload): string {
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', env.authJwtSecret)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');
  return `${headerB64}.${payloadB64}.${signature}`;
}

function verifySignedToken(token: string): SignedTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', env.authJwtSecret)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SignedTokenPayload;
    if (!decoded.sub || !decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function slugifyText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${Date.now()}`;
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

function parseDateFilterBound(raw: string, bound: 'start' | 'end'): number {
  const trimmed = raw.trim();
  if (trimmed.length <= 10 && /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return Date.parse(
      bound === 'start' ? `${trimmed}T00:00:00.000+03:00` : `${trimmed}T23:59:59.999+03:00`
    );
  }
  return new Date(trimmed).getTime();
}

function computePaymentMethodsSummary(payments: PaymentRecord[]): string[] {
  if (!payments || payments.length === 0) return [];
  const active = payments.filter(
    (p) =>
      p.paymentStatus !== 'rejected' &&
      p.paymentStatus !== 'failed' &&
      p.verification?.verificationStatus !== 'rejected'
  );
  const source = active.length > 0 ? active : payments;
  return Array.from(new Set(source.map((p) => p.paymentMethod).filter(Boolean)));
}

interface StoredRecipeVersion {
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
  createdAtIso: string;
  ingredients: Array<{
    id: string;
    ingredientId: string;
    quantity: number;
    unit: string;
    notes: string | null;
  }>;
}

interface StoredDetailedRecipe {
  id: string;
  name: string;
  productId: string;
  variantId: string | null;
  status: RecipeStatus;
  activeVersionId: string | null;
  isArchived: boolean;
  isDemo?: boolean;
  createdBy: string | null;
  createdAtIso: string;
  updatedAtIso: string;
  versions: StoredRecipeVersion[];
}

export interface LocalDevelopmentStoreOptions {
  autoSeedDemo?: boolean;
  persistenceFilePath?: string;
}

interface PersistedLocalStoreSnapshot {
  version: number;
  categories: CategoryRecord[];
  products: ProductRecord[];
  productImages: Array<[string, ProductImageRecord[]]>;
  users: StoredLocalUser[];
  revokedTokenIds: string[];
  customers: CustomerRecord[];
  orders: OrderRecordInternal[];
  payments: PaymentRecord[];
  refunds: PaymentRefundRecord[];
  expenses: ExpenseRecord[];
  cashierSessions: CashierSessionRecord[];
  cashMovements: CashMovementRecord[];
  closingReports: DailyClosingReportRecord[];
  financialAdjustments: FinancialAdjustmentRecord[];
  promotions: PromotionRecord[];
  promotionUsages: Array<{
    promotionId: string;
    orderId: string;
    customerId: string | null;
    discountAppliedEtb: number;
  }>;
  ingredientCategories: IngredientCategoryRecord[];
  suppliers: SupplierRecord[];
  ingredients: IngredientRecord[];
  inventoryTransactions: InventoryTransactionRecord[];
  recipes: ProductRecipeRecord[];
  detailedRecipes: StoredDetailedRecipe[];
  notifications: NotificationRecord[];
  activityLogs: ActivityLogRecord[];
  newsletterSubscribers: NewsletterSubscriberRecord[];
  contactInquiries?: ContactInquiryRecord[];
  settings: SystemSettingRecord[];
  orderSequence: number;
  lastDemoGeneratedAtIso: string | null;
  demoAutoSeedDisabled: boolean;
  demoDatasetVersion?: number;
}

const CURRENT_DEMO_DATASET_VERSION = 3;
const DEFAULT_AUTO_SEED_ORDERS = 2160;

export class LocalDevelopmentStore implements DatabaseStore {
  public readonly mode = 'local_development_store' as const;

  private readonly persistenceFilePath: string | null;
  private demoAutoSeedDisabled = false;
  private demoDatasetVersion = 1;

  private categories: CategoryRecord[] = structuredClone(SEED_CATEGORIES);
  private products: ProductRecord[] = structuredClone(SEED_PRODUCTS).map((p) => ({
    ...p,
    isArchived: false,
    createdAtIso: new Date('2026-01-10T08:00:00Z').toISOString(),
    updatedAtIso: new Date('2026-01-10T08:00:00Z').toISOString(),
  }));
  private productImages = new Map<string, ProductImageRecord[]>();
  private usersById = new Map<string, StoredLocalUser>();
  private usersByEmail = new Map<string, StoredLocalUser>();
  private revokedTokenIds = new Set<string>();
  private customersById = new Map<string, CustomerRecord>();
  private ordersById = new Map<string, OrderRecordInternal>();
  private ordersByToken = new Map<string, OrderRecordInternal>();
  private ordersByIdempotency = new Map<string, OrderRecordInternal>();
  private paymentProvidersById = new Map<string, PaymentProviderRecord>();
  private paymentsById = new Map<string, PaymentRecord>();
  private paymentsByOrderId = new Map<string, PaymentRecord[]>();
  private refundsById = new Map<string, PaymentRefundRecord>();
  private expensesById = new Map<string, ExpenseRecord>();
  private cashierSessionsById = new Map<string, CashierSessionRecord>();
  private cashMovementsById = new Map<string, CashMovementRecord>();
  private closingReportsById = new Map<string, DailyClosingReportRecord>();
  private financialAdjustmentsById = new Map<string, FinancialAdjustmentRecord>();
  private lastDemoGeneratedAtIso: string | null = null;
  private promotionsById = new Map<string, PromotionRecord>();
  private promotionUsages: Array<{
    promotionId: string;
    orderId: string;
    customerId: string | null;
    discountAppliedEtb: number;
  }> = [];
  private ingredientCategoriesById = new Map<string, IngredientCategoryRecord>();
  private suppliersById = new Map<string, SupplierRecord>();
  private ingredientsById = new Map<string, IngredientRecord>();
  private inventoryTransactions: InventoryTransactionRecord[] = [];
  private recipesById = new Map<string, ProductRecipeRecord>();
  private detailedRecipesById = new Map<string, StoredDetailedRecipe>();
  private notifications: NotificationRecord[] = [];
  private activityLogs: ActivityLogRecord[] = [];
  private newsletterSubscribersByEmail = new Map<string, NewsletterSubscriberRecord>();
  private contactInquiries: ContactInquiryRecord[] = [];
  private settingsByKey = new Map<string, SystemSettingRecord>();
  private orderSequence = 1050;

  constructor(options: LocalDevelopmentStoreOptions = {}) {
    this.persistenceFilePath = options.persistenceFilePath ?? null;
    this.seedDemoStaff();
    this.seedPaymentProviders();
    this.seedIngredientCategories();
    this.seedInitialIngredients();
    this.seedDefaultSettings();

    const loaded = this.persistenceFilePath ? this.loadSnapshotFromDisk() : false;

    if (options.autoSeedDemo && !this.demoAutoSeedDisabled && !this.hasAnyDemoRecords()) {
      this.applyGeneratedDemoDataset(
        { days: 90, targetOrders: DEFAULT_AUTO_SEED_ORDERS, targetCustomers: 210 },
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
      );
      this.persistSnapshot();
    } else if (
      loaded &&
      options.autoSeedDemo &&
      !this.demoAutoSeedDisabled &&
      this.hasAnyDemoRecords() &&
      this.demoDatasetVersion < CURRENT_DEMO_DATASET_VERSION
    ) {
      // Upgrade stale v1 demo dataset (~2.7k/day & unpriced items) without touching any real records
      this.clearDemoRecordsOnly();
      this.applyGeneratedDemoDataset(
        { days: 90, targetOrders: DEFAULT_AUTO_SEED_ORDERS, targetCustomers: 210 },
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
      );
      this.persistSnapshot();
    } else if (!loaded && this.persistenceFilePath) {
      this.persistSnapshot();
    }
  }

  private hasAnyDemoRecords(): boolean {
    return (
      Array.from(this.ordersById.values()).some((o) => o.isDemo) ||
      Array.from(this.customersById.values()).some((c) => c.isDemo) ||
      Array.from(this.expensesById.values()).some((e) => e.isDemo) ||
      Array.from(this.suppliersById.values()).some((s) => s.isDemo) ||
      Array.from(this.ingredientsById.values()).some((i) => i.isDemo) ||
      Array.from(this.detailedRecipesById.values()).some((r) => r.isDemo)
    );
  }

  private loadSnapshotFromDisk(): boolean {
    if (!this.persistenceFilePath || !fs.existsSync(this.persistenceFilePath)) {
      return false;
    }
    try {
      const raw = fs.readFileSync(this.persistenceFilePath, 'utf8');
      if (!raw.trim()) return false;
      const snap = JSON.parse(raw) as PersistedLocalStoreSnapshot;

      if (Array.isArray(snap.categories) && snap.categories.length > 0) {
        this.categories = snap.categories;
      }
      if (Array.isArray(snap.products) && snap.products.length > 0) {
        this.products = snap.products;
      }
      if (Array.isArray(snap.productImages)) {
        this.productImages = new Map(snap.productImages);
      }
      if (Array.isArray(snap.users)) {
        for (const u of snap.users) {
          this.usersById.set(u.id, u);
          this.usersByEmail.set(u.email.toLowerCase(), u);
        }
      }
      if (Array.isArray(snap.revokedTokenIds)) {
        this.revokedTokenIds = new Set(snap.revokedTokenIds);
      }
      if (Array.isArray(snap.customers)) {
        this.customersById = new Map(snap.customers.map((c) => [c.id, c]));
      }
      if (Array.isArray(snap.orders)) {
        this.ordersById.clear();
        this.ordersByToken.clear();
        this.ordersByIdempotency.clear();
        this.paymentsByOrderId.clear();
        for (const o of snap.orders) {
          this.ordersById.set(o.id, o);
          this.ordersByToken.set(o.trackingToken, o);
          if (o.idempotencyKey) this.ordersByIdempotency.set(o.idempotencyKey, o);
        }
      }
      if (Array.isArray(snap.payments)) {
        this.paymentsById = new Map(snap.payments.map((p) => [p.id, p]));
        this.paymentsByOrderId.clear();
        for (const p of snap.payments) {
          const arr = this.paymentsByOrderId.get(p.orderId) || [];
          arr.push(p);
          this.paymentsByOrderId.set(p.orderId, arr);
        }
      }
      if (Array.isArray(snap.refunds)) {
        this.refundsById = new Map(snap.refunds.map((r) => [r.id, r]));
      }
      if (Array.isArray(snap.expenses)) {
        this.expensesById = new Map(snap.expenses.map((e) => [e.id, e]));
      }
      if (Array.isArray(snap.cashierSessions)) {
        this.cashierSessionsById = new Map(snap.cashierSessions.map((s) => [s.id, s]));
      }
      if (Array.isArray(snap.cashMovements)) {
        this.cashMovementsById = new Map(snap.cashMovements.map((m) => [m.id, m]));
      }
      if (Array.isArray(snap.closingReports)) {
        this.closingReportsById = new Map(snap.closingReports.map((c) => [c.id, c]));
      }
      if (Array.isArray(snap.financialAdjustments)) {
        this.financialAdjustmentsById = new Map(snap.financialAdjustments.map((a) => [a.id, a]));
      }
      if (Array.isArray(snap.promotions)) {
        this.promotionsById = new Map(snap.promotions.map((p) => [p.id, p]));
      }
      if (Array.isArray(snap.promotionUsages)) {
        this.promotionUsages = snap.promotionUsages;
      }
      if (Array.isArray(snap.ingredientCategories) && snap.ingredientCategories.length > 0) {
        for (const c of snap.ingredientCategories) {
          this.ingredientCategoriesById.set(c.id, c);
        }
      }
      if (Array.isArray(snap.suppliers)) {
        this.suppliersById = new Map(snap.suppliers.map((s) => [s.id, s]));
      }
      if (Array.isArray(snap.ingredients) && snap.ingredients.length > 0) {
        this.ingredientsById = new Map(snap.ingredients.map((i) => [i.id, i]));
      }
      if (Array.isArray(snap.inventoryTransactions)) {
        this.inventoryTransactions = snap.inventoryTransactions;
      }
      if (Array.isArray(snap.recipes)) {
        this.recipesById = new Map(snap.recipes.map((r) => [r.id, r]));
      }
      if (Array.isArray(snap.detailedRecipes)) {
        this.detailedRecipesById = new Map(snap.detailedRecipes.map((r) => [r.id, r]));
      }
      if (Array.isArray(snap.notifications)) {
        this.notifications = snap.notifications;
      }
      if (Array.isArray(snap.activityLogs)) {
        this.activityLogs = snap.activityLogs;
      }
      if (Array.isArray(snap.newsletterSubscribers)) {
        this.newsletterSubscribersByEmail = new Map(
          snap.newsletterSubscribers.map((n) => [n.email.toLowerCase(), n])
        );
      }
      if (Array.isArray(snap.contactInquiries)) {
        this.contactInquiries = snap.contactInquiries;
      }
      if (Array.isArray(snap.settings)) {
        for (const s of snap.settings) {
          this.settingsByKey.set(s.settingKey, s);
        }
      }
      if (typeof snap.orderSequence === 'number') {
        this.orderSequence = snap.orderSequence;
      }
      this.lastDemoGeneratedAtIso = snap.lastDemoGeneratedAtIso ?? null;
      this.demoAutoSeedDisabled = Boolean(snap.demoAutoSeedDisabled);
      this.demoDatasetVersion =
        typeof snap.demoDatasetVersion === 'number' ? snap.demoDatasetVersion : 1;
      return true;
    } catch {
      return false;
    }
  }

  private persistSnapshot(): void {
    if (!this.persistenceFilePath) return;
    const dir = path.dirname(this.persistenceFilePath);
    fs.mkdirSync(dir, { recursive: true });
    const snapshot: PersistedLocalStoreSnapshot = {
      version: 1,
      categories: this.categories,
      products: this.products,
      productImages: Array.from(this.productImages.entries()),
      users: Array.from(this.usersById.values()),
      revokedTokenIds: Array.from(this.revokedTokenIds),
      customers: Array.from(this.customersById.values()),
      orders: Array.from(this.ordersById.values()).map(({ payments: _p, paymentMethodsSummary: _pm, ...core }) => core),
      payments: Array.from(this.paymentsById.values()),
      refunds: Array.from(this.refundsById.values()),
      expenses: Array.from(this.expensesById.values()),
      cashierSessions: Array.from(this.cashierSessionsById.values()),
      cashMovements: Array.from(this.cashMovementsById.values()),
      closingReports: Array.from(this.closingReportsById.values()),
      financialAdjustments: Array.from(this.financialAdjustmentsById.values()),
      promotions: Array.from(this.promotionsById.values()),
      promotionUsages: this.promotionUsages,
      ingredientCategories: Array.from(this.ingredientCategoriesById.values()),
      suppliers: Array.from(this.suppliersById.values()),
      ingredients: Array.from(this.ingredientsById.values()),
      inventoryTransactions: this.inventoryTransactions,
      recipes: Array.from(this.recipesById.values()),
      detailedRecipes: Array.from(this.detailedRecipesById.values()),
      notifications: this.notifications,
      activityLogs: this.activityLogs,
      newsletterSubscribers: Array.from(this.newsletterSubscribersByEmail.values()),
      contactInquiries: this.contactInquiries,
      settings: Array.from(this.settingsByKey.values()),
      orderSequence: this.orderSequence,
      lastDemoGeneratedAtIso: this.lastDemoGeneratedAtIso,
      demoAutoSeedDisabled: this.demoAutoSeedDisabled,
      demoDatasetVersion: this.demoDatasetVersion,
    };
    const tmpPath = `${this.persistenceFilePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(snapshot), 'utf8');
    fs.renameSync(tmpPath, this.persistenceFilePath);
  }

  private seedPaymentProviders(): void {
    for (const p of defaultSeededPaymentProviders()) {
      this.paymentProvidersById.set(p.id, p);
    }
  }

  private seedDemoStaff(): void {
    const nowIso = new Date('2026-01-10T08:00:00Z').toISOString();
    const seededAccounts: Array<{
      id: string;
      email: string;
      password: string;
      fullName: string;
      phone: string;
      roles: RoleCode[];
    }> = [
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        email: 'owner@lussopastry.et',
        password: 'LussoOwner!2026',
        fullName: 'Lusso Owner Admin',
        phone: '0911000001',
        roles: ['owner_super_admin'],
      },
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
        email: 'cashier@lussopastry.et',
        password: 'LussoCashier!2026',
        fullName: 'Summit Counter Cashier',
        phone: '0911000002',
        roles: ['cashier'],
      },
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
        email: 'manager@lussopastry.et',
        password: 'LussoManager!2026',
        fullName: 'Lusso Operations Manager',
        phone: '0911000003',
        roles: ['manager'],
      },
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
        email: 'prep@lussopastry.et',
        password: 'LussoKitchen!2026',
        fullName: 'Pastry Prep Lead',
        phone: '0911000004',
        roles: ['kitchen_staff'],
      },
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
        email: 'inventory@lussopastry.et',
        password: 'LussoInventory!2026',
        fullName: 'Pantry & Stock Keeper',
        phone: '0911000005',
        roles: ['inventory_staff'],
      },
    ];

    for (const acc of seededAccounts) {
      const user: StoredLocalUser = {
        id: acc.id,
        email: acc.email.toLowerCase(),
        passwordHash: hashPassword(acc.password),
        fullName: acc.fullName,
        phone: acc.phone,
        roles: acc.roles,
        isActive: true,
        createdAtIso: nowIso,
      };
      this.usersById.set(user.id, user);
      this.usersByEmail.set(user.email, user);
    }
  }

  private seedIngredientCategories(): void {
    const nowIso = new Date('2026-01-10T08:00:00Z').toISOString();
    const cats: IngredientCategoryRecord[] = [
      {
        id: '55555555-5555-4555-8555-555555555501',
        name: 'Dairy & Cream',
        description: 'Fresh creams, mascarpone, butter, and dairy bases.',
        isActive: true,
        createdAtIso: nowIso,
      },
      {
        id: '55555555-5555-4555-8555-555555555502',
        name: 'Coffee & Espresso',
        description: 'Single-origin Ethiopian beans and espresso blends.',
        isActive: true,
        createdAtIso: nowIso,
      },
      {
        id: '55555555-5555-4555-8555-555555555503',
        name: 'Dry Goods & Biscuits',
        description: 'Ladyfingers, cocoa, flours, sugars, and dry pastry goods.',
        isActive: true,
        createdAtIso: nowIso,
      },
      {
        id: '55555555-5555-4555-8555-555555555504',
        name: 'Nuts & Flavors',
        description: 'Pistachio paste, caramel, chocolate, and specialty flavorings.',
        isActive: true,
        createdAtIso: nowIso,
      },
      {
        id: '55555555-5555-4555-8555-555555555505',
        name: 'Fruit & Produce',
        description: 'Fresh berries, passion fruit, citrus, and seasonal produce.',
        isActive: true,
        createdAtIso: nowIso,
      },
    ];
    for (const c of cats) {
      this.ingredientCategoriesById.set(c.id, c);
    }
  }

  private seedInitialIngredients(): void {
    const nowIso = new Date('2026-01-10T08:00:00Z').toISOString();
    const initial: Array<
      Omit<
        IngredientRecord,
        'status' | 'createdAtIso' | 'updatedAtIso' | 'categoryName' | 'supplierName'
      >
    > = [
      {
        id: '44444444-4444-4444-8444-444444444401',
        sku: 'ING-MASC-001',
        name: 'Mascarpone Cream Cheese',
        categoryId: '55555555-5555-4555-8555-555555555501',
        description: 'Chilled Italian-style mascarpone cream for signature tiramisu layers.',
        unit: 'kg',
        currentStock: 18.5,
        reorderLevel: 6,
        reorderQuantity: 10,
        unitCostEtb: null,
        supplierId: null,
        storageInfo: 'Chilled 2°C – 4°C',
        expirationDate: null,
        isActive: true,
      },
      {
        id: '44444444-4444-4444-8444-444444444402',
        sku: 'ING-ESPR-002',
        name: 'Ethiopian Single-Origin Espresso Beans',
        categoryId: '55555555-5555-4555-8555-555555555502',
        description: 'Whole-bean specialty Ethiopian espresso roast for coffee soak & espresso bar.',
        unit: 'kg',
        currentStock: 12,
        reorderLevel: 5,
        reorderQuantity: 8,
        unitCostEtb: null,
        supplierId: null,
        storageInfo: 'Cool dry pantry',
        expirationDate: null,
        isActive: true,
      },
      {
        id: '44444444-4444-4444-8444-444444444403',
        sku: 'ING-SAVO-003',
        name: 'Savoiardi Ladyfinger Biscuits',
        categoryId: '55555555-5555-4555-8555-555555555503',
        description: 'Crisp sponge ladyfinger packs for tiramisu base.',
        unit: 'packs',
        currentStock: 24,
        reorderLevel: 10,
        reorderQuantity: 15,
        unitCostEtb: null,
        supplierId: null,
        storageInfo: 'Sealed dry shelf',
        expirationDate: null,
        isActive: true,
      },
      {
        id: '44444444-4444-4444-8444-444444444404',
        sku: 'ING-COCO-004',
        name: 'Dark Cocoa Powder',
        categoryId: '55555555-5555-4555-8555-555555555503',
        description: 'Unsweetened dark pastry cocoa for dusting & chocolate layers.',
        unit: 'kg',
        currentStock: 4.5,
        reorderLevel: 3,
        reorderQuantity: 5,
        unitCostEtb: null,
        supplierId: null,
        storageInfo: 'Cool dry pantry',
        expirationDate: null,
        isActive: true,
      },
      {
        id: '44444444-4444-4444-8444-444444444405',
        sku: 'ING-PIST-005',
        name: 'Roasted Pistachio Paste',
        categoryId: '55555555-5555-4555-8555-555555555504',
        description: 'Smooth roasted pistachio paste for Pistachio Tiramisu & pastry fillings.',
        unit: 'kg',
        currentStock: 2.2,
        reorderLevel: 3,
        reorderQuantity: 4,
        unitCostEtb: null,
        supplierId: null,
        storageInfo: 'Chilled pantry shelf',
        expirationDate: null,
        isActive: true,
      },
      {
        id: '44444444-4444-4444-8444-444444444406',
        sku: 'ING-CREA-006',
        name: 'Fresh Whipping Cream',
        categoryId: '55555555-5555-4555-8555-555555555501',
        description: 'Heavy dairy whipping cream for mascarpone mousse and cake finishes.',
        unit: 'L',
        currentStock: 14,
        reorderLevel: 8,
        reorderQuantity: 12,
        unitCostEtb: null,
        supplierId: null,
        storageInfo: 'Chilled 2°C – 4°C',
        expirationDate: null,
        isActive: true,
      },
    ];

    for (const item of initial) {
      const cat = item.categoryId ? this.ingredientCategoriesById.get(item.categoryId) : null;
      this.ingredientsById.set(item.id, {
        ...item,
        categoryName: cat?.name ?? null,
        supplierName: null,
        status: computeIngredientStatus(item.currentStock, item.reorderLevel, item.isActive),
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      });
    }
  }

  private seedDefaultSettings(): void {
    const nowIso = new Date('2026-01-10T08:00:00Z').toISOString();
    const defaults: SystemSettingRecord[] = [
      {
        settingKey: 'business_profile',
        isPublic: true,
        description: 'Core Lusso Pastry branch identity, currency, and timezone.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
          brandName: 'Lusso Pastry',
          tagline: 'Italian-Inspired Pasticceria & Espresso Café',
          branchName: 'Summit Fiyel Bet Flagship',
          addressLine: 'Summit Fiyel Bet',
          cityCountry: 'Addis Ababa, Ethiopia',
          timezone: 'Africa/Addis_Ababa',
          currency: 'ETB',
        },
      },
      {
        settingKey: 'contact_info',
        isPublic: true,
        description: 'Customer-facing contact details and opening schedule.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
          phoneLabel: '0911153845 · 0920654828',
          emailLabel: 'Contact email to be confirmed',
          hoursSummary: 'Opening hours to be confirmed (Mon – Sat)',
          hoursWeekend: 'Sunday hours to be confirmed',
          instagramHandle: 'Instagram handle pending confirmation',
          tiktokHandle: 'Social channel pending confirmation',
        },
      },
      {
        settingKey: 'cms_content',
        isPublic: true,
        description: 'Editable storefront copy and homepage promotional banner.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
          announcementEnabled: false,
          announcementText: '',
          aboutHeadline: 'Crafted With Italian Inspiration & Addis Ababa Warmth',
          aboutIntro:
            'Lusso Pastry was envisioned as an unhurried Italian-inspired pastry sanctuary in Addis Ababa—where layered tiramisu, handcrafted desserts, and specialty Ethiopian coffee share the same table.',
          aboutStoryParagraph1:
            'Our kitchen approaches dessert-making with Italian-inspired pasticceria discipline: balanced sweetness, crisp pastry lamination, silky mascarpone creams, and clean natural finishes without artificial excess.',
          aboutStoryParagraph2:
            'Around Summit Fiyel Bet, Lusso Pastry brings together morning pastries, signature tiramisu variations, bespoke celebration cakes, and small-batch gelato alongside carefully dialed Ethiopian single-origin espresso.',
        },
      },
      {
        settingKey: 'order_settings',
        isPublic: true,
        description: 'Order fulfillment and configurable business rules.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
          pickupEnabled: true,
          deliveryEnabled: true,
          defaultDeliveryFeeEtb: 0,
          deliveryFeePolicyStatus: 'awaiting_business_approval',
          taxRateStatus: 'awaiting_business_approval',
          cancellationPolicyStatus: 'awaiting_business_approval',
          autoInventoryDeduction: false,
          inventoryDeductionStatus: 'configurable_manual_default',
        },
      },
      {
        settingKey: 'notification_preferences',
        isPublic: false,
        description: 'In-app administrative notification triggers.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
          notifyNewOrders: true,
          notifyStatusChanges: true,
          notifyPendingPayments: true,
          notifyLowInventory: true,
        },
      },
      {
        settingKey: 'product_display_settings',
        isPublic: true,
        description: 'Storefront product presentation settings.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
          showUnavailableProducts: true,
          heroAutoplayMs: 3600,
          carouselAutoplayMs: 2500,
        },
      },
      {
        settingKey: 'regional_settings',
        isPublic: true,
        description: 'Regional currency and Addis Ababa timezone formatting defaults.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
          currency: 'ETB',
          currencySymbol: 'ETB',
          timezone: 'Africa/Addis_Ababa',
          dateFormat: 'DD MMM YYYY, HH:mm',
        },
      },
      {
        settingKey: 'inventory_settings',
        isPublic: false,
        description:
          'Inventory consumption trigger (disabled by default until kitchen/owner enables) and stock safety rules.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
          lowStockAlertThresholdMode: 'per_ingredient_reorder_level',
          stockDeductionTrigger: 'disabled',
          allowNegativeStockOnManualAdjustment: false,
          reverseStockOnOrderCancel: true,
        },
      },
      {
        settingKey: 'promotion_settings',
        isPublic: true,
        description: 'Promotional code acceptance and stacking policy.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
          allowPromoCodes: true,
          allowDiscountStacking: false,
          maxSingleDiscountPct: 100,
        },
      },
      {
        settingKey: 'notification_settings',
        isPublic: false,
        description:
          'Notification channels. External SMS and Email integrations remain inactive until credentials are configured.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
          inAppNotificationsEnabled: true,
          smsNotificationsEnabled: false,
          emailNotificationsEnabled: false,
          smsIntegrationStatus: 'inactive_credentials_required',
          emailIntegrationStatus: 'inactive_credentials_required',
        },
      },
      {
        settingKey: 'payment_settings',
        isPublic: false,
        description:
          'Ethiopian café payment policies, counter cash auto-confirmation, and electronic verification roles.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
          autoConfirmCashPayments: true,
          cashierCanVerifyElectronicPayments: false,
          allowSplitPayments: true,
          requireOrderBeforePayment: true,
        },
      },
      {
        settingKey: 'opening_hours',
        isPublic: true,
        description:
          'Structured weekly opening hours for Summit Fiyel Bet storefront and footer. Remains unconfirmed until management publishes official hours.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
          isConfirmed: false,
          timezone: 'Africa/Addis_Ababa',
          note: 'Opening hours coming soon',
          days: [
            { day: 'monday', label: 'Monday', isClosed: false, openTime: null, closeTime: null },
            { day: 'tuesday', label: 'Tuesday', isClosed: false, openTime: null, closeTime: null },
            { day: 'wednesday', label: 'Wednesday', isClosed: false, openTime: null, closeTime: null },
            { day: 'thursday', label: 'Thursday', isClosed: false, openTime: null, closeTime: null },
            { day: 'friday', label: 'Friday', isClosed: false, openTime: null, closeTime: null },
            { day: 'saturday', label: 'Saturday', isClosed: false, openTime: null, closeTime: null },
            { day: 'sunday', label: 'Sunday', isClosed: false, openTime: null, closeTime: null },
          ],
        },
      },
      {
        settingKey: 'legal_settings',
        isPublic: true,
        description:
          'Business legal entity, registered address, privacy contact, retention schedules, and customer terms notices. Mark confirmed only after legal/business review.',
        updatedBy: null,
        updatedAtIso: nowIso,
        settingValue: {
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
        },
      },
    ];

    for (const s of defaults) {
      this.settingsByKey.set(s.settingKey, s);
    }
  }

  private toAuthContext(user: StoredLocalUser): AuthUserContext {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      roles: [...user.roles],
      isActive: user.isActive,
    };
  }

  private resolveUserName(userId: string | null): string | null {
    if (!userId) return null;
    const u = this.usersById.get(userId);
    return u ? u.fullName : null;
  }

  // -------------------------------------------------------------------------
  // Categories
  // -------------------------------------------------------------------------
  public async listCategories(includeInactive = false): Promise<CategoryRecord[]> {
    return this.categories
      .filter((c) => includeInactive || c.isActive)
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((c) => ({
        ...structuredClone(c),
        productCount: this.products.filter((p) => p.categoryId === c.id && !p.isArchived).length,
      }));
  }

  public async createCategory(
    input: CreateCategoryInput,
    actorUserId: string
  ): Promise<CategoryRecord> {
    const slug = slugifyText(input.slug || input.name);
    if (this.categories.some((c) => c.slug.toLowerCase() === slug)) {
      throw new AppError(409, 'CATEGORY_SLUG_EXISTS', 'A category with this slug already exists.');
    }

    const created: CategoryRecord = {
      id: crypto.randomUUID(),
      slug,
      name: input.name.trim(),
      description: input.description.trim(),
      imageUrl: input.imageUrl?.trim() || null,
      displayOrder: input.displayOrder ?? this.categories.length + 1,
      isActive: input.isActive ?? true,
    };
    this.categories.push(created);

    await this.logActivity({
      actorUserId,
      action: 'category.created',
      entityType: 'category',
      entityId: created.id,
      metadata: { name: created.name, slug: created.slug },
    });

    return { ...structuredClone(created), productCount: 0 };
  }

  public async updateCategory(
    id: string,
    input: UpdateCategoryInput,
    actorUserId: string
  ): Promise<CategoryRecord> {
    const cat = this.categories.find((c) => c.id === id);
    if (!cat) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category was not found.');
    }

    if (input.slug !== undefined) {
      const nextSlug = slugifyText(input.slug);
      if (this.categories.some((c) => c.id !== id && c.slug === nextSlug)) {
        throw new AppError(409, 'CATEGORY_SLUG_EXISTS', 'Another category uses this slug.');
      }
      cat.slug = nextSlug;
    }
    if (input.name !== undefined) cat.name = input.name.trim();
    if (input.description !== undefined) cat.description = input.description.trim();
    if (input.imageUrl !== undefined) cat.imageUrl = input.imageUrl?.trim() || null;
    if (input.displayOrder !== undefined) cat.displayOrder = input.displayOrder;
    if (input.isActive !== undefined) cat.isActive = input.isActive;

    for (const product of this.products) {
      if (product.categoryId === cat.id) {
        product.categoryName = cat.name;
        product.categorySlug = cat.slug;
      }
    }

    await this.logActivity({
      actorUserId,
      action: 'category.updated',
      entityType: 'category',
      entityId: cat.id,
      metadata: { name: cat.name, isActive: cat.isActive },
    });

    return {
      ...structuredClone(cat),
      productCount: this.products.filter((p) => p.categoryId === cat.id && !p.isArchived).length,
    };
  }

  public async deleteCategory(id: string, actorUserId: string): Promise<void> {
    const idx = this.categories.findIndex((c) => c.id === id);
    if (idx === -1) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category was not found.');
    }
    const linkedProducts = this.products.filter((p) => p.categoryId === id);
    if (linkedProducts.length > 0) {
      throw new AppError(
        409,
        'CATEGORY_HAS_PRODUCTS',
        `Cannot delete category because ${linkedProducts.length} product(s) belong to it. Deactivate it or reassign products first.`
      );
    }

    const removed = this.categories[idx];
    this.categories.splice(idx, 1);

    await this.logActivity({
      actorUserId,
      action: 'category.deleted',
      entityType: 'category',
      entityId: id,
      metadata: { name: removed.name },
    });
  }

  // -------------------------------------------------------------------------
  // Products
  // -------------------------------------------------------------------------
  public async listProducts(filters?: {
    category?: string;
    searchQuery?: string;
    includeArchived?: boolean;
  }): Promise<ProductRecord[]> {
    let items = this.products
      .filter((p) => filters?.includeArchived || !p.isArchived)
      .map((p) => {
        const imgs = this.productImages.get(p.id) || [];
        const primary = imgs.find((i) => i.isPrimary) || imgs[0];
        return {
          ...structuredClone(p),
          imageUrl: primary?.publicUrl || p.imageUrl,
          galleryImages: imgs.map((i) => i.publicUrl),
          images: structuredClone(imgs),
        };
      });

    if (filters?.category && filters.category !== 'all') {
      const rawCat = filters.category.trim().toLowerCase();
      const cat = CATEGORY_SLUG_ALIASES[rawCat] || rawCat;
      items = items.filter(
        (p) => p.categorySlug.toLowerCase() === cat || p.categoryId.toLowerCase() === cat
      );
    }

    if (filters?.searchQuery?.trim()) {
      const q = filters.searchQuery.trim().toLowerCase();
      items = items.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q)
      );
    }

    return items;
  }

  public async listProductsByCategoryId(categoryId: string): Promise<ProductRecord[]> {
    const rawCat = categoryId.trim().toLowerCase();
    const aliasedCat = CATEGORY_SLUG_ALIASES[rawCat] || rawCat;
    const category = this.categories.find(
      (c) => c.id.toLowerCase() === aliasedCat || c.slug.toLowerCase() === aliasedCat
    );
    if (!category) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Requested product category was not found.');
    }
    return this.listProducts({ category: category.slug });
  }

  public async getProductByIdOrSlug(idOrSlug: string): Promise<ProductRecord | null> {
    const rawTarget = idOrSlug.trim().toLowerCase();
    const target = PRODUCT_SLUG_ALIASES[rawTarget] || rawTarget;
    const found = this.products.find(
      (p) => p.id.toLowerCase() === target || p.slug.toLowerCase() === target
    );
    if (!found) return null;
    const imgs = this.productImages.get(found.id) || [];
    const primary = imgs.find((i) => i.isPrimary) || imgs[0];
    return {
      ...structuredClone(found),
      imageUrl: primary?.publicUrl || found.imageUrl,
      galleryImages: imgs.map((i) => i.publicUrl),
      images: structuredClone(imgs),
    };
  }

  public async createProduct(
    input: CreateProductInput,
    actorUserId: string
  ): Promise<ProductRecord> {
    const category = this.categories.find((c) => c.id === input.categoryId);
    if (!category) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Assigned category does not exist.');
    }

    const baseSlug = slugifyText(input.slug || input.name);
    let slug = baseSlug;
    let suffix = 1;
    while (this.products.some((p) => p.slug === slug)) {
      suffix += 1;
      slug = `${baseSlug}-${suffix}`;
    }

    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const variants = (input.variants || []).map((v, idx) => ({
      id: crypto.randomUUID(),
      productId: id,
      label: v.label.trim(),
      servingNote: v.servingNote?.trim() || null,
      priceEtb: Number(v.priceEtb.toFixed(2)),
      isAvailable: v.isAvailable,
      displayOrder: v.displayOrder ?? idx + 1,
    }));

    const created: ProductRecord = {
      id,
      slug,
      categoryId: category.id,
      categorySlug: category.slug,
      categoryName: category.name,
      name: input.name.trim(),
      shortDescription: input.shortDescription.trim(),
      description: input.description.trim(),
      priceEtb: Number(input.priceEtb.toFixed(2)),
      isPriceConfirmed: input.isPriceConfirmed ?? true,
      imageUrl: null,
      galleryImages: [],
      isAvailable: input.isAvailable,
      isFeatured: input.isFeatured,
      isArchived: false,
      ingredients: input.ingredients?.trim() || null,
      nutritionalInfo: input.nutritionalInfo ?? null,
      allergens: input.allergens || [],
      servingSuggestion: input.servingSuggestion?.trim() || null,
      variants,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };

    this.products.push(created);

    await this.logActivity({
      actorUserId,
      action: 'product.created',
      entityType: 'product',
      entityId: created.id,
      metadata: { name: created.name, priceEtb: created.priceEtb, category: category.name },
    });

    return structuredClone(created);
  }

  public async updateProduct(
    id: string,
    input: UpdateProductInput,
    actorUserId: string
  ): Promise<ProductRecord> {
    const product = this.products.find((p) => p.id === id);
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
    }

    if (input.categoryId !== undefined) {
      const category = this.categories.find((c) => c.id === input.categoryId);
      if (!category) {
        throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Target category was not found.');
      }
      product.categoryId = category.id;
      product.categorySlug = category.slug;
      product.categoryName = category.name;
    }

    if (input.slug !== undefined) {
      const nextSlug = slugifyText(input.slug);
      if (this.products.some((p) => p.id !== id && p.slug === nextSlug)) {
        throw new AppError(409, 'PRODUCT_SLUG_EXISTS', 'Another product uses this slug.');
      }
      product.slug = nextSlug;
    }
    if (input.name !== undefined) product.name = input.name.trim();
    if (input.shortDescription !== undefined) product.shortDescription = input.shortDescription.trim();
    if (input.description !== undefined) product.description = input.description.trim();
    if (input.priceEtb !== undefined) product.priceEtb = Number(input.priceEtb.toFixed(2));
    if (input.isPriceConfirmed !== undefined) product.isPriceConfirmed = input.isPriceConfirmed;
    if (input.isAvailable !== undefined) product.isAvailable = input.isAvailable;
    if (input.isFeatured !== undefined) product.isFeatured = input.isFeatured;
    if (input.isArchived !== undefined) product.isArchived = input.isArchived;
    if (input.ingredients !== undefined) product.ingredients = input.ingredients?.trim() || null;
    if (input.nutritionalInfo !== undefined) product.nutritionalInfo = input.nutritionalInfo ?? null;
    if (input.allergens !== undefined) product.allergens = input.allergens;
    if (input.servingSuggestion !== undefined) {
      product.servingSuggestion = input.servingSuggestion?.trim() || null;
    }
    if (input.variants !== undefined) {
      product.variants = input.variants.map((v, idx) => ({
        id: v.id || crypto.randomUUID(),
        productId: product.id,
        label: v.label.trim(),
        servingNote: v.servingNote?.trim() || null,
        priceEtb: Number(v.priceEtb.toFixed(2)),
        isAvailable: v.isAvailable,
        displayOrder: v.displayOrder ?? idx + 1,
      }));
    }
    product.updatedAtIso = new Date().toISOString();

    await this.logActivity({
      actorUserId,
      action: 'product.updated',
      entityType: 'product',
      entityId: product.id,
      metadata: {
        name: product.name,
        priceEtb: product.priceEtb,
        isAvailable: product.isAvailable,
        isFeatured: product.isFeatured,
        isArchived: product.isArchived,
      },
    });

    const refreshed = await this.getProductByIdOrSlug(product.id);
    return refreshed!;
  }

  public async archiveOrDeleteProduct(
    id: string,
    mode: 'archive' | 'delete',
    actorUserId: string
  ): Promise<{ archived: boolean; deleted: boolean }> {
    const idx = this.products.findIndex((p) => p.id === id);
    if (idx === -1) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
    }

    const product = this.products[idx];
    const usedInOrders = Array.from(this.ordersById.values()).some((o) =>
      o.items.some((item) => item.productId === id)
    );

    if (mode === 'archive' || usedInOrders) {
      product.isArchived = true;
      product.isAvailable = false;
      product.isFeatured = false;
      product.updatedAtIso = new Date().toISOString();

      await this.logActivity({
        actorUserId,
        action: 'product.archived',
        entityType: 'product',
        entityId: product.id,
        metadata: { name: product.name, reason: usedInOrders ? 'referenced_by_orders' : 'manual_archive' },
      });
      return { archived: true, deleted: false };
    }

    this.products.splice(idx, 1);
    this.productImages.delete(id);

    await this.logActivity({
      actorUserId,
      action: 'product.deleted',
      entityType: 'product',
      entityId: id,
      metadata: { name: product.name },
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
    const product = this.products.find((p) => p.id === params.productId);
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found for image upload.');
    }
    const existing = this.productImages.get(product.id) || [];
    if (params.isPrimary) {
      for (const img of existing) {
        img.isPrimary = false;
      }
      product.imageUrl = params.publicUrl;
    }
    const record: ProductImageRecord = {
      id: crypto.randomUUID(),
      productId: product.id,
      storagePath: params.storagePath,
      publicUrl: params.publicUrl,
      altText: params.altText,
      isPrimary: params.isPrimary || existing.length === 0,
      displayOrder: existing.length + 1,
    };
    existing.push(record);
    this.productImages.set(product.id, existing);
    if (record.isPrimary) {
      product.imageUrl = record.publicUrl;
    }
    this.persistSnapshot();
    return structuredClone(record);
  }

  // -------------------------------------------------------------------------
  // Auth & Staff
  // -------------------------------------------------------------------------
  public async registerUser(params: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
  }): Promise<AuthSessionResult> {
    const normalizedEmail = params.email.trim().toLowerCase();
    if (this.usersByEmail.has(normalizedEmail)) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_REGISTERED',
        'An account with this email address already exists.'
      );
    }

    const user: StoredLocalUser = {
      id: crypto.randomUUID(),
      email: normalizedEmail,
      passwordHash: hashPassword(params.password),
      fullName: params.fullName.trim(),
      phone: params.phone?.trim() || null,
      roles: ['customer'],
      isActive: true,
      createdAtIso: new Date().toISOString(),
    };

    this.usersById.set(user.id, user);
    this.usersByEmail.set(user.email, user);

    const expiresInSeconds = 60 * 60 * 12;
    const accessToken = signToken({
      sub: user.id,
      email: user.email,
      exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
      jti: crypto.randomUUID(),
    });

    return {
      accessToken,
      refreshToken: null,
      expiresInSeconds,
      user: this.toAuthContext(user),
    };
  }

  public async loginUser(params: {
    email: string;
    password: string;
  }): Promise<AuthSessionResult> {
    const normalizedEmail = params.email.trim().toLowerCase();
    const user = this.usersByEmail.get(normalizedEmail);
    if (!user || !verifyPassword(params.password, user.passwordHash)) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email address or password.');
    }
    if (!user.isActive) {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'This account is currently deactivated.');
    }

    const expiresInSeconds = 60 * 60 * 12;
    const accessToken = signToken({
      sub: user.id,
      email: user.email,
      exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
      jti: crypto.randomUUID(),
    });

    return {
      accessToken,
      refreshToken: null,
      expiresInSeconds,
      user: this.toAuthContext(user),
    };
  }

  public async logoutUser(accessToken: string): Promise<void> {
    const payload = verifySignedToken(accessToken);
    if (payload?.jti) {
      this.revokedTokenIds.add(payload.jti);
      this.persistSnapshot();
    }
  }

  public async requestPasswordReset(params: {
    email: string;
    redirectTo?: string;
  }): Promise<void> {
    const normalized = params.email.trim().toLowerCase();
    const user = this.usersByEmail.get(normalized);
    if (user) {
      await this.logActivity({
        actorUserId: user.id,
        action: 'auth.password_reset_requested',
        entityType: 'profile',
        entityId: user.id,
        metadata: { mode: 'local_development_store' },
      });
    }
  }

  public async verifyAccessToken(accessToken: string): Promise<AuthUserContext | null> {
    const payload = verifySignedToken(accessToken);
    if (!payload) return null;
    if (this.revokedTokenIds.has(payload.jti)) return null;
    const user = this.usersById.get(payload.sub);
    if (!user || !user.isActive) return null;
    return this.toAuthContext(user);
  }

  public async getProfileByUserId(userId: string): Promise<AuthUserContext | null> {
    const user = this.usersById.get(userId);
    return user ? this.toAuthContext(user) : null;
  }

  public async updateProfileByUserId(
    userId: string,
    updates: { fullName: string; phone: string | null }
  ): Promise<AuthUserContext> {
    const user = this.usersById.get(userId);
    if (!user) {
      throw new AppError(404, 'PROFILE_NOT_FOUND', 'User profile not found.');
    }
    user.fullName = updates.fullName.trim();
    user.phone = updates.phone ? updates.phone.trim() : null;
    this.persistSnapshot();
    return this.toAuthContext(user);
  }

  public async assignRoleForTesting(userId: string, role: RoleCode): Promise<void> {
    const user = this.usersById.get(userId);
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    }
    if (!user.roles.includes(role)) {
      user.roles.push(role);
      this.persistSnapshot();
    }
  }

  public async listStaffMembers(): Promise<StaffMemberRecord[]> {
    return Array.from(this.usersById.values())
      .map((u) => ({
        ...this.toAuthContext(u),
        createdAtIso: u.createdAtIso,
      }))
      .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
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
    const normalizedEmail = params.email.trim().toLowerCase();
    if (this.usersByEmail.has(normalizedEmail)) {
      throw new AppError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists.');
    }
    const nowIso = new Date().toISOString();
    const user: StoredLocalUser = {
      id: crypto.randomUUID(),
      email: normalizedEmail,
      passwordHash: hashPassword(params.password),
      fullName: params.fullName.trim(),
      phone: params.phone?.trim() || null,
      roles: [...new Set(params.roles)],
      isActive: true,
      createdAtIso: nowIso,
    };
    this.usersById.set(user.id, user);
    this.usersByEmail.set(user.email, user);

    await this.logActivity({
      actorUserId,
      action: 'staff.created',
      entityType: 'profile',
      entityId: user.id,
      metadata: { email: user.email, roles: user.roles },
    });

    return { ...this.toAuthContext(user), createdAtIso: user.createdAtIso };
  }

  public async updateStaffMember(
    userId: string,
    updates: { roles?: RoleCode[]; isActive?: boolean; fullName?: string; phone?: string | null },
    actorUserId: string
  ): Promise<StaffMemberRecord> {
    const user = this.usersById.get(userId);
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Staff member was not found.');
    }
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

    if (updates.fullName !== undefined) user.fullName = updates.fullName.trim();
    if (updates.phone !== undefined) user.phone = updates.phone ? updates.phone.trim() : null;
    if (updates.roles !== undefined) user.roles = [...new Set(updates.roles)];
    if (updates.isActive !== undefined) user.isActive = updates.isActive;

    await this.logActivity({
      actorUserId,
      action: 'staff.updated',
      entityType: 'profile',
      entityId: user.id,
      metadata: {
        email: user.email,
        roles: user.roles,
        isActive: user.isActive,
      },
    });

    return { ...this.toAuthContext(user), createdAtIso: user.createdAtIso };
  }

  // -------------------------------------------------------------------------
  // Customers
  // -------------------------------------------------------------------------
  public async createCustomer(input: {
    profileId?: string | null;
    fullName: string;
    phone: string;
    email?: string | null;
    notes?: string | null;
  }): Promise<CustomerRecord> {
    const nowIso = new Date().toISOString();
    const record: CustomerRecord = {
      id: crypto.randomUUID(),
      profileId: input.profileId ?? null,
      fullName: input.fullName.trim(),
      phone: input.phone.trim(),
      email: input.email ? input.email.trim().toLowerCase() : null,
      notes: input.notes?.trim() || null,
      status: 'active',
      contactPreferences: {
        allowPhoneContact: true,
        allowEmailContact: Boolean(input.email),
      },
      addresses: [],
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    this.customersById.set(record.id, record);
    this.persistSnapshot();
    return structuredClone(record);
  }

  public async getCustomerById(id: string): Promise<CustomerRecord | null> {
    const found = this.customersById.get(id);
    return found ? structuredClone(found) : null;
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
    const existing = this.customersById.get(id);
    if (!existing) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer record not found.');
    }
    const previousSnapshot = {
      fullName: existing.fullName,
      phone: existing.phone,
      email: existing.email,
      notes: existing.notes,
      status: existing.status,
      contactPreferences: existing.contactPreferences,
    };
    if (updates.fullName !== undefined) existing.fullName = updates.fullName.trim();
    if (updates.phone !== undefined) existing.phone = updates.phone.trim();
    if (updates.email !== undefined) {
      existing.email = updates.email ? updates.email.trim().toLowerCase() : null;
    }
    if (updates.notes !== undefined) existing.notes = updates.notes?.trim() || null;
    if (updates.status !== undefined) existing.status = updates.status;
    if (updates.contactPreferences !== undefined) {
      existing.contactPreferences = {
        ...existing.contactPreferences,
        ...updates.contactPreferences,
      };
    }
    existing.updatedAtIso = new Date().toISOString();

    if (actorUserId) {
      await this.logActivity({
        actorUserId,
        action: 'customer.updated',
        module: 'customers',
        entityType: 'customer',
        entityId: existing.id,
        previousValue: previousSnapshot,
        newValue: {
          fullName: existing.fullName,
          phone: existing.phone,
          email: existing.email,
          notes: existing.notes,
          status: existing.status,
          contactPreferences: existing.contactPreferences,
        },
      });
    }

    return structuredClone(existing);
  }

  public async listCustomerSummaries(search?: string): Promise<CustomerSummaryRecord[]> {
    const orders = Array.from(this.ordersById.values());
    const summaries: CustomerSummaryRecord[] = Array.from(this.customersById.values()).map((c) => {
      const custOrders = orders.filter(
        (o) =>
          o.customerId === c.id ||
          (c.profileId && o.userId === c.profileId)
      );
      const totalSpendingEtb = Number(
        custOrders
          .filter((o) => o.status !== 'cancelled')
          .reduce((sum, o) => sum + o.totalEtb, 0)
          .toFixed(2)
      );
      const sortedDates = custOrders.map((o) => o.createdAtIso).sort((a, b) => b.localeCompare(a));
      const customerSegment: CustomerSummaryRecord['customerSegment'] =
        custOrders.length === 0 ? 'no_orders' : custOrders.length === 1 ? 'new' : 'returning';
      return {
        ...structuredClone(c),
        isRegistered: Boolean(c.profileId),
        customerSegment,
        totalOrders: custOrders.length,
        totalSpendingEtb,
        lastOrderDateIso: sortedDates[0] || null,
      };
    });

    const filtered = search?.trim()
      ? summaries.filter((c) => {
          const q = search.trim().toLowerCase();
          return (
            c.id.toLowerCase().includes(q) ||
            c.fullName.toLowerCase().includes(q) ||
            c.phone.toLowerCase().includes(q) ||
            (c.email && c.email.toLowerCase().includes(q))
          );
        })
      : summaries;

    return filtered.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  }

  public async associateGuestCustomer(
    params: {
      guestCustomerId: string;
      targetCustomerId: string;
      verificationNote: string;
    },
    actorUserId: string
  ): Promise<{ targetCustomer: CustomerSummaryRecord; reassignedOrdersCount: number }> {
    if (params.guestCustomerId === params.targetCustomerId) {
      throw new AppError(400, 'INVALID_ASSOCIATION', 'Source and target customer cannot be identical.');
    }
    const guest = this.customersById.get(params.guestCustomerId);
    const target = this.customersById.get(params.targetCustomerId);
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

    let reassignedOrdersCount = 0;
    for (const order of this.ordersById.values()) {
      if (order.customerId === guest.id) {
        order.customerId = target.id;
        if (!order.userId && target.profileId) {
          order.userId = target.profileId;
        }
        order.updatedAtIso = new Date().toISOString();
        reassignedOrdersCount += 1;
      }
    }

    for (const usage of this.promotionUsages) {
      if (usage.customerId === guest.id) {
        usage.customerId = target.id;
      }
    }

    for (const addr of guest.addresses) {
      if (!target.addresses.some((a) => a.addressLine === addr.addressLine)) {
        target.addresses.push({ ...addr, isDefault: false });
      }
    }

    const nowIso = new Date().toISOString();
    guest.status = 'inactive';
    guest.notes = [
      guest.notes,
      `[Associated into customer ${target.id} (${target.fullName}) — ${params.verificationNote.trim()}]`,
    ]
      .filter(Boolean)
      .join(' ');
    guest.updatedAtIso = nowIso;
    target.updatedAtIso = nowIso;

    await this.logActivity({
      actorUserId,
      action: 'customer.guest_associated',
      module: 'customers',
      entityType: 'customer',
      entityId: target.id,
      previousValue: {
        guestCustomerId: guest.id,
        guestPhone: guest.phone,
      },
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
  // Orders + Promotion Evaluation + Configurable Stock Consumption
  // -------------------------------------------------------------------------
  private resolveProductAndVariant(item: {
    productId: string;
    variantId?: string | null;
    quantity: number;
  }) {
    const normalizedTarget = item.productId.trim().toLowerCase();
    const aliasedSlug = PRODUCT_SLUG_ALIASES[normalizedTarget] || normalizedTarget;
    const product = this.products.find(
      (p) => p.id.toLowerCase() === normalizedTarget || p.slug.toLowerCase() === aliasedSlug
    );
    if (!product || product.isArchived) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', `Product "${item.productId}" was not found.`);
    }
    if (!product.isAvailable) {
      throw new AppError(409, 'PRODUCT_UNAVAILABLE', `${product.name} is currently unavailable.`);
    }

    let unitPriceEtb = product.priceEtb;
    let variantLabel: string | null = null;
    let resolvedVariantId: string | null = null;

    if (item.variantId) {
      const variant = product.variants.find((v) => v.id === item.variantId);
      if (!variant) {
        throw new AppError(
          404,
          'VARIANT_NOT_FOUND',
          `Selected option for ${product.name} was not found.`
        );
      }
      if (!variant.isAvailable) {
        throw new AppError(
          409,
          'VARIANT_UNAVAILABLE',
          `${product.name} (${variant.label}) is currently unavailable.`
        );
      }
      unitPriceEtb = variant.priceEtb;
      variantLabel = variant.label;
      resolvedVariantId = variant.id;
    }

    return { product, unitPriceEtb, variantLabel, resolvedVariantId };
  }

  private evaluatePromotionInternal(params: {
    code: string;
    resolvedItems: Array<{
      product: ProductRecord;
      unitPriceEtb: number;
      quantity: number;
      lineTotalEtb: number;
    }>;
    subtotalEtb: number;
    deliveryFeeEtb: number;
    customerId?: string | null;
    phoneNumber?: string | null;
  }): { promo: PromotionRecord; eligibleSubtotalEtb: number; discountEtb: number } {
    const code = params.code.trim().toUpperCase();
    const promo = Array.from(this.promotionsById.values()).find(
      (p) => p.code.toUpperCase() === code && p.isActive
    );
    const nowMs = Date.now();
    if (
      !promo ||
      (promo.startsAtIso && new Date(promo.startsAtIso).getTime() > nowMs) ||
      (promo.endsAtIso && new Date(promo.endsAtIso).getTime() < nowMs) ||
      (promo.maxUses !== null && promo.usesCount >= promo.maxUses)
    ) {
      throw new AppError(400, 'INVALID_PROMOTION', 'Promotion code is invalid or expired.');
    }

    if (params.subtotalEtb < promo.minOrderEtb) {
      throw new AppError(
        400,
        'PROMOTION_MIN_ORDER',
        `Minimum order of ${promo.minOrderEtb} ETB is required for code ${promo.code}.`
      );
    }

    if (promo.maxUsesPerCustomer !== null) {
      let targetCustomerId = params.customerId ?? null;
      if (!targetCustomerId && params.phoneNumber?.trim()) {
        const matchedCust = Array.from(this.customersById.values()).find(
          (c) => c.phone === params.phoneNumber!.trim()
        );
        targetCustomerId = matchedCust?.id ?? null;
      }
      if (targetCustomerId) {
        const priorUses = this.promotionUsages.filter(
          (u) => u.promotionId === promo.id && u.customerId === targetCustomerId
        ).length;
        if (priorUses >= promo.maxUsesPerCustomer) {
          throw new AppError(
            400,
            'PROMOTION_CUSTOMER_LIMIT',
            `This promotion can only be used ${promo.maxUsesPerCustomer} time(s) per customer.`
          );
        }
      }
    }

    let eligibleSubtotalEtb = params.subtotalEtb;
    const hasProductScope = promo.applicableProductIds.length > 0;
    const hasCategoryScope = promo.applicableCategoryIds.length > 0;

    if (hasProductScope || hasCategoryScope) {
      eligibleSubtotalEtb = Number(
        params.resolvedItems
          .filter(
            (row) =>
              promo.applicableProductIds.includes(row.product.id) ||
              promo.applicableCategoryIds.includes(row.product.categoryId)
          )
          .reduce((acc, row) => acc + row.lineTotalEtb, 0)
          .toFixed(2)
      );
      if (eligibleSubtotalEtb <= 0) {
        throw new AppError(
          400,
          'PROMOTION_NOT_APPLICABLE',
          `Promotion ${promo.code} does not apply to the items in your bag.`
        );
      }
    }

    let discountEtb =
      promo.discountType === 'percentage'
        ? Number(((eligibleSubtotalEtb * promo.discountValue) / 100).toFixed(2))
        : Number(Math.min(eligibleSubtotalEtb, promo.discountValue).toFixed(2));

    if (promo.maxDiscountEtb !== null && promo.maxDiscountEtb >= 0) {
      discountEtb = Math.min(discountEtb, promo.maxDiscountEtb);
    }

    discountEtb = Math.min(params.subtotalEtb, Math.max(0, Number(discountEtb.toFixed(2))));
    return { promo, eligibleSubtotalEtb, discountEtb };
  }

  public async validatePromotion(params: {
    code: string;
    items: { productId: string; variantId?: string | null; quantity: number }[];
    fulfillmentMethod?: 'pickup' | 'delivery';
    customerId?: string | null;
    phoneNumber?: string | null;
  }): Promise<PromotionValidationResult> {
    const resolvedItems: Array<{
      product: ProductRecord;
      unitPriceEtb: number;
      quantity: number;
      lineTotalEtb: number;
    }> = [];
    let subtotalEtb = 0;

    for (const item of params.items) {
      const resolved = this.resolveProductAndVariant(item);
      const lineTotalEtb = Number((resolved.unitPriceEtb * item.quantity).toFixed(2));
      subtotalEtb = Number((subtotalEtb + lineTotalEtb).toFixed(2));
      resolvedItems.push({
        product: resolved.product,
        unitPriceEtb: resolved.unitPriceEtb,
        quantity: item.quantity,
        lineTotalEtb,
      });
    }

    const orderSettings = this.settingsByKey.get('order_settings')?.settingValue;
    const configuredDeliveryFee = Number(orderSettings?.defaultDeliveryFeeEtb ?? 0);
    const deliveryFeeEtb = params.fulfillmentMethod === 'delivery' ? configuredDeliveryFee : 0;

    try {
      const { promo, eligibleSubtotalEtb, discountEtb } = this.evaluatePromotionInternal({
        code: params.code,
        resolvedItems,
        subtotalEtb,
        deliveryFeeEtb,
        customerId: params.customerId,
        phoneNumber: params.phoneNumber,
      });
      const estimatedTotalEtb = Math.max(
        0,
        Number((subtotalEtb - discountEtb + deliveryFeeEtb).toFixed(2))
      );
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
        estimatedTotalEtb,
        message: `Promotion "${promo.code}" applied (-${discountEtb.toFixed(2)} ETB).`,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Promotion code is not valid.';
      return {
        valid: false,
        promotionId: null,
        code: params.code.trim().toUpperCase(),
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
      };
    }
  }

  public async createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
    const idempotencyKey = input.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const existing = this.ordersByIdempotency.get(idempotencyKey);
      if (existing) {
        return {
          order: structuredClone(existing),
          deduplicated: true,
        };
      }
    }

    if (!input.items || input.items.length === 0) {
      throw new AppError(400, 'ORDER_EMPTY', 'Order must contain at least one item.');
    }

    const snapshotItems: OrderItemSnapshotRecord[] = [];
    const resolvedForPromo: Array<{
      product: ProductRecord;
      unitPriceEtb: number;
      quantity: number;
      lineTotalEtb: number;
    }> = [];
    let subtotalEtb = 0;

    for (const item of input.items) {
      const resolved = this.resolveProductAndVariant(item);
      const lineTotalEtb = Number((resolved.unitPriceEtb * item.quantity).toFixed(2));
      subtotalEtb = Number((subtotalEtb + lineTotalEtb).toFixed(2));

      resolvedForPromo.push({
        product: resolved.product,
        unitPriceEtb: resolved.unitPriceEtb,
        quantity: item.quantity,
        lineTotalEtb,
      });

      snapshotItems.push({
        id: crypto.randomUUID(),
        productId: resolved.product.id,
        variantId: resolved.resolvedVariantId,
        productName: resolved.product.name,
        variantLabel: resolved.variantLabel,
        unitPriceEtb: resolved.unitPriceEtb,
        quantity: item.quantity,
        lineTotalEtb,
      });
    }

    let customer: CustomerRecord | undefined;
    if (input.userId) {
      customer = Array.from(this.customersById.values()).find((c) => c.profileId === input.userId);
    }
    if (!customer) {
      customer = Array.from(this.customersById.values()).find(
        (c) => !c.profileId && c.phone === input.phoneNumber.trim()
      );
    }
    if (!customer) {
      customer = await this.createCustomer({
        profileId: input.userId ?? null,
        fullName: input.customerName,
        phone: input.phoneNumber,
        email: input.email ?? null,
      });
    }

    if (
      input.fulfillmentMethod === 'delivery' &&
      input.deliveryAddress?.trim() &&
      !customer.addresses.some((a) => a.addressLine === input.deliveryAddress!.trim())
    ) {
      customer.addresses.push({
        id: crypto.randomUUID(),
        label: customer.addresses.length === 0 ? 'Primary Delivery Address' : 'Saved Address',
        addressLine: input.deliveryAddress.trim(),
        landmark: null,
        city: 'Addis Ababa',
        isDefault: customer.addresses.length === 0,
      });
    }

    const orderSettings = this.settingsByKey.get('order_settings')?.settingValue;
    const configuredDeliveryFee = Number(orderSettings?.defaultDeliveryFeeEtb ?? 0);
    const deliveryFeeEtb = input.fulfillmentMethod === 'delivery' ? configuredDeliveryFee : 0;

    let discountEtb = 0;
    let promotionId: string | null = null;
    let promotionSnapshot: OrderPromotionSnapshot | null = null;

    if (input.promotionCode && input.promotionCode.trim().length > 0) {
      const evaluated = this.evaluatePromotionInternal({
        code: input.promotionCode,
        resolvedItems: resolvedForPromo,
        subtotalEtb,
        deliveryFeeEtb,
        customerId: customer.id,
        phoneNumber: input.phoneNumber,
      });
      discountEtb = evaluated.discountEtb;
      promotionId = evaluated.promo.id;
      evaluated.promo.usesCount += 1;
      promotionSnapshot = {
        promotionId: evaluated.promo.id,
        code: evaluated.promo.code,
        name: evaluated.promo.name,
        promotionType: evaluated.promo.promotionType,
        discountType: evaluated.promo.discountType,
        discountValue: evaluated.promo.discountValue,
        discountAppliedEtb: discountEtb,
      };
    }

    const totalEtb = Math.max(0, Number((subtotalEtb - discountEtb + deliveryFeeEtb).toFixed(2)));

    this.orderSequence += 1;
    const year = new Date().getUTCFullYear();
    const orderReference = `LSO-${year}-${this.orderSequence}`;
    const trackingToken = crypto.randomBytes(16).toString('hex');
    const nowIso = new Date().toISOString();

    const order: OrderRecordInternal = {
      id: crypto.randomUUID(),
      orderReference,
      trackingToken,
      idempotencyKey,
      customerId: customer.id,
      userId: input.userId ?? null,
      guestName: input.customerName.trim(),
      guestPhone: input.phoneNumber.trim(),
      guestEmail: input.email ? input.email.trim().toLowerCase() : null,
      fulfillmentMethod: input.fulfillmentMethod,
      fulfillmentLabel: formatFulfillmentLabel(input.fulfillmentMethod),
      deliveryAddress:
        input.fulfillmentMethod === 'delivery'
          ? input.deliveryAddress?.trim() || null
          : null,
      preferredTime: input.preferredTime?.trim() || null,
      customerNotes: input.customerNotes?.trim() || null,
      promotionId,
      promotionSnapshot,
      subtotalEtb,
      deliveryFeeEtb,
      discountEtb,
      totalEtb,
      currency: 'ETB',
      status: 'pending',
      paymentStatus: 'unpaid',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      items: snapshotItems,
      statusHistory: [
        {
          id: crypto.randomUUID(),
          fromStatus: null,
          toStatus: 'pending',
          label: formatStatusLabel('pending'),
          changedBy: input.userId ?? null,
          changedByName: this.resolveUserName(input.userId ?? null),
          timestampIso: nowIso,
          note: 'Order submitted and awaiting confirmation.',
        },
      ],
    };

    this.ordersById.set(order.id, order);
    this.ordersByToken.set(order.trackingToken, order);
    if (idempotencyKey) {
      this.ordersByIdempotency.set(idempotencyKey, order);
    }

    if (promotionId) {
      this.promotionUsages.push({
        promotionId,
        orderId: order.id,
        customerId: customer.id,
        discountAppliedEtb: discountEtb,
      });
    }

    await this.logActivity({
      actorUserId: input.userId ?? null,
      action: 'order.created',
      module: 'orders',
      entityType: 'order',
      entityId: order.id,
      newValue: {
        orderReference: order.orderReference,
        totalEtb: order.totalEtb,
        discountEtb: order.discountEtb,
        promotionCode: promotionSnapshot?.code ?? null,
      },
      metadata: { orderReference: order.orderReference, totalEtb: order.totalEtb },
    });

    await this.createStaffNotification({
      roles: ['owner_super_admin', 'manager', 'cashier', 'kitchen_staff'],
      title: `New Order ${order.orderReference}`,
      body: `${order.guestName} placed a ${order.fulfillmentMethod} order totaling ${order.totalEtb} ETB.`,
    });

    return {
      order: structuredClone(order),
      deduplicated: false,
    };
  }

  public async getOrderById(id: string): Promise<OrderRecordInternal | null> {
    const found =
      this.ordersById.get(id) ||
      Array.from(this.ordersById.values()).find((o) => o.orderReference === id);
    if (!found) return null;
    const cloned = structuredClone(found);
    const payments = (this.paymentsByOrderId.get(found.id) || []).map((p) =>
      this.hydratePayment(p)
    );
    cloned.payments = payments;
    cloned.paymentMethodsSummary = computePaymentMethodsSummary(payments);
    return cloned;
  }

  public async getOrderByTrackingToken(trackingToken: string): Promise<OrderRecordInternal | null> {
    const found = this.ordersByToken.get(trackingToken.trim());
    return found ? structuredClone(found) : null;
  }

  public async listOrders(filter?: ListOrdersFilter): Promise<OrderRecordInternal[]> {
    let list = Array.from(this.ordersById.values());
    if (filter?.dataScope === 'demo') {
      list = list.filter((o) => Boolean(o.isDemo));
    } else if (filter?.dataScope === 'real') {
      list = list.filter((o) => !o.isDemo);
    }
    if (filter?.userId) {
      list = list.filter((o) => o.userId === filter.userId);
    }
    if (filter?.customerId) {
      list = list.filter((o) => o.customerId === filter.customerId);
    }
    if (filter?.status) {
      list = list.filter((o) => o.status === filter.status);
    }
    if (filter?.paymentStatus) {
      list = list.filter((o) => o.paymentStatus === filter.paymentStatus);
    }
    if (filter?.fulfillmentMethod) {
      list = list.filter((o) => o.fulfillmentMethod === filter.fulfillmentMethod);
    }
    if (filter?.dateFrom) {
      const fromMs = parseDateFilterBound(filter.dateFrom, 'start');
      if (!Number.isNaN(fromMs)) {
        list = list.filter((o) => new Date(o.createdAtIso).getTime() >= fromMs);
      }
    }
    if (filter?.dateTo) {
      const toMs = parseDateFilterBound(filter.dateTo, 'end');
      if (!Number.isNaN(toMs)) {
        list = list.filter((o) => new Date(o.createdAtIso).getTime() <= toMs);
      }
    }
    if (filter?.search?.trim()) {
      const q = filter.search.trim().toLowerCase();
      list = list.filter(
        (o) =>
          o.orderReference.toLowerCase().includes(q) ||
          o.guestName.toLowerCase().includes(q) ||
          o.guestPhone.toLowerCase().includes(q) ||
          (o.guestEmail && o.guestEmail.toLowerCase().includes(q))
      );
    }

    list.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));

    const offset = filter?.offset ?? 0;
    const limit = filter?.limit ?? 100;
    return list.slice(offset, offset + limit).map((o) => {
      const payments = (this.paymentsByOrderId.get(o.id) || []).map((p) =>
        this.hydratePayment(p)
      );
      return {
        ...structuredClone(o),
        payments,
        paymentMethodsSummary: computePaymentMethodsSummary(payments),
      };
    });
  }

  private async handleOrderInventoryAutomation(
    order: OrderRecordInternal,
    toStatus: OrderStatus,
    actorUserId: string
  ): Promise<void> {
    const invSettings = this.settingsByKey.get('inventory_settings')?.settingValue;
    const trigger = String(invSettings?.stockDeductionTrigger ?? 'disabled');
    const reverseOnCancel = invSettings?.reverseStockOnOrderCancel !== false;

    const triggerMap: Partial<Record<OrderStatus, string>> = {
      confirmed: 'order_confirmed',
      preparing: 'order_preparing',
      completed: 'order_completed',
    };

    if (trigger !== 'disabled' && triggerMap[toStatus] === trigger) {
      for (const item of order.items) {
        if (!item.productId) continue;

        const matchingDetailed = Array.from(this.detailedRecipesById.values()).find(
          (r) =>
            !r.isArchived &&
            r.productId === item.productId &&
            r.status === 'approved' &&
            r.activeVersionId &&
            ((r.variantId || null) === (item.variantId || null) || r.variantId === null)
        );

        if (matchingDetailed && matchingDetailed.activeVersionId) {
          const activeVersion = matchingDetailed.versions.find(
            (v) => v.id === matchingDetailed.activeVersionId
          );
          if (activeVersion && activeVersion.yieldQuantity > 0) {
            for (const line of activeVersion.ingredients) {
              const ing = this.ingredientsById.get(line.ingredientId);
              if (!ing) continue;
              const converted = convertUnitQuantity(line.quantity, line.unit, ing.unit);
              const qtyToConsume = Number(
                ((converted / activeVersion.yieldQuantity) * item.quantity).toFixed(3)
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

        const flatLines = Array.from(this.recipesById.values()).filter(
          (r) =>
            r.productId === item.productId &&
            ((r.variantId || null) === (item.variantId || null) || r.variantId === null)
        );
        for (const line of flatLines) {
          const ing = this.ingredientsById.get(line.ingredientId);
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
      const priorConsumptions = this.inventoryTransactions.filter(
        (t) =>
          t.referenceOrderId === order.id &&
          t.transactionType === 'usage' &&
          t.idempotencyKey?.startsWith(`consume:${order.id}:`)
      );
      for (const tx of priorConsumptions) {
        const reverseKey = `reverse:${tx.id}`;
        await this.recordInventoryTransaction(
          {
            ingredientId: tx.ingredientId,
            transactionType: 'return',
            quantityDelta: Math.abs(tx.quantityDelta),
            unit: tx.unit,
            referenceOrderId: order.id,
            referenceNumber: order.orderReference,
            idempotencyKey: reverseKey,
            notes: `Stock reversal on cancelled order ${order.orderReference}`,
          },
          actorUserId
        );
      }
    }
  }

  public async updateOrderStatus(params: {
    orderId: string;
    toStatus: OrderStatus;
    changedBy: string;
    note?: string | null;
  }): Promise<OrderRecordInternal> {
    const order = this.ordersById.get(params.orderId);
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order was not found.');
    }
    if (order.status === 'cancelled' && params.toStatus !== 'cancelled') {
      throw new AppError(
        409,
        'ORDER_CANCELLED',
        'A cancelled order cannot be transitioned back to active fulfillment.'
      );
    }
    if (
      order.status !== params.toStatus &&
      !ALLOWED_ORDER_TRANSITIONS[order.status].includes(params.toStatus)
    ) {
      throw new AppError(
        409,
        'INVALID_STATUS_TRANSITION',
        `Cannot transition order from "${order.status}" to "${params.toStatus}".`
      );
    }

    const fromStatus = order.status;
    const nowIso = new Date().toISOString();
    order.status = params.toStatus;
    order.updatedAtIso = nowIso;
    order.statusHistory.push({
      id: crypto.randomUUID(),
      fromStatus,
      toStatus: params.toStatus,
      label: formatStatusLabel(params.toStatus),
      changedBy: params.changedBy,
      changedByName: this.resolveUserName(params.changedBy),
      timestampIso: nowIso,
      note: params.note?.trim() || null,
    });

    await this.handleOrderInventoryAutomation(order, params.toStatus, params.changedBy);

    await this.logActivity({
      actorUserId: params.changedBy,
      action: 'order.status_updated',
      module: 'orders',
      entityType: 'order',
      entityId: order.id,
      previousValue: { status: fromStatus },
      newValue: { status: params.toStatus, note: params.note || null },
      metadata: {
        orderReference: order.orderReference,
        fromStatus,
        toStatus: params.toStatus,
        note: params.note || null,
      },
    });

    await this.createStaffNotification({
      roles: ['owner_super_admin', 'manager', 'cashier', 'kitchen_staff'],
      title: `Order ${order.orderReference} → ${formatStatusLabel(params.toStatus)}`,
      body: `Status changed from ${formatStatusLabel(fromStatus)} to ${formatStatusLabel(params.toStatus)}.`,
    });

    return (await this.getOrderById(order.id))!;
  }

  // -------------------------------------------------------------------------
  // Payment Providers, Payments & Refunds
  // -------------------------------------------------------------------------
  public async listPaymentProviders(includeInactive = true): Promise<PaymentProviderRecord[]> {
    return Array.from(this.paymentProvidersById.values())
      .filter((p) => includeInactive || p.isActive)
      .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name))
      .map((p) => structuredClone(p));
  }

  public async createPaymentProvider(
    input: CreatePaymentProviderInput,
    actorUserId: string
  ): Promise<PaymentProviderRecord> {
    const code = input.code.trim().toLowerCase();
    if (Array.from(this.paymentProvidersById.values()).some((p) => p.code.toLowerCase() === code)) {
      throw new AppError(409, 'PROVIDER_CODE_EXISTS', `Payment provider code "${code}" already exists.`);
    }
    const nowIso = new Date().toISOString();
    const created: PaymentProviderRecord = {
      id: crypto.randomUUID(),
      code,
      name: input.name.trim(),
      category: input.category,
      isActive: input.isActive ?? true,
      requiresReference: input.requiresReference ?? (input.category !== 'cash'),
      requiresVerification: input.requiresVerification ?? (input.category !== 'cash'),
      instructions: input.instructions?.trim() || null,
      notes: input.notes?.trim() || null,
      displayOrder: input.displayOrder ?? this.paymentProvidersById.size + 1,
      demoWeight: input.demoWeight ?? 10,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    this.paymentProvidersById.set(created.id, created);
    await this.logActivity({
      actorUserId,
      action: 'payment_provider.created',
      module: 'payments',
      entityType: 'payment_provider',
      entityId: created.id,
      newValue: { code: created.code, name: created.name, category: created.category },
    });
    return structuredClone(created);
  }

  public async updatePaymentProvider(
    id: string,
    input: UpdatePaymentProviderInput,
    actorUserId: string
  ): Promise<PaymentProviderRecord> {
    const existing = this.paymentProvidersById.get(id);
    if (!existing) {
      throw new AppError(404, 'PROVIDER_NOT_FOUND', 'Payment provider was not found.');
    }
    if (existing.code === 'cash' && input.isActive === false) {
      throw new AppError(409, 'CORE_PROVIDER_REQUIRED', 'Physical Cash provider cannot be deactivated.');
    }
    const prev = { name: existing.name, isActive: existing.isActive, category: existing.category };
    if (input.name !== undefined) existing.name = input.name.trim();
    if (input.code !== undefined && existing.code !== 'cash') {
      existing.code = input.code.trim().toLowerCase();
    }
    if (input.category !== undefined && existing.code !== 'cash') {
      existing.category = input.category;
    }
    if (input.isActive !== undefined) existing.isActive = input.isActive;
    if (input.requiresReference !== undefined) existing.requiresReference = input.requiresReference;
    if (input.requiresVerification !== undefined) existing.requiresVerification = input.requiresVerification;
    if (input.instructions !== undefined) existing.instructions = input.instructions?.trim() || null;
    if (input.notes !== undefined) existing.notes = input.notes?.trim() || null;
    if (input.displayOrder !== undefined) existing.displayOrder = input.displayOrder;
    if (input.demoWeight !== undefined) existing.demoWeight = input.demoWeight;
    existing.updatedAtIso = new Date().toISOString();

    await this.logActivity({
      actorUserId,
      action: 'payment_provider.updated',
      module: 'payments',
      entityType: 'payment_provider',
      entityId: existing.id,
      previousValue: prev,
      newValue: { name: existing.name, isActive: existing.isActive, category: existing.category },
    });
    return structuredClone(existing);
  }

  private hydratePayment(p: PaymentRecord): PaymentRecord {
    const order = this.ordersById.get(p.orderId);
    const refunds = Array.from(this.refundsById.values())
      .filter((r) => r.paymentId === p.id)
      .map((r) => ({
        ...structuredClone(r),
        orderReference: order?.orderReference || r.orderReference,
        refundedByName: this.resolveUserName(r.refundedBy),
      }));
    return {
      ...structuredClone(p),
      orderReference: order?.orderReference || p.orderReference,
      customerName: order?.guestName || p.customerName,
      orderTotalEtb: order?.totalEtb ?? p.orderTotalEtb,
      recordedByName: this.resolveUserName(p.recordedBy),
      verification: p.verification
        ? {
            ...structuredClone(p.verification),
            verifiedByName: this.resolveUserName(p.verification.verifiedBy),
          }
        : null,
      refunds,
    };
  }

  public async recordPayment(input: RecordPaymentInput): Promise<PaymentRecord> {
    const order = this.ordersById.get(input.orderId);
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found for payment recording.');
    }
    if (order.status === 'cancelled') {
      throw new AppError(409, 'ORDER_CANCELLED', 'Cannot record payment for a cancelled order.');
    }

    const providers = Array.from(this.paymentProvidersById.values());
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
    const requiresReference = matchedProvider ? matchedProvider.requiresReference : providerCategory !== 'cash';
    const cleanedRef = (input.paymentReference || '').trim();
    if (requiresReference && cleanedRef.length < 2) {
      throw new AppError(
        400,
        'PAYMENT_REFERENCE_REQUIRED',
        `A transaction reference number is required for ${methodName}.`
      );
    }

    const existingOrderPayments = this.paymentsByOrderId.get(order.id) || [];
    const currentSummary = computeOrderPaymentSummary(order.totalEtb, existingOrderPayments);
    const amountPaidEtb = round2(input.amountPaidEtb);
    if (amountPaidEtb > currentSummary.remainingAllocatableEtb + 0.01) {
      throw new AppError(
        409,
        'OVERPAYMENT_NOT_ALLOWED',
        `Payment of ${amountPaidEtb} ETB exceeds remaining unpaid balance (${currentSummary.remainingAllocatableEtb.toFixed(2)} ETB).`
      );
    }

    const paymentSettings = this.settingsByKey.get('payment_settings')?.settingValue;
    const autoConfirmCashEnabled = paymentSettings?.autoConfirmCashPayments !== false;
    const shouldAutoConfirm =
      providerCategory === 'cash' &&
      (!matchedProvider || !matchedProvider.requiresVerification) &&
      input.autoConfirmCash !== false &&
      autoConfirmCashEnabled;

    const nowIso = new Date().toISOString();
    const paymentDateIso = input.paymentDateIso || nowIso;
    const finalRef =
      cleanedRef || `CASH-${Date.now().toString(36).toUpperCase()}`;

    const payment: PaymentRecord = {
      id: crypto.randomUUID(),
      orderId: order.id,
      orderReference: order.orderReference,
      customerName: order.guestName,
      orderTotalEtb: order.totalEtb,
      providerId: matchedProvider?.id ?? null,
      paymentMethod: methodName,
      paymentCategory: providerCategory,
      amountPaidEtb,
      refundedAmountEtb: 0,
      paymentReference: finalRef,
      paymentDateIso,
      paymentStatus: shouldAutoConfirm ? 'paid' : 'pending',
      recordedBy: input.recordedBy,
      recordedByName: this.resolveUserName(input.recordedBy),
      notes: input.notes?.trim() || null,
      isDemo: Boolean(input.isDemo ?? order.isDemo),
      createdAtIso: nowIso,
      verification: shouldAutoConfirm
        ? {
            id: crypto.randomUUID(),
            verificationStatus: 'verified',
            verifiedBy: input.recordedBy,
            verifiedByName: this.resolveUserName(input.recordedBy),
            verifiedAtIso: nowIso,
            verificationNotes: 'Auto-confirmed physical cash collected at counter.',
          }
        : {
            id: crypto.randomUUID(),
            verificationStatus: 'pending',
            verifiedBy: null,
            verifiedByName: null,
            verifiedAtIso: null,
            verificationNotes: null,
          },
    };

    const nextPayments = [...existingOrderPayments, payment];
    const nextSummary = computeOrderPaymentSummary(order.totalEtb, nextPayments);
    if (shouldAutoConfirm) {
      payment.paymentStatus =
        nextSummary.orderPaymentStatus === 'paid' ? 'paid' : 'partially_paid';
    }

    this.paymentsById.set(payment.id, payment);
    this.paymentsByOrderId.set(order.id, nextPayments);

    order.paymentStatus = nextSummary.orderPaymentStatus;
    order.updatedAtIso = nowIso;

    await this.logActivity({
      actorUserId: input.recordedBy,
      action: 'payment.recorded',
      module: 'payments',
      entityType: 'payment',
      entityId: payment.id,
      metadata: {
        orderId: order.id,
        orderReference: order.orderReference,
        providerId: payment.providerId,
        paymentCategory: payment.paymentCategory,
        amountPaidEtb: payment.amountPaidEtb,
        paymentMethod: payment.paymentMethod,
        autoConfirmed: shouldAutoConfirm,
      },
    });

    await this.createStaffNotification({
      roles: ['owner_super_admin', 'manager', 'cashier'],
      title: `Payment Recorded · ${order.orderReference}`,
      body: shouldAutoConfirm
        ? `${payment.amountPaidEtb} ETB physical cash confirmed at counter.`
        : `${payment.amountPaidEtb} ETB via ${payment.paymentMethod} (${payment.paymentReference}) awaits verification.`,
    });

    return this.hydratePayment(payment);
  }

  public async getPaymentById(id: string): Promise<PaymentRecord | null> {
    const found = this.paymentsById.get(id);
    return found ? this.hydratePayment(found) : null;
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
    let list = Array.from(this.paymentsById.values()).map((p) => this.hydratePayment(p));

    if (filter?.dataScope === 'demo') list = list.filter((p) => Boolean(p.isDemo));
    else if (filter?.dataScope === 'real') list = list.filter((p) => !p.isDemo);

    if (filter?.orderId) list = list.filter((p) => p.orderId === filter.orderId);
    if (filter?.providerId) list = list.filter((p) => p.providerId === filter.providerId);
    if (filter?.paymentCategory) list = list.filter((p) => p.paymentCategory === filter.paymentCategory);
    if (filter?.status) list = list.filter((p) => p.paymentStatus === filter.status);
    if (filter?.verificationStatus) {
      list = list.filter((p) => p.verification?.verificationStatus === filter.verificationStatus);
    }
    if (filter?.dateFrom) {
      const fromMs = parseDateFilterBound(filter.dateFrom, 'start');
      if (!Number.isNaN(fromMs)) {
        list = list.filter((p) => new Date(p.paymentDateIso).getTime() >= fromMs);
      }
    }
    if (filter?.dateTo) {
      const toMs = parseDateFilterBound(filter.dateTo, 'end');
      if (!Number.isNaN(toMs)) {
        list = list.filter((p) => new Date(p.paymentDateIso).getTime() <= toMs);
      }
    }
    if (filter?.search?.trim()) {
      const q = filter.search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.paymentReference.toLowerCase().includes(q) ||
          (p.orderReference && p.orderReference.toLowerCase().includes(q)) ||
          (p.customerName && p.customerName.toLowerCase().includes(q)) ||
          p.paymentMethod.toLowerCase().includes(q)
      );
    }

    return list.sort((a, b) => b.paymentDateIso.localeCompare(a.paymentDateIso));
  }

  public async verifyPayment(input: VerifyPaymentInput): Promise<PaymentRecord> {
    const payment = this.paymentsById.get(input.paymentId);
    if (!payment) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment record was not found.');
    }
    if (payment.refundedAmountEtb > 0 || payment.paymentStatus === 'reversed') {
      throw new AppError(
        409,
        'PAYMENT_ALREADY_REFUNDED',
        'Cannot modify verification status of a refunded or reversed payment.'
      );
    }
    const order = this.ordersById.get(payment.orderId);
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Associated order was not found.');
    }

    const nowIso = new Date().toISOString();
    payment.verification = {
      id: payment.verification?.id || crypto.randomUUID(),
      verificationStatus: input.markAsFailed ? 'rejected' : input.verificationStatus,
      verifiedBy: input.verifiedBy,
      verifiedByName: this.resolveUserName(input.verifiedBy),
      verifiedAtIso: nowIso,
      verificationNotes: input.verificationNotes?.trim() || null,
    };

    const allOrderPayments = this.paymentsByOrderId.get(order.id) || [];

    if (input.markAsFailed) {
      payment.paymentStatus = 'failed';
    } else if (input.verificationStatus === 'rejected') {
      payment.paymentStatus = 'rejected';
    } else {
      const summary = computeOrderPaymentSummary(order.totalEtb, allOrderPayments);
      payment.paymentStatus = summary.orderPaymentStatus === 'paid' ? 'paid' : 'partially_paid';
    }

    const updatedSummary = computeOrderPaymentSummary(order.totalEtb, allOrderPayments);
    order.paymentStatus = updatedSummary.orderPaymentStatus;
    order.updatedAtIso = nowIso;

    await this.logActivity({
      actorUserId: input.verifiedBy,
      action: input.markAsFailed ? 'payment.marked_failed' : 'payment.verified',
      module: 'payments',
      entityType: 'payment',
      entityId: payment.id,
      metadata: {
        orderId: order.id,
        orderReference: order.orderReference,
        paymentMethod: payment.paymentMethod,
        verificationStatus: payment.verification.verificationStatus,
        markAsFailed: Boolean(input.markAsFailed),
        orderPaymentStatus: order.paymentStatus,
      },
    });

    return this.hydratePayment(payment);
  }

  public async refundPayment(input: RefundPaymentInput): Promise<{
    payment: PaymentRecord;
    refund: PaymentRefundRecord;
  }> {
    const payment = this.paymentsById.get(input.paymentId);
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
    const order = this.ordersById.get(payment.orderId);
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
    const refund: PaymentRefundRecord = {
      id: crypto.randomUUID(),
      paymentId: payment.id,
      orderId: order.id,
      orderReference: order.orderReference,
      providerId: payment.providerId,
      paymentMethod: payment.paymentMethod,
      paymentCategory: payment.paymentCategory,
      amountEtb: refundAmt,
      refundType: input.refundType,
      reason: input.reason.trim(),
      referenceNumber: input.referenceNumber?.trim() || null,
      refundedBy: input.refundedBy,
      refundedByName: this.resolveUserName(input.refundedBy),
      refundedAtIso: nowIso,
      isDemo: Boolean(payment.isDemo),
    };
    this.refundsById.set(refund.id, refund);

    payment.refundedAmountEtb = round2(payment.refundedAmountEtb + refundAmt);
    if (payment.refundedAmountEtb >= payment.amountPaidEtb - 0.01) {
      payment.paymentStatus = input.refundType === 'reversal' ? 'reversed' : 'refunded';
    } else {
      payment.paymentStatus = 'partially_refunded';
    }

    const allOrderPayments = this.paymentsByOrderId.get(order.id) || [];
    const updatedSummary = computeOrderPaymentSummary(order.totalEtb, allOrderPayments);
    order.paymentStatus = updatedSummary.orderPaymentStatus;
    order.updatedAtIso = nowIso;

    await this.logActivity({
      actorUserId: input.refundedBy,
      action: 'payment.refunded',
      module: 'payments',
      entityType: 'payment',
      entityId: payment.id,
      newValue: {
        refundId: refund.id,
        refundType: refund.refundType,
        amountEtb: refund.amountEtb,
        paymentCategory: refund.paymentCategory,
      },
      metadata: {
        orderId: order.id,
        orderReference: order.orderReference,
        paymentMethod: payment.paymentMethod,
        refundedAmountEtb: payment.refundedAmountEtb,
        orderPaymentStatus: order.paymentStatus,
      },
    });

    await this.createStaffNotification({
      roles: ['owner_super_admin', 'manager', 'cashier'],
      title: `Payment ${input.refundType === 'reversal' ? 'Reversed' : 'Refunded'} · ${order.orderReference}`,
      body: `${refundAmt} ETB refunded via ${payment.paymentMethod} (${input.reason.trim()}).`,
    });

    return {
      payment: this.hydratePayment(payment),
      refund: structuredClone(refund),
    };
  }

  public async listPaymentRefunds(filter?: {
    paymentId?: string;
    orderId?: string;
    dateFrom?: string;
    dateTo?: string;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<PaymentRefundRecord[]> {
    let list = Array.from(this.refundsById.values()).map((r) => ({
      ...structuredClone(r),
      orderReference: this.ordersById.get(r.orderId)?.orderReference || r.orderReference,
      refundedByName: this.resolveUserName(r.refundedBy),
    }));
    if (filter?.dataScope === 'demo') list = list.filter((r) => Boolean(r.isDemo));
    else if (filter?.dataScope === 'real') list = list.filter((r) => !r.isDemo);
    if (filter?.paymentId) list = list.filter((r) => r.paymentId === filter.paymentId);
    if (filter?.orderId) list = list.filter((r) => r.orderId === filter.orderId);
    if (filter?.dateFrom) {
      const fromMs = parseDateFilterBound(filter.dateFrom, 'start');
      if (!Number.isNaN(fromMs)) list = list.filter((r) => new Date(r.refundedAtIso).getTime() >= fromMs);
    }
    if (filter?.dateTo) {
      const toMs = parseDateFilterBound(filter.dateTo, 'end');
      if (!Number.isNaN(toMs)) list = list.filter((r) => new Date(r.refundedAtIso).getTime() <= toMs);
    }
    return list.sort((a, b) => b.refundedAtIso.localeCompare(a.refundedAtIso));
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
    let list = Array.from(this.expensesById.values()).map((e) => ({
      ...structuredClone(e),
      recordedByName: this.resolveUserName(e.recordedBy),
    }));
    if (filter?.dataScope === 'demo') list = list.filter((e) => Boolean(e.isDemo));
    else if (filter?.dataScope === 'real') list = list.filter((e) => !e.isDemo);
    if (filter?.dateFrom) {
      const df = filter.dateFrom.slice(0, 10);
      list = list.filter((e) => e.expenseDate >= df);
    }
    if (filter?.dateTo) {
      const dt = filter.dateTo.slice(0, 10);
      list = list.filter((e) => e.expenseDate <= dt);
    }
    if (filter?.paymentCategory) list = list.filter((e) => e.paymentCategory === filter.paymentCategory);
    if (filter?.category) list = list.filter((e) => e.category === filter.category);
    return list.sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAtIso.localeCompare(a.createdAtIso));
  }

  public async createExpense(input: CreateExpenseInput): Promise<ExpenseRecord> {
    const providers = Array.from(this.paymentProvidersById.values());
    const matched = resolveProviderMatch(providers, input.providerId, input.paymentMethod);
    const paymentCategory = matched?.category || inferPaymentCategory(input.paymentMethod || 'cash');
    const paymentMethod = matched?.name || (input.paymentMethod || 'Cash').trim();
    const nowIso = new Date().toISOString();

    const record: ExpenseRecord = {
      id: crypto.randomUUID(),
      expenseDate: input.expenseDate,
      category: input.category,
      description: input.description.trim(),
      amountEtb: round2(input.amountEtb),
      providerId: matched?.id ?? null,
      paymentMethod,
      paymentCategory,
      referenceNumber: input.referenceNumber?.trim() || null,
      recordedBy: input.recordedBy,
      recordedByName: this.resolveUserName(input.recordedBy),
      approvedBy: null,
      notes: input.notes?.trim() || null,
      isDemo: Boolean(input.isDemo),
      createdAtIso: nowIso,
    };
    this.expensesById.set(record.id, record);

    await this.logActivity({
      actorUserId: input.recordedBy,
      action: 'expense.created',
      module: 'closing',
      entityType: 'expense',
      entityId: record.id,
      newValue: {
        expenseDate: record.expenseDate,
        category: record.category,
        amountEtb: record.amountEtb,
        paymentCategory: record.paymentCategory,
      },
    });
    return structuredClone(record);
  }

  public async listCashierSessions(filter?: {
    businessDate?: string;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<CashierSessionRecord[]> {
    let list = Array.from(this.cashierSessionsById.values()).map((s) => ({
      ...structuredClone(s),
      openedByName: this.resolveUserName(s.openedBy),
    }));
    if (filter?.dataScope === 'demo') list = list.filter((s) => Boolean(s.isDemo));
    else if (filter?.dataScope === 'real') list = list.filter((s) => !s.isDemo);
    if (filter?.businessDate) list = list.filter((s) => s.businessDate === filter.businessDate);
    return list.sort((a, b) => b.businessDate.localeCompare(a.businessDate) || b.openedAtIso.localeCompare(a.openedAtIso));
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
    const existingOpen = Array.from(this.cashierSessionsById.values()).find(
      (s) => s.businessDate === input.businessDate && s.status === 'open' && Boolean(s.isDemo) === Boolean(input.isDemo)
    );
    if (existingOpen) {
      throw new AppError(
        409,
        'SESSION_ALREADY_OPEN',
        `An open cashier session already exists for ${input.businessDate}.`
      );
    }
    const nowIso = new Date().toISOString();
    const session: CashierSessionRecord = {
      id: crypto.randomUUID(),
      businessDate: input.businessDate,
      openedBy: actorUserId,
      openedByName: this.resolveUserName(actorUserId),
      openedAtIso: nowIso,
      openingFloatEtb: round2(input.openingFloatEtb),
      status: 'open',
      notes: input.notes?.trim() || null,
      isDemo: Boolean(input.isDemo),
    };
    this.cashierSessionsById.set(session.id, session);
    await this.logActivity({
      actorUserId,
      action: 'cashier_session.opened',
      module: 'closing',
      entityType: 'cashier_session',
      entityId: session.id,
      newValue: { businessDate: session.businessDate, openingFloatEtb: session.openingFloatEtb },
    });
    return structuredClone(session);
  }

  public async listCashMovements(filter?: {
    sessionId?: string;
    businessDate?: string;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<CashMovementRecord[]> {
    let list = Array.from(this.cashMovementsById.values()).map((m) => ({
      ...structuredClone(m),
      performedByName: this.resolveUserName(m.performedBy),
    }));
    if (filter?.dataScope === 'demo') list = list.filter((m) => Boolean(m.isDemo));
    else if (filter?.dataScope === 'real') list = list.filter((m) => !m.isDemo);
    if (filter?.sessionId) list = list.filter((m) => m.sessionId === filter.sessionId);
    if (filter?.businessDate) list = list.filter((m) => m.businessDate === filter.businessDate);
    return list.sort((a, b) => b.performedAtIso.localeCompare(a.performedAtIso));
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
    const session = this.cashierSessionsById.get(input.sessionId);
    if (!session) {
      throw new AppError(404, 'SESSION_NOT_FOUND', 'Cashier session was not found.');
    }
    if (session.status === 'approved') {
      throw new AppError(409, 'SESSION_LOCKED', 'Cannot add cash movements to an approved closed session.');
    }
    const nowIso = new Date().toISOString();
    const record: CashMovementRecord = {
      id: crypto.randomUUID(),
      sessionId: session.id,
      businessDate: session.businessDate,
      movementType: input.movementType,
      amountEtb: round2(input.amountEtb),
      reason: input.reason.trim(),
      referenceNumber: input.referenceNumber?.trim() || null,
      performedBy: actorUserId,
      performedByName: this.resolveUserName(actorUserId),
      performedAtIso: nowIso,
      isDemo: Boolean(input.isDemo ?? session.isDemo),
    };
    this.cashMovementsById.set(record.id, record);
    await this.logActivity({
      actorUserId,
      action: 'cash_movement.recorded',
      module: 'closing',
      entityType: 'cash_movement',
      entityId: record.id,
      newValue: {
        businessDate: record.businessDate,
        movementType: record.movementType,
        amountEtb: record.amountEtb,
      },
    });
    return structuredClone(record);
  }

  private hydrateClosingReport(r: DailyClosingReportRecord): DailyClosingReportRecord {
    const adjustments = Array.from(this.financialAdjustmentsById.values())
      .filter((a) => a.closingReportId === r.id)
      .map((a) => ({
        ...structuredClone(a),
        authorizedByName: this.resolveUserName(a.authorizedBy),
      }));
    return {
      ...structuredClone(r),
      cashierName: this.resolveUserName(r.cashierId),
      reviewedByName: this.resolveUserName(r.reviewedBy),
      adjustments,
    };
  }

  public async listDailyClosingReports(filter?: {
    businessDate?: string;
    status?: ClosingReportStatus;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<DailyClosingReportRecord[]> {
    let list = Array.from(this.closingReportsById.values()).map((r) => this.hydrateClosingReport(r));
    if (filter?.dataScope === 'demo') list = list.filter((r) => Boolean(r.isDemo));
    else if (filter?.dataScope === 'real') list = list.filter((r) => !r.isDemo);
    if (filter?.businessDate) list = list.filter((r) => r.businessDate === filter.businessDate);
    if (filter?.status) list = list.filter((r) => r.status === filter.status);
    return list.sort((a, b) => b.businessDate.localeCompare(a.businessDate) || b.updatedAtIso.localeCompare(a.updatedAtIso));
  }

  public async getDailyClosingReportById(id: string): Promise<DailyClosingReportRecord | null> {
    const found = this.closingReportsById.get(id);
    return found ? this.hydrateClosingReport(found) : null;
  }

  public async saveDailyClosingReport(
    report: Omit<DailyClosingReportRecord, 'id' | 'createdAtIso' | 'updatedAtIso'> & { id?: string }
  ): Promise<DailyClosingReportRecord> {
    const nowIso = new Date().toISOString();
    const existing = report.id ? this.closingReportsById.get(report.id) : null;
    const saved: DailyClosingReportRecord = {
      ...structuredClone(report),
      id: existing?.id || report.id || crypto.randomUUID(),
      createdAtIso: existing?.createdAtIso || nowIso,
      updatedAtIso: nowIso,
    };
    this.closingReportsById.set(saved.id, saved);

    if (saved.sessionId) {
      const session = this.cashierSessionsById.get(saved.sessionId);
      if (session) {
        session.status =
          saved.status === 'submitted'
            ? 'closing_submitted'
            : saved.status === 'approved'
              ? 'approved'
              : saved.status === 'rejected'
                ? 'rejected'
                : saved.status === 'correction_requested'
                  ? 'correction_requested'
                  : 'open';
      }
    }

    this.persistSnapshot();
    return this.hydrateClosingReport(saved);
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
    const report = this.closingReportsById.get(input.closingReportId);
    if (!report) {
      throw new AppError(404, 'CLOSING_REPORT_NOT_FOUND', 'Daily closing report was not found.');
    }
    const nowIso = new Date().toISOString();
    const adj: FinancialAdjustmentRecord = {
      id: crypto.randomUUID(),
      closingReportId: report.id,
      adjustmentType: input.adjustmentType,
      amountEtb: round2(input.amountEtb),
      reason: input.reason.trim(),
      authorizedBy: actorUserId,
      authorizedByName: this.resolveUserName(actorUserId),
      createdAtIso: nowIso,
      isDemo: Boolean(input.isDemo ?? report.isDemo),
    };
    this.financialAdjustmentsById.set(adj.id, adj);

    if (input.adjustmentType === 'cash_correction') {
      report.expectedClosingCashEtb = round2(report.expectedClosingCashEtb + adj.amountEtb);
      if (report.actualCountedCashEtb !== null) {
        report.cashDifferenceEtb = round2(report.actualCountedCashEtb - report.expectedClosingCashEtb);
      }
    }
    report.updatedAtIso = nowIso;

    await this.logActivity({
      actorUserId,
      action: 'closing.adjustment_authorized',
      module: 'closing',
      entityType: 'daily_closing_report',
      entityId: report.id,
      newValue: {
        adjustmentType: adj.adjustmentType,
        amountEtb: adj.amountEtb,
        reason: adj.reason,
      },
    });

    return this.hydrateClosingReport(report);
  }

  // -------------------------------------------------------------------------
  // Demo Data Isolation, Idempotent Generation & Non-Destructive Reset
  // -------------------------------------------------------------------------
  public async getDemoDataStatus(): Promise<DemoDataStatus> {
    const customers = Array.from(this.customersById.values());
    const orders = Array.from(this.ordersById.values());
    const payments = Array.from(this.paymentsById.values());
    const refunds = Array.from(this.refundsById.values());
    const expenses = Array.from(this.expensesById.values());
    const sessions = Array.from(this.cashierSessionsById.values());
    const closingReports = Array.from(this.closingReportsById.values());
    const promotions = Array.from(this.promotionsById.values());
    const suppliers = Array.from(this.suppliersById.values());
    const ingredients = Array.from(this.ingredientsById.values());
    const detailedRecipes = Array.from(this.detailedRecipesById.values());
    const invTxs = this.inventoryTransactions;

    const demoOrdersCount = orders.filter((o) => o.isDemo).length;
    const demoSuppliersCount = suppliers.filter((s) => s.isDemo).length;
    const demoIngredientsCount = ingredients.filter((i) => i.isDemo).length;
    const demoRecipesCount = detailedRecipes.filter((r) => r.isDemo).length;

    return {
      hasDemoData:
        demoOrdersCount > 0 ||
        customers.some((c) => c.isDemo) ||
        expenses.some((e) => e.isDemo) ||
        demoSuppliersCount > 0 ||
        demoIngredientsCount > 0 ||
        demoRecipesCount > 0,
      demoCounts: {
        customers: customers.filter((c) => c.isDemo).length,
        orders: demoOrdersCount,
        payments: payments.filter((p) => p.isDemo).length,
        refunds: refunds.filter((r) => r.isDemo).length,
        expenses: expenses.filter((e) => e.isDemo).length,
        sessions: sessions.filter((s) => s.isDemo).length,
        closingReports: closingReports.filter((c) => c.isDemo).length,
        inventoryTransactions: invTxs.filter((t) => t.isDemo).length,
        promotions: promotions.filter((p) => p.isDemo).length,
        suppliers: demoSuppliersCount,
        ingredients: demoIngredientsCount,
        recipes: demoRecipesCount,
      },
      realCounts: {
        customers: customers.filter((c) => !c.isDemo).length,
        orders: orders.filter((o) => !o.isDemo).length,
        payments: payments.filter((p) => !p.isDemo).length,
        expenses: expenses.filter((e) => !e.isDemo).length,
        closingReports: closingReports.filter((c) => !c.isDemo).length,
      },
      lastGeneratedAtIso: this.lastDemoGeneratedAtIso,
    };
  }

  private clearDemoRecordsOnly(): void {
    for (const [id, c] of this.customersById.entries()) {
      if (c.isDemo) this.customersById.delete(id);
    }
    const demoOrderIds = new Set<string>();
    for (const [id, o] of this.ordersById.entries()) {
      if (o.isDemo) {
        demoOrderIds.add(id);
        this.ordersById.delete(id);
        this.ordersByToken.delete(o.trackingToken);
        if (o.idempotencyKey) this.ordersByIdempotency.delete(o.idempotencyKey);
        this.paymentsByOrderId.delete(id);
      }
    }
    for (const [id, p] of this.paymentsById.entries()) {
      if (p.isDemo || demoOrderIds.has(p.orderId)) {
        this.paymentsById.delete(id);
      }
    }
    for (const [id, r] of this.refundsById.entries()) {
      if (r.isDemo || demoOrderIds.has(r.orderId)) this.refundsById.delete(id);
    }
    for (const [id, e] of this.expensesById.entries()) {
      if (e.isDemo) this.expensesById.delete(id);
    }
    for (const [id, s] of this.cashierSessionsById.entries()) {
      if (s.isDemo) this.cashierSessionsById.delete(id);
    }
    for (const [id, m] of this.cashMovementsById.entries()) {
      if (m.isDemo) this.cashMovementsById.delete(id);
    }
    for (const [id, c] of this.closingReportsById.entries()) {
      if (c.isDemo) this.closingReportsById.delete(id);
    }
    for (const [id, a] of this.financialAdjustmentsById.entries()) {
      if (a.isDemo) this.financialAdjustmentsById.delete(id);
    }
    const demoPromoIds = new Set<string>();
    for (const [id, p] of this.promotionsById.entries()) {
      if (p.isDemo) {
        demoPromoIds.add(id);
        this.promotionsById.delete(id);
      }
    }
    for (const [id, r] of this.detailedRecipesById.entries()) {
      if (r.isDemo) this.detailedRecipesById.delete(id);
    }
    for (const [id, pr] of this.recipesById.entries()) {
      if (pr.isDemo) this.recipesById.delete(id);
    }
    for (const [id, ing] of this.ingredientsById.entries()) {
      if (ing.isDemo) this.ingredientsById.delete(id);
    }
    for (const [id, sup] of this.suppliersById.entries()) {
      if (sup.isDemo) this.suppliersById.delete(id);
    }
    this.promotionUsages = this.promotionUsages.filter(
      (u) => !demoOrderIds.has(u.orderId) && !demoPromoIds.has(u.promotionId)
    );
    this.inventoryTransactions = this.inventoryTransactions.filter((t) => !t.isDemo);
    this.notifications = this.notifications.filter(
      (n) => !(n as NotificationRecord & { isDemo?: boolean }).isDemo
    );
    this.lastDemoGeneratedAtIso = null;
  }

  private applyGeneratedDemoDataset(
    options: { days: number; targetOrders: number; targetCustomers: number },
    actorUserId: string
  ) {
    const users = Array.from(this.usersById.values());
    const ownerId =
      users.find((u) => u.roles.includes('owner_super_admin'))?.id || actorUserId;
    const managerId =
      users.find((u) => u.roles.includes('manager'))?.id || ownerId;
    const cashierId =
      users.find((u) => u.roles.includes('cashier'))?.id || managerId;

    const providers = Array.from(this.paymentProvidersById.values()).sort(
      (a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name)
    );
    const activeProducts = this.products
      .filter((p) => !p.isArchived)
      .map((p) => structuredClone(p));
    const nonDemoIngredients = Array.from(this.ingredientsById.values())
      .filter((i) => i.isActive && !i.isDemo)
      .map((i) => structuredClone(i));
    const ingredientCategories = Array.from(this.ingredientCategoriesById.values()).map((c) =>
      structuredClone(c)
    );

    const dataset = buildEthiopianDemoDataset({
      providers,
      products: activeProducts,
      ingredients: nonDemoIngredients,
      ingredientCategories,
      ownerId,
      managerId,
      cashierId,
      days: options.days,
      targetOrders: options.targetOrders,
      targetCustomers: options.targetCustomers,
      orderSequenceStart: this.orderSequence + 100,
    });

    for (const s of dataset.suppliers) this.suppliersById.set(s.id, s);
    for (const ing of dataset.ingredients) this.ingredientsById.set(ing.id, ing);
    for (const c of dataset.customers) this.customersById.set(c.id, c);
    for (const p of dataset.promotions) this.promotionsById.set(p.id, p);
    for (const o of dataset.orders) {
      const { payments: _p, ...orderCore } = o;
      this.ordersById.set(o.id, o);
      this.ordersByToken.set(o.trackingToken, o);
      if (o.payments && o.payments.length > 0) {
        this.paymentsByOrderId.set(o.id, o.payments);
      } else {
        this.paymentsByOrderId.set(o.id, []);
      }
      void orderCore;
    }
    for (const p of dataset.payments) this.paymentsById.set(p.id, p);
    for (const r of dataset.refunds) this.refundsById.set(r.id, r);
    for (const e of dataset.expenses) this.expensesById.set(e.id, e);
    for (const s of dataset.sessions) this.cashierSessionsById.set(s.id, s);
    for (const m of dataset.cashMovements) this.cashMovementsById.set(m.id, m);
    for (const c of dataset.closingReports) this.closingReportsById.set(c.id, c);
    for (const a of dataset.adjustments) this.financialAdjustmentsById.set(a.id, a);
    for (const pr of dataset.productRecipes) this.recipesById.set(pr.id, pr);
    for (const dr of dataset.detailedRecipes) {
      this.detailedRecipesById.set(dr.id, {
        id: dr.id,
        name: dr.name,
        productId: dr.productId,
        variantId: dr.variantId,
        status: dr.status,
        activeVersionId: dr.activeVersionId,
        isArchived: dr.isArchived,
        isDemo: true,
        createdBy: dr.createdBy,
        createdAtIso: dr.createdAtIso,
        updatedAtIso: dr.updatedAtIso,
        versions: dr.versions.map((v) => ({
          id: v.id,
          recipeId: v.recipeId,
          versionNumber: v.versionNumber,
          preparationInstructions: v.preparationInstructions,
          yieldQuantity: v.yieldQuantity,
          yieldUnit: v.yieldUnit,
          portionSize: v.portionSize,
          estimatedPrepMinutes: v.estimatedPrepMinutes,
          notes: v.notes,
          status: v.status,
          isActive: v.isActive,
          createdBy: v.createdBy,
          createdAtIso: v.createdAtIso,
          ingredients: v.ingredients.map((line) => ({
            id: line.id,
            ingredientId: line.ingredientId,
            quantity: line.quantity,
            unit: line.unit,
            notes: line.notes,
          })),
        })),
      });
    }
    this.promotionUsages.push(...dataset.promotionUsages);
    this.inventoryTransactions.push(...dataset.inventoryTransactions);
    this.orderSequence += dataset.orders.length + 120;
    this.lastDemoGeneratedAtIso = new Date().toISOString();
    this.demoAutoSeedDisabled = false;
    this.demoDatasetVersion = CURRENT_DEMO_DATASET_VERSION;

    // Seed actionable demo staff notifications if no demo notifications currently exist
    const hasDemoNotifs = this.notifications.some(
      (n) => (n as NotificationRecord & { isDemo?: boolean }).isDemo
    );
    if (!hasDemoNotifs && dataset.orders.length > 0) {
      const latestOrder = dataset.orders[dataset.orders.length - 1];
      const pendingPayment = dataset.payments.find(
        (p) => !p.verification || p.verification.verificationStatus === 'pending'
      );
      const submittedClosing = dataset.closingReports.find((r) => r.status === 'submitted');
      const lowStockIng = dataset.ingredients.find(
        (i) => i.status === 'low_stock' || i.status === 'out_of_stock'
      );
      const readyOrder = dataset.orders.find((o) => o.status === 'ready');

      const seedNotifs: Array<{ roles: RoleCode[]; title: string; body: string; offsetMin: number }> = [
        {
          roles: ['owner_super_admin', 'manager', 'cashier', 'kitchen_staff'],
          title: `New Order ${latestOrder.orderReference}`,
          body: `${latestOrder.guestName} placed a ${latestOrder.fulfillmentLabel.toLowerCase()} order totaling ${latestOrder.totalEtb.toLocaleString('en-US')} ETB.`,
          offsetMin: 4,
        },
      ];
      if (pendingPayment) {
        seedNotifs.push({
          roles: ['owner_super_admin', 'manager', 'cashier'],
          title: `Payment Recorded · ${pendingPayment.orderReference}`,
          body: `${pendingPayment.amountPaidEtb.toLocaleString('en-US')} ETB via ${pendingPayment.paymentMethod} awaiting transfer verification.`,
          offsetMin: 9,
        });
      }
      if (submittedClosing) {
        seedNotifs.push({
          roles: ['owner_super_admin', 'manager'],
          title: `Daily Closing Submitted · ${submittedClosing.businessDate}`,
          body: `Cashier submitted register closing for ${submittedClosing.businessDate} (${submittedClosing.expectedClosingCashEtb.toLocaleString('en-US')} ETB expected).`,
          offsetMin: 18,
        });
      }
      if (lowStockIng) {
        seedNotifs.push({
          roles: ['owner_super_admin', 'manager', 'inventory_staff'],
          title: `Low Stock Alert · ${lowStockIng.name}`,
          body: `${lowStockIng.name} (${lowStockIng.sku}) is at ${lowStockIng.currentStock} ${lowStockIng.unit} (reorder level ${lowStockIng.reorderLevel} ${lowStockIng.unit}).`,
          offsetMin: 27,
        });
      }
      if (readyOrder) {
        seedNotifs.push({
          roles: ['owner_super_admin', 'manager', 'cashier', 'kitchen_staff'],
          title: `Order ${readyOrder.orderReference} → Ready`,
          body: `Kitchen marked ${readyOrder.orderReference} ready for ${readyOrder.fulfillmentLabel.toLowerCase()}.`,
          offsetMin: 35,
        });
      }

      const baseMs = Date.now();
      for (const sn of seedNotifs) {
        const createdAtIso = new Date(baseMs - sn.offsetMin * 60 * 1000).toISOString();
        for (const u of users) {
          if (u.isActive && u.roles.some((r) => sn.roles.includes(r))) {
            this.notifications.push(
              Object.assign(
                {
                  id: crypto.randomUUID(),
                  recipientUserId: u.id,
                  channel: 'in_app',
                  title: sn.title,
                  body: sn.body,
                  isRead: false,
                  createdAtIso,
                },
                { isDemo: true }
              )
            );
          }
        }
      }
    }

    return dataset;
  }

  public async generateDemoData(
    options: { days: number; targetOrders: number; targetCustomers: number; forceRegenerate: boolean },
    actorUserId: string
  ): Promise<DemoDataStatus> {
    const currentStatus = await this.getDemoDataStatus();
    if (currentStatus.hasDemoData && !options.forceRegenerate) {
      return currentStatus;
    }
    if (options.forceRegenerate) {
      this.clearDemoRecordsOnly();
    }

    const dataset = this.applyGeneratedDemoDataset(options, actorUserId);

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
        closingReports: dataset.closingReports.length,
        suppliers: dataset.suppliers.length,
        ingredients: dataset.ingredients.length,
        recipes: dataset.detailedRecipes.length,
      },
    });
    this.persistSnapshot();

    return this.getDemoDataStatus();
  }

  public async resetDemoData(actorUserId: string): Promise<DemoDataStatus> {
    const before = await this.getDemoDataStatus();
    this.clearDemoRecordsOnly();
    this.demoAutoSeedDisabled = true;

    await this.logActivity({
      actorUserId,
      action: 'demo_data.reset',
      module: 'settings',
      entityType: 'demo_dataset',
      entityId: 'ethiopian_cafe_demo',
      previousValue: before.demoCounts,
      newValue: { realPreservedOrders: before.realCounts.orders },
    });
    this.persistSnapshot();

    return this.getDemoDataStatus();
  }

  // -------------------------------------------------------------------------
  // Promotions
  // -------------------------------------------------------------------------
  private hydratePromotion(p: PromotionRecord): PromotionRecord {
    const usages = this.promotionUsages.filter((u) => {
      if (u.promotionId !== p.id) return false;
      const ord = this.ordersById.get(u.orderId);
      return !ord || ord.status !== 'cancelled';
    });
    const totalDiscountGrantedEtb = Number(
      usages.reduce((sum, u) => sum + u.discountAppliedEtb, 0).toFixed(2)
    );
    return {
      ...structuredClone(p),
      computedStatus: computePromotionStatus(p),
      totalDiscountGrantedEtb,
    };
  }

  public async listPromotions(): Promise<PromotionRecord[]> {
    return Array.from(this.promotionsById.values())
      .map((p) => this.hydratePromotion(p))
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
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
    const code = input.code.trim().toUpperCase();
    if (Array.from(this.promotionsById.values()).some((p) => p.code.toUpperCase() === code)) {
      throw new AppError(409, 'PROMOTION_CODE_EXISTS', 'A promotion with this code already exists.');
    }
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

    const created: PromotionRecord = {
      id: crypto.randomUUID(),
      code,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      promotionType: input.promotionType ?? 'promo_code',
      discountType: input.discountType,
      discountValue: input.discountValue,
      minOrderEtb: input.minOrderEtb ?? 0,
      maxDiscountEtb: input.maxDiscountEtb ?? null,
      maxUses: input.maxUses ?? null,
      maxUsesPerCustomer: input.maxUsesPerCustomer ?? null,
      usesCount: 0,
      applicableProductIds: input.applicableProductIds ?? [],
      applicableCategoryIds: input.applicableCategoryIds ?? [],
      startsAtIso: input.startsAtIso ?? null,
      endsAtIso: input.endsAtIso ?? null,
      isActive: input.isActive ?? true,
      computedStatus: 'active',
      totalDiscountGrantedEtb: 0,
      createdAtIso: new Date().toISOString(),
    };
    created.computedStatus = computePromotionStatus(created);
    this.promotionsById.set(created.id, created);

    await this.logActivity({
      actorUserId,
      action: 'promotion.created',
      module: 'promotions',
      entityType: 'promotion',
      entityId: created.id,
      newValue: {
        code: created.code,
        promotionType: created.promotionType,
        discountType: created.discountType,
        discountValue: created.discountValue,
      },
      metadata: { code: created.code, discountType: created.discountType, discountValue: created.discountValue },
    });

    return this.hydratePromotion(created);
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
    const existing = this.promotionsById.get(id);
    if (!existing) {
      throw new AppError(404, 'PROMOTION_NOT_FOUND', 'Promotion was not found.');
    }
    const previousValue = {
      code: existing.code,
      discountType: existing.discountType,
      discountValue: existing.discountValue,
      isActive: existing.isActive,
    };
    if (input.code !== undefined) existing.code = input.code.trim().toUpperCase();
    if (input.name !== undefined) existing.name = input.name.trim();
    if (input.description !== undefined) existing.description = input.description?.trim() || null;
    if (input.promotionType !== undefined) existing.promotionType = input.promotionType;
    if (input.discountType !== undefined) existing.discountType = input.discountType;
    if (input.discountValue !== undefined) existing.discountValue = input.discountValue;
    if (input.minOrderEtb !== undefined) existing.minOrderEtb = input.minOrderEtb;
    if (input.maxDiscountEtb !== undefined) existing.maxDiscountEtb = input.maxDiscountEtb;
    if (input.maxUses !== undefined) existing.maxUses = input.maxUses;
    if (input.maxUsesPerCustomer !== undefined) existing.maxUsesPerCustomer = input.maxUsesPerCustomer;
    if (input.applicableProductIds !== undefined) existing.applicableProductIds = input.applicableProductIds;
    if (input.applicableCategoryIds !== undefined) existing.applicableCategoryIds = input.applicableCategoryIds;
    if (input.startsAtIso !== undefined) existing.startsAtIso = input.startsAtIso;
    if (input.endsAtIso !== undefined) existing.endsAtIso = input.endsAtIso;
    if (input.isActive !== undefined) existing.isActive = input.isActive;
    existing.computedStatus = computePromotionStatus(existing);

    await this.logActivity({
      actorUserId,
      action: 'promotion.updated',
      module: 'promotions',
      entityType: 'promotion',
      entityId: existing.id,
      previousValue,
      newValue: {
        code: existing.code,
        discountType: existing.discountType,
        discountValue: existing.discountValue,
        isActive: existing.isActive,
      },
      metadata: { code: existing.code, isActive: existing.isActive },
    });

    return this.hydratePromotion(existing);
  }

  public async deletePromotion(id: string, actorUserId: string): Promise<void> {
    const existing = this.promotionsById.get(id);
    if (!existing) {
      throw new AppError(404, 'PROMOTION_NOT_FOUND', 'Promotion was not found.');
    }
    this.promotionsById.delete(id);
    await this.logActivity({
      actorUserId,
      action: 'promotion.deleted',
      module: 'promotions',
      entityType: 'promotion',
      entityId: id,
      previousValue: { code: existing.code },
      metadata: { code: existing.code },
    });
  }

  // -------------------------------------------------------------------------
  // Inventory Categories, Suppliers, Ingredients, Transactions & Recipes
  // -------------------------------------------------------------------------
  public async listIngredientCategories(): Promise<IngredientCategoryRecord[]> {
    return Array.from(this.ingredientCategoriesById.values())
      .map((c) => structuredClone(c))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  public async createIngredientCategory(
    input: { name: string; description?: string | null; isActive?: boolean },
    actorUserId: string
  ): Promise<IngredientCategoryRecord> {
    const name = input.name.trim();
    if (
      Array.from(this.ingredientCategoriesById.values()).some(
        (c) => c.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      throw new AppError(409, 'CATEGORY_EXISTS', 'An ingredient category with this name already exists.');
    }
    const created: IngredientCategoryRecord = {
      id: crypto.randomUUID(),
      name,
      description: input.description?.trim() || null,
      isActive: input.isActive ?? true,
      createdAtIso: new Date().toISOString(),
    };
    this.ingredientCategoriesById.set(created.id, created);
    await this.logActivity({
      actorUserId,
      action: 'ingredient_category.created',
      module: 'inventory',
      entityType: 'ingredient_category',
      entityId: created.id,
      newValue: { name: created.name },
    });
    return structuredClone(created);
  }

  public async listSuppliers(includeInactive = true): Promise<SupplierRecord[]> {
    return Array.from(this.suppliersById.values())
      .filter((s) => includeInactive || s.isActive)
      .map((s) => structuredClone(s))
      .sort((a, b) => a.name.localeCompare(b.name));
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
    const nowIso = new Date().toISOString();
    const created: SupplierRecord = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      contactPerson: input.contactPerson?.trim() || null,
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      address: input.address?.trim() || null,
      notes: input.notes?.trim() || null,
      isActive: input.isActive ?? true,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    this.suppliersById.set(created.id, created);
    await this.logActivity({
      actorUserId,
      action: 'supplier.created',
      module: 'inventory',
      entityType: 'supplier',
      entityId: created.id,
      newValue: { name: created.name, phone: created.phone },
    });
    return structuredClone(created);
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
    const existing = this.suppliersById.get(id);
    if (!existing) {
      throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Supplier record was not found.');
    }
    const previousValue = { name: existing.name, isActive: existing.isActive };
    if (input.name !== undefined) existing.name = input.name.trim();
    if (input.contactPerson !== undefined) existing.contactPerson = input.contactPerson?.trim() || null;
    if (input.phone !== undefined) existing.phone = input.phone?.trim() || null;
    if (input.email !== undefined) existing.email = input.email?.trim() || null;
    if (input.address !== undefined) existing.address = input.address?.trim() || null;
    if (input.notes !== undefined) existing.notes = input.notes?.trim() || null;
    if (input.isActive !== undefined) existing.isActive = input.isActive;
    existing.updatedAtIso = new Date().toISOString();

    for (const ing of this.ingredientsById.values()) {
      if (ing.supplierId === existing.id) {
        ing.supplierName = existing.name;
      }
    }

    await this.logActivity({
      actorUserId,
      action: 'supplier.updated',
      module: 'inventory',
      entityType: 'supplier',
      entityId: existing.id,
      previousValue,
      newValue: { name: existing.name, isActive: existing.isActive },
    });
    return structuredClone(existing);
  }

  private hydrateIngredient(i: IngredientRecord): IngredientRecord {
    const cat = i.categoryId ? this.ingredientCategoriesById.get(i.categoryId) : null;
    const sup = i.supplierId ? this.suppliersById.get(i.supplierId) : null;
    return {
      ...structuredClone(i),
      categoryName: cat?.name ?? i.categoryName ?? null,
      supplierName: sup?.name ?? i.supplierName ?? null,
      status: computeIngredientStatus(i.currentStock, i.reorderLevel, i.isActive),
    };
  }

  public async listIngredients(includeArchived = false): Promise<IngredientRecord[]> {
    return Array.from(this.ingredientsById.values())
      .filter((i) => includeArchived || i.isActive)
      .map((i) => this.hydrateIngredient(i))
      .sort((a, b) => a.name.localeCompare(b.name));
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
    const sku = input.sku.trim().toUpperCase();
    if (Array.from(this.ingredientsById.values()).some((i) => i.sku.toUpperCase() === sku)) {
      throw new AppError(409, 'INGREDIENT_SKU_EXISTS', 'An ingredient with this SKU already exists.');
    }
    const cat = input.categoryId ? this.ingredientCategoriesById.get(input.categoryId) : null;
    const sup = input.supplierId ? this.suppliersById.get(input.supplierId) : null;
    const nowIso = new Date().toISOString();
    const isActive = input.isActive ?? true;

    const created: IngredientRecord = {
      id: crypto.randomUUID(),
      sku,
      name: input.name.trim(),
      categoryId: cat?.id ?? null,
      categoryName: cat?.name ?? null,
      description: input.description?.trim() || null,
      unit: normalizeUnit(input.unit) || input.unit.trim(),
      currentStock: Number(input.currentStock.toFixed(3)),
      reorderLevel: Number(input.reorderLevel.toFixed(3)),
      reorderQuantity:
        input.reorderQuantity !== undefined && input.reorderQuantity !== null
          ? Number(input.reorderQuantity.toFixed(3))
          : null,
      unitCostEtb: input.unitCostEtb ?? null,
      supplierId: sup?.id ?? null,
      supplierName: sup?.name ?? null,
      storageInfo: input.storageInfo?.trim() || null,
      expirationDate: input.expirationDate?.trim() || null,
      isActive,
      status: computeIngredientStatus(input.currentStock, input.reorderLevel, isActive),
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    this.ingredientsById.set(created.id, created);

    await this.logActivity({
      actorUserId,
      action: 'ingredient.created',
      module: 'inventory',
      entityType: 'ingredient',
      entityId: created.id,
      newValue: { sku: created.sku, name: created.name, currentStock: created.currentStock },
      metadata: { sku: created.sku, name: created.name, currentStock: created.currentStock },
    });

    return this.hydrateIngredient(created);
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
    const ing = this.ingredientsById.get(id);
    if (!ing) {
      throw new AppError(404, 'INGREDIENT_NOT_FOUND', 'Ingredient was not found.');
    }
    const previousValue = {
      sku: ing.sku,
      name: ing.name,
      reorderLevel: ing.reorderLevel,
      unitCostEtb: ing.unitCostEtb,
      isActive: ing.isActive,
    };

    if (input.sku !== undefined) ing.sku = input.sku.trim().toUpperCase();
    if (input.name !== undefined) ing.name = input.name.trim();
    if (input.categoryId !== undefined) {
      const cat = input.categoryId ? this.ingredientCategoriesById.get(input.categoryId) : null;
      ing.categoryId = cat?.id ?? null;
      ing.categoryName = cat?.name ?? null;
    }
    if (input.description !== undefined) ing.description = input.description?.trim() || null;
    if (input.unit !== undefined) ing.unit = normalizeUnit(input.unit) || input.unit.trim();
    if (input.reorderLevel !== undefined) ing.reorderLevel = Number(input.reorderLevel.toFixed(3));
    if (input.reorderQuantity !== undefined) {
      ing.reorderQuantity =
        input.reorderQuantity !== null ? Number(input.reorderQuantity.toFixed(3)) : null;
    }
    if (input.unitCostEtb !== undefined) ing.unitCostEtb = input.unitCostEtb;
    if (input.supplierId !== undefined) {
      const sup = input.supplierId ? this.suppliersById.get(input.supplierId) : null;
      ing.supplierId = sup?.id ?? null;
      ing.supplierName = sup?.name ?? null;
    }
    if (input.storageInfo !== undefined) ing.storageInfo = input.storageInfo?.trim() || null;
    if (input.expirationDate !== undefined) ing.expirationDate = input.expirationDate?.trim() || null;
    if (input.isActive !== undefined) ing.isActive = input.isActive;

    ing.status = computeIngredientStatus(ing.currentStock, ing.reorderLevel, ing.isActive);
    ing.updatedAtIso = new Date().toISOString();

    await this.logActivity({
      actorUserId,
      action: input.isActive === false && previousValue.isActive ? 'ingredient.archived' : 'ingredient.updated',
      module: 'inventory',
      entityType: 'ingredient',
      entityId: ing.id,
      previousValue,
      newValue: {
        sku: ing.sku,
        name: ing.name,
        reorderLevel: ing.reorderLevel,
        unitCostEtb: ing.unitCostEtb,
        isActive: ing.isActive,
      },
      metadata: { sku: ing.sku, reorderLevel: ing.reorderLevel, isActive: ing.isActive },
    });

    return this.hydrateIngredient(ing);
  }

  public async listInventoryTransactions(filter?: {
    ingredientId?: string;
    transactionType?: string;
  }): Promise<InventoryTransactionRecord[]> {
    let list = this.inventoryTransactions;
    if (filter?.ingredientId) {
      list = list.filter((t) => t.ingredientId === filter.ingredientId);
    }
    if (filter?.transactionType) {
      list = list.filter((t) => t.transactionType === filter.transactionType);
    }
    return list
      .map((t) => {
        const ing = this.ingredientsById.get(t.ingredientId);
        return {
          ...structuredClone(t),
          ingredientName: ing?.name || t.ingredientName,
          ingredientUnit: ing?.unit || t.ingredientUnit,
          performedByName: this.resolveUserName(t.performedBy),
        };
      })
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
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
    const idempKey = input.idempotencyKey?.trim() || null;
    if (idempKey) {
      const existingTx = this.inventoryTransactions.find((t) => t.idempotencyKey === idempKey);
      if (existingTx) {
        const ing = this.ingredientsById.get(existingTx.ingredientId)!;
        return {
          transaction: structuredClone(existingTx),
          ingredient: this.hydrateIngredient(ing),
          deduplicated: true,
        };
      }
    }

    const ing = this.ingredientsById.get(input.ingredientId);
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

    const nowIso = new Date().toISOString();
    ing.currentStock = nextStock;
    ing.status = computeIngredientStatus(ing.currentStock, ing.reorderLevel, ing.isActive);
    ing.updatedAtIso = nowIso;

    const tx: InventoryTransactionRecord = {
      id: crypto.randomUUID(),
      ingredientId: ing.id,
      ingredientName: ing.name,
      ingredientUnit: ing.unit,
      transactionType: input.transactionType,
      quantityDelta: Number(signedDelta.toFixed(3)),
      unit: ing.unit,
      previousStock,
      newStock: nextStock,
      referenceOrderId: input.referenceOrderId ?? null,
      referenceNumber: input.referenceNumber?.trim() || null,
      idempotencyKey: idempKey,
      performedBy: actorUserId,
      performedByName: this.resolveUserName(actorUserId),
      notes: input.notes?.trim() || null,
      createdAtIso: nowIso,
    };
    this.inventoryTransactions.push(tx);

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
        quantityDelta: tx.quantityDelta,
        referenceNumber: tx.referenceNumber,
      },
      metadata: {
        sku: ing.sku,
        transactionType: input.transactionType,
        quantityDelta: tx.quantityDelta,
        resultingStock: ing.currentStock,
      },
    });

    if (ing.currentStock <= ing.reorderLevel && ing.isActive) {
      await this.createStaffNotification({
        roles: ['owner_super_admin', 'manager', 'inventory_staff'],
        title: `Low Stock Alert · ${ing.name}`,
        body: `${ing.name} (${ing.sku}) is at ${ing.currentStock} ${ing.unit} (reorder threshold: ${ing.reorderLevel} ${ing.unit}).`,
      });
    }

    return { transaction: structuredClone(tx), ingredient: this.hydrateIngredient(ing) };
  }

  public async listProductRecipes(productId?: string): Promise<ProductRecipeRecord[]> {
    const list = Array.from(this.recipesById.values()).filter(
      (r) => !productId || r.productId === productId
    );
    return list.map((r) => {
      const prod = this.products.find((p) => p.id === r.productId);
      const variant = prod?.variants.find((v) => v.id === r.variantId);
      const ing = this.ingredientsById.get(r.ingredientId);
      return {
        ...structuredClone(r),
        productName: prod?.name,
        variantLabel: variant?.label || null,
        ingredientName: ing?.name,
        ingredientUnit: ing?.unit,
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
    const prod = this.products.find((p) => p.id === input.productId);
    if (!prod) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
    }
    const ing = this.ingredientsById.get(input.ingredientId);
    if (!ing) {
      throw new AppError(404, 'INGREDIENT_NOT_FOUND', 'Ingredient was not found.');
    }

    const existing = Array.from(this.recipesById.values()).find(
      (r) =>
        r.productId === input.productId &&
        (r.variantId || null) === (input.variantId || null) &&
        r.ingredientId === input.ingredientId
    );

    if (existing) {
      existing.quantityRequired = input.quantityRequired;
      await this.logActivity({
        actorUserId,
        action: 'recipe.updated',
        module: 'recipes',
        entityType: 'product_recipe',
        entityId: existing.id,
        metadata: { productId: prod.id, ingredientId: ing.id, quantityRequired: existing.quantityRequired },
      });
      return {
        ...structuredClone(existing),
        productName: prod.name,
        ingredientName: ing.name,
        ingredientUnit: ing.unit,
      };
    }

    const created: ProductRecipeRecord = {
      id: crypto.randomUUID(),
      productId: input.productId,
      variantId: input.variantId ?? null,
      ingredientId: input.ingredientId,
      quantityRequired: input.quantityRequired,
    };
    this.recipesById.set(created.id, created);

    await this.logActivity({
      actorUserId,
      action: 'recipe.created',
      module: 'recipes',
      entityType: 'product_recipe',
      entityId: created.id,
      metadata: { productId: prod.id, ingredientId: ing.id, quantityRequired: created.quantityRequired },
    });

    return {
      ...structuredClone(created),
      productName: prod.name,
      ingredientName: ing.name,
      ingredientUnit: ing.unit,
    };
  }

  public async deleteProductRecipe(id: string, actorUserId: string): Promise<void> {
    const existing = this.recipesById.get(id);
    if (!existing) {
      throw new AppError(404, 'RECIPE_NOT_FOUND', 'Recipe ingredient line was not found.');
    }
    this.recipesById.delete(id);
    await this.logActivity({
      actorUserId,
      action: 'recipe.deleted',
      module: 'recipes',
      entityType: 'product_recipe',
      entityId: id,
      metadata: { productId: existing.productId, ingredientId: existing.ingredientId },
    });
  }

  // -------------------------------------------------------------------------
  // Build 4 Versioned Recipes + Unit-Aware Costing
  // -------------------------------------------------------------------------
  private hydrateDetailedRecipe(recipe: StoredDetailedRecipe): DetailedRecipeRecord {
    const product = this.products.find((p) => p.id === recipe.productId);
    const variant = product?.variants.find((v) => v.id === recipe.variantId);
    const sellingPriceEtb = variant?.priceEtb ?? product?.priceEtb ?? 0;

    const versions: RecipeVersionRecord[] = [...recipe.versions]
      .sort((a, b) => b.versionNumber - a.versionNumber)
      .map((ver) => {
        let totalKnownCostEtb = 0;
        const missingCostIngredientNames: string[] = [];
        let hasUnitMismatch = false;

        const hydratedLines: RecipeVersionIngredientRecord[] = ver.ingredients.map((line) => {
          const ing = this.ingredientsById.get(line.ingredientId);
          if (!ing) {
            missingCostIngredientNames.push('Unknown Ingredient');
            return {
              id: line.id,
              recipeVersionId: ver.id,
              ingredientId: line.ingredientId,
              ingredientName: 'Unknown Ingredient',
              ingredientUnit: line.unit,
              ingredientUnitCostEtb: null,
              quantity: line.quantity,
              unit: line.unit,
              convertedQuantityInIngredientUnit: null,
              lineCostEtb: null,
              isCostAvailable: false,
              notes: line.notes,
            };
          }

          let convertedQuantity: number | null = null;
          let lineCostEtb: number | null = null;
          try {
            const costResult = computeConvertedCost({
              quantity: line.quantity,
              recipeUnit: line.unit,
              ingredientUnit: ing.unit,
              ingredientUnitCostEtb: ing.unitCostEtb,
            });
            convertedQuantity = costResult.convertedQuantity;
            lineCostEtb = costResult.lineCostEtb;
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
            id: line.id,
            recipeVersionId: ver.id,
            ingredientId: ing.id,
            ingredientName: ing.name,
            ingredientUnit: ing.unit,
            ingredientUnitCostEtb: ing.unitCostEtb,
            quantity: line.quantity,
            unit: line.unit,
            convertedQuantityInIngredientUnit: convertedQuantity,
            lineCostEtb,
            isCostAvailable: lineCostEtb !== null,
            notes: line.notes,
          };
        });

        const isCostComplete =
          hydratedLines.length > 0 && missingCostIngredientNames.length === 0 && !hasUnitMismatch;
        const costPerUnitEtb =
          isCostComplete && ver.yieldQuantity > 0
            ? Number((totalKnownCostEtb / ver.yieldQuantity).toFixed(2))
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
          id: ver.id,
          recipeId: recipe.id,
          versionNumber: ver.versionNumber,
          preparationInstructions: ver.preparationInstructions,
          yieldQuantity: ver.yieldQuantity,
          yieldUnit: ver.yieldUnit,
          portionSize: ver.portionSize,
          estimatedPrepMinutes: ver.estimatedPrepMinutes,
          notes: ver.notes,
          status: ver.status,
          isActive: ver.isActive,
          createdBy: ver.createdBy,
          createdByName: this.resolveUserName(ver.createdBy),
          createdAtIso: ver.createdAtIso,
          ingredients: hydratedLines,
          costSummary,
        };
      });

    return {
      id: recipe.id,
      name: recipe.name,
      productId: recipe.productId,
      productName: product?.name || 'Unknown Product',
      variantId: recipe.variantId,
      variantLabel: variant?.label ?? null,
      status: recipe.status,
      activeVersionId: recipe.activeVersionId,
      isArchived: recipe.isArchived,
      isDemo: Boolean(recipe.isDemo),
      createdBy: recipe.createdBy,
      createdAtIso: recipe.createdAtIso,
      updatedAtIso: recipe.updatedAtIso,
      versions,
    };
  }

  private validateRecipeIngredientsCompatibility(
    ingredients: Array<{ ingredientId: string; quantity: number; unit: string }>
  ): void {
    const seenIds = new Set<string>();
    for (const line of ingredients) {
      if (seenIds.has(line.ingredientId)) {
        throw new AppError(
          400,
          'DUPLICATE_RECIPE_INGREDIENT',
          'Each ingredient may appear only once per recipe version.'
        );
      }
      seenIds.add(line.ingredientId);
      const ing = this.ingredientsById.get(line.ingredientId);
      if (!ing) {
        throw new AppError(404, 'INGREDIENT_NOT_FOUND', `Ingredient "${line.ingredientId}" was not found.`);
      }
      // Throws AppError(400, 'INCOMPATIBLE_UNITS') if incompatible
      convertUnitQuantity(line.quantity, line.unit, ing.unit);
    }
  }

  private syncLegacyProductRecipesFromVersion(
    recipe: StoredDetailedRecipe,
    version: StoredRecipeVersion
  ): void {
    // Clear existing legacy lines for this product/variant and repopulate per-yield unit
    for (const [id, link] of this.recipesById.entries()) {
      if (
        link.productId === recipe.productId &&
        (link.variantId || null) === (recipe.variantId || null)
      ) {
        this.recipesById.delete(id);
      }
    }
    const yieldDiv = version.yieldQuantity > 0 ? version.yieldQuantity : 1;
    for (const line of version.ingredients) {
      const ing = this.ingredientsById.get(line.ingredientId);
      if (!ing) continue;
      const converted = convertUnitQuantity(line.quantity, line.unit, ing.unit);
      const link: ProductRecipeRecord = {
        id: crypto.randomUUID(),
        productId: recipe.productId,
        variantId: recipe.variantId,
        ingredientId: ing.id,
        quantityRequired: Number((converted / yieldDiv).toFixed(3)),
      };
      this.recipesById.set(link.id, link);
    }
  }

  public async listDetailedRecipes(includeArchived = false): Promise<DetailedRecipeRecord[]> {
    return Array.from(this.detailedRecipesById.values())
      .filter((r) => includeArchived || !r.isArchived)
      .map((r) => this.hydrateDetailedRecipe(r))
      .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
  }

  public async createDetailedRecipe(
    input: CreateDetailedRecipeInput,
    actorUserId: string
  ): Promise<DetailedRecipeRecord> {
    const product = this.products.find((p) => p.id === input.productId);
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Target product was not found.');
    }
    if (input.variantId && !product.variants.some((v) => v.id === input.variantId)) {
      throw new AppError(404, 'VARIANT_NOT_FOUND', 'Selected product variant was not found.');
    }
    this.validateRecipeIngredientsCompatibility(input.ingredients);

    const nowIso = new Date().toISOString();
    const recipeId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const status: RecipeStatus = input.status ?? 'draft';

    const v1: StoredRecipeVersion = {
      id: versionId,
      recipeId,
      versionNumber: 1,
      preparationInstructions: input.preparationInstructions.trim(),
      yieldQuantity: input.yieldQuantity,
      yieldUnit: input.yieldUnit.trim(),
      portionSize: input.portionSize?.trim() || null,
      estimatedPrepMinutes: input.estimatedPrepMinutes ?? null,
      notes: input.notes?.trim() || null,
      status,
      isActive: true,
      createdBy: actorUserId,
      createdAtIso: nowIso,
      ingredients: input.ingredients.map((line) => ({
        id: crypto.randomUUID(),
        ingredientId: line.ingredientId,
        quantity: line.quantity,
        unit: normalizeUnit(line.unit) || line.unit.trim(),
        notes: line.notes?.trim() || null,
      })),
    };

    const recipe: StoredDetailedRecipe = {
      id: recipeId,
      name: input.name.trim(),
      productId: product.id,
      variantId: input.variantId ?? null,
      status,
      activeVersionId: versionId,
      isArchived: status === 'archived',
      createdBy: actorUserId,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      versions: [v1],
    };

    this.detailedRecipesById.set(recipe.id, recipe);
    if (status === 'approved') {
      this.syncLegacyProductRecipesFromVersion(recipe, v1);
    }

    await this.logActivity({
      actorUserId,
      action: 'recipe.detailed_created',
      module: 'recipes',
      entityType: 'recipe',
      entityId: recipe.id,
      newValue: {
        name: recipe.name,
        productId: recipe.productId,
        versionNumber: 1,
        status: recipe.status,
      },
    });

    return this.hydrateDetailedRecipe(recipe);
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
    const recipe = this.detailedRecipesById.get(recipeId);
    if (!recipe) {
      throw new AppError(404, 'RECIPE_NOT_FOUND', 'Recipe was not found.');
    }
    const previousValue = {
      name: recipe.name,
      status: recipe.status,
      isArchived: recipe.isArchived,
    };

    if (input.name !== undefined) recipe.name = input.name.trim();
    if (input.productId !== undefined) {
      const prod = this.products.find((p) => p.id === input.productId);
      if (!prod) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
      recipe.productId = prod.id;
    }
    if (input.variantId !== undefined) recipe.variantId = input.variantId ?? null;
    if (input.status !== undefined) {
      recipe.status = input.status;
      if (input.status === 'archived') {
        recipe.isArchived = true;
      }
      const activeVer = recipe.versions.find((v) => v.id === recipe.activeVersionId);
      if (activeVer) {
        activeVer.status = input.status;
        if (input.status === 'approved') {
          this.syncLegacyProductRecipesFromVersion(recipe, activeVer);
        }
      }
    }
    if (input.isArchived !== undefined) {
      recipe.isArchived = input.isArchived;
      if (input.isArchived) recipe.status = 'archived';
    }
    recipe.updatedAtIso = new Date().toISOString();

    await this.logActivity({
      actorUserId,
      action: 'recipe.meta_updated',
      module: 'recipes',
      entityType: 'recipe',
      entityId: recipe.id,
      previousValue,
      newValue: { name: recipe.name, status: recipe.status, isArchived: recipe.isArchived },
    });

    return this.hydrateDetailedRecipe(recipe);
  }

  public async createRecipeVersion(
    recipeId: string,
    input: CreateRecipeVersionInput,
    actorUserId: string
  ): Promise<DetailedRecipeRecord> {
    const recipe = this.detailedRecipesById.get(recipeId);
    if (!recipe) {
      throw new AppError(404, 'RECIPE_NOT_FOUND', 'Recipe was not found.');
    }
    this.validateRecipeIngredientsCompatibility(input.ingredients);

    const maxVer = recipe.versions.reduce((max, v) => Math.max(max, v.versionNumber), 0);
    const nowIso = new Date().toISOString();
    const shouldActivate = input.activate ?? false;
    const status: RecipeStatus = input.status ?? 'draft';

    if (shouldActivate) {
      for (const v of recipe.versions) {
        v.isActive = false;
      }
    }

    const newVersion: StoredRecipeVersion = {
      id: crypto.randomUUID(),
      recipeId: recipe.id,
      versionNumber: maxVer + 1,
      preparationInstructions: input.preparationInstructions.trim(),
      yieldQuantity: input.yieldQuantity,
      yieldUnit: input.yieldUnit.trim(),
      portionSize: input.portionSize?.trim() || null,
      estimatedPrepMinutes: input.estimatedPrepMinutes ?? null,
      notes: input.notes?.trim() || null,
      status,
      isActive: shouldActivate,
      createdBy: actorUserId,
      createdAtIso: nowIso,
      ingredients: input.ingredients.map((line) => ({
        id: crypto.randomUUID(),
        ingredientId: line.ingredientId,
        quantity: line.quantity,
        unit: normalizeUnit(line.unit) || line.unit.trim(),
        notes: line.notes?.trim() || null,
      })),
    };

    recipe.versions.push(newVersion);
    if (shouldActivate) {
      recipe.activeVersionId = newVersion.id;
      recipe.status = status;
      if (status === 'approved') {
        this.syncLegacyProductRecipesFromVersion(recipe, newVersion);
      }
    }
    recipe.updatedAtIso = nowIso;

    await this.logActivity({
      actorUserId,
      action: 'recipe.version_created',
      module: 'recipes',
      entityType: 'recipe',
      entityId: recipe.id,
      newValue: {
        versionNumber: newVersion.versionNumber,
        status: newVersion.status,
        activated: shouldActivate,
      },
    });

    return this.hydrateDetailedRecipe(recipe);
  }

  public async activateRecipeVersion(
    recipeId: string,
    versionId: string,
    actorUserId: string
  ): Promise<DetailedRecipeRecord> {
    const recipe = this.detailedRecipesById.get(recipeId);
    if (!recipe) {
      throw new AppError(404, 'RECIPE_NOT_FOUND', 'Recipe was not found.');
    }
    const target = recipe.versions.find((v) => v.id === versionId);
    if (!target) {
      throw new AppError(404, 'RECIPE_VERSION_NOT_FOUND', 'Recipe version was not found.');
    }

    const previousActiveId = recipe.activeVersionId;
    for (const v of recipe.versions) {
      v.isActive = v.id === versionId;
    }
    target.status = 'approved';
    recipe.activeVersionId = versionId;
    recipe.status = 'approved';
    recipe.isArchived = false;
    recipe.updatedAtIso = new Date().toISOString();

    this.syncLegacyProductRecipesFromVersion(recipe, target);

    await this.logActivity({
      actorUserId,
      action: 'recipe.version_activated',
      module: 'recipes',
      entityType: 'recipe',
      entityId: recipe.id,
      previousValue: { activeVersionId: previousActiveId },
      newValue: { activeVersionId: versionId, versionNumber: target.versionNumber },
    });

    return this.hydrateDetailedRecipe(recipe);
  }

  public async duplicateDetailedRecipe(
    recipeId: string,
    params: { name?: string; productId?: string; variantId?: string | null },
    actorUserId: string
  ): Promise<DetailedRecipeRecord> {
    const source = this.detailedRecipesById.get(recipeId);
    if (!source) {
      throw new AppError(404, 'RECIPE_NOT_FOUND', 'Source recipe was not found.');
    }
    const baseVersion =
      source.versions.find((v) => v.id === source.activeVersionId) ||
      source.versions[source.versions.length - 1];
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
  // Notifications & Immutable Audit Logs
  // -------------------------------------------------------------------------
  public async listNotifications(userId: string): Promise<NotificationRecord[]> {
    return this.notifications
      .filter((n) => n.recipientUserId === userId)
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso))
      .map(({ id, recipientUserId, channel, title, body, isRead, createdAtIso }) => ({
        id,
        recipientUserId,
        channel,
        title,
        body,
        isRead,
        createdAtIso,
      }));
  }

  public async createStaffNotification(params: {
    roles?: RoleCode[];
    recipientUserId?: string;
    title: string;
    body: string;
  }): Promise<void> {
    const nowIso = new Date().toISOString();
    const targetRoles = params.roles || STAFF_ROLES;
    const recipientIds = new Set<string>();

    if (params.recipientUserId) {
      recipientIds.add(params.recipientUserId);
    } else {
      for (const u of this.usersById.values()) {
        if (u.isActive && u.roles.some((r) => targetRoles.includes(r))) {
          recipientIds.add(u.id);
        }
      }
    }

    for (const rid of recipientIds) {
      this.notifications.push({
        id: crypto.randomUUID(),
        recipientUserId: rid,
        channel: 'in_app',
        title: params.title,
        body: params.body,
        isRead: false,
        createdAtIso: nowIso,
      });
    }
    if (recipientIds.size > 0) {
      this.persistSnapshot();
    }
  }

  public async markNotificationRead(id: string, userId: string): Promise<void> {
    const notif = this.notifications.find((n) => n.id === id && n.recipientUserId === userId);
    if (notif) {
      notif.isRead = true;
      this.persistSnapshot();
    }
  }

  public async markAllNotificationsRead(userId: string): Promise<void> {
    let changed = false;
    for (const notif of this.notifications) {
      if (notif.recipientUserId === userId && !notif.isRead) {
        notif.isRead = true;
        changed = true;
      }
    }
    if (changed) {
      this.persistSnapshot();
    }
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
    this.activityLogs.push({
      id: crypto.randomUUID(),
      actorUserId: params.actorUserId,
      actorName: this.resolveUserName(params.actorUserId) || 'System / Guest',
      action: params.action,
      module: params.module || deriveAuditModule(params.entityType),
      entityType: params.entityType,
      entityId: params.entityId,
      previousValue: sanitizeAuditPayload(params.previousValue ?? null),
      newValue: sanitizeAuditPayload(params.newValue ?? null),
      metadata: sanitizeAuditPayload(params.metadata || {}) || {},
      createdAtIso: new Date().toISOString(),
    });
    this.persistSnapshot();
  }

  public async listActivityLogsPaginated(filter?: ActivityLogFilter): Promise<{
    items: ActivityLogRecord[];
    total: number;
  }> {
    let logs = [...this.activityLogs];
    if (filter?.module) {
      logs = logs.filter((l) => l.module === filter.module);
    }
    if (filter?.entityType) {
      logs = logs.filter((l) => l.entityType === filter.entityType);
    }
    if (filter?.action) {
      const q = filter.action.toLowerCase();
      logs = logs.filter((l) => l.action.toLowerCase().includes(q));
    }
    if (filter?.actorUserId) {
      logs = logs.filter((l) => l.actorUserId === filter.actorUserId);
    }
    if (filter?.dateFrom) {
      const fromMs = parseDateFilterBound(filter.dateFrom, 'start');
      if (!Number.isNaN(fromMs)) {
        logs = logs.filter((l) => new Date(l.createdAtIso).getTime() >= fromMs);
      }
    }
    if (filter?.dateTo) {
      const toMs = parseDateFilterBound(filter.dateTo, 'end');
      if (!Number.isNaN(toMs)) {
        logs = logs.filter((l) => new Date(l.createdAtIso).getTime() <= toMs);
      }
    }
    if (filter?.search?.trim()) {
      const q = filter.search.trim().toLowerCase();
      logs = logs.filter(
        (l) =>
          l.action.toLowerCase().includes(q) ||
          (l.module && l.module.toLowerCase().includes(q)) ||
          l.entityType.toLowerCase().includes(q) ||
          l.entityId.toLowerCase().includes(q) ||
          (l.actorName && l.actorName.toLowerCase().includes(q)) ||
          JSON.stringify(l.metadata).toLowerCase().includes(q)
      );
    }

    logs.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
    const total = logs.length;
    const offset = filter?.offset ?? 0;
    const limit = filter?.limit ?? 100;
    return {
      items: logs.slice(offset, offset + limit).map((l) => structuredClone(l)),
      total,
    };
  }

  public async listActivityLogs(filter?: ActivityLogFilter): Promise<ActivityLogRecord[]> {
    const result = await this.listActivityLogsPaginated(filter);
    return result.items;
  }

  // -------------------------------------------------------------------------
  // Settings & CMS
  // -------------------------------------------------------------------------
  public async getPublicSettings(): Promise<Record<string, unknown>> {
    const result: Record<string, unknown> = {};
    for (const [key, setting] of this.settingsByKey.entries()) {
      if (setting.isPublic) {
        result[key] = structuredClone(setting.settingValue);
      }
    }
    return result;
  }

  public async listAllSettings(): Promise<SystemSettingRecord[]> {
    return Array.from(this.settingsByKey.values()).map((s) => structuredClone(s));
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
    const existing = this.settingsByKey.get(params.settingKey);
    const previousValue = existing ? structuredClone(existing.settingValue) : null;
    const nextValue = { ...(existing?.settingValue || {}), ...params.settingValue };
    const updated: SystemSettingRecord = {
      settingKey: params.settingKey,
      settingValue: nextValue,
      isPublic: params.isPublic,
      description: params.description ?? existing?.description ?? null,
      updatedBy: actorUserId,
      updatedAtIso: new Date().toISOString(),
    };
    this.settingsByKey.set(params.settingKey, updated);

    await this.logActivity({
      actorUserId,
      action: 'settings.updated',
      module: 'settings',
      entityType: 'system_setting',
      entityId: params.settingKey,
      previousValue,
      newValue: nextValue,
      metadata: { isPublic: params.isPublic, settingKey: params.settingKey },
    });

    return structuredClone(updated);
  }

  // -------------------------------------------------------------------------
  // Newsletter
  // -------------------------------------------------------------------------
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

    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = this.newsletterSubscribersByEmail.get(normalizedEmail);
    const nowIso = new Date().toISOString();

    if (existing && existing.status === 'subscribed') {
      throw new AppError(
        409,
        'ALREADY_SUBSCRIBED',
        'This email address is already subscribed to Lusso Pastry updates.'
      );
    }

    const record: NewsletterSubscriberRecord = existing
      ? {
          ...existing,
          status: 'subscribed',
          consentGiven: true,
          consentText: input.consentText,
          source: input.source || existing.source,
          userId: input.userId ?? existing.userId,
          subscribedAtIso: nowIso,
          updatedAtIso: nowIso,
        }
      : {
          id: crypto.randomUUID(),
          email: normalizedEmail,
          status: 'subscribed',
          consentGiven: true,
          consentText: input.consentText,
          source: input.source || 'footer',
          userId: input.userId ?? null,
          subscribedAtIso: nowIso,
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };

    this.newsletterSubscribersByEmail.set(normalizedEmail, record);

    await this.logActivity({
      actorUserId: input.userId ?? null,
      action: 'newsletter.subscribed',
      module: 'cms',
      entityType: 'newsletter_subscriber',
      entityId: record.id,
      newValue: { source: record.source, status: record.status },
      metadata: { source: record.source },
    });

    return structuredClone(record);
  }

  public async listNewsletterSubscribers(): Promise<NewsletterSubscriberRecord[]> {
    return Array.from(this.newsletterSubscribersByEmail.values())
      .sort((a, b) => b.subscribedAtIso.localeCompare(a.subscribedAtIso))
      .map((item) => structuredClone(item));
  }

  public async unsubscribeNewsletter(input: {
    email: string;
    reason?: string | null;
  }): Promise<NewsletterSubscriberRecord | null> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = this.newsletterSubscribersByEmail.get(normalizedEmail);
    if (!existing) {
      return null;
    }

    const updated: NewsletterSubscriberRecord = {
      ...existing,
      status: 'unsubscribed',
      updatedAtIso: new Date().toISOString(),
    };
    this.newsletterSubscribersByEmail.set(normalizedEmail, updated);
    this.persistSnapshot();

    await this.logActivity({
      actorUserId: existing.userId ?? null,
      action: 'newsletter.unsubscribed',
      module: 'cms',
      entityType: 'newsletter_subscriber',
      entityId: existing.id,
      newValue: { status: 'unsubscribed' },
      metadata: { hasReason: Boolean(input.reason?.trim()) },
    });

    return structuredClone(updated);
  }

  // -------------------------------------------------------------------------
  // Contact Inquiries
  // -------------------------------------------------------------------------
  public async createContactInquiry(input: {
    fullName: string;
    phone: string | null;
    email: string | null;
    subject: string;
    message: string;
    source?: string;
    userId?: string | null;
  }): Promise<ContactInquiryRecord> {
    const nowIso = new Date().toISOString();
    const record: ContactInquiryRecord = {
      id: crypto.randomUUID(),
      fullName: input.fullName.trim(),
      phone: input.phone ? input.phone.trim() : null,
      email: input.email ? input.email.trim().toLowerCase() : null,
      subject: input.subject.trim(),
      message: input.message.trim(),
      source: input.source?.trim() || 'contact_page',
      status: 'new',
      userId: input.userId ?? null,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };

    this.contactInquiries.unshift(record);
    this.persistSnapshot();

    await this.logActivity({
      actorUserId: input.userId ?? null,
      action: 'contact.inquiry_submitted',
      module: 'cms',
      entityType: 'contact_inquiry',
      entityId: record.id,
      newValue: { subject: record.subject, source: record.source },
      metadata: { source: record.source },
    });

    return structuredClone(record);
  }

  public async listContactInquiries(): Promise<ContactInquiryRecord[]> {
    return this.contactInquiries.map((item) => structuredClone(item));
  }
}
