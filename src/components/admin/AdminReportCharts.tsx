import { useMemo, useState } from 'react';
import { EvilAreaChart } from '@/src/components/evilcharts/charts/recharts-area-chart';
import { EvilBarChart } from '@/src/components/evilcharts/charts/recharts-bar-chart';
import { EvilComposedChart } from '@/src/components/evilcharts/charts/recharts-composed-chart';
import { EvilLineChart } from '@/src/components/evilcharts/charts/recharts-line-chart';
import { EvilPieChart } from '@/src/components/evilcharts/charts/recharts-pie-chart';
import type { ChartConfig } from '@/src/components/evilcharts/ui/recharts-chart';
import { formatEtb } from '../../lib/formatters';
import type { AdminReportsData } from '../../types/patisserie';
import {
  ChartEmptyState,
  LUSSO_CHART_COLORS,
  LUSSO_SERIES_PALETTE,
  formatCompactEtb,
  formatFullPeriodLabel,
  formatShortPeriodLabel,
  formatTooltipEtb,
  sanitizeChartKey,
  truncateAxisText,
} from './chartTheme';

/* ============================================================================
   1. OVERVIEW & SALES CHARTS
   ============================================================================ */

const HOURLY_SALES_CONFIG = {
  salesEtb: {
    label: 'Hourly Sales (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.crimson] },
  },
} satisfies ChartConfig;

const MULTI_DAY_SALES_CONFIG = {
  orderTotalsEtb: {
    label: 'Net Order Totals (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.crimson] },
  },
  verifiedRevenueEtb: {
    label: 'Verified Collections (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
} satisfies ChartConfig;

export function ReportSalesTrendChart({
  hourlySeries,
  series,
  groupBy,
  isLoading = false,
}: {
  hourlySeries?: Array<{ hour: number; label: string; ordersCount: number; salesEtb: number }> | null;
  series: NonNullable<AdminReportsData['salesReport']>['series'];
  groupBy: 'daily' | 'weekly' | 'monthly';
  isLoading?: boolean;
}) {
  if (hourlySeries && hourlySeries.length > 0) {
    const peakHour = Math.max(0, ...hourlySeries.map((h) => h.salesEtb));
    return (
      <div className="border border-espresso/12 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Hourly Sales Trend (EAT)
            </h3>
            <p className="text-[11px] text-espresso-soft">
              Today · Single-day breakdown in Africa/Addis_Ababa time
            </p>
          </div>
          <span className="text-xs tabular-nums text-espresso-soft">
            Peak Hour: <strong className="font-medium text-espresso">{formatEtb(peakHour)}</strong>
          </span>
        </div>

        <EvilBarChart
          config={HOURLY_SALES_CONFIG}
          data={hourlySeries}
          barRadius={4}
          animationType="left-to-right"
          isLoading={isLoading}
          className="h-64 w-full aspect-auto"
          chartProps={{ margin: { top: 8, right: 12, left: 0, bottom: 0 } }}
        >
          <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
          <EvilBarChart.XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
          />
          <EvilBarChart.YAxis
            tickFormatter={formatCompactEtb}
            width={48}
            tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
          />
          <EvilBarChart.Tooltip
            valueFormatter={(val, _key, payload) => {
              const row = payload as { ordersCount?: number } | undefined;
              return `${formatTooltipEtb(val)} · ${row?.ordersCount ?? 0} order(s)`;
            }}
          />
          <EvilBarChart.Bar dataKey="salesEtb" variant="gradient" enableHoverHighlight />
        </EvilBarChart>
      </div>
    );
  }

  return (
    <div className="border border-espresso/12 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Sales &amp; Collections Trend ({groupBy})
          </h3>
          <p className="text-[11px] text-espresso-soft">
            Net order totals vs. verified collections across selected period
          </p>
        </div>
        <span className="text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
          ETB · EAT
        </span>
      </div>

      {!isLoading && series.length === 0 ? (
        <ChartEmptyState message="No sales or payment records found in this date range." />
      ) : (
        <EvilAreaChart
          config={MULTI_DAY_SALES_CONFIG}
          data={series}
          xDataKey="period"
          curveType="monotone"
          animationType="left-to-right"
          isLoading={isLoading}
          className="h-64 w-full aspect-auto"
          chartProps={{ margin: { top: 8, right: 12, left: 0, bottom: 0 } }}
        >
          <EvilAreaChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
          <EvilAreaChart.XAxis
            dataKey="period"
            tickFormatter={formatShortPeriodLabel}
            tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
          />
          <EvilAreaChart.YAxis
            tickFormatter={formatCompactEtb}
            width={50}
            tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
          />
          <EvilAreaChart.Tooltip
            labelFormatter={(val) => formatFullPeriodLabel(val)}
            valueFormatter={(val) => formatTooltipEtb(val)}
          />
          <EvilAreaChart.Legend isClickable verticalAlign="top" align="left" />
          <EvilAreaChart.Area
            dataKey="orderTotalsEtb"
            variant="gradient"
            strokeVariant="solid"
            strokeWidth={2}
            isClickable
          >
            <EvilAreaChart.ActiveDot variant="border" />
          </EvilAreaChart.Area>
          <EvilAreaChart.Area
            dataKey="verifiedRevenueEtb"
            variant="gradient"
            strokeVariant="solid"
            strokeWidth={2}
            isClickable
          >
            <EvilAreaChart.ActiveDot variant="border" />
          </EvilAreaChart.Area>
          {series.length > 14 && (
            <EvilAreaChart.Brush
              height={32}
              formatLabel={(val) => formatShortPeriodLabel(String(val ?? ''))}
            />
          )}
        </EvilAreaChart>
      )}
    </div>
  );
}

const SALES_REVENUE_COMPARISON_CONFIG = {
  orderTotalsEtb: {
    label: 'Order Totals (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
  verifiedRevenueEtb: {
    label: 'Verified Revenue (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.espresso] },
  },
} satisfies ChartConfig;

const PERIOD_COMPARE_CONFIG = {
  netSalesEtb: {
    label: 'Net Sales (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.crimson] },
  },
} satisfies ChartConfig;

export function SalesAnalyticsSecondaryCharts({
  salesReport,
  groupBy,
  isLoading = false,
}: {
  salesReport: NonNullable<AdminReportsData['salesReport']>;
  groupBy: 'daily' | 'weekly' | 'monthly';
  isLoading?: boolean;
}) {
  const prev = salesReport.previousPeriod;
  const comparisonRows = useMemo(
    () =>
      prev
        ? [
            {
              periodLabel: `Previous (${formatShortPeriodLabel(prev.dateFrom)})`,
              netSalesEtb: prev.netSalesEtb,
              ordersCount: prev.ordersCount,
            },
            {
              periodLabel: 'Current Range',
              netSalesEtb: salesReport.summary.totalOrderValueEtb,
              ordersCount: salesReport.summary.nonCancelledOrders,
            },
          ]
        : [],
    [prev, salesReport.summary.totalOrderValueEtb, salesReport.summary.nonCancelledOrders]
  );

  const totalOrders = useMemo(
    () => salesReport.series.reduce((sum, d) => sum + d.ordersCount, 0),
    [salesReport.series]
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div
        className={`border border-espresso/12 bg-white p-5 ${
          prev ? 'lg:col-span-8' : 'lg:col-span-12'
        }`}
      >
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Revenue Comparison ({groupBy})
            </h3>
            <p className="text-[11px] text-espresso-soft">
              Order totals vs. verified revenue (ETB) · Total Orders:{' '}
              <strong className="font-medium text-espresso">{totalOrders}</strong>
            </p>
          </div>
          <span className="text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
            Grouped · ETB
          </span>
        </div>

        {!isLoading && salesReport.series.length === 0 ? (
          <ChartEmptyState message="No period breakdown available to chart." />
        ) : (
          <EvilBarChart
            config={SALES_REVENUE_COMPARISON_CONFIG}
            data={salesReport.series}
            stackType="default"
            barRadius={3}
            barGap={4}
            animationType="left-to-right"
            isLoading={isLoading}
            className="h-60 w-full aspect-auto"
            chartProps={{
              margin: { top: 8, right: 8, left: 0, bottom: 0 },
              barCategoryGap: '22%',
            }}
          >
            <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
            <EvilBarChart.XAxis
              dataKey="period"
              tickFormatter={formatShortPeriodLabel}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilBarChart.YAxis
              tickFormatter={formatCompactEtb}
              width={48}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilBarChart.Tooltip
              labelFormatter={(val) => formatFullPeriodLabel(val)}
              valueFormatter={(val) => formatTooltipEtb(val)}
            />
            <EvilBarChart.Legend isClickable verticalAlign="top" align="left" variant="rounded-square" />
            <EvilBarChart.Bar
              dataKey="orderTotalsEtb"
              variant="default"
              radius={3}
              isClickable
              enableHoverHighlight
            />
            <EvilBarChart.Bar
              dataKey="verifiedRevenueEtb"
              variant="default"
              radius={3}
              isClickable
              enableHoverHighlight
            />
          </EvilBarChart>
        )}
      </div>

      {prev && (
        <div className="border border-espresso/12 bg-white p-5 lg:col-span-4">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Period Comparison
              </h3>
              <p className="text-[11px] text-espresso-soft">
                {prev.dateFrom} to {prev.dateTo} vs. current
              </p>
            </div>
            {prev.growthPercent !== null && (
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  prev.growthPercent >= 0 ? 'text-emerald-700' : 'text-crimson'
                }`}
              >
                {prev.growthPercent >= 0 ? '+' : ''}
                {prev.growthPercent}%
              </span>
            )}
          </div>

          <EvilBarChart
            config={PERIOD_COMPARE_CONFIG}
            data={comparisonRows}
            barRadius={4}
            isLoading={isLoading}
            className="h-60 w-full aspect-auto"
            chartProps={{ margin: { top: 8, right: 8, left: 0, bottom: 0 } }}
          >
            <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
            <EvilBarChart.XAxis
              dataKey="periodLabel"
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espresso }}
            />
            <EvilBarChart.YAxis
              tickFormatter={formatCompactEtb}
              width={48}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilBarChart.Tooltip
              valueFormatter={(val, _key, payload) => {
                const row = payload as { ordersCount?: number } | undefined;
                return `${formatTooltipEtb(val)} (${row?.ordersCount ?? 0} orders)`;
              }}
            />
            <EvilBarChart.Bar dataKey="netSalesEtb" variant="duotone" enableHoverHighlight />
          </EvilBarChart>
        </div>
      )}
    </div>
  );
}

const PROMOTIONS_CONFIG = {
  orderRevenueGeneratedEtb: {
    label: 'Order Revenue (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.espresso] },
  },
  discountGrantedInRangeEtb: {
    label: 'Discount Granted (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
} satisfies ChartConfig;

export function PromotionsPerformanceChart({
  items,
  isLoading = false,
}: {
  items: NonNullable<AdminReportsData['promotionsReport']>['items'];
  isLoading?: boolean;
}) {
  const activeOrUsed = useMemo(
    () =>
      items
        .filter((p) => p.orderRevenueGeneratedEtb > 0 || p.discountGrantedInRangeEtb > 0)
        .slice(0, 8),
    [items]
  );

  if (!isLoading && activeOrUsed.length === 0) {
    return null;
  }

  return (
    <div className="border border-espresso/12 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
          Campaign Revenue vs. Discount Impact
        </h3>
        <span className="text-[11px] text-espresso-soft">Top active/redeemed promo codes</span>
      </div>

      <EvilBarChart
        config={PROMOTIONS_CONFIG}
        data={activeOrUsed}
        layout="horizontal"
        barRadius={4}
        isLoading={isLoading}
        className="h-60 w-full aspect-auto"
        chartProps={{ margin: { top: 6, right: 16, left: 4, bottom: 0 } }}
      >
        <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
        <EvilBarChart.XAxis
          tickFormatter={formatCompactEtb}
          tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
        />
        <EvilBarChart.YAxis
          dataKey="code"
          width={96}
          tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espresso }}
        />
        <EvilBarChart.Tooltip valueFormatter={(val) => formatTooltipEtb(val)} />
        <EvilBarChart.Legend isClickable verticalAlign="top" align="left" />
        <EvilBarChart.Bar dataKey="orderRevenueGeneratedEtb" variant="default" isClickable />
        <EvilBarChart.Bar dataKey="discountGrantedInRangeEtb" variant="duotone" isClickable />
      </EvilBarChart>
    </div>
  );
}

/* ============================================================================
   2. ORDERS REPORT CHARTS
   ============================================================================ */

const ORDERS_TREND_LINE_CONFIG = {
  ordersCount: {
    label: 'Orders Placed',
    colors: { light: [LUSSO_CHART_COLORS.crimson] },
  },
} satisfies ChartConfig;

const FULFILLMENT_BAR_CONFIG = {
  orderValueEtb: {
    label: 'Order Value (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
} satisfies ChartConfig;

const ORDER_STATUS_COLORS: Record<string, string> = {
  completed: LUSSO_CHART_COLORS.emerald,
  ready: LUSSO_CHART_COLORS.gold,
  preparing: LUSSO_CHART_COLORS.goldMuted,
  confirmed: LUSSO_CHART_COLORS.espressoSoft,
  pending: LUSSO_CHART_COLORS.taupe,
  cancelled: LUSSO_CHART_COLORS.crimson,
};

export function OrdersReportCharts({
  ordersReport,
  salesSeries,
  isLoading = false,
}: {
  ordersReport: NonNullable<AdminReportsData['ordersReport']>;
  salesSeries?: NonNullable<AdminReportsData['salesReport']>['series'];
  isLoading?: boolean;
}) {
  const [selectedStatus, setSelectedStatus] = useState<string | null>(null);

  const { statusChartData, statusConfig, totalCount } = useMemo(() => {
    const nonZero = ordersReport.byStatus.filter((s) => s.count > 0);
    const source = nonZero.length > 0 ? nonZero : ordersReport.byStatus;
    const cfg: ChartConfig = {};
    const rows = source.map((s, idx) => {
      const slug = sanitizeChartKey(s.status, `status_${idx}`);
      cfg[slug] = {
        label: s.label,
        colors: {
          light: [
            ORDER_STATUS_COLORS[s.status] ??
              LUSSO_SERIES_PALETTE[idx % LUSSO_SERIES_PALETTE.length],
          ],
        },
      };
      return {
        statusSlug: slug,
        label: s.label,
        count: s.count,
        orderValueEtb: s.orderValueEtb,
      };
    });
    return {
      statusChartData: rows,
      statusConfig: cfg,
      totalCount: ordersReport.totalOrders,
    };
  }, [ordersReport]);

  const fulfillmentRows = useMemo(
    () =>
      ordersReport.byFulfillment.map((f) => ({
        methodLabel: f.fulfillmentMethod.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        count: f.count,
        orderValueEtb: f.orderValueEtb,
      })),
    [ordersReport.byFulfillment]
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Status Distribution Donut */}
      <div className="border border-espresso/12 bg-white p-5 lg:col-span-5">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Order Status Distribution
          </h3>
          <span className="text-xs tabular-nums text-espresso-soft">{totalCount} total</span>
        </div>

        {!isLoading && totalCount === 0 ? (
          <ChartEmptyState message="No orders in selected range to display status mix." />
        ) : (
          <div className="space-y-3">
            <EvilPieChart
              config={statusConfig}
              data={statusChartData}
              dataKey="count"
              nameKey="statusSlug"
              isLoading={isLoading}
              onSelectionChange={(sel) => setSelectedStatus(sel?.dataKey ?? null)}
              className="h-52 w-full aspect-auto"
            >
              <EvilPieChart.Tooltip
                valueFormatter={(val, _key, payload) => {
                  const row = payload as { orderValueEtb?: number } | undefined;
                  return `${Number(val ?? 0)} orders · ${formatEtb(row?.orderValueEtb ?? 0)}`;
                }}
              />
              <EvilPieChart.Pie
                innerRadius="54%"
                outerRadius="84%"
                paddingAngle={3}
                cornerRadius={4}
                isClickable
              />
            </EvilPieChart>
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-espresso-soft">
              {statusChartData.map((row) => {
                const color = statusConfig[row.statusSlug]?.colors?.light?.[0];
                const dimmed = selectedStatus !== null && selectedStatus !== row.statusSlug;
                return (
                  <span
                    key={row.statusSlug}
                    className={`inline-flex items-center gap-1.5 transition-opacity ${
                      dimmed ? 'opacity-40' : 'opacity-100'
                    }`}
                  >
                    <span className="h-2 w-2" style={{ backgroundColor: color }} aria-hidden="true" />
                    <span>
                      {row.label}: <strong className="text-espresso">{row.count}</strong>
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Order Volume Line Chart */}
      <div className="border border-espresso/12 bg-white p-5 lg:col-span-4">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Order Volume Trend
          </h3>
          <span className="text-[11px] text-espresso-soft">By Period</span>
        </div>

        {!isLoading && (!salesSeries || salesSeries.length === 0) ? (
          <ChartEmptyState message="No period order volume recorded in this date range." />
        ) : (
          <EvilLineChart
            config={ORDERS_TREND_LINE_CONFIG}
            data={salesSeries || []}
            curveType="monotone"
            animationType="left-to-right"
            isLoading={isLoading}
            className="h-60 w-full aspect-auto"
            chartProps={{ margin: { top: 8, right: 10, left: 0, bottom: 0 } }}
          >
            <EvilLineChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
            <EvilLineChart.XAxis
              dataKey="period"
              tickFormatter={formatShortPeriodLabel}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilLineChart.YAxis
              allowDecimals={false}
              width={32}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilLineChart.Tooltip
              labelFormatter={(val) => formatFullPeriodLabel(val)}
              valueFormatter={(val) => `${Number(val ?? 0)} order(s)`}
            />
            <EvilLineChart.Line dataKey="ordersCount" strokeVariant="solid" strokeWidth={2} glowing>
              <EvilLineChart.Dot variant="default" />
              <EvilLineChart.ActiveDot variant="border" />
            </EvilLineChart.Line>
          </EvilLineChart>
        )}
      </div>

      {/* Fulfillment Channel Bar */}
      <div className="border border-espresso/12 bg-white p-5 lg:col-span-3">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Fulfillment Mix
          </h3>
          <span className="text-[11px] text-espresso-soft">Value (ETB)</span>
        </div>

        {!isLoading && fulfillmentRows.every((r) => r.count === 0) ? (
          <ChartEmptyState message="No fulfillment data in range." />
        ) : (
          <EvilBarChart
            config={FULFILLMENT_BAR_CONFIG}
            data={fulfillmentRows}
            barRadius={4}
            isLoading={isLoading}
            className="h-60 w-full aspect-auto"
            chartProps={{ margin: { top: 8, right: 8, left: 0, bottom: 0 } }}
          >
            <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
            <EvilBarChart.XAxis
              dataKey="methodLabel"
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espresso }}
            />
            <EvilBarChart.YAxis
              tickFormatter={formatCompactEtb}
              width={44}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilBarChart.Tooltip
              valueFormatter={(val, _key, payload) => {
                const row = payload as { count?: number } | undefined;
                return `${formatTooltipEtb(val)} · ${row?.count ?? 0} orders`;
              }}
            />
            <EvilBarChart.Bar dataKey="orderValueEtb" variant="duotone" enableHoverHighlight />
          </EvilBarChart>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   3. PRODUCTS REPORT CHARTS
   ============================================================================ */

const PRODUCT_REVENUE_BAR_CONFIG = {
  orderRevenueEtb: {
    label: 'Order Revenue (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.crimson] },
  },
} satisfies ChartConfig;

const CATEGORY_COMPOSED_CONFIG = {
  orderRevenueEtb: {
    label: 'Category Revenue (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.espresso] },
  },
  unitsSold: {
    label: 'Units Sold',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
} satisfies ChartConfig;

export function ProductsReportCharts({
  productsReport,
  isLoading = false,
}: {
  productsReport: NonNullable<AdminReportsData['productsReport']>;
  isLoading?: boolean;
}) {
  const topProducts = useMemo(
    () =>
      productsReport.products.slice(0, 8).map((p) => ({
        ...p,
        shortName: truncateAxisText(p.productName, 18),
      })),
    [productsReport.products]
  );

  const categories = useMemo(
    () =>
      productsReport.categories.slice(0, 8).map((c) => ({
        ...c,
        shortCategory: truncateAxisText(c.categoryName, 14),
      })),
    [productsReport.categories]
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="border border-espresso/12 bg-white p-5 lg:col-span-6">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Top Products by Revenue
          </h3>
          <span className="text-[11px] text-espresso-soft">Top {topProducts.length} in range</span>
        </div>

        {!isLoading && topProducts.length === 0 ? (
          <ChartEmptyState message="No product sales recorded in this date range." />
        ) : (
          <EvilBarChart
            config={PRODUCT_REVENUE_BAR_CONFIG}
            data={topProducts}
            layout="horizontal"
            barRadius={4}
            isLoading={isLoading}
            className="h-64 w-full aspect-auto"
            chartProps={{ margin: { top: 4, right: 16, left: 4, bottom: 0 } }}
          >
            <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
            <EvilBarChart.XAxis
              tickFormatter={formatCompactEtb}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilBarChart.YAxis
              dataKey="shortName"
              width={126}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espresso }}
            />
            <EvilBarChart.Tooltip
              labelFormatter={(_label, payload) => {
                const row = payload?.[0]?.payload as { productName?: string } | undefined;
                return row?.productName ?? '';
              }}
              valueFormatter={(val, _key, payload) => {
                const row = payload as { unitsSold?: number } | undefined;
                return `${formatTooltipEtb(val)} · ${row?.unitsSold ?? 0} units`;
              }}
            />
            <EvilBarChart.Bar dataKey="orderRevenueEtb" variant="gradient" enableHoverHighlight />
          </EvilBarChart>
        )}
      </div>

      <div className="border border-espresso/12 bg-white p-5 lg:col-span-6">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Category Revenue &amp; Units Sold
          </h3>
          <span className="text-[11px] text-espresso-soft">Revenue bars · Units line</span>
        </div>

        {!isLoading && categories.length === 0 ? (
          <ChartEmptyState message="No category sales recorded in this date range." />
        ) : (
          <EvilComposedChart
            config={CATEGORY_COMPOSED_CONFIG}
            data={categories}
            curveType="monotone"
            isLoading={isLoading}
            className="h-64 w-full aspect-auto"
            chartProps={{ margin: { top: 8, right: 6, left: 0, bottom: 0 } }}
          >
            <EvilComposedChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
            <EvilComposedChart.XAxis
              dataKey="shortCategory"
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espresso }}
            />
            <EvilComposedChart.YAxis
              yAxisId="rev"
              tickFormatter={formatCompactEtb}
              width={48}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilComposedChart.YAxis
              yAxisId="units"
              orientation="right"
              allowDecimals={false}
              width={32}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.goldMuted }}
            />
            <EvilComposedChart.Tooltip
              labelFormatter={(_label, payload) => {
                const row = payload?.[0]?.payload as { categoryName?: string } | undefined;
                return row?.categoryName ?? '';
              }}
              valueFormatter={(val, key) =>
                key === 'unitsSold' ? `${Number(val ?? 0)} units` : formatTooltipEtb(val)
              }
            />
            <EvilComposedChart.Legend isClickable verticalAlign="top" align="left" />
            <EvilComposedChart.Bar
              dataKey="orderRevenueEtb"
              variant="duotone"
              radius={4}
              isClickable
              barProps={{ yAxisId: 'rev' }}
            />
            <EvilComposedChart.Line
              dataKey="unitsSold"
              strokeVariant="solid"
              isClickable
              lineProps={{ yAxisId: 'units', strokeWidth: 2 }}
            >
              <EvilComposedChart.Dot variant="default" />
              <EvilComposedChart.ActiveDot variant="border" />
            </EvilComposedChart.Line>
          </EvilComposedChart>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   4. PAYMENTS REPORT CHARTS
   ============================================================================ */

const PROVIDER_STACKED_CONFIG = {
  verifiedEtb: {
    label: 'Verified (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.emerald] },
  },
  pendingEtb: {
    label: 'Pending Verification (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
  refundedEtb: {
    label: 'Refunded (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.crimson] },
  },
} satisfies ChartConfig;

export function PaymentsReportCharts({
  paymentsReport,
  isLoading = false,
}: {
  paymentsReport: NonNullable<AdminReportsData['paymentsReport']>;
  isLoading?: boolean;
}) {
  const providers = paymentsReport.byProvider || [];

  const { pieData, pieConfig, totalNetVerified } = useMemo(() => {
    const cfg: ChartConfig = {};
    let totalNet = 0;
    const rows = providers.map((p, idx) => {
      const slug = sanitizeChartKey(p.providerCode, `prov_${idx}`);
      const color =
        p.category === 'cash'
          ? LUSSO_CHART_COLORS.emerald
          : p.category === 'mobile_money'
            ? LUSSO_CHART_COLORS.gold
            : LUSSO_SERIES_PALETTE[idx % LUSSO_SERIES_PALETTE.length];
      cfg[slug] = {
        label: p.providerName,
        colors: { light: [color] },
      };
      const val = Math.max(0, p.netVerifiedEtb);
      totalNet += val;
      return {
        providerSlug: slug,
        providerName: p.providerName,
        netVerifiedEtb: val,
        pendingEtb: Math.max(0, p.pendingEtb),
        recordedCount: p.recordedCount,
      };
    });
    const nonZero = rows.filter((r) => r.netVerifiedEtb > 0);
    return {
      pieData: nonZero.length > 0 ? nonZero : rows.filter((r) => r.pendingEtb > 0),
      pieConfig: cfg,
      totalNetVerified: totalNet,
    };
  }, [providers]);

  const stackRows = useMemo(
    () =>
      providers
        .filter((p) => p.verifiedEtb > 0 || p.pendingEtb > 0 || p.refundedEtb > 0 || p.recordedCount > 0)
        .map((p) => ({
          providerName: truncateAxisText(p.providerName, 14),
          fullName: p.providerName,
          verifiedEtb: Math.max(0, p.verifiedEtb),
          pendingEtb: Math.max(0, p.pendingEtb),
          refundedEtb: Math.max(0, p.refundedEtb),
        })),
    [providers]
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="border border-espresso/12 bg-white p-5 lg:col-span-5">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Provider Collection Share
            </h3>
            <p className="text-[11px] text-espresso-soft">
              Net verified collections by Cash, Bank &amp; Mobile Money
            </p>
          </div>
          <span className="text-xs font-medium tabular-nums text-emerald-800">
            {formatEtb(totalNetVerified)}
          </span>
        </div>

        {!isLoading && pieData.length === 0 ? (
          <ChartEmptyState message="No verified or pending payment provider totals in this range." />
        ) : (
          <EvilPieChart
            config={pieConfig}
            data={pieData}
            dataKey={totalNetVerified > 0 ? 'netVerifiedEtb' : 'pendingEtb'}
            nameKey="providerSlug"
            isLoading={isLoading}
            className="h-60 w-full aspect-auto"
          >
            <EvilPieChart.Tooltip
              valueFormatter={(val, _key, payload) => {
                const row = payload as { recordedCount?: number } | undefined;
                return `${formatTooltipEtb(val)} (${row?.recordedCount ?? 0} entries)`;
              }}
            />
            <EvilPieChart.Legend isClickable verticalAlign="bottom" align="center" />
            <EvilPieChart.Pie
              innerRadius="54%"
              outerRadius="82%"
              paddingAngle={3}
              cornerRadius={4}
              isClickable
            />
          </EvilPieChart>
        )}
      </div>

      <div className="border border-espresso/12 bg-white p-5 lg:col-span-7">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Provider Verification Breakdown
            </h3>
            <p className="text-[11px] text-espresso-soft">
              Stacked Verified vs. Pending Verification vs. Refunded amounts per provider
            </p>
          </div>
          <span className="text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
            Stacked ETB
          </span>
        </div>

        {!isLoading && stackRows.length === 0 ? (
          <ChartEmptyState message="No provider transactions recorded in this date range." />
        ) : (
          <EvilBarChart
            config={PROVIDER_STACKED_CONFIG}
            data={stackRows}
            stackType="stacked"
            barRadius={3}
            isLoading={isLoading}
            className="h-60 w-full aspect-auto"
            chartProps={{ margin: { top: 8, right: 12, left: 0, bottom: 0 } }}
          >
            <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
            <EvilBarChart.XAxis
              dataKey="providerName"
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espresso }}
            />
            <EvilBarChart.YAxis
              tickFormatter={formatCompactEtb}
              width={48}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilBarChart.Tooltip
              labelFormatter={(_label, payload) => {
                const row = payload?.[0]?.payload as { fullName?: string } | undefined;
                return row?.fullName ?? '';
              }}
              valueFormatter={(val) => formatTooltipEtb(val)}
            />
            <EvilBarChart.Legend isClickable verticalAlign="top" align="left" />
            <EvilBarChart.Bar dataKey="verifiedEtb" variant="default" isClickable />
            <EvilBarChart.Bar dataKey="pendingEtb" variant="default" isClickable />
            <EvilBarChart.Bar dataKey="refundedEtb" variant="default" isClickable />
          </EvilBarChart>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   5. CUSTOMERS REPORT CHARTS
   ============================================================================ */

const FREQUENCY_BAR_CONFIG = {
  count: {
    label: 'Customers',
    colors: { light: [LUSSO_CHART_COLORS.espresso] },
  },
} satisfies ChartConfig;

const TOP_CUSTOMERS_BAR_CONFIG = {
  totalSpendingEtb: {
    label: 'Lifetime Spend (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
} satisfies ChartConfig;

export function CustomersReportCharts({
  customersReport,
  isLoading = false,
}: {
  customersReport: NonNullable<AdminReportsData['customersReport']>;
  isLoading?: boolean;
}) {
  const frequencyRows = customersReport.frequencyDistribution || [];
  const topCustomerRows = useMemo(
    () =>
      customersReport.topCustomers.slice(0, 8).map((c) => ({
        shortName: truncateAxisText(c.fullName, 18),
        fullName: c.fullName,
        totalSpendingEtb: c.totalSpendingEtb,
        totalOrders: c.totalOrders,
        segment: c.isRegistered ? 'Registered' : 'Guest',
      })),
    [customersReport.topCustomers]
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="border border-espresso/12 bg-white p-5 lg:col-span-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Purchase Frequency Distribution
            </h3>
            <p className="text-[11px] text-espresso-soft">
              Registered ({customersReport.registeredCount}) vs. Guest ({customersReport.guestCount})
            </p>
          </div>
          <span className="text-xs tabular-nums text-espresso-soft">
            {customersReport.totalCustomers} total
          </span>
        </div>

        {!isLoading && frequencyRows.length === 0 ? (
          <ChartEmptyState message="No customer order frequency data available yet." />
        ) : (
          <EvilBarChart
            config={FREQUENCY_BAR_CONFIG}
            data={frequencyRows}
            barRadius={4}
            isLoading={isLoading}
            className="h-60 w-full aspect-auto"
            chartProps={{ margin: { top: 8, right: 12, left: 0, bottom: 0 } }}
          >
            <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
            <EvilBarChart.XAxis
              dataKey="bucket"
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espresso }}
            />
            <EvilBarChart.YAxis
              allowDecimals={false}
              width={36}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilBarChart.Tooltip valueFormatter={(val) => `${Number(val ?? 0)} customer(s)`} />
            <EvilBarChart.Bar dataKey="count" variant="duotone" enableHoverHighlight />
          </EvilBarChart>
        )}
      </div>

      <div className="border border-espresso/12 bg-white p-5 lg:col-span-7">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Top Customers by Lifetime Spending
          </h3>
          <span className="text-[11px] text-espresso-soft">
            Top {topCustomerRows.length} buyers (ETB)
          </span>
        </div>

        {!isLoading && topCustomerRows.length === 0 ? (
          <ChartEmptyState message="Customer spend ranking will appear once orders are placed." />
        ) : (
          <EvilBarChart
            config={TOP_CUSTOMERS_BAR_CONFIG}
            data={topCustomerRows}
            layout="horizontal"
            barRadius={4}
            isLoading={isLoading}
            className="h-60 w-full aspect-auto"
            chartProps={{ margin: { top: 4, right: 16, left: 4, bottom: 0 } }}
          >
            <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
            <EvilBarChart.XAxis
              tickFormatter={formatCompactEtb}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilBarChart.YAxis
              dataKey="shortName"
              width={126}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espresso }}
            />
            <EvilBarChart.Tooltip
              labelFormatter={(_label, payload) => {
                const row = payload?.[0]?.payload as { fullName?: string; segment?: string } | undefined;
                return row ? `${row.fullName} (${row.segment})` : '';
              }}
              valueFormatter={(val, _key, payload) => {
                const row = payload as { totalOrders?: number } | undefined;
                return `${formatTooltipEtb(val)} · ${row?.totalOrders ?? 0} orders`;
              }}
            />
            <EvilBarChart.Bar dataKey="totalSpendingEtb" variant="gradient" enableHoverHighlight />
          </EvilBarChart>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   6. INVENTORY & RECIPES REPORT CHARTS
   ============================================================================ */

const STOCK_VS_REORDER_CONFIG = {
  currentStock: {
    label: 'Current Stock',
    colors: { light: [LUSSO_CHART_COLORS.emerald] },
  },
  reorderLevel: {
    label: 'Reorder Threshold',
    colors: { light: [LUSSO_CHART_COLORS.crimson] },
  },
} satisfies ChartConfig;

const STOCK_MOVEMENT_LINE_CONFIG = {
  inflowQty: {
    label: 'Stock In (Purchases / +Adj)',
    colors: { light: [LUSSO_CHART_COLORS.emerald] },
  },
  outflowQty: {
    label: 'Stock Out (Usage / Loss)',
    colors: { light: [LUSSO_CHART_COLORS.crimson] },
  },
} satisfies ChartConfig;

const STOCK_VALUE_CONFIG = {
  estimatedValueEtb: {
    label: 'Estimated Stock Value (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
} satisfies ChartConfig;

function toAddisDateKey(isoString: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Addis_Ababa',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(isoString));
  } catch {
    return isoString.slice(0, 10);
  }
}

export function InventoryStockCharts({
  inventoryReport,
  isLoading = false,
}: {
  inventoryReport: AdminReportsData['inventoryReport'];
  isLoading?: boolean;
}) {
  // Prioritize out-of-stock / low-stock ingredients so critical items surface cleanly
  const stockComparisonRows = useMemo(() => {
    const sorted = [...inventoryReport.ingredients].sort((a, b) => {
      const ratioA = a.reorderLevel > 0 ? a.currentStock / a.reorderLevel : Number.MAX_SAFE_INTEGER;
      const ratioB = b.reorderLevel > 0 ? b.currentStock / b.reorderLevel : Number.MAX_SAFE_INTEGER;
      return ratioA - ratioB;
    });
    return sorted.slice(0, 10).map((ing) => ({
      shortName: truncateAxisText(ing.name, 14),
      fullName: ing.name,
      unit: ing.unit,
      currentStock: ing.currentStock,
      reorderLevel: ing.reorderLevel,
    }));
  }, [inventoryReport.ingredients]);

  // Group movements by Addis Ababa calendar date
  const movementSeries = useMemo(() => {
    const map = new Map<string, { date: string; inflowQty: number; outflowQty: number }>();
    for (const tx of inventoryReport.stockMovements || []) {
      const dateKey = toAddisDateKey(tx.createdAtIso);
      const entry = map.get(dateKey) ?? { date: dateKey, inflowQty: 0, outflowQty: 0 };
      if (tx.quantityDelta >= 0) {
        entry.inflowQty = Number((entry.inflowQty + tx.quantityDelta).toFixed(2));
      } else {
        entry.outflowQty = Number((entry.outflowQty + Math.abs(tx.quantityDelta)).toFixed(2));
      }
      map.set(dateKey, entry);
    }
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [inventoryReport.stockMovements]);

  const valuedIngredients = useMemo(
    () =>
      inventoryReport.ingredients
        .filter((i) => typeof i.estimatedValueEtb === 'number' && i.estimatedValueEtb > 0)
        .sort((a, b) => (b.estimatedValueEtb ?? 0) - (a.estimatedValueEtb ?? 0))
        .slice(0, 8)
        .map((i) => ({
          shortName: truncateAxisText(i.name, 16),
          fullName: i.name,
          estimatedValueEtb: i.estimatedValueEtb ?? 0,
        })),
    [inventoryReport.ingredients]
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-espresso/12 bg-white p-5 lg:col-span-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Stock Quantity vs. Reorder Level
              </h3>
              <p className="text-[11px] text-espresso-soft">
                Lowest stock-to-threshold items prioritized first
              </p>
            </div>
            <span className="text-[11px] text-espresso-soft">
              Top {stockComparisonRows.length} items
            </span>
          </div>

          {!isLoading && stockComparisonRows.length === 0 ? (
            <ChartEmptyState message="No active ingredients available to chart." />
          ) : (
            <EvilBarChart
              config={STOCK_VS_REORDER_CONFIG}
              data={stockComparisonRows}
              barRadius={3}
              barGap={3}
              isLoading={isLoading}
              className="h-64 w-full aspect-auto"
              chartProps={{ margin: { top: 8, right: 8, left: 0, bottom: 0 } }}
            >
              <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
              <EvilBarChart.XAxis
                dataKey="shortName"
                tick={{ fontSize: 10, fill: LUSSO_CHART_COLORS.espresso }}
              />
              <EvilBarChart.YAxis
                width={38}
                tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
              />
              <EvilBarChart.Tooltip
                labelFormatter={(_label, payload) => {
                  const row = payload?.[0]?.payload as { fullName?: string } | undefined;
                  return row?.fullName ?? '';
                }}
                valueFormatter={(val, _key, payload) => {
                  const row = payload as { unit?: string } | undefined;
                  return `${Number(val ?? 0)} ${row?.unit ?? ''}`.trim();
                }}
              />
              <EvilBarChart.Legend isClickable verticalAlign="top" align="left" />
              <EvilBarChart.Bar dataKey="currentStock" variant="default" isClickable />
              <EvilBarChart.Bar dataKey="reorderLevel" variant="duotone" isClickable />
            </EvilBarChart>
          )}
        </div>

        <div className="border border-espresso/12 bg-white p-5 lg:col-span-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Stock Movement Trend (EAT)
              </h3>
              <p className="text-[11px] text-espresso-soft">
                Daily stock inflows vs. production usage &amp; wastage quantities
              </p>
            </div>
            <span className="text-[11px] text-espresso-soft">
              {movementSeries.length} active day(s)
            </span>
          </div>

          {!isLoading && movementSeries.length === 0 ? (
            <ChartEmptyState message="No stock movements recorded in the selected date range." />
          ) : (
            <EvilLineChart
              config={STOCK_MOVEMENT_LINE_CONFIG}
              data={movementSeries}
              curveType="monotone"
              isLoading={isLoading}
              className="h-64 w-full aspect-auto"
              chartProps={{ margin: { top: 8, right: 12, left: 0, bottom: 0 } }}
            >
              <EvilLineChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
              <EvilLineChart.XAxis
                dataKey="date"
                tickFormatter={formatShortPeriodLabel}
                tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
              />
              <EvilLineChart.YAxis
                width={38}
                tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
              />
              <EvilLineChart.Tooltip
                labelFormatter={(val) => formatFullPeriodLabel(val)}
                valueFormatter={(val) => `${Number(val ?? 0)} units`}
              />
              <EvilLineChart.Legend isClickable verticalAlign="top" align="left" />
              <EvilLineChart.Line dataKey="inflowQty" strokeVariant="solid" strokeWidth={2} isClickable>
                <EvilLineChart.Dot variant="default" />
                <EvilLineChart.ActiveDot variant="border" />
              </EvilLineChart.Line>
              <EvilLineChart.Line dataKey="outflowQty" strokeVariant="dashed" strokeWidth={2} isClickable>
                <EvilLineChart.Dot variant="default" />
                <EvilLineChart.ActiveDot variant="border" />
              </EvilLineChart.Line>
            </EvilLineChart>
          )}
        </div>
      </div>

      {valuedIngredients.length > 0 && (
        <div className="border border-espresso/12 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Highest-Value Stock Holdings
              </h3>
              <p className="text-[11px] text-espresso-soft">
                Estimated valuation for costed ingredients only
              </p>
            </div>
            <span className="text-xs font-medium tabular-nums text-espresso">
              Total Valued: {formatEtb(inventoryReport.totalEstimatedStockValueEtb ?? 0)}
            </span>
          </div>

          <EvilBarChart
            config={STOCK_VALUE_CONFIG}
            data={valuedIngredients}
            layout="horizontal"
            barRadius={4}
            isLoading={isLoading}
            className="h-56 w-full aspect-auto"
            chartProps={{ margin: { top: 4, right: 16, left: 4, bottom: 0 } }}
          >
            <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
            <EvilBarChart.XAxis
              tickFormatter={formatCompactEtb}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilBarChart.YAxis
              dataKey="shortName"
              width={126}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espresso }}
            />
            <EvilBarChart.Tooltip
              labelFormatter={(_label, payload) => {
                const row = payload?.[0]?.payload as { fullName?: string } | undefined;
                return row?.fullName ?? '';
              }}
              valueFormatter={(val) => formatTooltipEtb(val)}
            />
            <EvilBarChart.Bar dataKey="estimatedValueEtb" variant="gradient" enableHoverHighlight />
          </EvilBarChart>
        </div>
      )}
    </div>
  );
}

const RECIPE_COST_CONFIG = {
  sellingPriceEtb: {
    label: 'Selling Price (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.espresso] },
  },
  costPerUnitEtb: {
    label: 'Estimated Recipe Unit Cost (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
} satisfies ChartConfig;

export function RecipeCostComparisonChart({
  items,
  isLoading = false,
}: {
  items: AdminReportsData['recipesReport']['items'];
  isLoading?: boolean;
}) {
  const costComplete = useMemo(
    () =>
      items
        .filter((r) => r.isCostComplete && r.costPerUnitEtb !== null)
        .slice(0, 10)
        .map((r) => ({
          shortName: truncateAxisText(r.name, 14),
          fullName: `${r.name} (${r.productName})`,
          sellingPriceEtb: r.sellingPriceEtb,
          costPerUnitEtb: r.costPerUnitEtb ?? 0,
          marginPct: r.estimatedMarginPercent,
        })),
    [items]
  );

  if (!isLoading && costComplete.length === 0) {
    return null;
  }

  return (
    <div className="border border-espresso/12 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Estimated Recipe Unit Cost vs. Selling Price
          </h3>
          <p className="text-[11px] text-espresso-soft">
            Shown for recipes with complete ingredient unit cost coverage
          </p>
        </div>
        <span className="text-[11px] text-espresso-soft">{costComplete.length} costed recipe(s)</span>
      </div>

      <EvilBarChart
        config={RECIPE_COST_CONFIG}
        data={costComplete}
        barRadius={3}
        barGap={4}
        isLoading={isLoading}
        className="h-60 w-full aspect-auto"
        chartProps={{ margin: { top: 8, right: 12, left: 0, bottom: 0 } }}
      >
        <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
        <EvilBarChart.XAxis
          dataKey="shortName"
          tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espresso }}
        />
        <EvilBarChart.YAxis
          tickFormatter={formatCompactEtb}
          width={48}
          tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
        />
        <EvilBarChart.Tooltip
          labelFormatter={(_label, payload) => {
            const row = payload?.[0]?.payload as { fullName?: string; marginPct?: number | null } | undefined;
            const marginText =
              row?.marginPct !== null && row?.marginPct !== undefined
                ? ` · Est. Margin ${row.marginPct}%`
                : '';
            return `${row?.fullName ?? ''}${marginText}`;
          }}
          valueFormatter={(val) => formatTooltipEtb(val)}
        />
        <EvilBarChart.Legend isClickable verticalAlign="top" align="left" />
        <EvilBarChart.Bar dataKey="sellingPriceEtb" variant="default" isClickable />
        <EvilBarChart.Bar dataKey="costPerUnitEtb" variant="duotone" isClickable />
      </EvilBarChart>
    </div>
  );
}

/* ============================================================================
   7. FINANCE REPORT CHARTS
   ============================================================================ */

const FINANCE_TRENDS_CONFIG = {
  netSalesEtb: {
    label: 'Net Sales (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.espresso] },
  },
  verifiedCollectionsEtb: {
    label: 'Verified Collections (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.emerald] },
  },
  expensesEtb: {
    label: 'Operating Expenses (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.crimson] },
  },
  netCashPositionEtb: {
    label: 'Net Cash Position (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
} satisfies ChartConfig;

const CHANNEL_RECON_CONFIG = {
  verifiedEtb: {
    label: 'Verified Collections (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.emerald] },
  },
  pendingOrExpensesEtb: {
    label: 'Pending / Channel Expenses (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
} satisfies ChartConfig;

export function FinanceReportCharts({
  financialReport,
  groupBy,
  isLoading = false,
}: {
  financialReport: NonNullable<AdminReportsData['financialReport']>;
  groupBy: 'daily' | 'weekly' | 'monthly';
  isLoading?: boolean;
}) {
  const trends = financialReport.trendsSeries || [];

  const channelRows = useMemo(
    () => [
      {
        channel: 'Physical Cash',
        verifiedEtb: financialReport.reconciliationByChannel.physicalCash.netVerifiedEtb,
        pendingOrExpensesEtb: financialReport.reconciliationByChannel.physicalCash.expensesPaidEtb,
        secondaryNote: 'Cash Expenses',
      },
      {
        channel: 'Bank Transfers',
        verifiedEtb: financialReport.reconciliationByChannel.bankTransfers.netVerifiedEtb,
        pendingOrExpensesEtb: financialReport.reconciliationByChannel.bankTransfers.pendingEtb,
        secondaryNote: 'Pending Verification',
      },
      {
        channel: 'Mobile Money',
        verifiedEtb: financialReport.reconciliationByChannel.mobileMoney.netVerifiedEtb,
        pendingOrExpensesEtb: financialReport.reconciliationByChannel.mobileMoney.pendingEtb,
        secondaryNote: 'Pending Verification',
      },
    ],
    [financialReport.reconciliationByChannel]
  );

  const { expensePieData, expensePieConfig, totalExpenses } = useMemo(() => {
    const cfg: ChartConfig = {};
    let total = 0;
    const rows = financialReport.expensesByCategory.map((e, idx) => {
      const slug = sanitizeChartKey(e.category, `exp_${idx}`);
      const label = e.category.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      cfg[slug] = {
        label,
        colors: { light: [LUSSO_SERIES_PALETTE[idx % LUSSO_SERIES_PALETTE.length]] },
      };
      total += e.amountEtb;
      return {
        categorySlug: slug,
        label,
        amountEtb: e.amountEtb,
        count: e.count,
      };
    });
    return { expensePieData: rows, expensePieConfig: cfg, totalExpenses: total };
  }, [financialReport.expensesByCategory]);

  return (
    <div className="space-y-6">
      <div className="border border-espresso/12 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              Sales, Verified Collections &amp; Net Cash Position ({groupBy})
            </h3>
            <p className="text-[11px] text-espresso-soft">
              Verified cash/electronic inflows vs. expenses (bars) and net cash position (line)
            </p>
          </div>
          <span className="text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
            ETB · Cash Flow
          </span>
        </div>

        {!isLoading && trends.length === 0 ? (
          <ChartEmptyState message="No financial transaction trends recorded in this date range." />
        ) : (
          <EvilComposedChart
            config={FINANCE_TRENDS_CONFIG}
            data={trends}
            xDataKey="period"
            curveType="monotone"
            barGap={3}
            isLoading={isLoading}
            className="h-72 w-full aspect-auto"
            chartProps={{ margin: { top: 8, right: 12, left: 0, bottom: 0 } }}
          >
            <EvilComposedChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
            <EvilComposedChart.XAxis
              dataKey="period"
              tickFormatter={formatShortPeriodLabel}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilComposedChart.YAxis
              tickFormatter={formatCompactEtb}
              width={52}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilComposedChart.Tooltip
              labelFormatter={(val) => formatFullPeriodLabel(val)}
              valueFormatter={(val) => formatTooltipEtb(val)}
            />
            <EvilComposedChart.Legend isClickable verticalAlign="top" align="left" />
            <EvilComposedChart.Bar dataKey="netSalesEtb" variant="default" radius={3} isClickable />
            <EvilComposedChart.Bar
              dataKey="verifiedCollectionsEtb"
              variant="default"
              radius={3}
              isClickable
            />
            <EvilComposedChart.Bar dataKey="expensesEtb" variant="default" radius={3} isClickable />
            <EvilComposedChart.Line
              dataKey="netCashPositionEtb"
              strokeVariant="solid"
              glow
              isClickable
            >
              <EvilComposedChart.Dot variant="default" />
              <EvilComposedChart.ActiveDot variant="border" />
            </EvilComposedChart.Line>
            {trends.length > 14 && (
              <EvilComposedChart.Brush
                height={32}
                formatLabel={(val) => formatShortPeriodLabel(String(val ?? ''))}
              />
            )}
          </EvilComposedChart>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-espresso/12 bg-white p-5 lg:col-span-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Channel Reconciliation Comparison
              </h3>
              <p className="text-[11px] text-espresso-soft">
                Physical Cash vs. Bank Transfers vs. Mobile Money
              </p>
            </div>
            <span className="text-[11px] text-espresso-soft">Verified vs. Pending/Exp</span>
          </div>

          <EvilBarChart
            config={CHANNEL_RECON_CONFIG}
            data={channelRows}
            barRadius={4}
            barGap={4}
            isLoading={isLoading}
            className="h-60 w-full aspect-auto"
            chartProps={{ margin: { top: 8, right: 12, left: 0, bottom: 0 } }}
          >
            <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
            <EvilBarChart.XAxis
              dataKey="channel"
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espresso }}
            />
            <EvilBarChart.YAxis
              tickFormatter={formatCompactEtb}
              width={48}
              tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
            />
            <EvilBarChart.Tooltip
              valueFormatter={(val, key, payload) => {
                const row = payload as { secondaryNote?: string } | undefined;
                const suffix = key === 'pendingOrExpensesEtb' && row?.secondaryNote ? ` (${row.secondaryNote})` : '';
                return `${formatTooltipEtb(val)}${suffix}`;
              }}
            />
            <EvilBarChart.Legend isClickable verticalAlign="top" align="left" />
            <EvilBarChart.Bar dataKey="verifiedEtb" variant="default" isClickable />
            <EvilBarChart.Bar dataKey="pendingOrExpensesEtb" variant="duotone" isClickable />
          </EvilBarChart>
        </div>

        <div className="border border-espresso/12 bg-white p-5 lg:col-span-6">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Operating Expenses by Category
              </h3>
              <p className="text-[11px] text-espresso-soft">
                Recorded cash &amp; electronic expenses in selected range
              </p>
            </div>
            <span className="text-xs font-medium tabular-nums text-crimson">
              {formatEtb(totalExpenses)}
            </span>
          </div>

          {!isLoading && expensePieData.length === 0 ? (
            <ChartEmptyState message="No operating expenses recorded in this date range." />
          ) : (
            <EvilPieChart
              config={expensePieConfig}
              data={expensePieData}
              dataKey="amountEtb"
              nameKey="categorySlug"
              isLoading={isLoading}
              className="h-60 w-full aspect-auto"
            >
              <EvilPieChart.Tooltip
                valueFormatter={(val, _key, payload) => {
                  const row = payload as { count?: number } | undefined;
                  return `${formatTooltipEtb(val)} (${row?.count ?? 0} entries)`;
                }}
              />
              <EvilPieChart.Legend isClickable verticalAlign="bottom" align="center" />
              <EvilPieChart.Pie
                innerRadius="54%"
                outerRadius="82%"
                paddingAngle={3}
                cornerRadius={4}
                isClickable
              />
            </EvilPieChart>
          )}
        </div>
      </div>
    </div>
  );
}
