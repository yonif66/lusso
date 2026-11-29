import type React from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  Calculator,
  ChefHat,
  CreditCard,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Package,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Tag,
  UserCheck,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import type { AdminModuleKey } from '../../types/patisserie';

export type AdminSectionId =
  | 'dashboard'
  | 'orders'
  | 'menu'
  | 'inventoryProduction'
  | 'customersMarketing'
  | 'finance'
  | 'reports'
  | 'administration';

export type ReportSectionId =
  | 'overview'
  | 'sales'
  | 'orders'
  | 'products'
  | 'payments'
  | 'customers'
  | 'inventory'
  | 'finance';

export interface AdminTabDefinition {
  key: AdminModuleKey;
  label: string;
  description: string;
  path: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
}

export interface AdminSectionDefinition {
  id: AdminSectionId;
  label: string;
  title: string;
  subtitle: string;
  basePath: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  isConsolidated: boolean;
  tabs: AdminTabDefinition[];
}

export const REPORT_SECTION_IDS: ReportSectionId[] = [
  'overview',
  'sales',
  'orders',
  'products',
  'payments',
  'customers',
  'inventory',
  'finance',
];

export const ADMIN_SECTIONS: AdminSectionDefinition[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    title: 'Dashboard',
    subtitle: 'Business performance overview across orders, collections, and café operations.',
    basePath: '/admin',
    icon: LayoutDashboard,
    isConsolidated: false,
    tabs: [
      {
        key: 'dashboard',
        label: 'Dashboard',
        description: 'Live overview of sales, payments, daily closing, and operational alerts.',
        path: '/admin',
        icon: LayoutDashboard,
      },
    ],
  },
  {
    id: 'orders',
    label: 'Orders',
    title: 'Orders',
    subtitle: 'Manage customer orders, fulfillment queues, and preparation workflow.',
    basePath: '/admin/orders',
    icon: ShoppingBag,
    isConsolidated: false,
    tabs: [
      {
        key: 'orders',
        label: 'Orders',
        description: 'Customer order queue, fulfillment statuses, and item details.',
        path: '/admin/orders',
        icon: ShoppingBag,
      },
    ],
  },
  {
    id: 'menu',
    label: 'Menu',
    title: 'Menu Management',
    subtitle: 'Manage boutique pastry products, pricing, availability, and menu categories.',
    basePath: '/admin/menu',
    icon: UtensilsCrossed,
    isConsolidated: true,
    tabs: [
      {
        key: 'products',
        label: 'Products',
        description: 'Catalogue items, variants, pricing in ETB, photography, and stock availability.',
        path: '/admin/menu/products',
        icon: Package,
      },
      {
        key: 'categories',
        label: 'Categories',
        description: 'Menu collections, display order, descriptions, and category imagery.',
        path: '/admin/menu/categories',
        icon: FolderKanban,
      },
    ],
  },
  {
    id: 'inventoryProduction',
    label: 'Inventory & Production',
    title: 'Inventory & Production',
    subtitle: 'Track ingredient stock levels, suppliers, movements, and versioned pastry recipes.',
    basePath: '/admin/operations',
    icon: Boxes,
    isConsolidated: true,
    tabs: [
      {
        key: 'inventory',
        label: 'Inventory',
        description: 'Ingredients, reorder thresholds, stock movements, and supplier records.',
        path: '/admin/operations/inventory',
        icon: Boxes,
      },
      {
        key: 'recipes',
        label: 'Recipes',
        description: 'Versioned pastry recipes, ingredient costing, yields, and preparation guides.',
        path: '/admin/operations/recipes',
        icon: ChefHat,
      },
    ],
  },
  {
    id: 'customersMarketing',
    label: 'Customers & Marketing',
    title: 'Customers & Marketing',
    subtitle: 'Manage guest profiles, order history, and promotional discount campaigns.',
    basePath: '/admin/customers-marketing',
    icon: Users,
    isConsolidated: true,
    tabs: [
      {
        key: 'customers',
        label: 'Customers',
        description: 'Registered and guest customer profiles, segments, and order history.',
        path: '/admin/customers-marketing/customers',
        icon: Users,
      },
      {
        key: 'promotions',
        label: 'Promotions',
        description: 'Discount codes, campaign schedules, eligibility rules, and redemption metrics.',
        path: '/admin/customers-marketing/promotions',
        icon: Tag,
      },
    ],
  },
  {
    id: 'finance',
    label: 'Finance',
    title: 'Finance',
    subtitle: 'Reconcile cash vs electronic collections, verify bank/mobile transfers, and close registers.',
    basePath: '/admin/finance',
    icon: Wallet,
    isConsolidated: true,
    tabs: [
      {
        key: 'payments',
        label: 'Payments',
        description: 'Cash, CBE, Awash Bank, Telebirr & custom provider ledger, verification, and refunds.',
        path: '/admin/finance/payments',
        icon: CreditCard,
      },
      {
        key: 'closing',
        label: 'Daily Closing',
        description: 'Cashier shifts, operating expenses, cash drawer drops, and daily closing sign-off.',
        path: '/admin/finance/closing',
        icon: Calculator,
      },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    title: 'Reports & Analytics',
    subtitle: 'Monitor sales, payments, customers, inventory, and financial performance.',
    basePath: '/admin/reports',
    icon: BarChart3,
    isConsolidated: false,
    tabs: [
      {
        key: 'reports',
        label: 'Reports',
        description: 'Monitor sales, payments, customers, inventory, and financial performance.',
        path: '/admin/reports',
        icon: BarChart3,
      },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    title: 'Administration',
    subtitle: 'Manage staff roles, storefront content, system settings, and immutable audit logs.',
    basePath: '/admin/administration',
    icon: ShieldCheck,
    isConsolidated: true,
    tabs: [
      {
        key: 'staff',
        label: 'Staff & Permissions',
        description: 'Staff accounts, role assignments, and permission governance.',
        path: '/admin/administration/staff',
        icon: ShieldCheck,
      },
      {
        key: 'content',
        label: 'Content Management',
        description: 'Storefront editorial copy, contact details, featured items, and announcement bar.',
        path: '/admin/administration/content',
        icon: FileText,
      },
      {
        key: 'activityLogs',
        label: 'Activity Logs',
        description: 'Immutable operational audit trail across staff actions and approvals.',
        path: '/admin/administration/activity-logs',
        icon: UserCheck,
      },
      {
        key: 'settings',
        label: 'Settings',
        description: 'Business hours, fulfillment configuration, payment providers, and demo controls.',
        path: '/admin/administration/settings',
        icon: Settings,
      },
    ],
  },
];

export const NOTIFICATIONS_NAV_META = {
  key: 'notifications' as AdminModuleKey,
  label: 'Notifications',
  title: 'Notifications',
  subtitle: 'Operational alerts, pending payment verifications, and low-stock reminders.',
  path: '/admin/notifications',
  icon: Bell,
};

export function findSectionByModule(moduleKey: AdminModuleKey): AdminSectionDefinition | null {
  return ADMIN_SECTIONS.find((sec) => sec.tabs.some((t) => t.key === moduleKey)) || null;
}

export function getModulePath(moduleKey: AdminModuleKey, reportSection?: ReportSectionId): string {
  if (moduleKey === 'notifications') return NOTIFICATIONS_NAV_META.path;
  if (moduleKey === 'reports') {
    return reportSection && reportSection !== 'overview'
      ? `/admin/reports/${reportSection}`
      : '/admin/reports';
  }
  for (const sec of ADMIN_SECTIONS) {
    const found = sec.tabs.find((t) => t.key === moduleKey);
    if (found) return found.path;
  }
  return '/admin';
}

export function getPageHeaderMeta(moduleKey: AdminModuleKey): {
  title: string;
  subtitle: string;
  activeTabLabel?: string;
} {
  if (moduleKey === 'notifications') {
    return {
      title: NOTIFICATIONS_NAV_META.title,
      subtitle: NOTIFICATIONS_NAV_META.subtitle,
    };
  }
  const sec = findSectionByModule(moduleKey) || ADMIN_SECTIONS[0];
  const tab = sec.tabs.find((t) => t.key === moduleKey);
  return {
    title: sec.title,
    subtitle: sec.subtitle,
    activeTabLabel: sec.isConsolidated ? tab?.label : undefined,
  };
}

export function parseAdminPathname(pathname: string): {
  moduleKey: AdminModuleKey | null;
  sectionId: AdminSectionId | null;
  reportSection: ReportSectionId | null;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/admin') {
    return { moduleKey: 'dashboard', sectionId: 'dashboard', reportSection: null };
  }
  if (clean === '/admin/notifications') {
    return { moduleKey: 'notifications', sectionId: null, reportSection: null };
  }
  if (clean === '/admin/orders') {
    return { moduleKey: 'orders', sectionId: 'orders', reportSection: null };
  }

  // Reports + sub-sections
  if (clean === '/admin/reports') {
    return { moduleKey: 'reports', sectionId: 'reports', reportSection: 'overview' };
  }
  if (clean.startsWith('/admin/reports/')) {
    const sub = clean.slice('/admin/reports/'.length).toLowerCase() as ReportSectionId;
    return {
      moduleKey: 'reports',
      sectionId: 'reports',
      reportSection: REPORT_SECTION_IDS.includes(sub) ? sub : 'overview',
    };
  }

  // Consolidated section roots & child paths (+ legacy aliases)
  if (clean === '/admin/menu' || clean === '/admin/menu/products' || clean === '/admin/products') {
    return { moduleKey: 'products', sectionId: 'menu', reportSection: null };
  }
  if (clean === '/admin/menu/categories' || clean === '/admin/categories') {
    return { moduleKey: 'categories', sectionId: 'menu', reportSection: null };
  }

  if (
    clean === '/admin/operations' ||
    clean === '/admin/operations/inventory' ||
    clean === '/admin/inventory-production' ||
    clean === '/admin/inventory'
  ) {
    return { moduleKey: 'inventory', sectionId: 'inventoryProduction', reportSection: null };
  }
  if (
    clean === '/admin/operations/recipes' ||
    clean === '/admin/inventory-production/recipes' ||
    clean === '/admin/recipes'
  ) {
    return { moduleKey: 'recipes', sectionId: 'inventoryProduction', reportSection: null };
  }

  if (
    clean === '/admin/customers-marketing' ||
    clean === '/admin/customers-marketing/customers' ||
    clean === '/admin/customers'
  ) {
    return { moduleKey: 'customers', sectionId: 'customersMarketing', reportSection: null };
  }
  if (
    clean === '/admin/customers-marketing/promotions' ||
    clean === '/admin/promotions'
  ) {
    return { moduleKey: 'promotions', sectionId: 'customersMarketing', reportSection: null };
  }

  if (
    clean === '/admin/finance' ||
    clean === '/admin/finance/payments' ||
    clean === '/admin/payments'
  ) {
    return { moduleKey: 'payments', sectionId: 'finance', reportSection: null };
  }
  if (clean === '/admin/finance/closing' || clean === '/admin/closing') {
    return { moduleKey: 'closing', sectionId: 'finance', reportSection: null };
  }

  if (
    clean === '/admin/administration' ||
    clean === '/admin/administration/staff' ||
    clean === '/admin/staff'
  ) {
    return { moduleKey: 'staff', sectionId: 'administration', reportSection: null };
  }
  if (clean === '/admin/administration/content' || clean === '/admin/content') {
    return { moduleKey: 'content', sectionId: 'administration', reportSection: null };
  }
  if (
    clean === '/admin/administration/activity-logs' ||
    clean === '/admin/activity-logs'
  ) {
    return { moduleKey: 'activityLogs', sectionId: 'administration', reportSection: null };
  }
  if (clean === '/admin/administration/settings' || clean === '/admin/settings') {
    return { moduleKey: 'settings', sectionId: 'administration', reportSection: null };
  }

  return { moduleKey: null, sectionId: null, reportSection: null };
}

export function resolveAuthorizedAdminRoute(
  pathname: string,
  allowedModules: AdminModuleKey[]
): {
  moduleKey: AdminModuleKey;
  canonicalPath: string;
  reportSection: ReportSectionId;
} {
  const parsed = parseAdminPathname(pathname);
  const defaultReportSection = parsed.reportSection || 'overview';

  if (parsed.moduleKey && allowedModules.includes(parsed.moduleKey)) {
    return {
      moduleKey: parsed.moduleKey,
      canonicalPath: getModulePath(parsed.moduleKey, defaultReportSection),
      reportSection: defaultReportSection,
    };
  }

  // If user requested a disallowed tab inside a consolidated section where they have another tab,
  // land them on the first allowed tab of that section.
  if (parsed.sectionId) {
    const sec = ADMIN_SECTIONS.find((s) => s.id === parsed.sectionId);
    const firstAllowedInSec = sec?.tabs.find((t) => allowedModules.includes(t.key));
    if (firstAllowedInSec) {
      return {
        moduleKey: firstAllowedInSec.key,
        canonicalPath: firstAllowedInSec.path,
        reportSection: 'overview',
      };
    }
  }

  const fallback = allowedModules[0] || 'dashboard';
  return {
    moduleKey: fallback,
    canonicalPath: getModulePath(fallback, 'overview'),
    reportSection: 'overview',
  };
}
