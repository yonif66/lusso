import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  LogOut,
  Menu,
  Search,
  X,
} from 'lucide-react';
import { formatAddisDateTime } from '../../lib/formatters';
import { useAuth } from '../../state/AuthContext';
import type { AdminModuleKey, NotificationRecord } from '../../types/patisserie';
import { AppLink } from '../ui/AppLink';
import { formatRoleList } from './AdminShared';
import {
  ADMIN_SECTIONS,
  type AdminSectionDefinition,
  type AdminSectionId,
  findSectionByModule,
  getPageHeaderMeta,
} from './adminNavigation';

export function AdminLayout({
  activeModule,
  allowedModules,
  onSelectModule,
  globalSearch,
  onGlobalSearchChange,
  onGlobalSearchSubmit,
  notifications,
  onMarkAllRead,
  onSelectNotification,
  children,
}: {
  activeModule: AdminModuleKey;
  allowedModules: AdminModuleKey[];
  onSelectModule: (mod: AdminModuleKey) => void;
  globalSearch: string;
  onGlobalSearchChange: (val: string) => void;
  onGlobalSearchSubmit: () => void;
  notifications: NotificationRecord[];
  onMarkAllRead: () => void;
  onSelectNotification: (notification: NotificationRecord) => void;
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notifPopoverOpen, setNotifPopoverOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement>(null);
  const profileContainerRef = useRef<HTMLDivElement>(null);
  const [expandedSections, setExpandedSections] = useState<Partial<Record<AdminSectionId, boolean>>>(
    {}
  );

  // Filter the 8 primary navigation sections strictly by RBAC allowedModules
  const visibleSections = ADMIN_SECTIONS.map((sec) => ({
    ...sec,
    allowedTabs: sec.tabs.filter((t) => allowedModules.includes(t.key)),
  })).filter((sec) => sec.allowedTabs.length > 0);

  const activeSection = findSectionByModule(activeModule);
  const headerMeta = getPageHeaderMeta(activeModule);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    if (activeSection?.isConsolidated) {
      setExpandedSections((prev) =>
        prev[activeSection.id] ? prev : { ...prev, [activeSection.id]: true }
      );
    }
  }, [activeSection]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setNotifPopoverOpen(false);
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!notifPopoverOpen && !profileMenuOpen) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        notifPopoverOpen &&
        notifContainerRef.current &&
        !notifContainerRef.current.contains(target)
      ) {
        setNotifPopoverOpen(false);
      }
      if (
        profileMenuOpen &&
        profileContainerRef.current &&
        !profileContainerRef.current.contains(target)
      ) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [notifPopoverOpen, profileMenuOpen]);

  const handleNavClick = (mod: AdminModuleKey) => {
    onSelectModule(mod);
    setMobileMenuOpen(false);
  };

  const handleSectionClick = (
    sec: AdminSectionDefinition & { allowedTabs: AdminSectionDefinition['tabs'] }
  ) => {
    const firstTab = sec.allowedTabs[0];
    if (!firstTab) return;
    const isAlreadyInSection = sec.allowedTabs.some((t) => t.key === activeModule);
    if (!isAlreadyInSection) {
      handleNavClick(firstTab.key);
    }
    if (sec.isConsolidated && sec.allowedTabs.length > 1) {
      setExpandedSections((prev) => ({ ...prev, [sec.id]: true }));
    }
    setMobileMenuOpen(false);
  };

  const toggleSectionExpand = (id: AdminSectionId, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderSection = (
    sec: AdminSectionDefinition & { allowedTabs: AdminSectionDefinition['tabs'] },
    isMobile = false
  ) => {
    const Icon = sec.icon;
    const isCollapsedDesktop = collapsed && !isMobile;
    const hasSubItems = sec.isConsolidated && sec.allowedTabs.length > 1 && !isCollapsedDesktop;
    const isSectionActive = sec.allowedTabs.some((t) => t.key === activeModule);
    const isExpanded = Boolean(expandedSections[sec.id]);

    // When a section is standalone or has only 1 permitted tab, highlight it directly in crimson.
    // When consolidated with multiple tabs, highlight parent subtly + active child in crimson.
    const parentActiveClass = isSectionActive
      ? hasSubItems
        ? 'bg-ivory/15 font-medium text-white border-l-2 border-gold'
        : 'bg-crimson font-medium text-white'
      : 'text-ivory/85 hover:bg-ivory/10 hover:text-white';

    return (
      <div key={sec.id} className="space-y-0.5">
        <div className="flex items-stretch">
          <button
            type="button"
            onClick={() => handleSectionClick(sec)}
            title={isCollapsedDesktop ? sec.label : undefined}
            aria-current={isSectionActive && !hasSubItems ? 'page' : undefined}
            className={`lusso-tap flex flex-1 min-w-0 items-center gap-3 px-3 py-2 text-left text-xs tracking-[0.06em] transition-colors ${
              isMobile ? 'min-h-[44px]' : 'min-h-[40px]'
            } ${parentActiveClass}`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!isCollapsedDesktop && <span className="flex-1 truncate">{sec.label}</span>}
          </button>

          {hasSubItems && (
            <button
              type="button"
              onClick={(e) => toggleSectionExpand(sec.id, e)}
              aria-expanded={isExpanded}
              aria-label={`Toggle ${sec.label} tabs`}
              className={`lusso-tap flex w-8 shrink-0 items-center justify-center transition-colors ${
                isSectionActive
                  ? 'bg-ivory/15 text-gold hover:text-white'
                  : 'text-ivory/80 hover:bg-ivory/10 hover:text-white'
              }`}
            >
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {hasSubItems && isExpanded && (
          <div className="ml-4 space-y-0.5 border-l border-ivory/15 pl-2.5">
            {sec.allowedTabs.map((tab) => {
              const TabIcon = tab.icon;
              const isTabActive = activeModule === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => handleNavClick(tab.key)}
                  aria-current={isTabActive ? 'page' : undefined}
                  className={`lusso-tap flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left text-[11px] tracking-[0.05em] transition-colors whitespace-nowrap ${
                    isMobile ? 'min-h-[40px]' : 'min-h-[34px]'
                  } ${
                    isTabActive
                      ? 'bg-crimson font-medium text-white'
                      : 'text-ivory/75 hover:bg-ivory/10 hover:text-white'
                  }`}
                >
                  <TabIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-ivory text-espresso">
      {/* Desktop Sidebar (8 Consolidated Sections) */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-espresso/15 bg-espresso text-ivory transition-all duration-150 lg:flex ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-ivory/15 px-4">
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate font-nav text-base uppercase tracking-[0.18em] text-ivory">
                Lusso Pastry
              </p>
              <p className="truncate text-[10px] uppercase tracking-[0.18em] text-gold">
                Admin Console
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="lusso-tap flex h-9 w-9 shrink-0 items-center justify-center text-ivory/75 hover:text-white"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-4" aria-label="Admin Navigation">
          {visibleSections.map((sec) => renderSection(sec, false))}
        </nav>

        <div className="border-t border-ivory/15 p-3">
          <AppLink
            to="/"
            className="lusso-tap flex min-h-[40px] items-center gap-3 px-3 py-2 text-xs text-ivory/80 transition-colors hover:bg-ivory/10 hover:text-white"
          >
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span className="truncate">Storefront</span>}
          </AppLink>
        </div>
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Admin Navigation Drawer"
        >
          <div
            className="fixed inset-0 bg-espresso/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="lusso-drawer-enter relative z-10 flex w-72 max-w-[85vw] flex-col bg-espresso text-ivory">
            <div className="flex h-16 items-center justify-between border-b border-ivory/15 px-5">
              <div>
                <p className="font-nav text-base uppercase tracking-[0.18em] text-ivory">
                  Lusso Pastry
                </p>
                <p className="text-[10px] uppercase tracking-[0.18em] text-gold">
                  Admin Console
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation drawer"
                className="lusso-tap flex h-10 w-10 items-center justify-center text-ivory/80 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <nav
              className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
              aria-label="Mobile Admin Navigation"
            >
              {visibleSections.map((sec) => renderSection(sec, true))}
            </nav>

            <div className="border-t border-ivory/15 p-3">
              <AppLink
                to="/"
                className="lusso-tap flex min-h-[44px] items-center gap-3 px-3 py-2 text-xs text-ivory/85 hover:bg-ivory/10"
              >
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Customer Storefront</span>
              </AppLink>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-espresso/12 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin menu"
              className="lusso-tap flex h-11 w-11 shrink-0 items-center justify-center border border-espresso/15 text-espresso lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="flex items-baseline gap-2.5 truncate">
                <h1 className="truncate font-display text-lg font-normal uppercase tracking-[0.06em] text-espresso sm:text-2xl">
                  {headerMeta.title}
                </h1>
                {headerMeta.activeTabLabel && (
                  <span className="hidden text-xs uppercase tracking-[0.14em] text-gold-muted sm:inline">
                    / {headerMeta.activeTabLabel}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right Controls: Quick Search, Notification Bell, Staff Profile Menu */}
          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onGlobalSearchSubmit();
              }}
              className="hidden items-center border border-espresso/15 bg-ivory/50 md:flex"
            >
              <Search className="ml-3 h-3.5 w-3.5 text-espresso-soft" aria-hidden="true" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => onGlobalSearchChange(e.target.value)}
                placeholder="Search orders, products, guests..."
                aria-label="Global quick search"
                className="h-9 w-48 bg-transparent px-2.5 text-xs text-espresso placeholder:text-espresso-soft/60 focus:outline-none lg:w-64"
              />
            </form>

            {/* Notification Bell (Only entry point for Notifications Center) */}
            {allowedModules.includes('notifications') && (
              <div ref={notifContainerRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifPopoverOpen((prev) => !prev);
                    setProfileMenuOpen(false);
                  }}
                  aria-label="Notifications"
                  aria-haspopup="true"
                  aria-expanded={notifPopoverOpen}
                  className="lusso-tap relative flex h-10 w-10 items-center justify-center border border-espresso/15 text-espresso transition-colors hover:border-espresso"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-[20px] items-center justify-center bg-crimson px-1 text-[10px] font-medium tabular-nums text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifPopoverOpen && (
                  <div
                    role="region"
                    aria-label="Recent notifications"
                    className="lusso-modal-enter absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] border border-espresso/15 bg-white shadow-xl sm:w-96"
                  >
                    <div className="flex items-center justify-between border-b border-espresso/10 px-4 py-2.5">
                      <span className="text-xs font-medium uppercase tracking-[0.14em] text-espresso">
                        Notifications ({unreadCount} unread)
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={onMarkAllRead}
                          className="text-[11px] text-crimson hover:underline"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-72 divide-y divide-espresso/8 overflow-y-auto overscroll-contain">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-center text-xs text-espresso-soft">
                          No recent notifications.
                        </p>
                      ) : (
                        notifications.slice(0, 8).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              setNotifPopoverOpen(false);
                              onSelectNotification(n);
                            }}
                            className={`flex w-full items-start justify-between gap-2.5 p-3 text-left text-xs transition-colors hover:bg-ivory ${
                              n.isRead ? 'bg-white' : 'bg-ivory/70'
                            }`}
                          >
                            <div className="flex min-w-0 flex-1 items-start gap-2.5">
                              <span
                                className={`mt-1.5 h-2 w-2 shrink-0 ${
                                  n.isRead ? 'bg-espresso/20' : 'bg-crimson'
                                }`}
                                aria-hidden="true"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium text-espresso">{n.title}</p>
                                <p className="mt-0.5 line-clamp-2 text-espresso-soft">{n.body}</p>
                                <p className="mt-1 tabular-nums text-[10px] text-espresso-soft/80">
                                  {formatAddisDateTime(n.createdAtIso)}
                                </p>
                              </div>
                            </div>
                            <ChevronRight
                              className="mt-1 h-3.5 w-3.5 shrink-0 text-espresso-soft/70"
                              aria-hidden="true"
                            />
                          </button>
                        ))
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifPopoverOpen(false);
                        onSelectModule('notifications');
                      }}
                      className="lusso-tap w-full border-t border-espresso/10 py-2.5 text-center text-[11px] font-medium uppercase tracking-[0.14em] text-espresso hover:bg-ivory"
                    >
                      Open Notifications Center
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Staff Profile Menu */}
            <div ref={profileContainerRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((prev) => !prev);
                  setNotifPopoverOpen(false);
                }}
                aria-haspopup="true"
                aria-expanded={profileMenuOpen}
                className="lusso-tap flex min-h-[40px] items-center gap-2.5 border border-espresso/15 px-3 py-1.5 text-left transition-colors hover:border-espresso"
              >
                <div className="hidden text-right sm:block">
                  <p className="max-w-[140px] truncate text-xs font-medium text-espresso">
                    {user?.fullName}
                  </p>
                  <p className="max-w-[140px] truncate text-[10px] uppercase tracking-[0.12em] text-gold-muted">
                    {user ? formatRoleList(user.roles) : ''}
                  </p>
                </div>
                <span className="flex h-7 w-7 items-center justify-center bg-espresso text-xs font-medium text-ivory">
                  {(user?.fullName || 'L').slice(0, 1).toUpperCase()}
                </span>
              </button>

              {profileMenuOpen && (
                <div className="lusso-modal-enter absolute right-0 z-50 mt-2 w-60 max-w-[calc(100vw-2rem)] border border-espresso/15 bg-white shadow-xl">
                  <div className="border-b border-espresso/10 px-4 py-3 text-xs">
                    <p className="font-medium text-espresso">{user?.fullName}</p>
                    <p className="truncate text-espresso-soft">{user?.email}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-[0.12em] text-gold-muted">
                      {user ? formatRoleList(user.roles) : ''}
                    </p>
                  </div>
                  <AppLink
                    to="/account"
                    onClick={() => setProfileMenuOpen(false)}
                    className="block px-4 py-2.5 text-xs text-espresso hover:bg-ivory"
                  >
                    Account Profile
                  </AppLink>
                  <AppLink
                    to="/"
                    onClick={() => setProfileMenuOpen(false)}
                    className="block px-4 py-2.5 text-xs text-espresso hover:bg-ivory"
                  >
                    View Customer Storefront
                  </AppLink>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      void logout();
                    }}
                    className="flex w-full items-center gap-2 border-t border-espresso/10 px-4 py-2.5 text-left text-xs text-crimson hover:bg-crimson/5"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Viewport */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
