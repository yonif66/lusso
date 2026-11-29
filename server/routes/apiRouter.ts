import { Router } from 'express';
import multer from 'multer';
import { adminController } from '../controllers/adminController.ts';
import { authController } from '../controllers/authController.ts';
import { customerController } from '../controllers/customerController.ts';
import { newsletterController } from '../controllers/newsletterController.ts';
import { orderController } from '../controllers/orderController.ts';
import { paymentController } from '../controllers/paymentController.ts';
import { productController } from '../controllers/productController.ts';
import { getStore } from '../db/index.ts';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { MAX_IMAGE_SIZE_BYTES } from '../services/productService.ts';
import {
  AUDIT_VIEW_ROLES,
  CLOSING_ACCESS_ROLES,
  CLOSING_APPROVE_ROLES,
  CLOSING_REVIEW_ROLES,
  CMS_MANAGE_ROLES,
  CUSTOMER_MANAGE_ROLES,
  DEMO_MANAGE_ROLES,
  INVENTORY_MANAGE_ROLES,
  ORDER_MANAGE_ROLES,
  PAYMENT_RECORD_ROLES,
  PAYMENT_REFUND_ROLES,
  PAYMENT_VERIFY_ROLES,
  PRODUCT_MANAGE_ROLES,
  PROMOTION_MANAGE_ROLES,
  PROVIDER_MANAGE_ROLES,
  RECIPE_VIEW_ROLES,
  REPORT_VIEW_ROLES,
  SETTINGS_MANAGE_ROLES,
  STAFF_MANAGE_ROLES,
  STAFF_ROLES,
  STAFF_VIEW_ROLES,
  sendSuccess,
} from '../types/domain.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
  },
});

export function createApiRouter(): Router {
  const router = Router();

  const authLoginLimiter = createRateLimiter({
    name: 'auth-login',
    windowMs: 10 * 60 * 1000,
    maxRequests: 25,
    message: 'Too many sign-in attempts from this network. Please wait a few minutes and try again.',
  });

  const authWriteLimiter = createRateLimiter({
    name: 'auth-write',
    windowMs: 15 * 60 * 1000,
    maxRequests: 20,
    message: 'Too many account requests from this network. Please wait briefly before retrying.',
  });

  const publicWriteLimiter = createRateLimiter({
    name: 'public-write',
    windowMs: 10 * 60 * 1000,
    maxRequests: 40,
    message: 'Too many submissions detected. Please wait a few minutes before submitting again.',
  });

  const publicLookupLimiter = createRateLimiter({
    name: 'public-lookup',
    windowMs: 5 * 60 * 1000,
    maxRequests: 80,
    message: 'Too many lookup requests. Please wait a moment and try again.',
  });

  // Health & Public Configuration
  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      const store = getStore();
      sendSuccess(res, {
        status: 'ok',
        service: 'lusso-pastry-api',
        dataStoreMode: store.mode,
        timestampIso: new Date().toISOString(),
      });
    })
  );

  router.get(
    '/settings/public',
    asyncHandler(async (_req, res) => {
      const settings = await getStore().getPublicSettings();
      sendSuccess(res, settings);
    })
  );

  // Public Newsletter & Contact Inquiries
  router.post(
    '/newsletter/subscribe',
    publicWriteLimiter,
    optionalAuth,
    asyncHandler(newsletterController.subscribe)
  );
  router.post(
    '/newsletter/unsubscribe',
    publicWriteLimiter,
    asyncHandler(newsletterController.unsubscribe)
  );
  router.post(
    '/contact',
    publicWriteLimiter,
    optionalAuth,
    asyncHandler(newsletterController.submitInquiry)
  );

  // Auth & Profile
  router.get('/auth/session', optionalAuth, asyncHandler(authController.getSession));
  router.post('/auth/register', authWriteLimiter, asyncHandler(authController.register));
  router.post('/auth/login', authLoginLimiter, asyncHandler(authController.login));
  router.post('/auth/logout', asyncHandler(authController.logout));
  router.post('/auth/reset-password', authWriteLimiter, asyncHandler(authController.resetPassword));
  router.get('/profile', requireAuth, asyncHandler(authController.getProfile));
  router.put('/profile', requireAuth, asyncHandler(authController.updateProfile));

  // Public Catalogue
  router.get('/categories', asyncHandler(productController.listCategories));
  router.get('/products', asyncHandler(productController.listProducts));
  router.get(
    '/products/category/:categoryId',
    asyncHandler(productController.listProductsByCategory)
  );
  router.get('/products/:id', asyncHandler(productController.getProduct));
  router.post(
    '/products/:id/image',
    requireAuth,
    requireRole(...PRODUCT_MANAGE_ROLES),
    upload.single('image'),
    asyncHandler(productController.uploadProductImage)
  );

  // Customers
  router.post('/customers', publicWriteLimiter, optionalAuth, asyncHandler(customerController.createCustomer));
  router.get('/customers/:id', requireAuth, asyncHandler(customerController.getCustomer));
  router.put('/customers/:id', requireAuth, asyncHandler(customerController.updateCustomer));

  // Promotions Public Validation & Orders
  router.post(
    '/promotions/validate',
    publicLookupLimiter,
    optionalAuth,
    asyncHandler(orderController.validatePromotion)
  );
  router.post('/orders', publicWriteLimiter, optionalAuth, asyncHandler(orderController.createOrder));
  router.get(
    '/orders/track/:trackingToken',
    publicLookupLimiter,
    asyncHandler(orderController.trackOrder)
  );
  router.get('/orders/my', requireAuth, asyncHandler(orderController.listMyOrders));
  router.get(
    '/orders',
    requireAuth,
    requireRole(...STAFF_ROLES),
    asyncHandler(orderController.listOrders)
  );
  router.get('/orders/:id', requireAuth, asyncHandler(orderController.getOrder));
  router.patch(
    '/orders/:id/status',
    requireAuth,
    requireRole(...ORDER_MANAGE_ROLES),
    asyncHandler(orderController.updateOrderStatus)
  );

  // Payment Providers & Manual Payments / Verification / Refunds (NO automated payment gateway)
  router.get('/payment-providers', asyncHandler(paymentController.listPublicProviders));
  router.post(
    '/payments',
    requireAuth,
    requireRole(...PAYMENT_RECORD_ROLES),
    asyncHandler(paymentController.recordPayment)
  );
  router.get('/payments/:id', requireAuth, asyncHandler(paymentController.getPayment));
  router.patch(
    '/payments/:id/verify',
    requireAuth,
    requireRole(...PAYMENT_VERIFY_ROLES),
    asyncHandler(paymentController.verifyPayment)
  );
  router.post(
    '/payments/:id/refund',
    requireAuth,
    requireRole(...PAYMENT_REFUND_ROLES),
    asyncHandler(paymentController.refundPayment)
  );

  // =========================================================================
  // BUILD 3 ADMIN API ROUTES (All protected by requireAuth + requireRole)
  // =========================================================================
  router.get(
    '/admin/permissions',
    requireAuth,
    requireRole(...STAFF_ROLES),
    asyncHandler(adminController.getPermissions)
  );
  router.get(
    '/admin/dashboard',
    requireAuth,
    requireRole(...STAFF_ROLES),
    asyncHandler(adminController.getDashboardOverview)
  );

  // Admin Products & Categories
  router.get(
    '/admin/products',
    requireAuth,
    requireRole(...PRODUCT_MANAGE_ROLES),
    asyncHandler(adminController.listProducts)
  );
  router.post(
    '/admin/products',
    requireAuth,
    requireRole(...PRODUCT_MANAGE_ROLES),
    asyncHandler(adminController.createProduct)
  );
  router.put(
    '/admin/products/:id',
    requireAuth,
    requireRole(...PRODUCT_MANAGE_ROLES),
    asyncHandler(adminController.updateProduct)
  );
  router.delete(
    '/admin/products/:id',
    requireAuth,
    requireRole(...PRODUCT_MANAGE_ROLES),
    asyncHandler(adminController.archiveOrDeleteProduct)
  );

  router.get(
    '/admin/categories',
    requireAuth,
    requireRole(...PRODUCT_MANAGE_ROLES),
    asyncHandler(adminController.listCategories)
  );
  router.post(
    '/admin/categories',
    requireAuth,
    requireRole(...PRODUCT_MANAGE_ROLES),
    asyncHandler(adminController.createCategory)
  );
  router.put(
    '/admin/categories/:id',
    requireAuth,
    requireRole(...PRODUCT_MANAGE_ROLES),
    asyncHandler(adminController.updateCategory)
  );
  router.delete(
    '/admin/categories/:id',
    requireAuth,
    requireRole(...PRODUCT_MANAGE_ROLES),
    asyncHandler(adminController.deleteCategory)
  );
  router.post(
    '/admin/categories/:id/image',
    requireAuth,
    requireRole(...PRODUCT_MANAGE_ROLES),
    upload.single('image'),
    asyncHandler(adminController.uploadCategoryImage)
  );

  // Admin Payments, Providers, Refunds & Customers
  router.get(
    '/admin/payment-providers',
    requireAuth,
    requireRole(...STAFF_ROLES),
    asyncHandler(paymentController.listAdminProviders)
  );
  router.post(
    '/admin/payment-providers',
    requireAuth,
    requireRole(...PROVIDER_MANAGE_ROLES),
    asyncHandler(paymentController.createProvider)
  );
  router.patch(
    '/admin/payment-providers/:id',
    requireAuth,
    requireRole(...PROVIDER_MANAGE_ROLES),
    asyncHandler(paymentController.updateProvider)
  );
  router.get(
    '/admin/payments',
    requireAuth,
    requireRole(...PAYMENT_VERIFY_ROLES),
    asyncHandler(adminController.listPayments)
  );
  router.get(
    '/admin/payment-refunds',
    requireAuth,
    requireRole(...PAYMENT_VERIFY_ROLES),
    asyncHandler(paymentController.listRefunds)
  );
  router.get(
    '/admin/customers',
    requireAuth,
    requireRole(...CUSTOMER_MANAGE_ROLES),
    asyncHandler(adminController.listCustomers)
  );
  router.get(
    '/admin/customers/:id/orders',
    requireAuth,
    requireRole(...CUSTOMER_MANAGE_ROLES),
    asyncHandler(adminController.listCustomerOrders)
  );
  router.post(
    '/admin/customers/associate',
    requireAuth,
    requireRole(...CUSTOMER_MANAGE_ROLES),
    asyncHandler(adminController.associateGuestCustomer)
  );

  // Staff & Permissions
  router.get(
    '/admin/staff',
    requireAuth,
    requireRole(...STAFF_VIEW_ROLES),
    asyncHandler(adminController.listStaff)
  );
  router.post(
    '/admin/staff',
    requireAuth,
    requireRole(...STAFF_MANAGE_ROLES),
    asyncHandler(adminController.createStaff)
  );
  router.patch(
    '/admin/staff/:id',
    requireAuth,
    requireRole(...STAFF_MANAGE_ROLES),
    asyncHandler(adminController.updateStaff)
  );

  // Promotions
  router.get(
    '/admin/promotions',
    requireAuth,
    requireRole(...PROMOTION_MANAGE_ROLES),
    asyncHandler(adminController.listPromotions)
  );
  router.post(
    '/admin/promotions',
    requireAuth,
    requireRole(...PROMOTION_MANAGE_ROLES),
    asyncHandler(adminController.createPromotion)
  );
  router.put(
    '/admin/promotions/:id',
    requireAuth,
    requireRole(...PROMOTION_MANAGE_ROLES),
    asyncHandler(adminController.updatePromotion)
  );
  router.delete(
    '/admin/promotions/:id',
    requireAuth,
    requireRole(...PROMOTION_MANAGE_ROLES),
    asyncHandler(adminController.deletePromotion)
  );

  // Inventory Categories, Suppliers, Ingredients & Recipes
  router.get(
    '/admin/inventory/categories',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.listIngredientCategories)
  );
  router.post(
    '/admin/inventory/categories',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.createIngredientCategory)
  );
  router.get(
    '/admin/inventory/suppliers',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.listSuppliers)
  );
  router.post(
    '/admin/inventory/suppliers',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.createSupplier)
  );
  router.put(
    '/admin/inventory/suppliers/:id',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.updateSupplier)
  );
  router.get(
    '/admin/inventory/ingredients',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.listIngredients)
  );
  router.post(
    '/admin/inventory/ingredients',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.createIngredient)
  );
  router.put(
    '/admin/inventory/ingredients/:id',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.updateIngredient)
  );
  router.get(
    '/admin/inventory/transactions',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.listInventoryTransactions)
  );
  router.post(
    '/admin/inventory/transactions',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.recordInventoryTransaction)
  );

  router.get(
    '/admin/recipes',
    requireAuth,
    requireRole(...RECIPE_VIEW_ROLES),
    asyncHandler(adminController.listRecipes)
  );
  router.post(
    '/admin/recipes',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.upsertRecipe)
  );
  router.delete(
    '/admin/recipes/:id',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.deleteRecipe)
  );

  // Versioned Detailed Recipes
  router.get(
    '/admin/recipes/detailed',
    requireAuth,
    requireRole(...RECIPE_VIEW_ROLES),
    asyncHandler(adminController.listDetailedRecipes)
  );
  router.post(
    '/admin/recipes/detailed',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.createDetailedRecipe)
  );
  router.patch(
    '/admin/recipes/detailed/:id',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.updateDetailedRecipeMeta)
  );
  router.post(
    '/admin/recipes/detailed/:id/versions',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.createRecipeVersion)
  );
  router.patch(
    '/admin/recipes/detailed/:id/versions/:versionId/activate',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.activateRecipeVersion)
  );
  router.post(
    '/admin/recipes/detailed/:id/duplicate',
    requireAuth,
    requireRole(...INVENTORY_MANAGE_ROLES),
    asyncHandler(adminController.duplicateDetailedRecipe)
  );

  // Notifications & Activity Logs
  router.get(
    '/admin/notifications',
    requireAuth,
    requireRole(...STAFF_ROLES),
    asyncHandler(adminController.listNotifications)
  );
  router.patch(
    '/admin/notifications/read-all',
    requireAuth,
    requireRole(...STAFF_ROLES),
    asyncHandler(adminController.markAllNotificationsRead)
  );
  router.patch(
    '/admin/notifications/:id/read',
    requireAuth,
    requireRole(...STAFF_ROLES),
    asyncHandler(adminController.markNotificationRead)
  );

  router.get(
    '/admin/activity-logs',
    requireAuth,
    requireRole(...AUDIT_VIEW_ROLES),
    asyncHandler(adminController.listActivityLogs)
  );

  // Reports
  router.get(
    '/admin/reports',
    requireAuth,
    requireRole(...REPORT_VIEW_ROLES),
    asyncHandler(adminController.getReports)
  );

  // Expenses, Daily Cash Closing & Reconciliation
  router.get(
    '/admin/expenses',
    requireAuth,
    requireRole(...CLOSING_ACCESS_ROLES),
    asyncHandler(adminController.listExpenses)
  );
  router.post(
    '/admin/expenses',
    requireAuth,
    requireRole(...CLOSING_ACCESS_ROLES),
    asyncHandler(adminController.createExpense)
  );
  router.get(
    '/admin/closing/sessions',
    requireAuth,
    requireRole(...CLOSING_ACCESS_ROLES),
    asyncHandler(adminController.listCashierSessions)
  );
  router.post(
    '/admin/closing/sessions',
    requireAuth,
    requireRole(...CLOSING_ACCESS_ROLES),
    asyncHandler(adminController.openCashierSession)
  );
  router.get(
    '/admin/closing/cash-movements',
    requireAuth,
    requireRole(...CLOSING_ACCESS_ROLES),
    asyncHandler(adminController.listCashMovements)
  );
  router.post(
    '/admin/closing/cash-movements',
    requireAuth,
    requireRole(...CLOSING_ACCESS_ROLES),
    asyncHandler(adminController.createCashMovement)
  );
  router.get(
    '/admin/closing/live',
    requireAuth,
    requireRole(...CLOSING_ACCESS_ROLES),
    asyncHandler(adminController.getLiveClosingPreview)
  );
  router.get(
    '/admin/closing/transactions',
    requireAuth,
    requireRole(...CLOSING_ACCESS_ROLES),
    asyncHandler(adminController.getProviderTransactionsDrilldown)
  );
  router.get(
    '/admin/closing/reports',
    requireAuth,
    requireRole(...CLOSING_ACCESS_ROLES),
    asyncHandler(adminController.listClosingReports)
  );
  router.post(
    '/admin/closing/reports/generate',
    requireAuth,
    requireRole(...CLOSING_ACCESS_ROLES),
    asyncHandler(adminController.generateClosingDraft)
  );
  router.post(
    '/admin/closing/reports/:id/submit',
    requireAuth,
    requireRole(...CLOSING_ACCESS_ROLES),
    asyncHandler(adminController.submitClosingReport)
  );
  router.patch(
    '/admin/closing/reports/:id/review',
    requireAuth,
    requireRole(...CLOSING_REVIEW_ROLES),
    asyncHandler(adminController.reviewClosingReport)
  );
  router.post(
    '/admin/closing/reports/:id/adjustments',
    requireAuth,
    requireRole(...CLOSING_APPROVE_ROLES),
    asyncHandler(adminController.authorizeFinancialAdjustment)
  );

  // Demo Data Management
  router.get(
    '/admin/demo-data/status',
    requireAuth,
    requireRole(...STAFF_ROLES),
    asyncHandler(adminController.getDemoDataStatus)
  );
  router.post(
    '/admin/demo-data/generate',
    requireAuth,
    requireRole(...DEMO_MANAGE_ROLES),
    asyncHandler(adminController.generateDemoData)
  );
  router.post(
    '/admin/demo-data/reset',
    requireAuth,
    requireRole(...DEMO_MANAGE_ROLES),
    asyncHandler(adminController.resetDemoData)
  );

  // Content Management & Settings
  router.get(
    '/admin/cms',
    requireAuth,
    requireRole(...CMS_MANAGE_ROLES),
    asyncHandler(adminController.getCmsOverview)
  );
  router.put(
    '/admin/cms',
    requireAuth,
    requireRole(...CMS_MANAGE_ROLES),
    asyncHandler(adminController.updateCms)
  );

  router.get(
    '/admin/settings',
    requireAuth,
    requireRole(...SETTINGS_MANAGE_ROLES),
    asyncHandler(adminController.listSettings)
  );
  router.put(
    '/admin/settings',
    requireAuth,
    requireRole(...SETTINGS_MANAGE_ROLES),
    asyncHandler(adminController.upsertSetting)
  );

  router.get(
    '/admin/newsletter/subscribers',
    requireAuth,
    requireRole(...CMS_MANAGE_ROLES),
    asyncHandler(newsletterController.listSubscribers)
  );

  router.get(
    '/admin/inquiries',
    requireAuth,
    requireRole(...CMS_MANAGE_ROLES),
    asyncHandler(newsletterController.listInquiries)
  );

  return router;
}
