import type { Request, Response } from 'express';
import { getStore } from '../db/index.ts';
import { adminService } from '../services/adminService.ts';
import { closingService } from '../services/closingService.ts';
import { productService } from '../services/productService.ts';
import {
  AppError,
  type ClosingReportStatus,
  DEMO_MANAGE_ROLES,
  type ExpenseCategory,
  type PaymentCategory,
  sendSuccess,
} from '../types/domain.ts';
import {
  cashMovementCreateSchema,
  cashierSessionOpenSchema,
  categoryCreateSchema,
  categoryUpdateSchema,
  closingGenerateSchema,
  closingReviewSchema,
  closingSubmitSchema,
  cmsUpdateSchema,
  customerAssociateSchema,
  demoDataGenerateSchema,
  detailedRecipeCreateSchema,
  detailedRecipeMetaUpdateSchema,
  expenseCreateSchema,
  financialAdjustmentCreateSchema,
  ingredientCategoryCreateSchema,
  ingredientCreateSchema,
  ingredientUpdateSchema,
  inventoryTransactionCreateSchema,
  legalSettingsSchema,
  openingHoursConfigSchema,
  productCreateSchema,
  productUpdateSchema,
  promotionCreateSchema,
  promotionUpdateSchema,
  recipeDuplicateSchema,
  recipeUpsertSchema,
  recipeVersionCreateSchema,
  settingUpsertSchema,
  staffCreateSchema,
  staffUpdateSchema,
  supplierCreateSchema,
  supplierUpdateSchema,
} from '../validation/schemas.ts';

function parseDataScope(raw: unknown): 'all' | 'real' | 'demo' | undefined {
  if (raw === 'real' || raw === 'demo' || raw === 'all') return raw;
  return undefined;
}

function requireActorId(req: Request): string {
  if (!req.authUser) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  }
  return req.authUser.id;
}

export const adminController = {
  // Dashboard & RBAC
  async getPermissions(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    sendSuccess(res, adminService.getRolePermissionsSummary(req.authUser.roles), 200);
  },

  async getDashboardOverview(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const dataScope = parseDataScope(req.query.dataScope) || 'all';
    const overview = await adminService.getDashboardOverview(req.authUser.roles, dataScope);
    sendSuccess(res, overview, 200);
  },

  // Products CRUD
  async listProducts(req: Request, res: Response): Promise<void> {
    const category =
      typeof req.query.category === 'string' && req.query.category.trim()
        ? req.query.category.trim()
        : undefined;
    const searchQuery =
      typeof req.query.search === 'string' && req.query.search.trim()
        ? req.query.search.trim()
        : undefined;
    const includeArchived = req.query.includeArchived === 'true';

    const products = await productService.listProducts({
      category,
      searchQuery,
      includeArchived,
    });
    sendSuccess(res, products, 200);
  },

  async createProduct(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = productCreateSchema.parse(req.body);
    const created = await productService.createProduct(parsed, actorUserId);
    sendSuccess(res, created, 201);
  },

  async updateProduct(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_PRODUCT_ID', 'Product ID is required.');
    }
    const parsed = productUpdateSchema.parse(req.body);
    const updated = await productService.updateProduct(id, parsed, actorUserId);
    sendSuccess(res, updated, 200);
  },

  async archiveOrDeleteProduct(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_PRODUCT_ID', 'Product ID is required.');
    }
    const mode = req.query.mode === 'delete' ? 'delete' : 'archive';
    const result = await productService.archiveOrDeleteProduct(id, mode, actorUserId);
    sendSuccess(res, result, 200);
  },

  // Categories CRUD
  async listCategories(_req: Request, res: Response): Promise<void> {
    const categories = await productService.listCategories(true);
    sendSuccess(res, categories, 200);
  },

  async createCategory(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = categoryCreateSchema.parse(req.body);
    const created = await productService.createCategory(parsed, actorUserId);
    sendSuccess(res, created, 201);
  },

  async updateCategory(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_CATEGORY_ID', 'Category ID is required.');
    }
    const parsed = categoryUpdateSchema.parse(req.body);
    const updated = await productService.updateCategory(id, parsed, actorUserId);
    sendSuccess(res, updated, 200);
  },

  async deleteCategory(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_CATEGORY_ID', 'Category ID is required.');
    }
    await productService.deleteCategory(id, actorUserId);
    sendSuccess(res, { deleted: true }, 200);
  },

  async uploadCategoryImage(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const categoryId = String(req.params.id || '').trim();
    if (!categoryId) {
      throw new AppError(400, 'INVALID_CATEGORY_ID', 'Category ID is required.');
    }
    if (!req.file) {
      throw new AppError(400, 'IMAGE_FILE_REQUIRED', 'Please attach an image file under "image".');
    }
    const updated = await productService.uploadCategoryImage({
      categoryId,
      fileBuffer: req.file.buffer,
      mimeType: req.file.mimetype,
      originalName: req.file.originalname,
      actorUserId,
    });
    sendSuccess(res, updated, 200);
  },

  // Payments
  async listPayments(req: Request, res: Response): Promise<void> {
    const orderId =
      typeof req.query.orderId === 'string' && req.query.orderId.trim()
        ? req.query.orderId.trim()
        : undefined;
    const providerId =
      typeof req.query.providerId === 'string' && req.query.providerId.trim()
        ? req.query.providerId.trim()
        : undefined;
    const paymentCategory =
      req.query.paymentCategory === 'cash' ||
      req.query.paymentCategory === 'bank_transfer' ||
      req.query.paymentCategory === 'mobile_money'
        ? req.query.paymentCategory
        : undefined;
    const status =
      typeof req.query.status === 'string' && req.query.status.trim()
        ? req.query.status.trim()
        : undefined;
    const verificationStatus =
      typeof req.query.verificationStatus === 'string' && req.query.verificationStatus.trim()
        ? req.query.verificationStatus.trim()
        : undefined;
    const search =
      typeof req.query.search === 'string' && req.query.search.trim()
        ? req.query.search.trim()
        : undefined;
    const dateFrom =
      typeof req.query.dateFrom === 'string' && req.query.dateFrom.trim()
        ? req.query.dateFrom.trim()
        : undefined;
    const dateTo =
      typeof req.query.dateTo === 'string' && req.query.dateTo.trim()
        ? req.query.dateTo.trim()
        : undefined;
    const dataScope = parseDataScope(req.query.dataScope);

    const payments = await getStore().listPayments({
      orderId,
      providerId,
      paymentCategory,
      status,
      verificationStatus,
      search,
      dateFrom,
      dateTo,
      dataScope,
    });
    sendSuccess(res, payments, 200);
  },

  // Customers
  async listCustomers(req: Request, res: Response): Promise<void> {
    const search =
      typeof req.query.search === 'string' && req.query.search.trim()
        ? req.query.search.trim()
        : undefined;
    const customers = await getStore().listCustomerSummaries(search);
    sendSuccess(res, customers, 200);
  },

  async listCustomerOrders(req: Request, res: Response): Promise<void> {
    const customerId = String(req.params.id || '').trim();
    if (!customerId) {
      throw new AppError(400, 'INVALID_CUSTOMER_ID', 'Customer ID is required.');
    }
    const customer = await getStore().getCustomerById(customerId);
    if (!customer) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer record not found.');
    }
    const orders = await getStore().listOrders({ customerId, limit: 200 });
    sendSuccess(res, { customer, orders }, 200);
  },

  async associateGuestCustomer(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = customerAssociateSchema.parse(req.body);
    const result = await getStore().associateGuestCustomer(parsed, actorUserId);
    sendSuccess(res, result, 200);
  },

  // Staff & Permissions
  async listStaff(_req: Request, res: Response): Promise<void> {
    const staff = await getStore().listStaffMembers();
    sendSuccess(res, staff, 200);
  },

  async createStaff(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = staffCreateSchema.parse(req.body);
    const created = await getStore().createStaffMember(
      {
        email: parsed.email,
        password: parsed.password,
        fullName: parsed.fullName,
        phone: parsed.phone ?? null,
        roles: parsed.roles,
      },
      actorUserId
    );
    sendSuccess(res, created, 201);
  },

  async updateStaff(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const targetUserId = String(req.params.id || '').trim();
    if (!targetUserId) {
      throw new AppError(400, 'INVALID_STAFF_ID', 'Staff user ID is required.');
    }
    const parsed = staffUpdateSchema.parse(req.body);
    const updated = await getStore().updateStaffMember(targetUserId, parsed, actorUserId);
    sendSuccess(res, updated, 200);
  },

  // Promotions
  async listPromotions(_req: Request, res: Response): Promise<void> {
    const promos = await getStore().listPromotions();
    sendSuccess(res, promos, 200);
  },

  async createPromotion(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = promotionCreateSchema.parse(req.body);
    const created = await getStore().createPromotion(parsed, actorUserId);
    sendSuccess(res, created, 201);
  },

  async updatePromotion(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_PROMOTION_ID', 'Promotion ID is required.');
    }
    const parsed = promotionUpdateSchema.parse(req.body);
    const updated = await getStore().updatePromotion(id, parsed, actorUserId);
    sendSuccess(res, updated, 200);
  },

  async deletePromotion(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_PROMOTION_ID', 'Promotion ID is required.');
    }
    await getStore().deletePromotion(id, actorUserId);
    sendSuccess(res, { deleted: true }, 200);
  },

  // Inventory Categories, Suppliers, Ingredients & Recipes
  async listIngredientCategories(_req: Request, res: Response): Promise<void> {
    const categories = await getStore().listIngredientCategories();
    sendSuccess(res, categories, 200);
  },

  async createIngredientCategory(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = ingredientCategoryCreateSchema.parse(req.body);
    const created = await getStore().createIngredientCategory(parsed, actorUserId);
    sendSuccess(res, created, 201);
  },

  async listSuppliers(req: Request, res: Response): Promise<void> {
    const includeInactive = req.query.includeInactive !== 'false';
    const suppliers = await getStore().listSuppliers(includeInactive);
    sendSuccess(res, suppliers, 200);
  },

  async createSupplier(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = supplierCreateSchema.parse(req.body);
    const created = await getStore().createSupplier(parsed, actorUserId);
    sendSuccess(res, created, 201);
  },

  async updateSupplier(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_SUPPLIER_ID', 'Supplier ID is required.');
    }
    const parsed = supplierUpdateSchema.parse(req.body);
    const updated = await getStore().updateSupplier(id, parsed, actorUserId);
    sendSuccess(res, updated, 200);
  },

  async listIngredients(req: Request, res: Response): Promise<void> {
    const includeArchived = req.query.includeArchived === 'true';
    const ingredients = await getStore().listIngredients(includeArchived);
    sendSuccess(res, ingredients, 200);
  },

  async createIngredient(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = ingredientCreateSchema.parse(req.body);
    const created = await getStore().createIngredient(parsed, actorUserId);
    sendSuccess(res, created, 201);
  },

  async updateIngredient(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_INGREDIENT_ID', 'Ingredient ID is required.');
    }
    const parsed = ingredientUpdateSchema.parse(req.body);
    const updated = await getStore().updateIngredient(id, parsed, actorUserId);
    sendSuccess(res, updated, 200);
  },

  async listInventoryTransactions(req: Request, res: Response): Promise<void> {
    const ingredientId =
      typeof req.query.ingredientId === 'string' && req.query.ingredientId.trim()
        ? req.query.ingredientId.trim()
        : undefined;
    const transactionType =
      typeof req.query.transactionType === 'string' && req.query.transactionType.trim()
        ? req.query.transactionType.trim()
        : undefined;
    const txs = await getStore().listInventoryTransactions({ ingredientId, transactionType });
    sendSuccess(res, txs, 200);
  },

  async recordInventoryTransaction(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = inventoryTransactionCreateSchema.parse(req.body);
    const result = await getStore().recordInventoryTransaction(parsed, actorUserId);
    sendSuccess(res, result, 201);
  },

  async listRecipes(req: Request, res: Response): Promise<void> {
    const productId =
      typeof req.query.productId === 'string' && req.query.productId.trim()
        ? req.query.productId.trim()
        : undefined;
    const recipes = await getStore().listProductRecipes(productId);
    sendSuccess(res, recipes, 200);
  },

  async upsertRecipe(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = recipeUpsertSchema.parse(req.body);
    const recipe = await getStore().upsertProductRecipe(parsed, actorUserId);
    sendSuccess(res, recipe, 201);
  },

  async deleteRecipe(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_RECIPE_ID', 'Recipe link ID is required.');
    }
    await getStore().deleteProductRecipe(id, actorUserId);
    sendSuccess(res, { deleted: true }, 200);
  },

  // Versioned Detailed Recipes
  async listDetailedRecipes(req: Request, res: Response): Promise<void> {
    const includeArchived = req.query.includeArchived === 'true';
    const recipes = await getStore().listDetailedRecipes(includeArchived);
    sendSuccess(res, recipes, 200);
  },

  async createDetailedRecipe(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = detailedRecipeCreateSchema.parse(req.body);
    const created = await getStore().createDetailedRecipe(parsed, actorUserId);
    sendSuccess(res, created, 201);
  },

  async updateDetailedRecipeMeta(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_RECIPE_ID', 'Recipe ID is required.');
    }
    const parsed = detailedRecipeMetaUpdateSchema.parse(req.body);
    const updated = await getStore().updateDetailedRecipeMeta(id, parsed, actorUserId);
    sendSuccess(res, updated, 200);
  },

  async createRecipeVersion(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_RECIPE_ID', 'Recipe ID is required.');
    }
    const parsed = recipeVersionCreateSchema.parse(req.body);
    const updated = await getStore().createRecipeVersion(id, parsed, actorUserId);
    sendSuccess(res, updated, 201);
  },

  async activateRecipeVersion(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    const versionId = String(req.params.versionId || '').trim();
    if (!id || !versionId) {
      throw new AppError(400, 'INVALID_RECIPE_ID', 'Recipe ID and Version ID are required.');
    }
    const updated = await getStore().activateRecipeVersion(id, versionId, actorUserId);
    sendSuccess(res, updated, 200);
  },

  async duplicateDetailedRecipe(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_RECIPE_ID', 'Recipe ID is required.');
    }
    const parsed = recipeDuplicateSchema.parse(req.body || {});
    const created = await getStore().duplicateDetailedRecipe(id, parsed, actorUserId);
    sendSuccess(res, created, 201);
  },

  // Notifications & Activity Logs
  async listNotifications(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const items = await getStore().listNotifications(actorUserId);
    sendSuccess(res, items, 200);
  },

  async markNotificationRead(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_NOTIFICATION_ID', 'Notification ID is required.');
    }
    await getStore().markNotificationRead(id, actorUserId);
    sendSuccess(res, { read: true }, 200);
  },

  async markAllNotificationsRead(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    await getStore().markAllNotificationsRead(actorUserId);
    sendSuccess(res, { readAll: true }, 200);
  },

  async listActivityLogs(req: Request, res: Response): Promise<void> {
    const module =
      typeof req.query.module === 'string' && req.query.module.trim()
        ? req.query.module.trim()
        : undefined;
    const entityType =
      typeof req.query.entityType === 'string' && req.query.entityType.trim()
        ? req.query.entityType.trim()
        : undefined;
    const action =
      typeof req.query.action === 'string' && req.query.action.trim()
        ? req.query.action.trim()
        : undefined;
    const actorUserId =
      typeof req.query.actorUserId === 'string' && req.query.actorUserId.trim()
        ? req.query.actorUserId.trim()
        : undefined;
    const search =
      typeof req.query.search === 'string' && req.query.search.trim()
        ? req.query.search.trim()
        : undefined;
    const dateFrom =
      typeof req.query.dateFrom === 'string' && req.query.dateFrom.trim()
        ? req.query.dateFrom.trim()
        : undefined;
    const dateTo =
      typeof req.query.dateTo === 'string' && req.query.dateTo.trim()
        ? req.query.dateTo.trim()
        : undefined;
    const limit =
      typeof req.query.limit === 'string'
        ? Math.min(200, Math.max(1, Number(req.query.limit) || 100))
        : 100;
    const offset =
      typeof req.query.offset === 'string' ? Math.max(0, Number(req.query.offset) || 0) : 0;

    const { items, total } = await getStore().listActivityLogsPaginated({
      module,
      entityType,
      action,
      actorUserId,
      search,
      dateFrom,
      dateTo,
      limit,
      offset,
    });
    sendSuccess(res, items, 200, { total, limit, offset });
  },

  // Reports
  async getReports(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const dateFrom =
      typeof req.query.dateFrom === 'string' && req.query.dateFrom.trim()
        ? req.query.dateFrom.trim()
        : undefined;
    const dateTo =
      typeof req.query.dateTo === 'string' && req.query.dateTo.trim()
        ? req.query.dateTo.trim()
        : undefined;
    const reportDate =
      typeof req.query.reportDate === 'string' && req.query.reportDate.trim()
        ? req.query.reportDate.trim()
        : undefined;
    const dataScope = parseDataScope(req.query.dataScope) || 'all';
    const groupByParam = req.query.groupBy;
    const groupBy =
      groupByParam === 'weekly' || groupByParam === 'monthly' ? groupByParam : 'daily';

    const report = await adminService.generateReports(
      { dateFrom, dateTo, groupBy, dataScope, reportDate },
      req.authUser.roles
    );
    sendSuccess(res, report, 200);
  },

  // Expenses, Register Sessions, Cash Movements & Daily Closing
  async listExpenses(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const dateFrom =
      typeof req.query.dateFrom === 'string' && req.query.dateFrom.trim()
        ? req.query.dateFrom.trim()
        : undefined;
    const dateTo =
      typeof req.query.dateTo === 'string' && req.query.dateTo.trim()
        ? req.query.dateTo.trim()
        : undefined;
    const paymentCategory =
      typeof req.query.paymentCategory === 'string' && req.query.paymentCategory.trim()
        ? (req.query.paymentCategory.trim() as PaymentCategory)
        : undefined;
    const category =
      typeof req.query.category === 'string' && req.query.category.trim()
        ? (req.query.category.trim() as ExpenseCategory)
        : undefined;
    const dataScope = parseDataScope(req.query.dataScope);

    const items = await closingService.listExpenses(
      { dateFrom, dateTo, paymentCategory, category, dataScope },
      req.authUser
    );
    sendSuccess(res, items, 200);
  },

  async createExpense(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const parsed = expenseCreateSchema.parse(req.body);
    const created = await closingService.createExpense(parsed, req.authUser);
    sendSuccess(res, created, 201);
  },

  async listCashierSessions(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const businessDate =
      typeof req.query.businessDate === 'string' && req.query.businessDate.trim()
        ? req.query.businessDate.trim()
        : undefined;
    const dataScope = parseDataScope(req.query.dataScope);
    const items = await closingService.listSessions({ businessDate, dataScope }, req.authUser);
    sendSuccess(res, items, 200);
  },

  async openCashierSession(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const parsed = cashierSessionOpenSchema.parse(req.body);
    const created = await closingService.openSession(parsed, req.authUser);
    sendSuccess(res, created, 201);
  },

  async listCashMovements(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const sessionId =
      typeof req.query.sessionId === 'string' && req.query.sessionId.trim()
        ? req.query.sessionId.trim()
        : undefined;
    const businessDate =
      typeof req.query.businessDate === 'string' && req.query.businessDate.trim()
        ? req.query.businessDate.trim()
        : undefined;
    const dataScope = parseDataScope(req.query.dataScope);
    const items = await closingService.listCashMovements(
      { sessionId, businessDate, dataScope },
      req.authUser
    );
    sendSuccess(res, items, 200);
  },

  async createCashMovement(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const parsed = cashMovementCreateSchema.parse(req.body);
    const created = await closingService.createCashMovement(parsed, req.authUser);
    sendSuccess(res, created, 201);
  },

  async getLiveClosingPreview(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const businessDate =
      typeof req.query.businessDate === 'string' && req.query.businessDate.trim()
        ? req.query.businessDate.trim()
        : undefined;
    const sessionId =
      typeof req.query.sessionId === 'string' && req.query.sessionId.trim()
        ? req.query.sessionId.trim()
        : undefined;
    const dataScope = parseDataScope(req.query.dataScope);
    const preview = await closingService.getLiveClosingPreview(
      { businessDate, sessionId, dataScope },
      req.authUser
    );
    sendSuccess(res, preview, 200);
  },

  async listClosingReports(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const businessDate =
      typeof req.query.businessDate === 'string' && req.query.businessDate.trim()
        ? req.query.businessDate.trim()
        : undefined;
    const status =
      typeof req.query.status === 'string' && req.query.status.trim()
        ? (req.query.status.trim() as ClosingReportStatus)
        : undefined;
    const dataScope = parseDataScope(req.query.dataScope);
    const reports = await closingService.listClosingReports(
      { businessDate, status, dataScope },
      req.authUser
    );
    sendSuccess(res, reports, 200);
  },

  async generateClosingDraft(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const parsed = closingGenerateSchema.parse(req.body || {});
    const dataScope = parseDataScope(req.query.dataScope || req.body?.dataScope);
    const report = await closingService.generateClosingDraft(
      {
        businessDate: parsed.businessDate,
        sessionId: parsed.sessionId ?? null,
        cashierNotes: parsed.cashierNotes ?? null,
        dataScope,
      },
      req.authUser
    );
    sendSuccess(res, report, 201);
  },

  async submitClosingReport(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const closingId = String(req.params.id || '').trim();
    if (!closingId) {
      throw new AppError(400, 'INVALID_CLOSING_ID', 'Closing report ID is required.');
    }
    const parsed = closingSubmitSchema.parse(req.body);
    const report = await closingService.submitClosingReport(
      {
        closingId,
        actualCountedCashEtb: parsed.actualCountedCashEtb,
        cashierNotes: parsed.cashierNotes ?? null,
      },
      req.authUser
    );
    sendSuccess(res, report, 200);
  },

  async reviewClosingReport(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const closingId = String(req.params.id || '').trim();
    if (!closingId) {
      throw new AppError(400, 'INVALID_CLOSING_ID', 'Closing report ID is required.');
    }
    const parsed = closingReviewSchema.parse(req.body);
    const report = await closingService.reviewClosingReport(
      {
        closingId,
        decision: parsed.decision,
        reviewNotes: parsed.reviewNotes ?? null,
      },
      req.authUser
    );
    sendSuccess(res, report, 200);
  },

  async authorizeFinancialAdjustment(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const closingId = String(req.params.id || '').trim();
    if (!closingId) {
      throw new AppError(400, 'INVALID_CLOSING_ID', 'Closing report ID is required.');
    }
    const parsed = financialAdjustmentCreateSchema.parse(req.body);
    const report = await closingService.authorizeAdjustment(
      {
        closingId,
        adjustmentType: parsed.adjustmentType,
        amountEtb: parsed.amountEtb,
        reason: parsed.reason,
      },
      req.authUser
    );
    sendSuccess(res, report, 201);
  },

  async getProviderTransactionsDrilldown(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const dateFrom =
      typeof req.query.dateFrom === 'string' && req.query.dateFrom.trim()
        ? req.query.dateFrom.trim()
        : undefined;
    const dateTo =
      typeof req.query.dateTo === 'string' && req.query.dateTo.trim()
        ? req.query.dateTo.trim()
        : undefined;
    const providerId =
      typeof req.query.providerId === 'string' && req.query.providerId.trim()
        ? req.query.providerId.trim()
        : undefined;
    const providerCode =
      typeof req.query.providerCode === 'string' && req.query.providerCode.trim()
        ? req.query.providerCode.trim()
        : undefined;
    const category =
      typeof req.query.category === 'string' && req.query.category.trim()
        ? (req.query.category.trim() as PaymentCategory)
        : undefined;
    const dataScope = parseDataScope(req.query.dataScope);

    const data = await closingService.getProviderTransactionsDrilldown(
      { dateFrom, dateTo, providerId, providerCode, category, dataScope },
      req.authUser
    );
    sendSuccess(res, data, 200);
  },

  // Demo Data Management (Owner / Super Admin Only)
  async getDemoDataStatus(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const status = await getStore().getDemoDataStatus();
    sendSuccess(res, status, 200);
  },

  async generateDemoData(req: Request, res: Response): Promise<void> {
    if (!req.authUser || !req.authUser.roles.some((r) => DEMO_MANAGE_ROLES.includes(r))) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only Owner / Super Admin may generate demonstration data.'
      );
    }
    const parsed = demoDataGenerateSchema.parse(req.body || {});
    const status = await getStore().generateDemoData(parsed, req.authUser.id);
    sendSuccess(res, status, 201);
  },

  async resetDemoData(req: Request, res: Response): Promise<void> {
    if (!req.authUser || !req.authUser.roles.some((r) => DEMO_MANAGE_ROLES.includes(r))) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only Owner / Super Admin may reset demonstration data.'
      );
    }
    const status = await getStore().resetDemoData(req.authUser.id);
    sendSuccess(res, status, 200);
  },

  // CMS & Settings
  async getCmsOverview(_req: Request, res: Response): Promise<void> {
    const store = getStore();
    const [publicSettings, categories, products] = await Promise.all([
      store.getPublicSettings(),
      store.listCategories(true),
      store.listProducts({ includeArchived: false }),
    ]);
    sendSuccess(res, { publicSettings, categories, products }, 200);
  },

  async updateCms(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = cmsUpdateSchema.parse(req.body);
    const result = await adminService.updateCmsContent(parsed, actorUserId);
    sendSuccess(res, result, 200);
  },

  async listSettings(_req: Request, res: Response): Promise<void> {
    const settings = await getStore().listAllSettings();
    sendSuccess(res, settings, 200);
  },

  async upsertSetting(req: Request, res: Response): Promise<void> {
    const actorUserId = requireActorId(req);
    const parsed = settingUpsertSchema.parse(req.body);
    const settingValue =
      parsed.settingKey === 'opening_hours'
        ? (openingHoursConfigSchema.parse(parsed.settingValue) as unknown as Record<string, unknown>)
        : parsed.settingKey === 'legal_settings'
        ? (legalSettingsSchema.parse(parsed.settingValue) as unknown as Record<string, unknown>)
        : parsed.settingValue;
    const saved = await getStore().upsertSetting(
      {
        settingKey: parsed.settingKey,
        settingValue,
        isPublic:
          parsed.settingKey === 'opening_hours' || parsed.settingKey === 'legal_settings'
            ? true
            : (parsed.isPublic ?? false),
        description: parsed.description ?? null,
      },
      actorUserId
    );
    sendSuccess(res, saved, 200);
  },
};
