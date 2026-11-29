export type DataProviderMode = 'rest_api' | 'development_sample';

export interface ApiConfiguration {
  mode: DataProviderMode;
  restApiBaseUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  requestTimeoutMs: number;
}

const env =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env
    : ({} as Record<string, string | undefined>);

export const API_CONFIG: ApiConfiguration = {
  mode: 'rest_api',
  restApiBaseUrl: (env.VITE_API_BASE_URL || '/api').replace(/\/+$/, ''),
  supabaseUrl: env.VITE_SUPABASE_URL || '',
  supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY || '',
  requestTimeoutMs: 12000,
};

export const API_ENDPOINTS = {
  health: '/health',
  categories: '/categories',
  products: '/products',
  productsByCategory: (categoryId: string) =>
    `/products/category/${encodeURIComponent(categoryId)}`,
  productByIdOrSlug: (idOrSlug: string) => `/products/${encodeURIComponent(idOrSlug)}`,
  productImageUpload: (id: string) => `/products/${encodeURIComponent(id)}/image`,
  orders: '/orders',
  myOrders: '/orders/my',
  orderById: (id: string) => `/orders/${encodeURIComponent(id)}`,
  orderStatus: (id: string) => `/orders/${encodeURIComponent(id)}/status`,
  trackOrder: (trackingToken: string) =>
    `/orders/track/${encodeURIComponent(trackingToken)}`,
  customers: '/customers',
  customerById: (id: string) => `/customers/${encodeURIComponent(id)}`,
  paymentProviders: '/payment-providers',
  payments: '/payments',
  paymentVerify: (id: string) => `/payments/${encodeURIComponent(id)}/verify`,
  paymentRefund: (id: string) => `/payments/${encodeURIComponent(id)}/refund`,
  authRegister: '/auth/register',
  authLogin: '/auth/login',
  authLogout: '/auth/logout',
  authSession: '/auth/session',
  authResetPassword: '/auth/reset-password',
  profile: '/profile',
  businessProfile: '/settings/public',
  newsletterSubscribe: '/newsletter/subscribe',
  newsletterUnsubscribe: '/newsletter/unsubscribe',
  contactInquiry: '/contact',

  // Build 3 & Ethiopian Payments / Daily Closing Endpoints
  adminPermissions: '/admin/permissions',
  adminDashboard: '/admin/dashboard',
  adminProducts: '/admin/products',
  adminProductById: (id: string) => `/admin/products/${encodeURIComponent(id)}`,
  adminCategories: '/admin/categories',
  adminCategoryById: (id: string) => `/admin/categories/${encodeURIComponent(id)}`,
  adminCategoryImageUpload: (id: string) =>
    `/admin/categories/${encodeURIComponent(id)}/image`,
  promotionsValidate: '/promotions/validate',
  adminPaymentProviders: '/admin/payment-providers',
  adminPaymentProviderById: (id: string) =>
    `/admin/payment-providers/${encodeURIComponent(id)}`,
  adminPayments: '/admin/payments',
  adminPaymentRefunds: '/admin/payment-refunds',
  adminCustomers: '/admin/customers',
  adminCustomersAssociate: '/admin/customers/associate',
  adminCustomerOrders: (id: string) => `/admin/customers/${encodeURIComponent(id)}/orders`,
  adminStaff: '/admin/staff',
  adminStaffById: (id: string) => `/admin/staff/${encodeURIComponent(id)}`,
  adminPromotions: '/admin/promotions',
  adminPromotionById: (id: string) => `/admin/promotions/${encodeURIComponent(id)}`,
  adminIngredientCategories: '/admin/inventory/categories',
  adminSuppliers: '/admin/inventory/suppliers',
  adminSupplierById: (id: string) =>
    `/admin/inventory/suppliers/${encodeURIComponent(id)}`,
  adminIngredients: '/admin/inventory/ingredients',
  adminIngredientById: (id: string) =>
    `/admin/inventory/ingredients/${encodeURIComponent(id)}`,
  adminInventoryTransactions: '/admin/inventory/transactions',
  adminRecipes: '/admin/recipes',
  adminRecipeById: (id: string) => `/admin/recipes/${encodeURIComponent(id)}`,
  adminDetailedRecipes: '/admin/recipes/detailed',
  adminDetailedRecipeById: (id: string) =>
    `/admin/recipes/detailed/${encodeURIComponent(id)}`,
  adminDetailedRecipeVersions: (id: string) =>
    `/admin/recipes/detailed/${encodeURIComponent(id)}/versions`,
  adminDetailedRecipeActivateVersion: (id: string, versionId: string) =>
    `/admin/recipes/detailed/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/activate`,
  adminDetailedRecipeDuplicate: (id: string) =>
    `/admin/recipes/detailed/${encodeURIComponent(id)}/duplicate`,
  adminNotifications: '/admin/notifications',
  adminNotificationRead: (id: string) =>
    `/admin/notifications/${encodeURIComponent(id)}/read`,
  adminNotificationsReadAll: '/admin/notifications/read-all',
  adminActivityLogs: '/admin/activity-logs',
  adminReports: '/admin/reports',
  adminExpenses: '/admin/expenses',
  adminClosingSessions: '/admin/closing/sessions',
  adminClosingCashMovements: '/admin/closing/cash-movements',
  adminClosingLive: '/admin/closing/live',
  adminClosingTransactions: '/admin/closing/transactions',
  adminClosingReports: '/admin/closing/reports',
  adminClosingGenerate: '/admin/closing/reports/generate',
  adminClosingSubmit: (id: string) =>
    `/admin/closing/reports/${encodeURIComponent(id)}/submit`,
  adminClosingReview: (id: string) =>
    `/admin/closing/reports/${encodeURIComponent(id)}/review`,
  adminClosingAdjustments: (id: string) =>
    `/admin/closing/reports/${encodeURIComponent(id)}/adjustments`,
  adminDemoStatus: '/admin/demo-data/status',
  adminDemoGenerate: '/admin/demo-data/generate',
  adminDemoReset: '/admin/demo-data/reset',
  adminCms: '/admin/cms',
  adminSettings: '/admin/settings',
  adminNewsletterSubscribers: '/admin/newsletter/subscribers',
  adminInquiries: '/admin/inquiries',
} as const;
