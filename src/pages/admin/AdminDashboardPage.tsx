import { useCallback, useEffect, useState } from 'react';
import { AdminAuthGate } from '../../components/admin/AdminAuthGate';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { AdminSectionTabs } from '../../components/admin/AdminSectionTabs';
import {
  type ReportSectionId,
  findSectionByModule,
  getModulePath,
  parseAdminPathname,
  resolveAuthorizedAdminRoute,
} from '../../components/admin/adminNavigation';
import { resolveNotificationNavigation } from '../../components/admin/notificationRouting';
import {
  ErrorBanner,
  ToastBanner,
} from '../../components/admin/AdminShared';
import { DashboardOverviewSkeleton, TableSkeleton } from '../../components/ui/Skeletons';
import { adminRepository } from '../../services/adminRepository';
import { useAuth } from '../../state/AuthContext';
import { useRouter } from '../../state/RouterContext';
import type {
  AdminModuleKey,
  DataScopeFilter,
  NotificationRecord,
  ProviderDistributionSlice,
} from '../../types/patisserie';
import { AdminCashClosingView } from './AdminCashClosingView';
import { AdminCategoriesView } from './AdminCategoriesView';
import { AdminContentSettingsView } from './AdminContentSettingsView';
import { AdminCustomersView } from './AdminCustomersView';
import { AdminInventoryRecipesView } from './AdminInventoryRecipesView';
import { AdminNotificationsLogsView } from './AdminNotificationsLogsView';
import { AdminOrdersView } from './AdminOrdersView';
import { AdminOverviewView } from './AdminOverviewView';
import { AdminPaymentsView } from './AdminPaymentsView';
import { AdminProductsView } from './AdminProductsView';
import { AdminPromotionsView } from './AdminPromotionsView';
import { AdminReportsView } from './AdminReportsView';
import { AdminStaffView } from './AdminStaffView';

function AdminConsoleInner() {
  const { user } = useAuth();
  const { pathname, navigate } = useRouter();

  const initialParsed = parseAdminPathname(pathname);
  const [allowedModules, setAllowedModules] = useState<AdminModuleKey[]>(['dashboard']);
  const [permsLoaded, setPermsLoaded] = useState(false);
  const [activeModule, setActiveModule] = useState<AdminModuleKey>(
    initialParsed.moduleKey || 'dashboard'
  );
  const [reportSection, setReportSection] = useState<ReportSectionId>(
    initialParsed.reportSection || 'overview'
  );
  const [loadingPerms, setLoadingPerms] = useState(true);
  const [permsError, setPermsError] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [globalSearch, setGlobalSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [inspectOrderId, setInspectOrderId] = useState<string | null>(null);
  const [inspectOrderRef, setInspectOrderRef] = useState<string | null>(null);
  const [paymentInitialSearch, setPaymentInitialSearch] = useState('');
  const [inventoryInitialSearch, setInventoryInitialSearch] = useState('');
  const [closingInitialDate, setClosingInitialDate] = useState<string | undefined>(undefined);
  const [paymentDrilldown, setPaymentDrilldown] = useState<{
    providerId?: string;
    providerName?: string;
    dataScope?: DataScopeFilter;
  } | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  const bootstrapConsole = useCallback(async () => {
    if (!user) return;
    setLoadingPerms(true);
    setPermsError(null);
    try {
      const [perms, notifs] = await Promise.all([
        adminRepository.getPermissions(),
        adminRepository.listNotifications(),
      ]);
      setAllowedModules(perms.allowedModules);
      setNotifications(notifs);
      setPermsLoaded(true);

      const resolved = resolveAuthorizedAdminRoute(pathname, perms.allowedModules);
      setActiveModule(resolved.moduleKey);
      setReportSection(resolved.reportSection);
      if (pathname.replace(/\/+$/, '') !== resolved.canonicalPath) {
        navigate(resolved.canonicalPath);
      }
    } catch (err) {
      setPermsError(
        err instanceof Error ? err.message : 'Unable to verify staff module permissions.'
      );
    } finally {
      setLoadingPerms(false);
    }
  }, [user, pathname, navigate]);

  useEffect(() => {
    if (!permsLoaded) {
      void bootstrapConsole();
    }
  }, [bootstrapConsole, permsLoaded]);

  // Re-bootstrap if user changes (e.g. sign out & sign in as another staff role)
  useEffect(() => {
    setPermsLoaded(false);
  }, [user?.id]);

  // Sync activeModule & reportSection on browser Back/Forward or direct URL changes
  useEffect(() => {
    if (!permsLoaded) return;
    const resolved = resolveAuthorizedAdminRoute(pathname, allowedModules);
    setActiveModule(resolved.moduleKey);
    setReportSection(resolved.reportSection);
    if (pathname.replace(/\/+$/, '') !== resolved.canonicalPath) {
      window.history.replaceState({}, '', resolved.canonicalPath);
    }
  }, [pathname, permsLoaded, allowedModules]);

  const navigateToModule = useCallback(
    (mod: AdminModuleKey, nextReportSection?: ReportSectionId) => {
      if (permsLoaded && !allowedModules.includes(mod)) {
        return;
      }
      const targetReportSection = nextReportSection || reportSection;
      setActiveModule(mod);
      if (nextReportSection) {
        setReportSection(nextReportSection);
      }
      setSubmittedSearch('');
      setGlobalSearch('');
      if (mod !== 'payments') {
        setPaymentDrilldown(null);
      }
      navigate(getModulePath(mod, targetReportSection));
    },
    [permsLoaded, allowedModules, reportSection, navigate]
  );

  const handleReportSectionChange = useCallback(
    (nextSection: ReportSectionId) => {
      setReportSection(nextSection);
      navigate(getModulePath('reports', nextSection));
    },
    [navigate]
  );

  const handleMarkAllRead = async () => {
    try {
      await adminRepository.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      showToast('success', 'All notifications marked as read.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to update notifications.');
    }
  };

  const handleNotificationSelect = useCallback(
    (notif: NotificationRecord) => {
      if (!notif.isRead) {
        setNotifications((prev) =>
          prev.map((item) => (item.id === notif.id ? { ...item, isRead: true } : item))
        );
        void adminRepository.markNotificationRead(notif.id).catch(() => {
          // Keep UI responsive; next fetch reconciles if transient error occurred
        });
      }

      const nav = resolveNotificationNavigation(notif, allowedModules);
      if (!nav.authorized) {
        showToast(
          'error',
          nav.deniedMessage || 'Your role does not have permission to access that section.'
        );
        return;
      }

      setSubmittedSearch('');
      setGlobalSearch('');
      setInspectOrderId(null);
      setInspectOrderRef(nav.targetModule === 'orders' ? nav.orderReference || null : null);
      setPaymentDrilldown(null);
      setPaymentInitialSearch(nav.targetModule === 'payments' ? nav.searchQuery || '' : '');
      setInventoryInitialSearch(nav.targetModule === 'inventory' ? nav.searchQuery || '' : '');
      setClosingInitialDate(nav.targetModule === 'closing' ? nav.businessDate : undefined);

      setActiveModule(nav.targetModule);
      navigate(getModulePath(nav.targetModule));
    },
    [allowedModules, navigate, showToast]
  );

  const handleGlobalSearchSubmit = () => {
    setSubmittedSearch(globalSearch);
    if (
      activeModule === 'orders' ||
      activeModule === 'products' ||
      activeModule === 'customers'
    ) {
      return;
    }
    if (allowedModules.includes('orders')) {
      setActiveModule('orders');
      navigate(getModulePath('orders'));
    } else if (allowedModules.includes('products')) {
      setActiveModule('products');
      navigate(getModulePath('products'));
    }
  };

  const handleInspectOrder = useCallback(
    (orderId: string) => {
      if (!allowedModules.includes('orders')) return;
      setInspectOrderId(orderId);
      setActiveModule('orders');
      navigate(getModulePath('orders'));
    },
    [allowedModules, navigate]
  );

  const handleSelectProviderDrilldown = useCallback(
    (slice: ProviderDistributionSlice, scope: DataScopeFilter) => {
      if (allowedModules.includes('payments')) {
        setPaymentDrilldown({
          providerId: slice.providerId || undefined,
          providerName: slice.providerName,
          dataScope: scope,
        });
        setActiveModule('payments');
        navigate(getModulePath('payments'));
      } else if (allowedModules.includes('closing')) {
        setActiveModule('closing');
        navigate(getModulePath('closing'));
      }
    },
    [allowedModules, navigate]
  );

  const activeSection = findSectionByModule(activeModule);

  const renderModule = () => {
    if (loadingPerms) {
      return activeModule === 'dashboard' ? (
        <DashboardOverviewSkeleton />
      ) : (
        <TableSkeleton rows={6} columns={5} />
      );
    }
    if (permsError) {
      return <ErrorBanner message={permsError} onRetry={() => void bootstrapConsole()} />;
    }

    if (!allowedModules.includes(activeModule)) {
      return (
        <ErrorBanner
          message="Your role does not have permission to access this module."
          onRetry={() => navigateToModule(allowedModules[0] || 'dashboard')}
        />
      );
    }

    switch (activeModule) {
      case 'dashboard':
        return (
          <AdminOverviewView
            allowedModules={allowedModules}
            onNavigateModule={(mod) => navigateToModule(mod)}
            onInspectOrder={handleInspectOrder}
            onSelectProviderDrilldown={handleSelectProviderDrilldown}
          />
        );
      case 'orders':
        return (
          <AdminOrdersView
            initialOrderId={inspectOrderId}
            initialOrderRef={inspectOrderRef}
            initialSearch={submittedSearch}
            onClearInitialOrder={() => setInspectOrderId(null)}
            onClearInitialOrderRef={() => setInspectOrderRef(null)}
            onToast={showToast}
          />
        );
      case 'products':
        return <AdminProductsView initialSearch={submittedSearch} onToast={showToast} />;
      case 'categories':
        return <AdminCategoriesView onToast={showToast} />;
      case 'inventory':
        return (
          <AdminInventoryRecipesView
            mode="inventory"
            initialSearch={inventoryInitialSearch}
            onClearInitialSearch={() => setInventoryInitialSearch('')}
            onToast={showToast}
          />
        );
      case 'recipes':
        return <AdminInventoryRecipesView mode="recipes" onToast={showToast} />;
      case 'customers':
        return (
          <AdminCustomersView
            initialSearch={submittedSearch}
            onInspectOrder={handleInspectOrder}
            onToast={showToast}
          />
        );
      case 'payments':
        return (
          <AdminPaymentsView
            initialProviderId={paymentDrilldown?.providerId}
            initialDataScope={paymentDrilldown?.dataScope}
            initialSearch={paymentInitialSearch}
            onClearInitialProvider={() => setPaymentDrilldown(null)}
            onClearInitialSearch={() => setPaymentInitialSearch('')}
            onToast={showToast}
          />
        );
      case 'closing':
        return (
          <AdminCashClosingView
            initialBusinessDate={closingInitialDate}
            onClearInitialBusinessDate={() => setClosingInitialDate(undefined)}
            onToast={showToast}
          />
        );
      case 'promotions':
        return <AdminPromotionsView onToast={showToast} />;
      case 'reports':
        return (
          <AdminReportsView
            activeSection={reportSection}
            onSectionChange={handleReportSectionChange}
            onInspectOrder={allowedModules.includes('orders') ? handleInspectOrder : undefined}
          />
        );
      case 'staff':
        return <AdminStaffView onToast={showToast} />;
      case 'notifications':
        return (
          <AdminNotificationsLogsView
            mode="notifications"
            onNotificationsChanged={setNotifications}
            onSelectNotification={handleNotificationSelect}
            onToast={showToast}
          />
        );
      case 'activityLogs':
        return (
          <AdminNotificationsLogsView
            mode="activityLogs"
            onNotificationsChanged={setNotifications}
            onToast={showToast}
          />
        );
      case 'content':
        return <AdminContentSettingsView mode="content" onToast={showToast} />;
      case 'settings':
        return <AdminContentSettingsView mode="settings" onToast={showToast} />;
    }
  };

  return (
    <AdminLayout
      activeModule={activeModule}
      allowedModules={allowedModules}
      onSelectModule={(mod) => navigateToModule(mod)}
      globalSearch={globalSearch}
      onGlobalSearchChange={setGlobalSearch}
      onGlobalSearchSubmit={handleGlobalSearchSubmit}
      notifications={notifications}
      onMarkAllRead={() => void handleMarkAllRead()}
      onSelectNotification={handleNotificationSelect}
    >
      {!loadingPerms && !permsError && activeSection && activeSection.isConsolidated && (
        <AdminSectionTabs
          section={activeSection}
          activeModule={activeModule}
          allowedModules={allowedModules}
          onSelectTab={(mod) => navigateToModule(mod)}
        />
      )}
      {renderModule()}
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </AdminLayout>
  );
}

export function AdminDashboardPage() {
  return (
    <AdminAuthGate>
      <AdminConsoleInner />
    </AdminAuthGate>
  );
}
