import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  BusinessPerformanceRadials,
  OrdersByStatusChart,
  OrdersOverTimeChart,
  PaymentMethodDistributionChart,
  PopularProductsChart,
  RevenueComparisonChart,
  SalesOverTimeChart,
} from '../../components/admin/AdminCharts';
import {
  ClosingStatusLabel,
  DataScopeSelector,
  ErrorBanner,
  OrderStatusLabel,
  PaymentStatusLabel,
  StatCard,
  StockStatusLabel,
  VerificationStatusLabel,
} from '../../components/admin/AdminShared';
import { DashboardOverviewSkeleton } from '../../components/ui/Skeletons';
import { formatAddisDateTime, formatEtb } from '../../lib/formatters';
import { adminRepository } from '../../services/adminRepository';
import type {
  AdminDashboardOverview,
  AdminModuleKey,
  DataScopeFilter,
  ProviderDistributionSlice,
} from '../../types/patisserie';

export function AdminOverviewView({
  allowedModules,
  onNavigateModule,
  onInspectOrder,
  onSelectProviderDrilldown,
}: {
  allowedModules: AdminModuleKey[];
  onNavigateModule: (mod: AdminModuleKey) => void;
  onInspectOrder: (orderId: string) => void;
  onSelectProviderDrilldown?: (slice: ProviderDistributionSlice, dataScope: DataScopeFilter) => void;
}) {
  const [dataScope, setDataScope] = useState<DataScopeFilter>('all');
  const [data, setData] = useState<AdminDashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const overview = await adminRepository.getDashboardOverview(dataScope);
      setData(overview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, [dataScope]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <DashboardOverviewSkeleton />;
  }

  if (error || !data) {
    return (
      <ErrorBanner
        message={error || 'Dashboard summary unavailable.'}
        onRetry={() => void load()}
      />
    );
  }

  const {
    stats,
    charts,
    recentOrders,
    pendingPayments,
    lowStockIngredients,
    recentActivity,
    todayProviderCollections,
    demoStatus,
    todayBusinessDate,
  } = data;

  const findTodayProviderTotal = (code: string) =>
    todayProviderCollections.find((p) => p.providerCode === code);

  const cashToday = findTodayProviderTotal('cash');
  const cbeToday = findTodayProviderTotal('cbe');
  const awashToday = findTodayProviderTotal('awash_bank');
  const telebirrToday = findTodayProviderTotal('telebirr');

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-espresso/12 bg-white px-5 py-3.5">
        <div className="min-w-0 text-xs text-espresso-soft">
          <span>Business Date: </span>
          <span className="font-mono font-medium text-espresso">{todayBusinessDate}</span>
          <span> · Timezone: Africa/Addis_Ababa (EAT) · Currency: ETB</span>
          {demoStatus.hasDemoData && (
            <span>
              {' '}
              · Demo Dataset Active ({demoStatus.demoCounts.orders} demo /{' '}
              {demoStatus.realCounts.orders} real orders)
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <DataScopeSelector
            value={dataScope}
            onChange={setDataScope}
            demoActive={demoStatus.hasDemoData}
          />
          <button
            type="button"
            onClick={() => void load()}
            className="lusso-tap inline-flex min-h-[38px] items-center gap-2 border border-espresso/20 bg-white px-3.5 py-1.5 text-xs uppercase tracking-[0.14em] text-espresso transition-colors hover:border-espresso whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Region 1: Sales & Collections */}
      <section aria-labelledby="overview-sales-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="overview-sales-heading"
            className="font-display text-sm uppercase tracking-[0.14em] text-espresso"
          >
            Sales &amp; Collections
          </h2>
          <span className="text-[11px] text-espresso-soft">
            Authoritative figures from active orders and recorded payments
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Today's Sales & Orders"
            value={formatEtb(stats.todaysOrderSalesEtb)}
            hint={`${stats.todaysOrders} today · ${stats.totalOrders} total (${stats.pendingOrders} active)`}
            onClick={allowedModules.includes('orders') ? () => onNavigateModule('orders') : undefined}
          />
          <StatCard
            label="Today's Verified Collections"
            value={formatEtb(stats.todaysVerifiedCollectionsEtb)}
            hint={`Lifetime verified: ${formatEtb(stats.verifiedRevenueEtb)}`}
            tone="emerald"
            onClick={allowedModules.includes('reports') ? () => onNavigateModule('reports') : undefined}
          />
          <StatCard
            label="Pending Electronic Verifications"
            value={formatEtb(stats.pendingElectronicEtb)}
            hint={`${stats.pendingElectronicCount} electronic · ${stats.pendingPaymentsCount} total pending`}
            tone={stats.pendingElectronicCount > 0 ? 'gold' : 'default'}
            onClick={allowedModules.includes('payments') ? () => onNavigateModule('payments') : undefined}
          />
          <StatCard
            label="Outstanding Order Balances"
            value={formatEtb(stats.outstandingBalancesEtb)}
            hint={`Low stock alerts: ${stats.lowStockIngredientsCount}`}
            tone={stats.outstandingBalancesEtb > 0 ? 'crimson' : 'default'}
            onClick={
              allowedModules.includes('inventory') && stats.lowStockIngredientsCount > 0
                ? () => onNavigateModule('inventory')
                : allowedModules.includes('orders')
                  ? () => onNavigateModule('orders')
                  : undefined
            }
          />
        </div>
      </section>

      {/* Region 2: Channel Collections & Daily Closing */}
      <section aria-labelledby="overview-channels-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="overview-channels-heading"
            className="font-display text-sm uppercase tracking-[0.14em] text-espresso"
          >
            Channel Collections &amp; Daily Closing
          </h2>
          <span className="text-[11px] text-espresso-soft">
            Physical cash vs CBE, Awash Bank &amp; Telebirr
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard
            label="Cash Today (Drawer)"
            value={formatEtb(cashToday?.netVerifiedEtb ?? stats.todaysCashCollectionsEtb)}
            hint={`${cashToday?.verifiedCount ?? 0} cash txn(s) today`}
            tone="emerald"
            onClick={allowedModules.includes('closing') ? () => onNavigateModule('closing') : undefined}
          />
          <StatCard
            label="CBE Today"
            value={formatEtb(cbeToday?.netVerifiedEtb ?? 0)}
            hint={`Pending: ${formatEtb(cbeToday?.pendingEtb ?? 0)}`}
          />
          <StatCard
            label="Awash Bank Today"
            value={formatEtb(awashToday?.netVerifiedEtb ?? 0)}
            hint={`Pending: ${formatEtb(awashToday?.pendingEtb ?? 0)}`}
          />
          <StatCard
            label="Telebirr Today"
            value={formatEtb(telebirrToday?.netVerifiedEtb ?? 0)}
            hint={`Pending: ${formatEtb(telebirrToday?.pendingEtb ?? 0)}`}
            tone="gold"
          />
          <div
            onClick={allowedModules.includes('closing') ? () => onNavigateModule('closing') : undefined}
            role={allowedModules.includes('closing') ? 'button' : undefined}
            tabIndex={allowedModules.includes('closing') ? 0 : undefined}
            onKeyDown={(e) => {
              if (allowedModules.includes('closing') && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                onNavigateModule('closing');
              }
            }}
            className={`border border-espresso/12 bg-white p-5 ${
              allowedModules.includes('closing')
                ? 'lusso-tap cursor-pointer transition-colors hover:border-espresso'
                : ''
            }`}
          >
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-espresso-soft">
              Today&apos;s Closing Status
            </p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span
                className={`font-display text-2xl font-normal tabular-nums ${
                  stats.todayClosingVarianceEtb !== null && stats.todayClosingVarianceEtb < 0
                    ? 'text-crimson'
                    : 'text-espresso'
                }`}
              >
                {stats.todayClosingVarianceEtb !== null
                  ? `${stats.todayClosingVarianceEtb >= 0 ? '+' : ''}${formatEtb(stats.todayClosingVarianceEtb)}`
                  : 'Open'}
              </span>
              {stats.todayClosingStatus && (
                <ClosingStatusLabel status={stats.todayClosingStatus} />
              )}
            </div>
            <p className="mt-1.5 text-xs text-espresso-soft">
              {stats.pendingClosingReportsCount} closing report(s) awaiting review
            </p>
          </div>
        </div>
      </section>

      {/* Secondary Operational & Customer Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Avg. Order Value"
          value={formatEtb(stats.averageOrderValueEtb ?? 0)}
          hint={`Across ${stats.totalOrders - stats.cancelledOrders} non-cancelled orders`}
        />
        <StatCard
          label="Customers"
          value={stats.totalCustomers ?? 0}
          hint={`${stats.newCustomersToday ?? 0} today · ${stats.newCustomers30d ?? 0} last 30d`}
          onClick={allowedModules.includes('customers') ? () => onNavigateModule('customers') : undefined}
        />
        <StatCard
          label="Fulfillment Summary"
          value={stats.completedOrders}
          hint={`${stats.pendingOrders} active · ${stats.cancelledOrders} cancelled`}
          tone="emerald"
        />
        <StatCard
          label="Verified Payments"
          value={stats.verifiedPaymentsCount ?? 0}
          hint={`${stats.pendingPaymentsCount} awaiting verification`}
        />
      </div>

      {/* Region 3: Performance Charts */}
      <section aria-labelledby="overview-charts-heading" className="space-y-3">
        <h2
          id="overview-charts-heading"
          className="font-display text-sm uppercase tracking-[0.14em] text-espresso"
        >
          Performance &amp; Channel Trends
        </h2>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="border border-espresso/12 bg-white p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Sales Over Time
              </h3>
              <span className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
                14 Days · EAT
              </span>
            </div>
            <SalesOverTimeChart
              data={charts.salesOverTime}
              hasOrderData={charts.hasOrderData}
            />
          </section>

          <section className="border border-espresso/12 bg-white p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Revenue Comparison
              </h3>
              <span className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
                Grouped · ETB
              </span>
            </div>
            <RevenueComparisonChart
              data={charts.salesOverTime}
              hasOrderData={charts.hasOrderData}
            />
          </section>

          <section className="border border-espresso/12 bg-white p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Orders Over Time
              </h3>
              <span className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
                Volume
              </span>
            </div>
            <OrdersOverTimeChart
              data={charts.salesOverTime}
              hasOrderData={charts.hasOrderData}
            />
          </section>

          <section className="border border-espresso/12 bg-white p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Orders by Status
              </h3>
              <span className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
                Breakdown
              </span>
            </div>
            <OrdersByStatusChart items={charts.ordersByStatus} />
          </section>

          <section className="border border-espresso/12 bg-white p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                  Payment Method Distribution
                </h3>
                <p className="text-[11px] text-espresso-soft">
                  Click any slice or provider row to inspect transactions
                </p>
              </div>
              {allowedModules.includes('closing') && (
                <button
                  type="button"
                  onClick={() => onNavigateModule('closing')}
                  className="text-xs uppercase tracking-[0.14em] text-crimson hover:underline whitespace-nowrap"
                >
                  Open Closing
                </button>
              )}
            </div>
            <PaymentMethodDistributionChart
              items={charts.paymentMethodDistribution}
              onSelectProvider={(slice) => onSelectProviderDrilldown?.(slice, dataScope)}
            />
          </section>

          <section className="border border-espresso/12 bg-white p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                  Operational Performance Ratios
                </h3>
                <p className="text-[11px] text-espresso-soft">
                  Fulfillment, verified collection &amp; payment verification rates
                </p>
              </div>
              <span className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
                Live KPIs
              </span>
            </div>
            <BusinessPerformanceRadials stats={stats} />
          </section>
        </div>
      </section>

      {/* Popular Products & Operational Action Queues */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Orders */}
        <section className="border border-espresso/12 bg-white p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Recent Orders
            </h2>
            {allowedModules.includes('orders') && (
              <button
                type="button"
                onClick={() => onNavigateModule('orders')}
                className="text-xs uppercase tracking-[0.14em] text-crimson hover:underline"
              >
                View All Orders
              </button>
            )}
          </div>

          {recentOrders.length === 0 ? (
            <p className="py-8 text-center text-xs text-espresso-soft">
              No customer orders have been placed yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="py-2.5 pr-3">Reference</th>
                    <th className="py-2.5 pr-3">Customer</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 pr-3">Payment</th>
                    <th className="py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {recentOrders.map((ord) => (
                    <tr
                      key={ord.id}
                      className="cursor-pointer transition-colors hover:bg-ivory/50"
                      onClick={() => {
                        if (allowedModules.includes('orders')) {
                          onInspectOrder(ord.id);
                        }
                      }}
                    >
                      <td className="py-2.5 pr-3 font-mono font-medium text-espresso">
                        {ord.orderReference}
                        {ord.isDemo && (
                          <span className="ml-1.5 text-[10px] uppercase text-gold-muted">
                            · Demo
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-espresso">{ord.guestName}</td>
                      <td className="py-2.5 pr-3">
                        <OrderStatusLabel status={ord.status} />
                      </td>
                      <td className="py-2.5 pr-3">
                        <PaymentStatusLabel status={ord.paymentStatus} />
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-espresso">
                        {formatEtb(ord.totalEtb)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Popular Products, Low Stock & Pending Payments */}
        <div className="space-y-6 lg:col-span-5">
          <section className="border border-espresso/12 bg-white p-6">
            <h2 className="mb-4 font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Popular Products
            </h2>
            <PopularProductsChart items={charts.popularProducts} />
          </section>

          {allowedModules.includes('payments') && (
            <section
              className={`border p-6 ${
                pendingPayments.length > 0
                  ? 'border-amber-300 bg-amber-50/25'
                  : 'border-espresso/12 bg-white'
              }`}
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                  Pending Payment Verifications
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateModule('payments')}
                  className="text-xs uppercase tracking-[0.14em] text-crimson hover:underline"
                >
                  Open Payments
                </button>
              </div>
              {pendingPayments.length === 0 ? (
                <p className="py-4 text-xs text-espresso-soft">
                  No recorded payments are currently waiting for verification.
                </p>
              ) : (
                <ul className="divide-y divide-espresso/8 text-xs">
                  {pendingPayments.map((pay) => (
                    <li key={pay.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div>
                        <p className="font-medium text-espresso">
                          {pay.orderReference || pay.orderId} · {pay.paymentMethod}
                        </p>
                        <p className="font-mono text-espresso-soft">{pay.paymentReference || 'Counter'}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-medium tabular-nums text-espresso">
                          {formatEtb(pay.amountPaidEtb)}
                        </p>
                        <VerificationStatusLabel
                          status={pay.verification?.verificationStatus || 'pending'}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {allowedModules.includes('inventory') && (
            <section
              className={`border p-6 ${
                lowStockIngredients.length > 0
                  ? 'border-amber-300 bg-amber-50/25'
                  : 'border-espresso/12 bg-white'
              }`}
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                  Low-Stock Ingredients
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateModule('inventory')}
                  className="text-xs uppercase tracking-[0.14em] text-crimson hover:underline"
                >
                  Manage Stock
                </button>
              </div>
              {lowStockIngredients.length === 0 ? (
                <p className="py-4 text-xs text-espresso-soft">
                  All active ingredients are currently above minimum reorder levels.
                </p>
              ) : (
                <ul className="divide-y divide-espresso/8 text-xs">
                  {lowStockIngredients.map((ing) => (
                    <li key={ing.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div>
                        <p className="font-medium text-espresso">{ing.name}</p>
                        <p className="tabular-nums text-espresso-soft">
                          {ing.currentStock} {ing.unit} remaining (min {ing.reorderLevel} {ing.unit})
                        </p>
                      </div>
                      <StockStatusLabel status={ing.status} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Recent Transactions Ledger */}
      {allowedModules.includes('payments') && data.recentTransactions && data.recentTransactions.length > 0 && (
        <section className="border border-espresso/12 bg-white p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Recent Transactions
            </h2>
            <button
              type="button"
              onClick={() => onNavigateModule('payments')}
              className="text-xs uppercase tracking-[0.14em] text-crimson hover:underline"
            >
              Open Payments Ledger
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-espresso/12 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                  <th className="py-2.5 pr-3">Order</th>
                  <th className="py-2.5 pr-3">Method &amp; Ref</th>
                  <th className="py-2.5 pr-3">Recorded (EAT)</th>
                  <th className="py-2.5 pr-3">Verification</th>
                  <th className="py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-espresso/8">
                {data.recentTransactions.map((pay) => (
                  <tr key={pay.id} className="hover:bg-ivory/40">
                    <td className="py-2.5 pr-3 font-mono font-medium text-espresso">
                      {pay.orderReference || pay.orderId}
                      {pay.isDemo && (
                        <span className="ml-1.5 inline-block border border-gold/40 bg-ivory px-1.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-espresso-soft">
                          Demo
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="font-medium text-espresso">{pay.paymentMethod}</span>
                      <span className="ml-1.5 font-mono text-espresso-soft">
                        {pay.paymentReference || 'Counter'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums text-espresso-soft">
                      {formatAddisDateTime(pay.paymentDateIso)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <VerificationStatusLabel
                        status={pay.verification?.verificationStatus || 'pending'}
                      />
                    </td>
                    <td className="py-2.5 text-right font-medium tabular-nums text-espresso">
                      {formatEtb(pay.amountPaidEtb)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Recent Activity (Visible to Manager & Owner) */}
      {allowedModules.includes('activityLogs') && recentActivity.length > 0 && (
        <section className="border border-espresso/12 bg-white p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigateModule('activityLogs')}
              className="text-xs uppercase tracking-[0.14em] text-crimson hover:underline"
            >
              Full Audit Trail
            </button>
          </div>
          <div className="divide-y divide-espresso/8 text-xs">
            {recentActivity.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div>
                  <span className="font-medium text-espresso">{log.action}</span>
                  <span className="text-espresso-soft">
                    {' '}
                    · {log.entityType} ({log.entityId})
                  </span>
                  {log.actorName && (
                    <span className="text-espresso-soft"> · by {log.actorName}</span>
                  )}
                </div>
                <span className="tabular-nums text-espresso-soft">
                  {formatAddisDateTime(log.createdAtIso)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
