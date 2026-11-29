import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, ChevronRight, Eye, Search, X } from 'lucide-react';
import {
  EmptyState,
  ErrorBanner,
  LoadingTableSkeleton,
  PaginationBar,
} from '../../components/admin/AdminShared';
import { formatAddisDateTime } from '../../lib/formatters';
import { adminRepository } from '../../services/adminRepository';
import type { ActivityLogRecord, NotificationRecord } from '../../types/patisserie';

const PAGE_LIMIT = 25;

export function AdminNotificationsLogsView({
  mode,
  onNotificationsChanged,
  onSelectNotification,
  onToast,
}: {
  mode: 'notifications' | 'activityLogs';
  onNotificationsChanged: (list: NotificationRecord[]) => void;
  onSelectNotification?: (notification: NotificationRecord) => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}) {
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const [logs, setLogs] = useState<ActivityLogRecord[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [inspectLog, setInspectLog] = useState<ActivityLogRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'notifications') {
        const list = await adminRepository.listNotifications();
        setNotifications(list);
        onNotificationsChanged(list);
      } else {
        const res = await adminRepository.listActivityLogsPaginated({
          search: search.trim() || undefined,
          module: moduleFilter || undefined,
          entityType: entityFilter || undefined,
          action: actionFilter.trim() || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          limit: PAGE_LIMIT,
          offset,
        });
        setLogs(res.items);
        setTotalLogs(res.total);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load records.');
    } finally {
      setLoading(false);
    }
  }, [
    mode,
    search,
    moduleFilter,
    entityFilter,
    actionFilter,
    dateFrom,
    dateTo,
    offset,
    onNotificationsChanged,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!inspectLog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInspectLog(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectLog]);

  const handleFilterChange = (setter: (val: string) => void, value: string) => {
    setter(value);
    setOffset(0);
  };

  const handleMarkRead = async (id: string) => {
    const previous = notifications;
    const updated = notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n));
    setNotifications(updated);
    onNotificationsChanged(updated);
    try {
      await adminRepository.markNotificationRead(id);
    } catch (err) {
      setNotifications(previous);
      onNotificationsChanged(previous);
      onToast('error', err instanceof Error ? err.message : 'Failed to update notification.');
    }
  };

  const handleMarkAllRead = async () => {
    const previous = notifications;
    const updated = notifications.map((n) => ({ ...n, isRead: true }));
    setNotifications(updated);
    onNotificationsChanged(updated);
    try {
      await adminRepository.markAllNotificationsRead();
      onToast('success', 'All notifications marked as read.');
    } catch (err) {
      setNotifications(previous);
      onNotificationsChanged(previous);
      onToast('error', err instanceof Error ? err.message : 'Failed to mark notifications read.');
    }
  };

  if (mode === 'notifications') {
    const visible = unreadOnly ? notifications.filter((n) => !n.isRead) : notifications;
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border border-espresso/12 bg-white p-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setUnreadOnly(false)}
              className={`lusso-tap min-h-[36px] px-3.5 py-1.5 text-xs uppercase tracking-[0.14em] ${
                !unreadOnly ? 'bg-espresso text-ivory' : 'border border-espresso/20 text-espresso'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setUnreadOnly(true)}
              className={`lusso-tap min-h-[36px] px-3.5 py-1.5 text-xs uppercase tracking-[0.14em] ${
                unreadOnly ? 'bg-espresso text-ivory' : 'border border-espresso/20 text-espresso'
              }`}
            >
              Unread ({notifications.filter((n) => !n.isRead).length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => void handleMarkAllRead()}
            disabled={!notifications.some((n) => !n.isRead)}
            className="lusso-tap inline-flex min-h-[36px] items-center gap-1.5 border border-espresso/25 px-4 py-1.5 text-xs uppercase tracking-[0.14em] text-espresso hover:border-espresso disabled:opacity-40"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mark All Read</span>
          </button>
        </div>

        {error && <ErrorBanner message={error} onRetry={() => void load()} />}

        {loading ? (
          <LoadingTableSkeleton rows={4} columns={3} />
        ) : visible.length === 0 ? (
          unreadOnly && notifications.length > 0 ? (
            <EmptyState
              title="You're All Caught Up"
              description="All alerts have been reviewed. Switch to All to browse recent alert history."
              actionLabel="Show All Notifications"
              onAction={() => setUnreadOnly(false)}
            />
          ) : (
            <EmptyState
              title="No Notifications Yet"
              description="Alerts for new orders, status updates, payment verifications, and low-stock ingredients will appear here."
            />
          )
        ) : (
          <div className="divide-y divide-espresso/10 border border-espresso/12 bg-white">
            {visible.map((n) => (
              <div
                key={n.id}
                className={`flex flex-wrap items-center justify-between gap-4 p-4 text-xs transition-colors hover:bg-ivory/50 ${
                  n.isRead ? 'bg-white' : 'bg-ivory/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectNotification?.(n)}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                >
                  <Bell
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      n.isRead ? 'text-espresso-soft' : 'text-crimson'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-espresso">{n.title}</p>
                    <p className="mt-0.5 text-espresso-soft">{n.body}</p>
                    <p className="mt-1 tabular-nums text-[11px] text-espresso-soft">
                      {formatAddisDateTime(n.createdAtIso)}
                    </p>
                  </div>
                  <ChevronRight
                    className="mt-1 h-4 w-4 shrink-0 text-espresso-soft/70"
                    aria-hidden="true"
                  />
                </button>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleMarkRead(n.id);
                    }}
                    className="lusso-tap min-h-[36px] border border-espresso/25 px-3 py-1.5 text-[11px] uppercase tracking-[0.12em] text-espresso hover:border-espresso"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Activity Logs (Read-only & immutable)
  return (
    <div className="space-y-6">
      <div className="space-y-3 border border-espresso/12 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-espresso-soft">
            Immutable operational audit trail recording staff mutations, status changes, before/after
            diffs, and approvals. Sensitive secrets and tokens are redacted server-side.
          </p>
          <span className="text-xs tabular-nums text-espresso-soft">
            {totalLogs} total audit event(s)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-espresso-soft"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => handleFilterChange(setSearch, e.target.value)}
              placeholder="Search actor, action, entity ID..."
              className="min-h-[36px] w-60 border border-espresso/20 bg-ivory/40 pr-3 pl-9 text-xs text-espresso focus:border-espresso focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={moduleFilter}
            onChange={(e) => handleFilterChange(setModuleFilter, e.target.value)}
            aria-label="Filter activity logs by module"
            className="min-h-[36px] border border-espresso/20 bg-ivory/40 px-3 text-xs text-espresso"
          >
            <option value="">All Modules</option>
            <option value="orders">Orders</option>
            <option value="payments">Payments</option>
            <option value="catalogue">Catalogue</option>
            <option value="inventory">Inventory</option>
            <option value="recipes">Recipes</option>
            <option value="customers">Customers</option>
            <option value="promotions">Promotions</option>
            <option value="staff">Staff</option>
            <option value="settings">Settings</option>
            <option value="cms">CMS</option>
          </select>

          <select
            value={entityFilter}
            onChange={(e) => handleFilterChange(setEntityFilter, e.target.value)}
            aria-label="Filter activity logs by entity"
            className="min-h-[36px] border border-espresso/20 bg-ivory/40 px-3 text-xs text-espresso"
          >
            <option value="">All Entities</option>
            <option value="order">Order</option>
            <option value="payment">Payment</option>
            <option value="product">Product</option>
            <option value="category">Category</option>
            <option value="ingredient">Ingredient</option>
            <option value="supplier">Supplier</option>
            <option value="recipe">Recipe</option>
            <option value="customer">Customer</option>
            <option value="promotion">Promotion</option>
            <option value="staff">Staff</option>
            <option value="cms">CMS</option>
            <option value="setting">Setting</option>
          </select>

          <input
            type="text"
            value={actionFilter}
            onChange={(e) => handleFilterChange(setActionFilter, e.target.value)}
            placeholder="Filter action..."
            aria-label="Filter by action substring"
            className="min-h-[36px] w-40 border border-espresso/20 bg-ivory/40 px-3 text-xs text-espresso"
          />

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => handleFilterChange(setDateFrom, e.target.value)}
            aria-label="Logs start date"
            className="min-h-[36px] border border-espresso/20 px-2.5 text-xs"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => handleFilterChange(setDateTo, e.target.value)}
            aria-label="Logs end date"
            className="min-h-[36px] border border-espresso/20 px-2.5 text-xs"
          />
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <LoadingTableSkeleton rows={6} columns={6} />
      ) : logs.length === 0 ? (
        search.trim() ||
        moduleFilter ||
        entityFilter ||
        actionFilter.trim() ||
        dateFrom ||
        dateTo ? (
          <EmptyState
            title="No Activity Logs Match This Filter"
            description="Adjust or reset your module, entity, actor, or date filters to view audit records."
            actionLabel="Reset Filters"
            onAction={() => {
              setSearch('');
              setModuleFilter('');
              setEntityFilter('');
              setActionFilter('');
              setDateFrom('');
              setDateTo('');
              setOffset(0);
            }}
          />
        ) : (
          <EmptyState
            title="No Activity Logs Found"
            description="Operational actions will appear chronologically here as staff interact with the system."
          />
        )
      ) : (
        <div className="border border-espresso/12 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                  <th className="px-4 py-3">Timestamp (EAT)</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Module / Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Diff / Summary</th>
                  <th className="px-4 py-3 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-espresso/8">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-ivory/40">
                    <td className="px-4 py-3 tabular-nums text-espresso-soft">
                      {formatAddisDateTime(log.createdAtIso)}
                    </td>
                    <td className="px-4 py-3 font-medium text-espresso">
                      {log.actorName || log.actorUserId || 'System / Guest'}
                    </td>
                    <td className="px-4 py-3">
                      {log.module && (
                        <span className="mr-1.5 border border-espresso/15 bg-ivory px-1.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-espresso-soft">
                          {log.module}
                        </span>
                      )}
                      <span className="font-mono text-crimson">{log.action}</span>
                    </td>
                    <td className="px-4 py-3 text-espresso-soft">
                      {log.entityType} · <span className="font-mono">{log.entityId}</span>
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 font-mono text-[11px] text-espresso-soft">
                      {log.previousValue || log.newValue
                        ? `Diff recorded (${Object.keys(log.newValue || log.previousValue || {}).join(', ')})`
                        : JSON.stringify(log.metadata)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setInspectLog(log)}
                        className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-espresso/20 px-2.5 text-[11px] text-espresso hover:border-espresso"
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        <span>Details</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar
            total={totalLogs}
            limit={PAGE_LIMIT}
            offset={offset}
            onPageChange={setOffset}
          />
        </div>
      )}

      {/* Activity Log Diff Inspection Modal */}
      {inspectLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectLog(null);
          }}
        >
          <div className="lusso-modal-enter max-h-[90vh] w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.16em] text-gold-muted">
                  Immutable Audit Record
                </p>
                <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                  {inspectLog.action}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectLog(null)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <dl className="grid grid-cols-2 gap-3 border border-espresso/12 bg-ivory/40 p-4">
                <div>
                  <dt className="uppercase tracking-[0.12em] text-espresso-soft">Timestamp</dt>
                  <dd className="mt-0.5 tabular-nums text-espresso">
                    {formatAddisDateTime(inspectLog.createdAtIso)}
                  </dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.12em] text-espresso-soft">Actor</dt>
                  <dd className="mt-0.5 text-espresso">
                    {inspectLog.actorName || inspectLog.actorUserId || 'System / Guest'}
                  </dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.12em] text-espresso-soft">Module</dt>
                  <dd className="mt-0.5 uppercase text-espresso">{inspectLog.module || '—'}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.12em] text-espresso-soft">Entity</dt>
                  <dd className="mt-0.5 font-mono text-espresso">
                    {inspectLog.entityType} · {inspectLog.entityId}
                  </dd>
                </div>
              </dl>

              {(inspectLog.previousValue || inspectLog.newValue) && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <p className="uppercase tracking-[0.12em] text-espresso-soft">
                      Previous Value
                    </p>
                    <pre className="mt-1.5 max-h-60 overflow-auto border border-espresso/12 bg-ivory/50 p-3 font-mono text-[11px] text-espresso">
                      {JSON.stringify(inspectLog.previousValue ?? null, null, 2)}
                    </pre>
                  </div>
                  <div>
                    <p className="uppercase tracking-[0.12em] text-espresso-soft">New Value</p>
                    <pre className="mt-1.5 max-h-60 overflow-auto border border-espresso/12 bg-ivory/50 p-3 font-mono text-[11px] text-espresso">
                      {JSON.stringify(inspectLog.newValue ?? null, null, 2)}
                    </pre>
                  </div>
                </div>
              )}

              <div>
                <p className="uppercase tracking-[0.12em] text-espresso-soft">
                  Sanitized Metadata
                </p>
                <pre className="mt-1.5 max-h-48 overflow-auto border border-espresso/12 bg-ivory/50 p-3 font-mono text-[11px] text-espresso">
                  {JSON.stringify(inspectLog.metadata ?? {}, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
