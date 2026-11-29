import type { AdminModuleKey, NotificationRecord } from '../../types/patisserie';

const MODULE_LABELS: Record<AdminModuleKey, string> = {
  dashboard: 'Dashboard',
  orders: 'Orders',
  products: 'Menu & Catalog',
  categories: 'Categories',
  inventory: 'Inventory',
  recipes: 'Recipes & Costing',
  customers: 'Customers',
  payments: 'Payments & Providers',
  closing: 'Daily Cash Closing',
  promotions: 'Promotions',
  reports: 'Reports & Analytics',
  staff: 'Staff & Roles',
  notifications: 'Notifications Center',
  activityLogs: 'Activity Logs',
  content: 'Content & Inquiries',
  settings: 'Settings',
};

export interface NotificationNavigationTarget {
  targetModule: AdminModuleKey;
  authorized: boolean;
  deniedMessage?: string;
  orderReference?: string;
  searchQuery?: string;
  businessDate?: string;
}

export function resolveNotificationNavigation(
  notification: Pick<NotificationRecord, 'title' | 'body'>,
  allowedModules: AdminModuleKey[]
): NotificationNavigationTarget {
  const title = notification.title || '';
  const body = notification.body || '';
  const combined = `${title} ${body}`;

  const orderRefMatch = combined.match(/\b(LSO-[A-Z0-9-]+)\b/i);
  const orderReference = orderRefMatch ? orderRefMatch[1].toUpperCase() : undefined;
  const dateMatch = combined.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const businessDate = dateMatch ? dateMatch[1] : undefined;
  const skuMatch = combined.match(/\(((?:DEMO-)?ING-[A-Z0-9-]+)\)/i);
  const insufficientMatch = body.match(/\bof\s+(.+?)\s*\(available:/i);

  let targetModule: AdminModuleKey = 'notifications';
  let searchQuery: string | undefined;

  if (
    /daily closing|cash closing|register session|cash variance|cashier submitted|closing approved|closing rejected|closing correction/i.test(
      combined
    )
  ) {
    targetModule = 'closing';
  } else if (
    /\bpayment\b|refund|reversed|reversal|\bcbe\b|telebirr|awash|transfer verification|pending verification/i.test(
      combined
    )
  ) {
    targetModule = 'payments';
    searchQuery = orderReference;
  } else if (
    /low stock|out of stock|insufficient stock|reorder level|auto-deduct|\bingredient\b/i.test(
      combined
    )
  ) {
    targetModule = 'inventory';
    if (skuMatch?.[1]) {
      searchQuery = skuMatch[1].toUpperCase();
    } else if (insufficientMatch?.[1]) {
      searchQuery = insufficientMatch[1].trim();
    } else if (title.includes('·')) {
      searchQuery = title.split('·').slice(1).join('·').trim();
    }
  } else if (orderReference || /\bnew order\b|\border\b/i.test(combined)) {
    targetModule = 'orders';
    searchQuery = orderReference;
  } else if (/\brecipe\b|\bcosting\b/i.test(combined)) {
    targetModule = 'recipes';
  } else if (/\bcustomer\b/i.test(combined)) {
    targetModule = 'customers';
  } else if (/\bpromotion\b|\bcoupon\b|\bdiscount\b/i.test(combined)) {
    targetModule = 'promotions';
  } else if (/\bstaff\b|\brole\b/i.test(combined)) {
    targetModule = 'staff';
  } else if (/\binquiry\b|\bcontact\b|\bcms\b/i.test(combined)) {
    targetModule = 'content';
  } else if (/\bsetting\b|\bpolicy\b/i.test(combined)) {
    targetModule = 'settings';
  }

  const authorized = allowedModules.includes(targetModule);
  if (!authorized) {
    return {
      targetModule,
      authorized: false,
      deniedMessage: `Access restricted: your role does not have permission to open ${MODULE_LABELS[targetModule] || targetModule}.`,
      orderReference,
      searchQuery,
      businessDate,
    };
  }

  return {
    targetModule,
    authorized: true,
    orderReference,
    searchQuery,
    businessDate,
  };
}
