import { useCallback, useEffect, useState } from 'react';
import { Calendar, Download, Filter } from 'lucide-react';
import {
  ClosingStatusLabel,
  ErrorBanner,
  OrderStatusLabel,
  PaymentStatusLabel,
  StatCard,
  StockStatusLabel,
} from '../../components/admin/AdminShared';
import {
  CustomersReportCharts,
  FinanceReportCharts,
  InventoryStockCharts,
  OrdersReportCharts,
  PaymentsReportCharts,
  ProductsReportCharts,
  PromotionsPerformanceChart,
  RecipeCostComparisonChart,
  ReportSalesTrendChart,
  SalesAnalyticsSecondaryCharts,
} from '../../components/admin/AdminReportCharts';
import type { ReportSectionId } from '../../components/admin/adminNavigation';
import { ReportSkeleton } from '../../components/ui/Skeletons';
import { formatAddisDateTime, formatEtb } from '../../lib/formatters';
import { adminRepository } from '../../services/adminRepository';
import { useAuth } from '../../state/AuthContext';
import type {
  AdminReportsData,
  ClosingProviderSummary,
  DataScopeFilter,
} from '../../types/patisserie';

type DateRangePreset = 'today' | '7d' | '30d' | 'this_month' | 'last_month' | 'custom';
type SalesSubTab = 'analytics' | 'promotions';
type InventorySubTab = 'stock' | 'recipes';
type GroupByOption = 'daily' | 'weekly' | 'monthly';

const REPORT_SECTIONS: Array<{ id: ReportSectionId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'sales', label: 'Sales' },
  { id: 'orders', label: 'Orders' },
  { id: 'products', label: 'Products' },
  { id: 'payments', label: 'Payments' },
  { id: 'customers', label: 'Customers' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'finance', label: 'Finance' },
];

const TIME_SERIES_SECTIONS = new Set<ReportSectionId>(['overview', 'sales', 'finance']);

function getTodayAddisIso(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Addis_Ababa',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function getDateOffsetIso(daysBack: number): string {
  const [y, m, d] = getTodayAddisIso().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - daysBack));
  return dt.toISOString().slice(0, 10);
}

function getMonthBoundsIso(monthsBack: number): { from: string; to: string } {
  const today = getTodayAddisIso();
  const [y, m] = today.split('-').map(Number);
  if (monthsBack === 0) {
    const start = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10);
    return { from: start, to: today };
  }
  const start = new Date(Date.UTC(y, m - 1 - monthsBack, 1)).toISOString().slice(0, 10);
  const end = new Date(Date.UTC(y, m - monthsBack, 0)).toISOString().slice(0, 10);
  return { from: start, to: end };
}

function resolveRangeDates(preset: DateRangePreset): { from: string; to: string } {
  const today = getTodayAddisIso();
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case '7d':
      return { from: getDateOffsetIso(6), to: today };
    case '30d':
      return { from: getDateOffsetIso(29), to: today };
    case 'this_month':
      return getMonthBoundsIso(0);
    case 'last_month':
      return getMonthBoundsIso(1);
    case 'custom':
      return { from: getDateOffsetIso(29), to: today };
  }
}

function inferDefaultGrouping(preset: DateRangePreset, from: string, to: string): GroupByOption {
  if (preset === 'today' || preset === '7d' || preset === '30d' || preset === 'this_month') {
    return 'daily';
  }
  if (preset === 'last_month') {
    return 'daily';
  }
  if (from && to) {
    const startMs = new Date(`${from}T00:00:00Z`).getTime();
    const endMs = new Date(`${to}T00:00:00Z`).getTime();
    const diffDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
    if (diffDays > 120) return 'monthly';
    if (diffDays > 45) return 'weekly';
  }
  return 'daily';
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join(
    '\n'
  );
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function ProviderBreakdownTable({
  rows,
  title = 'Payment Provider Breakdown',
}: {
  rows: ClosingProviderSummary[];
  title?: string;
}) {
  return (
    <div className="border border-espresso/12 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">{title}</h3>
        <span className="text-[11px] text-espresso-soft">
          Physical cash vs electronic providers
        </span>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
              <th className="px-3 py-2.5">Provider</th>
              <th className="px-3 py-2.5">Channel</th>
              <th className="px-3 py-2.5 text-right">Verified</th>
              <th className="px-3 py-2.5 text-right">Pending</th>
              <th className="px-3 py-2.5 text-right">Refunded</th>
              <th className="px-3 py-2.5 text-right">Net Verified</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-espresso/8">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-espresso-soft">
                  No provider activity recorded in this scope.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.providerCode} className="hover:bg-ivory/40">
                  <td className="px-3 py-2.5 font-medium text-espresso">{row.providerName}</td>
                  <td className="px-3 py-2.5 capitalize text-espresso-soft">
                    {row.category === 'cash'
                      ? 'Physical Cash'
                      : row.category.replace('_', ' ')}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {row.verifiedCount} ({formatEtb(row.verifiedEtb)})
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-gold-muted">
                    {row.pendingCount} ({formatEtb(row.pendingEtb)})
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-crimson">
                    {formatEtb(row.refundedEtb)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-medium tabular-nums text-emerald-800">
                    {formatEtb(row.netVerifiedEtb)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}


export function AdminReportsView({
  activeSection: controlledSection,
  onSectionChange,
  onInspectOrder,
}: {
  activeSection?: ReportSectionId;
  onSectionChange?: (section: ReportSectionId) => void;
  onInspectOrder?: (orderId: string) => void;
}) {
  const { user } = useAuth();
  const isInventoryOnlyByRole = Boolean(
    user?.roles.includes('inventory_staff') &&
      !user.roles.some((r) => r === 'owner_super_admin' || r === 'manager')
  );

  const defaultSection: ReportSectionId = isInventoryOnlyByRole ? 'inventory' : 'overview';
  const [internalSection, setInternalSection] = useState<ReportSectionId>(
    controlledSection || defaultSection
  );

  useEffect(() => {
    if (controlledSection) {
      setInternalSection(controlledSection);
    }
  }, [controlledSection]);

  const activeSection: ReportSectionId = isInventoryOnlyByRole
    ? 'inventory'
    : controlledSection || internalSection;

  const setActiveSection = (next: ReportSectionId) => {
    if (isInventoryOnlyByRole) return;
    setInternalSection(next);
    onSectionChange?.(next);
  };

  const initialBounds = resolveRangeDates('30d');
  const [dateRangePreset, setDateRangePreset] = useState<DateRangePreset>('30d');
  const [dateFrom, setDateFrom] = useState(initialBounds.from);
  const [dateTo, setDateTo] = useState(initialBounds.to);
  const [groupBy, setGroupBy] = useState<GroupByOption>('daily');
  const [dataScope, setDataScope] = useState<DataScopeFilter>('all');

  const [salesSubTab, setSalesSubTab] = useState<SalesSubTab>('analytics');
  const [inventorySubTab, setInventorySubTab] = useState<InventorySubTab>('stock');

  const [report, setReport] = useState<AdminReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminRepository.getReports({
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        groupBy,
        dataScope,
        reportDate: dateTo || getTodayAddisIso(),
      });
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate reports.');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, groupBy, dataScope]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const restrictedToInventory = Boolean(
    isInventoryOnlyByRole || report?.restrictedToInventoryScope
  );

  const handleDatePresetChange = (preset: DateRangePreset) => {
    setDateRangePreset(preset);
    if (preset === 'custom') {
      const nextGroup = inferDefaultGrouping('custom', dateFrom, dateTo);
      setGroupBy(nextGroup);
      return;
    }
    const bounds = resolveRangeDates(preset);
    setDateFrom(bounds.from);
    setDateTo(bounds.to);
    setGroupBy(inferDefaultGrouping(preset, bounds.from, bounds.to));
  };

  const handleCustomDateChange = (which: 'from' | 'to', value: string) => {
    const nextFrom = which === 'from' ? value : dateFrom;
    const nextTo = which === 'to' ? value : dateTo;
    if (which === 'from') setDateFrom(value);
    else setDateTo(value);
    setGroupBy(inferDefaultGrouping('custom', nextFrom, nextTo));
  };

  const visibleSections = restrictedToInventory
    ? REPORT_SECTIONS.filter((s) => s.id === 'inventory')
    : REPORT_SECTIONS;

  const showGroupingControl =
    !restrictedToInventory &&
    TIME_SERIES_SECTIONS.has(activeSection) &&
    dateRangePreset !== 'today';

  const handleExportCsv = () => {
    if (!report) return;
    const scopeSuffix = dataScope === 'all' ? 'all' : dataScope;
    const rangeSuffix = `${dateFrom || 'start'}-to-${dateTo || 'now'}-${scopeSuffix}`;

    if (activeSection === 'overview' && report.salesReport) {
      downloadCsv(
        `lusso-overview-${rangeSuffix}.csv`,
        ['Period', 'Orders', 'Net Order Totals (ETB)', 'Recorded Payments (ETB)', 'Verified Collections (ETB)'],
        report.salesReport.series.map((s) => [
          s.period,
          s.ordersCount,
          s.orderTotalsEtb,
          s.recordedPaymentsEtb,
          s.verifiedRevenueEtb,
        ])
      );
    } else if (activeSection === 'sales' && salesSubTab === 'promotions' && report.promotionsReport) {
      downloadCsv(
        `lusso-promotions-${rangeSuffix}.csv`,
        ['Code', 'Campaign', 'Type', 'Status', 'Uses in Range', 'Total Uses', 'Discounts in Range (ETB)', 'Order Revenue (ETB)'],
        report.promotionsReport.items.map((p) => [
          p.code,
          p.name,
          p.promotionType,
          p.computedStatus,
          p.usesInRange,
          p.totalUses,
          p.discountGrantedInRangeEtb,
          p.orderRevenueGeneratedEtb,
        ])
      );
    } else if (activeSection === 'sales' && report.salesReport) {
      downloadCsv(
        `lusso-sales-${groupBy}-${rangeSuffix}.csv`,
        ['Period', 'Orders', 'Order Totals (ETB)', 'Recorded Payments (ETB)', 'Verified Revenue (ETB)'],
        report.salesReport.series.map((s) => [
          s.period,
          s.ordersCount,
          s.orderTotalsEtb,
          s.recordedPaymentsEtb,
          s.verifiedRevenueEtb,
        ])
      );
    } else if (activeSection === 'orders' && report.ordersReport) {
      const orderRows = report.ordersReport.orders || [];
      if (orderRows.length > 0) {
        downloadCsv(
          `lusso-orders-${rangeSuffix}.csv`,
          ['Order Ref', 'Customer', 'Phone', 'Status', 'Payment Status', 'Fulfillment', 'Items', 'Total (ETB)', 'Methods', 'Created At (EAT)'],
          orderRows.map((o) => [
            o.orderReference,
            o.guestName,
            o.guestPhone,
            o.status,
            o.paymentStatus,
            o.fulfillmentMethod,
            o.itemsCount,
            o.totalEtb,
            o.paymentMethodsSummary.join(' / '),
            formatAddisDateTime(o.createdAtIso),
          ])
        );
      } else {
        downloadCsv(
          `lusso-orders-status-${rangeSuffix}.csv`,
          ['Status', 'Orders', 'Order Value (ETB)'],
          report.ordersReport.byStatus.map((s) => [s.label, s.count, s.orderValueEtb])
        );
      }
    } else if (activeSection === 'products' && report.productsReport) {
      downloadCsv(
        `lusso-products-${rangeSuffix}.csv`,
        ['Product', 'Category', 'Units Sold', 'Order Revenue (ETB)'],
        report.productsReport.products.map((p) => [
          p.productName,
          p.categoryName,
          p.unitsSold,
          p.orderRevenueEtb,
        ])
      );
    } else if (activeSection === 'payments' && report.paymentsReport) {
      const rows = report.paymentsReport.byProvider || [];
      downloadCsv(
        `lusso-payments-${rangeSuffix}.csv`,
        ['Provider', 'Channel', 'Recorded Count', 'Verified (ETB)', 'Pending (ETB)', 'Refunded (ETB)', 'Net Verified (ETB)'],
        rows.map((r) => [
          r.providerName,
          r.category,
          r.recordedCount,
          r.verifiedEtb,
          r.pendingEtb,
          r.refundedEtb,
          r.netVerifiedEtb,
        ])
      );
    } else if (activeSection === 'customers' && report.customersReport) {
      downloadCsv(
        `lusso-customers-${rangeSuffix}.csv`,
        ['Customer', 'Phone', 'Account Type', 'Segment', 'Lifetime Orders', 'Lifetime Spend (ETB)'],
        report.customersReport.topCustomers.map((c) => [
          c.fullName,
          c.phone,
          c.isRegistered ? 'Registered' : 'Guest',
          c.customerSegment,
          c.totalOrders,
          c.totalSpendingEtb,
        ])
      );
    } else if (activeSection === 'inventory' && inventorySubTab === 'recipes') {
      downloadCsv(
        `lusso-recipe-costs-${rangeSuffix}.csv`,
        ['Recipe', 'Product', 'Version', 'Status', 'Yield', 'Unit Cost (ETB)', 'Selling Price (ETB)', 'Est. Margin (ETB)', 'Cost Complete'],
        report.recipesReport.items.map((r) => [
          r.name,
          r.productName,
          `v${r.versionNumber}`,
          r.status,
          `${r.yieldQuantity} ${r.yieldUnit}`,
          r.costPerUnitEtb ?? 'Incomplete',
          r.sellingPriceEtb,
          r.estimatedGrossMarginEtb ?? 'Incomplete',
          r.isCostComplete ? 'Yes' : `Missing: ${r.missingCostIngredientNames.join('; ')}`,
        ])
      );
    } else if (activeSection === 'inventory') {
      downloadCsv(
        `lusso-inventory-${rangeSuffix}.csv`,
        ['SKU', 'Ingredient', 'Current Stock', 'Unit', 'Reorder Level', 'Status', 'Est. Value (ETB)'],
        report.inventoryReport.ingredients.map((i) => [
          i.sku,
          i.name,
          i.currentStock,
          i.unit,
          i.reorderLevel,
          i.status,
          i.estimatedValueEtb ?? '',
        ])
      );
    } else if (activeSection === 'finance' && report.financialReport) {
      downloadCsv(
        `lusso-finance-${rangeSuffix}.csv`,
        ['Metric', 'Amount (ETB)'],
        [
          ['Gross Order Revenue', report.financialReport.grossOrderRevenueEtb],
          ['Discounts Granted', report.financialReport.discountsEtb],
          ['Net Order Revenue', report.financialReport.netOrderRevenueEtb],
          ['Verified Collections', report.financialReport.totalVerifiedCollectionsEtb ?? 0],
          ['Refunds', report.financialReport.refundsEtb],
          ['Estimated Recipe COGS', report.financialReport.estimatedCogsEtb],
          ['Estimated Gross Profit', report.financialReport.grossProfitEtb],
          ['Cash Expenses', report.financialReport.cashExpensesEtb],
          ['Electronic Expenses', report.financialReport.electronicExpensesEtb],
          ['Total Operating Expenses', report.financialReport.totalOperatingExpensesEtb],
          ['Estimated Net Operating Profit', report.financialReport.netOperatingProfitEtb],
          ['Outstanding Customer Balances', report.financialReport.outstandingCustomerBalancesEtb],
          ['Net Physical Cash Flow', report.financialReport.reconciliationByChannel.physicalCash.netCashFlowEtb],
          ['Net Bank Transfers', report.financialReport.reconciliationByChannel.bankTransfers.netVerifiedEtb],
          ['Net Mobile Money', report.financialReport.reconciliationByChannel.mobileMoney.netVerifiedEtb],
        ]
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Report Header & Simplified Filter Toolbar */}
      <div className="border border-espresso/12 bg-white">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-espresso/10 px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              Reports &amp; Analytics
            </h2>
            <p className="mt-0.5 text-xs text-espresso-soft">
              Monitor sales, payments, customers, inventory, and financial performance.
            </p>
            <p className="mt-1.5 text-[11px] text-espresso-soft/80">
              Currency: {report?.currency || 'ETB'} · Timezone:{' '}
              {report?.timezone || 'Africa/Addis_Ababa'}
              {restrictedToInventory ? ' · Inventory Scope Only' : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Compact Date Range Selector */}
            <label className="flex items-center gap-2 border border-espresso/15 bg-ivory/40 px-2.5 py-1 text-xs">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-espresso-soft" aria-hidden="true" />
              <span className="text-[11px] uppercase tracking-[0.1em] text-espresso-soft whitespace-nowrap">
                Date Range
              </span>
              <select
                aria-label="Date Range"
                value={dateRangePreset}
                onChange={(e) => handleDatePresetChange(e.target.value as DateRangePreset)}
                className="min-h-[32px] bg-transparent pr-1 text-xs font-medium text-espresso focus:outline-none"
              >
                <option value="today">Today</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
                <option value="this_month">This Month</option>
                <option value="last_month">Last Month</option>
                <option value="custom">Custom Range</option>
              </select>
            </label>

            {/* Custom Date Inputs — revealed ONLY when Custom Range is selected */}
            {dateRangePreset === 'custom' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => handleCustomDateChange('from', e.target.value)}
                  aria-label="Start Date"
                  className="min-h-[38px] border border-espresso/20 bg-white px-2.5 text-xs text-espresso"
                />
                <span className="text-xs text-espresso-soft">to</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => handleCustomDateChange('to', e.target.value)}
                  aria-label="End Date"
                  className="min-h-[38px] border border-espresso/20 bg-white px-2.5 text-xs text-espresso"
                />
              </div>
            )}

            {/* Compact Grouping Selector — only on time-series multi-day sections */}
            {showGroupingControl && (
              <label className="flex items-center gap-2 border border-espresso/15 bg-ivory/40 px-2.5 py-1 text-xs">
                <span className="text-[11px] uppercase tracking-[0.1em] text-espresso-soft whitespace-nowrap">
                  Group
                </span>
                <select
                  aria-label="Time Grouping"
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as GroupByOption)}
                  className="min-h-[32px] bg-transparent pr-1 text-xs font-medium text-espresso focus:outline-none"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
            )}

            {/* Compact Data Source Dropdown */}
            {!restrictedToInventory && (
              <label className="flex items-center gap-2 border border-espresso/15 bg-ivory/40 px-2.5 py-1 text-xs">
                <Filter className="h-3.5 w-3.5 shrink-0 text-espresso-soft" aria-hidden="true" />
                <span className="text-[11px] uppercase tracking-[0.1em] text-espresso-soft whitespace-nowrap">
                  Data Source
                </span>
                <select
                  aria-label="Data Source"
                  value={dataScope}
                  onChange={(e) => setDataScope(e.target.value as DataScopeFilter)}
                  className="min-h-[32px] bg-transparent pr-1 text-xs font-medium text-espresso focus:outline-none"
                >
                  <option value="all">All Records</option>
                  <option value="real">Real Data Only</option>
                  <option value="demo">Demo Data Only</option>
                </select>
              </label>
            )}

            {/* Export CSV Action */}
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!report || loading}
              className="lusso-tap inline-flex min-h-[40px] items-center gap-2 bg-espresso px-4 py-2 text-xs uppercase tracking-[0.14em] text-ivory transition-colors hover:bg-crimson disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Clean 8-Section Navigation Bar */}
        <div
          role="tablist"
          aria-label="Report Sections"
          className="flex flex-wrap items-center gap-1 px-3 pt-1"
        >
          {visibleSections.map((sec) => {
            const isActive = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveSection(sec.id)}
                className={`lusso-tap min-h-[42px] border-b-2 px-3.5 py-2.5 text-xs uppercase tracking-[0.12em] whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-crimson font-medium text-espresso'
                    : 'border-transparent text-espresso-soft hover:border-espresso/30 hover:text-espresso'
                }`}
              >
                {sec.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadReports()} />}

      {loading || !report ? (
        <ReportSkeleton />
      ) : activeSection === 'overview' && report.salesReport && report.financialReport && report.ordersReport ? (
        /* ================================================================
           1. OVERVIEW SECTION
           ================================================================ */
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              label="Total Sales (Net)"
              value={formatEtb(report.salesReport.summary.totalOrderValueEtb)}
              hint={`${report.salesReport.summary.nonCancelledOrders} non-cancelled orders`}
            />
            <StatCard
              label="Verified Collections"
              value={formatEtb(report.financialReport.totalVerifiedCollectionsEtb ?? report.salesReport.summary.verifiedRevenueEtb)}
              hint={`Recorded entries: ${formatEtb(report.salesReport.summary.recordedPaymentsEtb)}`}
              tone="emerald"
            />
            <StatCard
              label="Outstanding Payments"
              value={formatEtb(report.financialReport.outstandingCustomerBalancesEtb)}
              hint="Unpaid non-cancelled balances"
              tone={report.financialReport.outstandingCustomerBalancesEtb > 0 ? 'crimson' : 'default'}
            />
            <StatCard
              label="Average Order Value"
              value={formatEtb(report.ordersReport.averageOrderValueEtb)}
              hint={`${report.ordersReport.totalOrders} total orders in range`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard
              label="Order Count"
              value={report.ordersReport.totalOrders}
              hint={`${report.ordersReport.completedOrders ?? 0} completed · ${report.ordersReport.pendingOrders ?? 0} active`}
            />
            <StatCard
              label="Refunds"
              value={formatEtb(report.financialReport.refundsEtb)}
              hint={`${report.salesReport.summary.refundedCount} refund event(s)`}
              tone="crimson"
            />
            <StatCard
              label="Operating Expenses"
              value={formatEtb(report.financialReport.totalOperatingExpensesEtb)}
              hint={`Cash ${formatEtb(report.financialReport.cashExpensesEtb)} · Electronic ${formatEtb(report.financialReport.electronicExpensesEtb)}`}
              tone="gold"
            />
          </div>

          <ReportSalesTrendChart
            hourlySeries={report.salesReport.hourlySeries}
            series={report.salesReport.series}
            groupBy={groupBy}
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <ProviderBreakdownTable
                rows={report.financialReport.providerBreakdown}
                title="Payment Method Breakdown"
              />
            </div>

            <div className="border border-espresso/12 bg-white p-5 lg:col-span-5">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Recent Business Activity
              </h3>
              {!report.overviewReport || report.overviewReport.recentActivity.length === 0 ? (
                <p className="py-8 text-center text-xs text-espresso-soft">
                  No recent staff activity entries recorded in this window.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-espresso/8 text-xs">
                  {report.overviewReport.recentActivity.slice(0, 8).map((log) => (
                    <div key={log.id} className="flex items-start justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="font-medium text-espresso">{log.action}</p>
                        <p className="truncate text-[11px] text-espresso-soft">
                          {log.entityType} ({log.entityId})
                          {log.actorName ? ` · ${log.actorName}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 tabular-nums text-[11px] text-espresso-soft">
                        {formatAddisDateTime(log.createdAtIso)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : activeSection === 'sales' && report.salesReport ? (
        /* ================================================================
           2. SALES SECTION (with secondary Promotions subsection)
           ================================================================ */
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border border-espresso/12 bg-white px-4 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSalesSubTab('analytics')}
                className={`lusso-tap min-h-[36px] px-3 py-1.5 text-xs uppercase tracking-[0.12em] transition-colors ${
                  salesSubTab === 'analytics'
                    ? 'bg-espresso text-ivory font-medium'
                    : 'border border-espresso/20 text-espresso hover:border-espresso'
                }`}
              >
                Sales Analytics
              </button>
              <button
                type="button"
                onClick={() => setSalesSubTab('promotions')}
                className={`lusso-tap min-h-[36px] px-3 py-1.5 text-xs uppercase tracking-[0.12em] transition-colors ${
                  salesSubTab === 'promotions'
                    ? 'bg-espresso text-ivory font-medium'
                    : 'border border-espresso/20 text-espresso hover:border-espresso'
                }`}
              >
                Promotions
              </button>
            </div>
            <span className="text-[11px] text-espresso-soft">
              {dateFrom && dateTo ? `${dateFrom} to ${dateTo}` : 'Active window'}
            </span>
          </div>

          {salesSubTab === 'promotions' && report.promotionsReport ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatCard label="Total Campaigns" value={report.promotionsReport.totalPromotions} />
                <StatCard
                  label="Active Campaigns"
                  value={report.promotionsReport.activeCount}
                  tone="emerald"
                />
                <StatCard
                  label="Discounts Granted (Range)"
                  value={formatEtb(report.promotionsReport.totalDiscountGrantedInRangeEtb)}
                  tone="gold"
                />
              </div>
              <PromotionsPerformanceChart items={report.promotionsReport.items} />
              <div className="border border-espresso/12 bg-white overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Campaign</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Uses (Range / Total)</th>
                      <th className="px-4 py-3 text-right">Discounts (Range)</th>
                      <th className="px-4 py-3 text-right">Order Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {report.promotionsReport.items.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-espresso-soft">
                          No promotion campaigns recorded.
                        </td>
                      </tr>
                    ) : (
                      report.promotionsReport.items.map((p) => (
                        <tr key={p.promotionId} className="hover:bg-ivory/40">
                          <td className="px-4 py-3 font-mono font-medium text-espresso">{p.code}</td>
                          <td className="px-4 py-3 text-espresso">{p.name}</td>
                          <td className="px-4 py-3 uppercase text-espresso-soft">
                            {p.computedStatus}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {p.usesInRange} / {p.totalUses}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatEtb(p.discountGrantedInRangeEtb)}
                          </td>
                          <td className="px-4 py-3 text-right font-medium tabular-nums">
                            {formatEtb(p.orderRevenueGeneratedEtb)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <StatCard
                  label="Gross Sales"
                  value={formatEtb(
                    report.salesReport.summary.grossOrderValueEtb ??
                      report.salesReport.summary.totalOrderValueEtb +
                        report.salesReport.summary.totalDiscountEtb
                  )}
                  hint={`Discounts: -${formatEtb(report.salesReport.summary.totalDiscountEtb)}`}
                />
                <StatCard
                  label="Net Sales"
                  value={formatEtb(report.salesReport.summary.totalOrderValueEtb)}
                  hint={`${report.salesReport.summary.nonCancelledOrders} active/completed orders`}
                />
                <StatCard
                  label="Verified Revenue"
                  value={formatEtb(report.salesReport.summary.verifiedRevenueEtb)}
                  hint={`Recorded: ${formatEtb(report.salesReport.summary.recordedPaymentsEtb)}`}
                  tone="emerald"
                />
                <StatCard
                  label="Period Comparison"
                  value={
                    report.salesReport.previousPeriod &&
                    report.salesReport.previousPeriod.growthPercent !== null
                      ? `${report.salesReport.previousPeriod.growthPercent >= 0 ? '+' : ''}${report.salesReport.previousPeriod.growthPercent}%`
                      : 'N/A'
                  }
                  hint={
                    report.salesReport.previousPeriod
                      ? `Prev (${report.salesReport.previousPeriod.dateFrom}): ${formatEtb(report.salesReport.previousPeriod.netSalesEtb)}`
                      : 'Select bounded range'
                  }
                  tone={
                    (report.salesReport.previousPeriod?.growthPercent ?? 0) >= 0
                      ? 'emerald'
                      : 'crimson'
                  }
                />
                <StatCard
                  label="Refunds"
                  value={formatEtb(report.salesReport.summary.refundedAmountEtb)}
                  hint={`${report.salesReport.summary.refundedCount} refund(s)`}
                  tone="crimson"
                />
              </div>

              <ReportSalesTrendChart
                hourlySeries={report.salesReport.hourlySeries}
                series={report.salesReport.series}
                groupBy={groupBy}
              />

              <SalesAnalyticsSecondaryCharts
                salesReport={report.salesReport}
                groupBy={groupBy}
              />

              <div className="border border-espresso/12 bg-white overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-4 py-3">Period</th>
                      <th className="px-4 py-3 text-right">Orders</th>
                      <th className="px-4 py-3 text-right">Net Order Totals</th>
                      <th className="px-4 py-3 text-right">Recorded Payments</th>
                      <th className="px-4 py-3 text-right">Verified Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {report.salesReport.series.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-espresso-soft">
                          No sales or payment records found in this date range.
                        </td>
                      </tr>
                    ) : (
                      report.salesReport.series.map((row) => (
                        <tr key={row.period} className="hover:bg-ivory/40">
                          <td className="px-4 py-3 font-mono text-espresso">{row.period}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{row.ordersCount}</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatEtb(row.orderTotalsEtb)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatEtb(row.recordedPaymentsEtb)}
                          </td>
                          <td className="px-4 py-3 text-right font-medium tabular-nums text-emerald-800">
                            {formatEtb(row.verifiedRevenueEtb)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {report.productsReport && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="border border-espresso/12 bg-white p-5 lg:col-span-7">
                    <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                      Revenue by Product (Top 10)
                    </h3>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-espresso/12 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                            <th className="py-2">Product</th>
                            <th className="py-2">Category</th>
                            <th className="py-2 text-right">Units</th>
                            <th className="py-2 text-right">Revenue</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-espresso/8">
                          {report.productsReport.products.slice(0, 10).map((p, idx) => (
                            <tr key={idx}>
                              <td className="py-2 font-medium text-espresso">{p.productName}</td>
                              <td className="py-2 text-espresso-soft">{p.categoryName}</td>
                              <td className="py-2 text-right tabular-nums">{p.unitsSold}</td>
                              <td className="py-2 text-right tabular-nums">
                                {formatEtb(p.orderRevenueEtb)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <div className="border border-espresso/12 bg-white p-5 lg:col-span-5">
                    <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                      Revenue by Category
                    </h3>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-espresso/12 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                            <th className="py-2">Category</th>
                            <th className="py-2 text-right">Units</th>
                            <th className="py-2 text-right">Revenue</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-espresso/8">
                          {report.productsReport.categories.map((c) => (
                            <tr key={c.categoryName}>
                              <td className="py-2 text-espresso">{c.categoryName}</td>
                              <td className="py-2 text-right tabular-nums">{c.unitsSold}</td>
                              <td className="py-2 text-right tabular-nums">
                                {formatEtb(c.orderRevenueEtb)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : activeSection === 'orders' && report.ordersReport ? (
        /* ================================================================
           3. ORDERS SECTION
           ================================================================ */
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
            <StatCard label="Total Orders" value={report.ordersReport.totalOrders} />
            <StatCard
              label="Completed"
              value={report.ordersReport.completedOrders ?? 0}
              tone="emerald"
            />
            <StatCard
              label="Pending / Active"
              value={report.ordersReport.pendingOrders ?? 0}
              tone="gold"
            />
            <StatCard
              label="Cancelled"
              value={report.ordersReport.cancelledOrders ?? 0}
              tone="crimson"
            />
            <StatCard
              label="Refunded Orders"
              value={report.ordersReport.refundedOrders ?? 0}
              tone="crimson"
            />
            <StatCard
              label="Average Order Value"
              value={formatEtb(report.ordersReport.averageOrderValueEtb)}
            />
          </div>

          <OrdersReportCharts
            ordersReport={report.ordersReport}
            salesSeries={report.salesReport?.series}
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="border border-espresso/12 bg-white p-5">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Order Status Breakdown
              </h3>
              <table className="mt-4 w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Count</th>
                    <th className="py-2 text-right">Order Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {report.ordersReport.byStatus.map((r) => (
                    <tr key={r.status}>
                      <td className="py-2.5 text-espresso">{r.label}</td>
                      <td className="py-2.5 text-right tabular-nums">{r.count}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatEtb(r.orderValueEtb)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border border-espresso/12 bg-white p-5">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Fulfillment Method Split
              </h3>
              <table className="mt-4 w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="py-2">Method</th>
                    <th className="py-2 text-right">Orders</th>
                    <th className="py-2 text-right">Order Totals</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {report.ordersReport.byFulfillment.map((f) => (
                    <tr key={f.fulfillmentMethod}>
                      <td className="py-2.5 capitalize text-espresso">{f.fulfillmentMethod}</td>
                      <td className="py-2.5 text-right tabular-nums">{f.count}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatEtb(f.orderValueEtb)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="border border-espresso/12 bg-white p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Order History &amp; Details ({report.ordersReport.orders?.length ?? 0} shown)
              </h3>
              {onInspectOrder && (
                <span className="text-[11px] text-espresso-soft">
                  Click any order to open full detail
                </span>
              )}
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="px-3 py-2.5">Reference</th>
                    <th className="px-3 py-2.5">Customer</th>
                    <th className="px-3 py-2.5">Placed (EAT)</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Payment</th>
                    <th className="px-3 py-2.5 text-right">Items</th>
                    <th className="px-3 py-2.5 text-right">Total (ETB)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {!report.ordersReport.orders || report.ordersReport.orders.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-8 text-center text-espresso-soft">
                        No orders found in the selected range.
                      </td>
                    </tr>
                  ) : (
                    report.ordersReport.orders.slice(0, 40).map((ord) => (
                      <tr
                        key={ord.id}
                        onClick={onInspectOrder ? () => onInspectOrder(ord.id) : undefined}
                        className={onInspectOrder ? 'cursor-pointer hover:bg-ivory/50' : 'hover:bg-ivory/40'}
                      >
                        <td className="px-3 py-2.5 font-mono font-medium text-espresso">
                          {ord.orderReference}
                        </td>
                        <td className="px-3 py-2.5 text-espresso">
                          {ord.guestName} ·{' '}
                          <span className="text-espresso-soft">{ord.guestPhone}</span>
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-espresso-soft">
                          {formatAddisDateTime(ord.createdAtIso)}
                        </td>
                        <td className="px-3 py-2.5">
                          <OrderStatusLabel status={ord.status} />
                        </td>
                        <td className="px-3 py-2.5">
                          <PaymentStatusLabel status={ord.paymentStatus} />
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{ord.itemsCount}</td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums text-espresso">
                          {formatEtb(ord.totalEtb)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeSection === 'products' && report.productsReport ? (
        /* ================================================================
           4. PRODUCTS SECTION
           ================================================================ */
        <div className="space-y-6">
          {report.productsReport.availabilitySummary && (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard
                label="Active Catalog Items"
                value={report.productsReport.availabilitySummary.totalActiveCatalog}
                hint={`${report.productsReport.availabilitySummary.archivedCount} archived`}
              />
              <StatCard
                label="Available to Order"
                value={report.productsReport.availabilitySummary.availableCount}
                tone="emerald"
              />
              <StatCard
                label="Marked Unavailable"
                value={report.productsReport.availabilitySummary.unavailableCount}
                tone={
                  report.productsReport.availabilitySummary.unavailableCount > 0
                    ? 'gold'
                    : 'default'
                }
              />
              <StatCard
                label="Top Product Revenue"
                value={
                  report.productsReport.products[0]
                    ? formatEtb(report.productsReport.products[0].orderRevenueEtb)
                    : formatEtb(0)
                }
                hint={report.productsReport.products[0]?.productName || 'No sales in range'}
              />
            </div>
          )}

          <ProductsReportCharts productsReport={report.productsReport} />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="border border-espresso/12 bg-white p-5 lg:col-span-7">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Best-Selling Products
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="py-2">Product</th>
                      <th className="py-2">Category</th>
                      <th className="py-2 text-right">Units Sold</th>
                      <th className="py-2 text-right">Order Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {report.productsReport.products.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-espresso-soft">
                          No product sales recorded in this period.
                        </td>
                      </tr>
                    ) : (
                      report.productsReport.products.map((p, idx) => (
                        <tr key={idx}>
                          <td className="py-2.5 font-medium text-espresso">{p.productName}</td>
                          <td className="py-2.5 text-espresso-soft">{p.categoryName}</td>
                          <td className="py-2.5 text-right tabular-nums">{p.unitsSold}</td>
                          <td className="py-2.5 text-right tabular-nums">
                            {formatEtb(p.orderRevenueEtb)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="border border-espresso/12 bg-white p-5 lg:col-span-5">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Category Performance
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="py-2">Category</th>
                      <th className="py-2 text-right">Units</th>
                      <th className="py-2 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {report.productsReport.categories.map((c) => (
                      <tr key={c.categoryName}>
                        <td className="py-2.5 text-espresso">{c.categoryName}</td>
                        <td className="py-2.5 text-right tabular-nums">{c.unitsSold}</td>
                        <td className="py-2.5 text-right tabular-nums">
                          {formatEtb(c.orderRevenueEtb)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {report.productsReport.lowestSellingProducts && (
            <div className="border border-espresso/12 bg-white p-5">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Lowest-Selling &amp; Zero-Movement Products
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-3 py-2.5">Product</th>
                      <th className="px-3 py-2.5">Category</th>
                      <th className="px-3 py-2.5">Availability</th>
                      <th className="px-3 py-2.5 text-right">Base Price</th>
                      <th className="px-3 py-2.5 text-right">Units Sold</th>
                      <th className="px-3 py-2.5 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {report.productsReport.lowestSellingProducts.map((p) => (
                      <tr key={p.productId} className="hover:bg-ivory/40">
                        <td className="px-3 py-2.5 font-medium text-espresso">{p.productName}</td>
                        <td className="px-3 py-2.5 text-espresso-soft">{p.categoryName}</td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-block border px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] ${
                              p.isAvailable
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                : 'border-amber-300 bg-amber-50 text-amber-900'
                            }`}
                          >
                            {p.isAvailable ? 'Available' : 'Unavailable'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatEtb(p.priceEtb)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{p.unitsSold}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatEtb(p.orderRevenueEtb)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : activeSection === 'payments' && report.paymentsReport ? (
        /* ================================================================
           5. PAYMENTS SECTION (Strict Physical Cash vs Electronic Separation)
           ================================================================ */
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="border border-espresso/12 bg-white p-5">
              <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-espresso-soft">
                Physical Cash Drawer Channel
              </p>
              <p className="mt-2 font-display text-3xl tabular-nums text-emerald-800">
                {formatEtb(report.paymentsReport.cashSummary?.netVerifiedEtb ?? 0)}
              </p>
              <p className="mt-1.5 text-xs text-espresso-soft tabular-nums">
                {report.paymentsReport.cashSummary?.recordedCount ?? 0} entries · Verified{' '}
                {formatEtb(report.paymentsReport.cashSummary?.verifiedEtb ?? 0)} · Refunded{' '}
                {formatEtb(report.paymentsReport.cashSummary?.refundedEtb ?? 0)}
              </p>
            </div>
            <div className="border border-espresso/12 bg-white p-5">
              <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-espresso-soft">
                Electronic Payments (CBE, Awash Bank, Telebirr &amp; Configured)
              </p>
              <p className="mt-2 font-display text-3xl tabular-nums text-espresso">
                {formatEtb(report.paymentsReport.electronicSummary?.netVerifiedEtb ?? 0)}
              </p>
              <p className="mt-1.5 text-xs text-espresso-soft tabular-nums">
                {report.paymentsReport.electronicSummary?.recordedCount ?? 0} entries · Pending Verify{' '}
                {formatEtb(report.paymentsReport.electronicSummary?.pendingEtb ?? 0)} · Refunded{' '}
                {formatEtb(report.paymentsReport.electronicSummary?.refundedEtb ?? 0)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <StatCard
              label="Verified Payments"
              value={formatEtb(report.paymentsReport.verifiedAmountEtb)}
              hint={`${report.paymentsReport.totalRecordedCount} total recorded`}
              tone="emerald"
            />
            <StatCard
              label="Pending Verification"
              value={report.paymentsReport.pendingVerificationCount}
              hint={formatEtb(report.paymentsReport.pendingAmountEtb ?? 0)}
              tone="gold"
            />
            <StatCard
              label="Rejected / Failed"
              value={report.paymentsReport.rejectedCount ?? 0}
              hint={formatEtb(report.paymentsReport.rejectedAmountEtb ?? 0)}
              tone="crimson"
            />
            <StatCard
              label="Refunded Amount"
              value={formatEtb(report.paymentsReport.refundedAmountEtb)}
              hint={`${report.paymentsReport.refundedCount} refund txn(s)`}
              tone="crimson"
            />
            <StatCard
              label="Outstanding Balances"
              value={formatEtb(report.paymentsReport.outstandingBalancesEtb ?? 0)}
              tone={(report.paymentsReport.outstandingBalancesEtb ?? 0) > 0 ? 'crimson' : 'default'}
            />
          </div>

          <PaymentsReportCharts paymentsReport={report.paymentsReport} />

          {report.paymentsReport.byProvider && (
            <ProviderBreakdownTable
              rows={report.paymentsReport.byProvider}
              title="Provider Collections (Cash, CBE, Awash Bank, Telebirr & Custom)"
            />
          )}

          <div className="border border-espresso/12 bg-white p-5">
            <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Payments by Method &amp; Verification State
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="py-2.5">Method</th>
                    <th className="py-2.5 text-right">Recorded</th>
                    <th className="py-2.5 text-right">Verified</th>
                    <th className="py-2.5 text-right">Pending</th>
                    <th className="py-2.5 text-right">Rejected</th>
                    <th className="py-2.5 text-right">Refunded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {report.paymentsReport.byMethod.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-espresso-soft">
                        No payment entries recorded in this range.
                      </td>
                    </tr>
                  ) : (
                    report.paymentsReport.byMethod.map((m) => (
                      <tr key={m.paymentMethod}>
                        <td className="py-2.5 font-medium text-espresso">{m.paymentMethod}</td>
                        <td className="py-2.5 text-right tabular-nums">
                          {m.recordedCount} ({formatEtb(m.recordedAmountEtb)})
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-emerald-800">
                          {m.verifiedCount} ({formatEtb(m.verifiedAmountEtb)})
                        </td>
                        <td className="py-2.5 text-right tabular-nums">{m.pendingCount}</td>
                        <td className="py-2.5 text-right tabular-nums text-crimson">
                          {m.rejectedCount}
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-espresso-soft">
                          {m.refundedCount}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {report.paymentsReport.splitPaymentAnalysis && (
            <div className="border border-espresso/12 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                  Split Payment Analysis
                </h3>
                <span className="text-xs tabular-nums text-espresso-soft">
                  {report.paymentsReport.splitPaymentAnalysis.splitPaymentOrdersCount} split ·{' '}
                  {report.paymentsReport.splitPaymentAnalysis.singlePaymentOrdersCount} single-method ·{' '}
                  {report.paymentsReport.splitPaymentAnalysis.unpaidOrdersCount} unpaid (of{' '}
                  {report.paymentsReport.splitPaymentAnalysis.totalOrdersAnalyzed} orders)
                </span>
              </div>

              {report.paymentsReport.splitPaymentAnalysis.splitOrders.length === 0 ? (
                <p className="py-4 text-xs text-espresso-soft">
                  No multi-payment split orders recorded in this date range.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                        <th className="px-3 py-2.5">Order Ref</th>
                        <th className="px-3 py-2.5">Customer</th>
                        <th className="px-3 py-2.5">Combined Methods</th>
                        <th className="px-3 py-2.5 text-right">Order Total</th>
                        <th className="px-3 py-2.5 text-right">Paid Across Splits</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-espresso/8">
                      {report.paymentsReport.splitPaymentAnalysis.splitOrders.map((so) => (
                        <tr key={so.orderId} className="hover:bg-ivory/40">
                          <td className="px-3 py-2.5 font-mono font-medium text-espresso">
                            {so.orderReference}
                          </td>
                          <td className="px-3 py-2.5 text-espresso">{so.guestName}</td>
                          <td className="px-3 py-2.5 text-espresso-soft">
                            {so.paymentMethods.join(' + ')}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatEtb(so.totalEtb)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-medium tabular-nums text-emerald-800">
                            {formatEtb(so.paidEtb)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      ) : activeSection === 'customers' && report.customersReport ? (
        /* ================================================================
           6. CUSTOMERS SECTION
           ================================================================ */
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
            <StatCard label="Total Customers" value={report.customersReport.totalCustomers} />
            <StatCard
              label="New in Range"
              value={report.customersReport.newCustomersInRangeCount ?? 0}
              tone="gold"
            />
            <StatCard
              label="Returning"
              value={report.customersReport.returningSegmentCount}
              tone="emerald"
            />
            <StatCard
              label="Active in Range"
              value={report.customersReport.activeCustomersInRangeCount ?? 0}
            />
            <StatCard
              label="Avg Orders / Buyer"
              value={(report.customersReport.averageOrdersPerCustomer ?? 0).toFixed(1)}
              hint={`${report.customersReport.registeredCount} reg · ${report.customersReport.guestCount} guest`}
            />
            <StatCard
              label="Avg Lifetime Spend"
              value={formatEtb(report.customersReport.averageSpendPerCustomerEtb ?? 0)}
            />
          </div>

          <CustomersReportCharts customersReport={report.customersReport} />

          <div className="border border-espresso/12 bg-white p-5">
            <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Top Customers by Spending
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="py-2">Customer</th>
                    <th className="py-2">Type</th>
                    <th className="py-2">Segment</th>
                    <th className="py-2 text-right">Orders</th>
                    <th className="py-2 text-right">Total Spending</th>
                    <th className="py-2 text-right">Last Order</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {report.customersReport.topCustomers.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 font-medium text-espresso">
                        {c.fullName} · <span className="text-espresso-soft">{c.phone}</span>
                      </td>
                      <td className="py-2.5 text-espresso-soft">
                        {c.isRegistered ? 'Registered' : 'Guest'}
                      </td>
                      <td className="py-2.5 capitalize text-espresso-soft">{c.customerSegment}</td>
                      <td className="py-2.5 text-right tabular-nums">{c.totalOrders}</td>
                      <td className="py-2.5 text-right font-medium tabular-nums">
                        {formatEtb(c.totalSpendingEtb)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-espresso-soft">
                        {c.lastOrderDateIso ? formatAddisDateTime(c.lastOrderDateIso) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {report.customersReport.recentActiveCustomers &&
            report.customersReport.recentActiveCustomers.length > 0 && (
              <div className="border border-espresso/12 bg-white p-5">
                <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                  Customer Order History &amp; Recent Activity
                </h3>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                        <th className="px-3 py-2.5">Customer</th>
                        <th className="px-3 py-2.5">Segment</th>
                        <th className="px-3 py-2.5 text-right">Orders in Range</th>
                        <th className="px-3 py-2.5 text-right">Spend in Range</th>
                        <th className="px-3 py-2.5 text-right">Last Activity (EAT)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-espresso/8">
                      {report.customersReport.recentActiveCustomers.map((c) => (
                        <tr key={c.id} className="hover:bg-ivory/40">
                          <td className="px-3 py-2.5 font-medium text-espresso">
                            {c.fullName} · <span className="text-espresso-soft">{c.phone}</span>
                          </td>
                          <td className="px-3 py-2.5 capitalize text-espresso-soft">
                            {c.customerSegment}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {c.ordersInRangeCount}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatEtb(c.spendInRangeEtb)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-espresso-soft">
                            {c.lastOrderDateIso ? formatAddisDateTime(c.lastOrderDateIso) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
        </div>
      ) : activeSection === 'inventory' ? (
        /* ================================================================
           7. INVENTORY SECTION (with Recipe Costs & Ingredient Usage sub-tab)
           ================================================================ */
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border border-espresso/12 bg-white px-4 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInventorySubTab('stock')}
                className={`lusso-tap min-h-[36px] px-3 py-1.5 text-xs uppercase tracking-[0.12em] transition-colors ${
                  inventorySubTab === 'stock'
                    ? 'bg-espresso text-ivory font-medium'
                    : 'border border-espresso/20 text-espresso hover:border-espresso'
                }`}
              >
                Stock &amp; Movements
              </button>
              <button
                type="button"
                onClick={() => setInventorySubTab('recipes')}
                className={`lusso-tap min-h-[36px] px-3 py-1.5 text-xs uppercase tracking-[0.12em] transition-colors ${
                  inventorySubTab === 'recipes'
                    ? 'bg-espresso text-ivory font-medium'
                    : 'border border-espresso/20 text-espresso hover:border-espresso'
                }`}
              >
                Recipe Costs &amp; Ingredient Usage
              </button>
            </div>
            <span className="text-[11px] text-espresso-soft">
              {report.inventoryReport.transactionsInRangeCount} movement(s) in range
            </span>
          </div>

          {inventorySubTab === 'recipes' ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatCard label="Total Recipes" value={report.recipesReport.totalRecipes} />
                <StatCard
                  label="Approved Recipes"
                  value={report.recipesReport.approvedCount}
                  tone="emerald"
                />
                <StatCard
                  label="Incomplete Costing"
                  value={report.recipesReport.incompleteCostCount}
                  tone={report.recipesReport.incompleteCostCount > 0 ? 'gold' : 'default'}
                />
              </div>

              <RecipeCostComparisonChart items={report.recipesReport.items} />

              <div className="border border-espresso/12 bg-white overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-4 py-3">Recipe / Product</th>
                      <th className="px-4 py-3">Version &amp; Status</th>
                      <th className="px-4 py-3 text-right">Yield</th>
                      <th className="px-4 py-3 text-right">Unit Cost</th>
                      <th className="px-4 py-3 text-right">Selling Price</th>
                      <th className="px-4 py-3 text-right">Est. Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {report.recipesReport.items.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-espresso-soft">
                          No versioned recipes available yet.
                        </td>
                      </tr>
                    ) : (
                      report.recipesReport.items.map((r) => (
                        <tr key={r.recipeId} className="hover:bg-ivory/40">
                          <td className="px-4 py-3">
                            <p className="font-medium text-espresso">{r.name}</p>
                            <p className="text-[11px] text-espresso-soft">
                              {r.productName}
                              {r.variantLabel ? ` · ${r.variantLabel}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3 uppercase text-espresso-soft">
                            v{r.versionNumber} · {r.status.replace('_', ' ')}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {r.yieldQuantity} {r.yieldUnit}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {r.isCostComplete && r.costPerUnitEtb !== null ? (
                              formatEtb(r.costPerUnitEtb)
                            ) : (
                              <span className="border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-amber-900">
                                Incomplete
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatEtb(r.sellingPriceEtb)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {r.isCostComplete && r.estimatedGrossMarginEtb !== null
                              ? `${formatEtb(r.estimatedGrossMarginEtb)} (${r.estimatedMarginPercent}%)`
                              : 'Cost Incomplete'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {report.inventoryReport.ingredientUsage && (
                <div className="border border-espresso/12 bg-white p-5">
                  <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                    Ingredient Usage &amp; Purchasing in Range
                  </h3>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                          <th className="px-3 py-2.5">Ingredient</th>
                          <th className="px-3 py-2.5 text-right">Purchases</th>
                          <th className="px-3 py-2.5 text-right">Usage</th>
                          <th className="px-3 py-2.5 text-right">Adjustments</th>
                          <th className="px-3 py-2.5 text-right">Loss / Wastage</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-espresso/8">
                        {report.inventoryReport.ingredientUsage.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-3 py-6 text-center text-espresso-soft">
                              No ingredient activity recorded in this date range.
                            </td>
                          </tr>
                        ) : (
                          report.inventoryReport.ingredientUsage.map((u) => (
                            <tr key={u.ingredientId}>
                              <td className="px-3 py-2.5 font-medium text-espresso">
                                {u.ingredientName}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums text-emerald-800">
                                +{u.purchaseQty} {u.unit}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums">
                                {u.usageQty} {u.unit}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums text-espresso-soft">
                                {u.adjustmentDelta > 0 ? `+${u.adjustmentDelta}` : u.adjustmentDelta}{' '}
                                {u.unit}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums text-crimson">
                                {u.lossQty} {u.unit}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
                <StatCard
                  label="Current Stock Value"
                  value={formatEtb(report.inventoryReport.totalEstimatedStockValueEtb ?? 0)}
                  hint={`${report.inventoryReport.totalIngredients} active (${report.inventoryReport.archivedIngredients} archived)`}
                />
                <StatCard
                  label="Low Stock Items"
                  value={report.inventoryReport.lowStockCount}
                  tone={report.inventoryReport.lowStockCount > 0 ? 'gold' : 'default'}
                />
                <StatCard
                  label="Out of Stock"
                  value={report.inventoryReport.outOfStockCount}
                  tone={report.inventoryReport.outOfStockCount > 0 ? 'crimson' : 'default'}
                />
                <StatCard
                  label="Stock Purchases"
                  value={report.inventoryReport.movementsSummary?.purchasesCount ?? 0}
                  hint="Purchase / received entries"
                  tone="emerald"
                />
                <StatCard
                  label="Ingredient Usage"
                  value={report.inventoryReport.movementsSummary?.usageCount ?? 0}
                  hint="Production usage logs"
                />
                <StatCard
                  label="Adjustments & Loss"
                  value={
                    (report.inventoryReport.movementsSummary?.adjustmentsCount ?? 0) +
                    report.inventoryReport.damagedExpiredSummary.totalLossEvents
                  }
                  hint={`Adj: ${report.inventoryReport.movementsSummary?.adjustmentsCount ?? 0} · Loss: ${report.inventoryReport.damagedExpiredSummary.totalLossEvents}`}
                  tone={
                    report.inventoryReport.damagedExpiredSummary.totalLossEvents > 0
                      ? 'crimson'
                      : 'default'
                  }
                />
              </div>

              <InventoryStockCharts inventoryReport={report.inventoryReport} />

              <div className="border border-espresso/12 bg-white overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Ingredient</th>
                      <th className="px-4 py-3 text-right">Current Stock</th>
                      <th className="px-4 py-3 text-right">Reorder At</th>
                      <th className="px-4 py-3 text-right">Est. Valuation</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {report.inventoryReport.ingredients.map((i) => (
                      <tr key={i.id} className="hover:bg-ivory/40">
                        <td className="px-4 py-3 font-mono text-espresso-soft">{i.sku}</td>
                        <td className="px-4 py-3 font-medium text-espresso">{i.name}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {i.currentStock} {i.unit}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-espresso-soft">
                          {i.reorderLevel} {i.unit}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {i.estimatedValueEtb !== null ? formatEtb(i.estimatedValueEtb) : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <StockStatusLabel status={i.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="border border-espresso/12 bg-white p-5">
                <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                  Stock Movements Ledger ({report.inventoryReport.stockMovements?.length ?? 0} shown)
                </h3>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                        <th className="px-3 py-2.5">Date (EAT)</th>
                        <th className="px-3 py-2.5">Ingredient</th>
                        <th className="px-3 py-2.5">Type</th>
                        <th className="px-3 py-2.5 text-right">Delta</th>
                        <th className="px-3 py-2.5">Ref #</th>
                        <th className="px-3 py-2.5">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-espresso/8">
                      {!report.inventoryReport.stockMovements ||
                      report.inventoryReport.stockMovements.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-3 py-6 text-center text-espresso-soft">
                            No stock movements recorded in this date range.
                          </td>
                        </tr>
                      ) : (
                        report.inventoryReport.stockMovements.map((tx) => (
                          <tr key={tx.id} className="hover:bg-ivory/40">
                            <td className="px-3 py-2 tabular-nums text-espresso-soft">
                              {formatAddisDateTime(tx.createdAtIso)}
                            </td>
                            <td className="px-3 py-2 font-medium text-espresso">
                              {tx.ingredientName || tx.ingredientId}
                            </td>
                            <td className="px-3 py-2 uppercase tracking-[0.08em] text-espresso-soft">
                              {tx.transactionType}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-medium tabular-nums ${
                                tx.quantityDelta >= 0 ? 'text-emerald-700' : 'text-crimson'
                              }`}
                            >
                              {tx.quantityDelta > 0 ? `+${tx.quantityDelta}` : tx.quantityDelta}{' '}
                              {tx.unit || tx.ingredientUnit || ''}
                            </td>
                            <td className="px-3 py-2 font-mono text-espresso-soft">
                              {tx.referenceNumber || '—'}
                            </td>
                            <td className="px-3 py-2 text-espresso-soft">{tx.notes || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : activeSection === 'finance' && report.financialReport ? (
        /* ================================================================
           8. FINANCE SECTION
           ================================================================ */
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              label="Verified Collections"
              value={formatEtb(report.financialReport.totalVerifiedCollectionsEtb ?? 0)}
              hint={`Pending elec: ${formatEtb(report.financialReport.reconciliationByChannel.pendingElectronicTotalEtb)}`}
              tone="emerald"
            />
            <StatCard
              label="Net Sales (Gross Less Disc)"
              value={formatEtb(report.financialReport.netOrderRevenueEtb)}
              hint={`Gross ${formatEtb(report.financialReport.grossOrderRevenueEtb)} · Disc ${formatEtb(report.financialReport.discountsEtb)}`}
            />
            <StatCard
              label="Refunds"
              value={formatEtb(report.financialReport.refundsEtb)}
              hint={`Outstanding AR: ${formatEtb(report.financialReport.outstandingCustomerBalancesEtb)}`}
              tone="crimson"
            />
            <StatCard
              label="Operating Expenses"
              value={formatEtb(report.financialReport.totalOperatingExpensesEtb)}
              hint={`Cash ${formatEtb(report.financialReport.cashExpensesEtb)} · Elec ${formatEtb(report.financialReport.electronicExpensesEtb)}`}
              tone="gold"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard
              label="Estimated Product Costs (COGS)"
              value={formatEtb(report.financialReport.estimatedCogsEtb)}
              hint={`${report.financialReport.cogsCoveragePercent}% recipe cost coverage`}
            />
            <StatCard
              label="Est. Gross Profit"
              value={formatEtb(report.financialReport.grossProfitEtb)}
              hint="Net sales minus estimated recipe COGS"
              tone="emerald"
            />
            <StatCard
              label="Est. Net Operating Profit"
              value={formatEtb(report.financialReport.netOperatingProfitEtb)}
              hint="Estimated gross profit minus expenses"
              tone={report.financialReport.netOperatingProfitEtb >= 0 ? 'emerald' : 'crimson'}
            />
          </div>

          {/* Separated Cash vs Bank Transfers vs Mobile Money Reconciliation */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="border border-espresso/12 bg-white p-5">
              <p className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
                Physical Cash Channel
              </p>
              <p className="mt-2 font-display text-2xl tabular-nums text-espresso">
                {formatEtb(report.financialReport.reconciliationByChannel.physicalCash.netCashFlowEtb)}
              </p>
              <p className="mt-1 text-xs text-espresso-soft tabular-nums">
                Verified Cash: {formatEtb(report.financialReport.reconciliationByChannel.physicalCash.netVerifiedEtb)} · Cash Expenses: -{formatEtb(report.financialReport.reconciliationByChannel.physicalCash.expensesPaidEtb)}
              </p>
            </div>
            <div className="border border-espresso/12 bg-white p-5">
              <p className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
                Bank Transfers (CBE / Awash / Custom)
              </p>
              <p className="mt-2 font-display text-2xl tabular-nums text-emerald-700">
                {formatEtb(report.financialReport.reconciliationByChannel.bankTransfers.netVerifiedEtb)}
              </p>
              <p className="mt-1 text-xs text-espresso-soft tabular-nums">
                Pending Verify: {formatEtb(report.financialReport.reconciliationByChannel.bankTransfers.pendingEtb)}
              </p>
            </div>
            <div className="border border-espresso/12 bg-white p-5">
              <p className="text-[11px] uppercase tracking-[0.14em] text-espresso-soft">
                Mobile Money (Telebirr / Wallets)
              </p>
              <p className="mt-2 font-display text-2xl tabular-nums text-emerald-700">
                {formatEtb(report.financialReport.reconciliationByChannel.mobileMoney.netVerifiedEtb)}
              </p>
              <p className="mt-1 text-xs text-espresso-soft tabular-nums">
                Pending Verify: {formatEtb(report.financialReport.reconciliationByChannel.mobileMoney.pendingEtb)}
              </p>
            </div>
          </div>

          <FinanceReportCharts
            financialReport={report.financialReport}
            groupBy={groupBy}
          />

          <ProviderBreakdownTable
            rows={report.financialReport.providerBreakdown}
            title="Provider-Level Financial Reconciliation"
          />

          {/* Financial Trends */}
          {report.financialReport.trendsSeries && (
            <div className="border border-espresso/12 bg-white p-5">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Financial Trends ({groupBy})
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-3 py-2.5">Period</th>
                      <th className="px-3 py-2.5 text-right">Net Sales</th>
                      <th className="px-3 py-2.5 text-right">Verified Collections</th>
                      <th className="px-3 py-2.5 text-right">Refunds</th>
                      <th className="px-3 py-2.5 text-right">Expenses</th>
                      <th className="px-3 py-2.5 text-right">Net Cash Position</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {report.financialReport.trendsSeries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-6 text-center text-espresso-soft">
                          No financial transactions in this date range.
                        </td>
                      </tr>
                    ) : (
                      report.financialReport.trendsSeries.map((row) => (
                        <tr key={row.period} className="hover:bg-ivory/40">
                          <td className="px-3 py-2.5 font-mono text-espresso">{row.period}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatEtb(row.netSalesEtb)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-emerald-800">
                            {formatEtb(row.verifiedCollectionsEtb)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-crimson">
                            {formatEtb(row.refundsEtb)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-gold-muted">
                            {formatEtb(row.expensesEtb)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-medium tabular-nums ${
                              row.netCashPositionEtb >= 0 ? 'text-espresso' : 'text-crimson'
                            }`}
                          >
                            {formatEtb(row.netCashPositionEtb)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Cash Reconciliation Summary */}
          {report.financialReport.cashReconciliationSummary && (
            <div className="border border-espresso/12 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                  Cash Reconciliation Summary
                </h3>
                <span className="text-xs tabular-nums text-espresso-soft">
                  {report.financialReport.cashReconciliationSummary.reportsCount} report(s) ·{' '}
                  {report.financialReport.cashReconciliationSummary.approvedCount} approved · Net Variance:{' '}
                  <strong
                    className={
                      report.financialReport.cashReconciliationSummary.totalCashVarianceEtb < 0
                        ? 'text-crimson'
                        : 'text-espresso'
                    }
                  >
                    {formatEtb(report.financialReport.cashReconciliationSummary.totalCashVarianceEtb)}
                  </strong>
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-3 py-2.5">Business Date</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Expected Cash</th>
                      <th className="px-3 py-2.5 text-right">Counted Cash</th>
                      <th className="px-3 py-2.5 text-right">Variance</th>
                      <th className="px-3 py-2.5 text-right">Total Verified Collections</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {report.financialReport.cashReconciliationSummary.closingLog.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-6 text-center text-espresso-soft">
                          No daily cash closing reports in this date range.
                        </td>
                      </tr>
                    ) : (
                      report.financialReport.cashReconciliationSummary.closingLog.map((c) => (
                        <tr key={c.id} className="hover:bg-ivory/40">
                          <td className="px-3 py-2.5 font-mono text-espresso">{c.businessDate}</td>
                          <td className="px-3 py-2.5">
                            <ClosingStatusLabel status={c.status} />
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatEtb(c.expectedClosingCashEtb)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {c.actualCountedCashEtb !== null ? formatEtb(c.actualCountedCashEtb) : '—'}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-medium tabular-nums ${
                              (c.cashDifferenceEtb ?? 0) < 0
                                ? 'text-crimson'
                                : (c.cashDifferenceEtb ?? 0) > 0
                                  ? 'text-emerald-700'
                                  : 'text-espresso'
                            }`}
                          >
                            {c.cashDifferenceEtb !== null ? formatEtb(c.cashDifferenceEtb) : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatEtb(c.totalVerifiedCollectionsEtb)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Operating Expenses Breakdown & Ledger */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="border border-espresso/12 bg-white p-5 lg:col-span-5">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Expenses by Category
              </h3>
              <table className="mt-3 w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="py-2">Category</th>
                    <th className="py-2 text-right">Entries</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {report.financialReport.expensesByCategory.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-5 text-center text-espresso-soft">
                        No expenses recorded in this range.
                      </td>
                    </tr>
                  ) : (
                    report.financialReport.expensesByCategory.map((e) => (
                      <tr key={e.category}>
                        <td className="py-2 capitalize text-espresso">
                          {e.category.replace('_', ' ')}
                        </td>
                        <td className="py-2 text-right tabular-nums">{e.count}</td>
                        <td className="py-2 text-right font-medium tabular-nums">
                          {formatEtb(e.amountEtb)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="border border-espresso/12 bg-white p-5 lg:col-span-7">
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Operating Expenses Ledger ({report.financialReport.expensesLedger?.length ?? 0})
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Category</th>
                      <th className="px-3 py-2.5">Description</th>
                      <th className="px-3 py-2.5">Channel</th>
                      <th className="px-3 py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso/8">
                    {!report.financialReport.expensesLedger ||
                    report.financialReport.expensesLedger.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-espresso-soft">
                          No individual operating expense entries in this range.
                        </td>
                      </tr>
                    ) : (
                      report.financialReport.expensesLedger.slice(0, 40).map((exp) => (
                        <tr key={exp.id} className="hover:bg-ivory/40">
                          <td className="px-3 py-2 font-mono text-espresso-soft">
                            {exp.expenseDate}
                          </td>
                          <td className="px-3 py-2 capitalize text-espresso">
                            {exp.category.replace('_', ' ')}
                          </td>
                          <td className="px-3 py-2 text-espresso">{exp.description}</td>
                          <td className="px-3 py-2 capitalize text-espresso-soft">
                            {exp.paymentMethod}
                          </td>
                          <td className="px-3 py-2 text-right font-medium tabular-nums text-espresso">
                            {formatEtb(exp.amountEtb)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
