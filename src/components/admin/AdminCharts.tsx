import { useMemo, useState } from 'react';
import { EvilAreaChart } from '@/src/components/evilcharts/charts/recharts-area-chart';
import { EvilBarChart } from '@/src/components/evilcharts/charts/recharts-bar-chart';
import { EvilPieChart } from '@/src/components/evilcharts/charts/recharts-pie-chart';
import { EvilRadialChart } from '@/src/components/evilcharts/charts/recharts-radial-chart';
import type { ChartConfig } from '@/src/components/evilcharts/ui/recharts-chart';
import { formatEtb } from '../../lib/formatters';
import type {
  AdminDashboardOverview,
  ProviderDistributionSlice,
} from '../../types/patisserie';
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

const SALES_AREA_CONFIG = {
  orderTotalsEtb: {
    label: 'Order Totals (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.crimson] },
  },
  verifiedRevenueEtb: {
    label: 'Verified Revenue (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
} satisfies ChartConfig;

export function SalesOverTimeChart({
  data,
  hasOrderData,
  isLoading = false,
}: {
  data: AdminDashboardOverview['charts']['salesOverTime'];
  hasOrderData: boolean;
  isLoading?: boolean;
}) {
  if (!isLoading && (!hasOrderData || data.length === 0)) {
    return (
      <ChartEmptyState message="No order or payment totals recorded in the last 14 days yet. Sales trends appear automatically once orders are placed." />
    );
  }

  const peakSales = Math.max(
    0,
    ...data.map((d) => Math.max(d.orderTotalsEtb, d.verifiedRevenueEtb))
  );
  const totalVerified = data.reduce((sum, d) => sum + d.verifiedRevenueEtb, 0);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-espresso-soft">
        <span>Click legend series to highlight · Addis Ababa (EAT)</span>
        <span className="tabular-nums">
          Peak: <strong className="font-medium text-espresso">{formatEtb(peakSales)}</strong> ·
          Verified: <strong className="font-medium text-emerald-800">{formatEtb(totalVerified)}</strong>
        </span>
      </div>

      <EvilAreaChart
        config={SALES_AREA_CONFIG}
        data={data}
        curveType="monotone"
        animationType="left-to-right"
        isLoading={isLoading}
        className="h-64 w-full aspect-auto"
        chartProps={{ margin: { top: 8, right: 8, left: 0, bottom: 0 } }}
      >
        <EvilAreaChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
        <EvilAreaChart.XAxis
          dataKey="date"
          tickFormatter={formatShortPeriodLabel}
          tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
        />
        <EvilAreaChart.YAxis
          tickFormatter={formatCompactEtb}
          width={48}
          tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
        />
        <EvilAreaChart.Tooltip
          labelFormatter={(val) => formatFullPeriodLabel(val)}
          valueFormatter={(val) => formatTooltipEtb(val)}
        />
        <EvilAreaChart.Legend isClickable verticalAlign="top" align="left" variant="rounded-square" />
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
      </EvilAreaChart>
    </div>
  );
}

const REVENUE_COMPARISON_CONFIG = {
  orderTotalsEtb: {
    label: 'Order Totals (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
  verifiedRevenueEtb: {
    label: 'Verified Revenue (ETB)',
    colors: { light: [LUSSO_CHART_COLORS.espresso] },
  },
} satisfies ChartConfig;

export function RevenueComparisonChart({
  data,
  hasOrderData,
  isLoading = false,
}: {
  data: AdminDashboardOverview['charts']['salesOverTime'];
  hasOrderData: boolean;
  isLoading?: boolean;
}) {
  if (!isLoading && (!hasOrderData || data.length === 0)) {
    return (
      <ChartEmptyState message="Revenue comparison will appear once daily orders are recorded." />
    );
  }

  const totalOrders = data.reduce((sum, d) => sum + d.ordersCount, 0);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-espresso-soft">
        <span>Side-by-side daily comparison · ETB</span>
        <span className="tabular-nums">
          Total Orders: <strong className="font-medium text-espresso">{totalOrders}</strong>
        </span>
      </div>

      <EvilBarChart
        config={REVENUE_COMPARISON_CONFIG}
        data={data}
        stackType="default"
        barRadius={3}
        barGap={4}
        animationType="left-to-right"
        isLoading={isLoading}
        className="h-64 w-full aspect-auto"
        chartProps={{
          margin: { top: 8, right: 8, left: 0, bottom: 0 },
          barCategoryGap: '22%',
        }}
      >
        <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
        <EvilBarChart.XAxis
          dataKey="date"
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
    </div>
  );
}

export const RevenueOrdersComposedChart = RevenueComparisonChart;

const ORDERS_VOLUME_CONFIG = {
  ordersCount: {
    label: 'Daily Orders',
    colors: { light: [LUSSO_CHART_COLORS.crimson] },
  },
} satisfies ChartConfig;

export function OrdersOverTimeChart({
  data,
  hasOrderData,
  isLoading = false,
}: {
  data: AdminDashboardOverview['charts']['salesOverTime'];
  hasOrderData: boolean;
  isLoading?: boolean;
}) {
  if (!isLoading && (!hasOrderData || data.length === 0)) {
    return (
      <ChartEmptyState message="No customer orders recorded in the last 14 days yet." />
    );
  }

  const maxCount = Math.max(0, ...data.map((d) => d.ordersCount));
  const totalOrders = data.reduce((sum, d) => sum + d.ordersCount, 0);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-espresso-soft">
        <span>Daily Order Count (Last 14 Days)</span>
        <span className="tabular-nums">
          Total: <strong className="font-medium text-espresso">{totalOrders}</strong> · Peak/Day:{' '}
          <strong className="font-medium text-crimson">{maxCount}</strong>
        </span>
      </div>

      <EvilAreaChart
        config={ORDERS_VOLUME_CONFIG}
        data={data}
        curveType="monotone"
        animationType="left-to-right"
        isLoading={isLoading}
        className="h-64 w-full aspect-auto"
        chartProps={{ margin: { top: 8, right: 10, left: 0, bottom: 0 } }}
      >
        <EvilAreaChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
        <EvilAreaChart.XAxis
          dataKey="date"
          tickFormatter={formatShortPeriodLabel}
          tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
        />
        <EvilAreaChart.YAxis
          allowDecimals={false}
          width={32}
          tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
        />
        <EvilAreaChart.Tooltip
          labelFormatter={(val) => formatFullPeriodLabel(val)}
          valueFormatter={(val) => `${Number(val ?? 0)} order(s)`}
        />
        <EvilAreaChart.Area
          dataKey="ordersCount"
          variant="gradient"
          strokeVariant="solid"
          strokeWidth={2}
        >
          <EvilAreaChart.Dot variant="default" />
          <EvilAreaChart.ActiveDot variant="border" />
        </EvilAreaChart.Area>
      </EvilAreaChart>
    </div>
  );
}

const ORDER_STATUS_COLOR_MAP: Record<string, string> = {
  completed: LUSSO_CHART_COLORS.emerald,
  ready: LUSSO_CHART_COLORS.gold,
  preparing: LUSSO_CHART_COLORS.goldMuted,
  confirmed: LUSSO_CHART_COLORS.espressoSoft,
  pending: LUSSO_CHART_COLORS.taupe,
  cancelled: LUSSO_CHART_COLORS.crimson,
};

export function OrdersByStatusChart({
  items,
  isLoading = false,
}: {
  items: AdminDashboardOverview['charts']['ordersByStatus'];
  isLoading?: boolean;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const total = items.reduce((acc, i) => acc + i.count, 0);

  const { chartData, chartConfig } = useMemo(() => {
    const nonZero = items.filter((item) => item.count > 0);
    const source = nonZero.length > 0 ? nonZero : items;
    const cfg: ChartConfig = {};
    const rows = source.map((row, idx) => {
      const slug = sanitizeChartKey(row.status, `status_${idx}`);
      cfg[slug] = {
        label: row.label,
        colors: {
          light: [
            ORDER_STATUS_COLOR_MAP[row.status] ??
              LUSSO_SERIES_PALETTE[idx % LUSSO_SERIES_PALETTE.length],
          ],
        },
      };
      return {
        statusKey: slug,
        label: row.label,
        count: row.count,
        pct: total > 0 ? Math.round((row.count / total) * 100) : 0,
      };
    });
    return { chartData: rows, chartConfig: cfg };
  }, [items, total]);

  if (!isLoading && total === 0) {
    return (
      <ChartEmptyState message="No orders recorded yet to break down by status." />
    );
  }

  return (
    <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
      <div className="sm:col-span-6">
        <EvilPieChart
          config={chartConfig}
          data={chartData}
          dataKey="count"
          nameKey="statusKey"
          isLoading={isLoading}
          onSelectionChange={(sel) => setSelectedKey(sel?.dataKey ?? null)}
          className="h-56 w-full aspect-auto"
        >
          <EvilPieChart.Tooltip
            valueFormatter={(val) => {
              const n = Number(val ?? 0);
              const pct = total > 0 ? ((n / total) * 100).toFixed(1) : '0.0';
              return `${n} orders (${pct}%)`;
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
      </div>

      <div className="space-y-2 sm:col-span-6">
        {items.map((row, idx) => {
          const slug = sanitizeChartKey(row.status, `status_${idx}`);
          const pct = total > 0 ? Math.round((row.count / total) * 100) : 0;
          const color =
            ORDER_STATUS_COLOR_MAP[row.status] ??
            LUSSO_SERIES_PALETTE[idx % LUSSO_SERIES_PALETTE.length];
          const dimmed = selectedKey !== null && selectedKey !== slug;
          return (
            <div
              key={row.status}
              className={`flex items-center justify-between gap-3 border-b border-espresso/8 py-1.5 text-xs transition-opacity ${
                dimmed ? 'opacity-40' : 'opacity-100'
              }`}
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-espresso">{row.label}</span>
              </span>
              <span className="shrink-0 tabular-nums text-espresso-soft">
                <strong className="font-medium text-espresso">{row.count}</strong> ({pct}%)
              </span>
            </div>
          );
        })}
        <div className="flex items-center justify-between pt-1 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
          <span>Total Orders</span>
          <span className="font-medium tabular-nums text-espresso">{total}</span>
        </div>
      </div>
    </div>
  );
}

const POPULAR_PRODUCTS_CONFIG = {
  quantitySold: {
    label: 'Units Sold',
    colors: { light: [LUSSO_CHART_COLORS.gold] },
  },
} satisfies ChartConfig;

export function PopularProductsChart({
  items,
  isLoading = false,
}: {
  items: AdminDashboardOverview['charts']['popularProducts'];
  isLoading?: boolean;
}) {
  const chartData = useMemo(
    () =>
      items.slice(0, 7).map((item) => ({
        productName: item.productName,
        shortName: truncateAxisText(item.productName, 18),
        quantitySold: item.quantitySold,
        revenueEtb: item.revenueEtb,
      })),
    [items]
  );

  if (!isLoading && items.length === 0) {
    return (
      <ChartEmptyState message="Popular products will rank here once customer orders are recorded." />
    );
  }

  return (
    <div className="space-y-3">
      <EvilBarChart
        config={POPULAR_PRODUCTS_CONFIG}
        data={chartData}
        layout="horizontal"
        barRadius={4}
        animationType="left-to-right"
        isLoading={isLoading}
        className="h-60 w-full aspect-auto"
        chartProps={{ margin: { top: 4, right: 16, left: 4, bottom: 0 } }}
      >
        <EvilBarChart.Grid stroke="rgba(48, 35, 31, 0.08)" />
        <EvilBarChart.XAxis
          allowDecimals={false}
          tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espressoSoft }}
        />
        <EvilBarChart.YAxis
          dataKey="shortName"
          width={122}
          tick={{ fontSize: 11, fill: LUSSO_CHART_COLORS.espresso }}
        />
        <EvilBarChart.Tooltip
          labelFormatter={(_label, payload) => {
            const first = payload?.[0]?.payload as { productName?: string } | undefined;
            return first?.productName ?? '';
          }}
          valueFormatter={(val, _key, payload) => {
            const row = payload as { revenueEtb?: number } | undefined;
            return `${Number(val ?? 0)} sold · ${formatEtb(row?.revenueEtb ?? 0)}`;
          }}
        />
        <EvilBarChart.Bar dataKey="quantitySold" variant="gradient" enableHoverHighlight />
      </EvilBarChart>

      <div className="divide-y divide-espresso/8 border-t border-espresso/10 pt-2 text-[11px]">
        {items.slice(0, 4).map((item) => (
          <div key={item.productKey} className="flex items-center justify-between gap-2 py-1">
            <span className="truncate font-medium text-espresso">{item.productName}</span>
            <span className="shrink-0 tabular-nums text-espresso-soft">
              {item.quantitySold} units · {formatEtb(item.revenueEtb)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const PROVIDER_CATEGORY_COLOR = (cat: ProviderDistributionSlice['category'], idx: number): string => {
  if (cat === 'cash') return LUSSO_CHART_COLORS.emerald;
  if (cat === 'mobile_money') return LUSSO_CHART_COLORS.gold;
  const bankPalette = [
    LUSSO_CHART_COLORS.espresso,
    LUSSO_CHART_COLORS.crimson,
    LUSSO_CHART_COLORS.goldMuted,
    LUSSO_CHART_COLORS.plum,
  ];
  return bankPalette[idx % bankPalette.length];
};

const providerCategoryLabel = (cat: ProviderDistributionSlice['category']) => {
  if (cat === 'cash') return 'Physical Cash';
  if (cat === 'mobile_money') return 'Mobile Money';
  return 'Bank Transfer';
};

export function PaymentMethodDistributionChart({
  items,
  onSelectProvider,
  isLoading = false,
}: {
  items: ProviderDistributionSlice[];
  onSelectProvider?: (slice: ProviderDistributionSlice) => void;
  isLoading?: boolean;
}) {
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  const { chartData, chartConfig, slugToSlice } = useMemo(() => {
    const cfg: ChartConfig = {};
    const map = new Map<string, ProviderDistributionSlice>();
    let bankIdx = 0;

    const rows = (items || []).map((slice, idx) => {
      const slug = sanitizeChartKey(slice.providerCode || slice.providerId || '', `provider_${idx}`);
      const color = PROVIDER_CATEGORY_COLOR(
        slice.category,
        slice.category === 'bank_transfer' ? bankIdx++ : idx
      );
      cfg[slug] = {
        label: slice.providerName,
        colors: { light: [color] },
      };
      map.set(slug, slice);
      return {
        providerSlug: slug,
        providerName: slice.providerName,
        amountEtb: Math.max(0, slice.netVerifiedEtb),
        pendingEtb: Math.max(0, slice.pendingEtb),
        percentage: slice.percentage,
        count: slice.count,
        color,
      };
    });

    const nonZero = rows.filter((r) => r.amountEtb > 0);
    return {
      chartData: nonZero.length > 0 ? nonZero : rows.map((r) => ({ ...r, amountEtb: r.count })),
      chartConfig: cfg,
      slugToSlice: map,
    };
  }, [items]);

  if (!isLoading && (!items || items.length === 0)) {
    return (
      <ChartEmptyState message="No payment provider collections recorded yet. Record Cash, CBE, Awash Bank, or Telebirr payments to view the distribution." />
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-12">
        <div className="md:col-span-5">
          <EvilPieChart
            config={chartConfig}
            data={chartData}
            dataKey="amountEtb"
            nameKey="providerSlug"
            isLoading={isLoading}
            onSelectionChange={(sel) => {
              const slug = sel?.dataKey ?? null;
              setSelectedSlug(slug);
              if (slug) {
                const slice = slugToSlice.get(slug);
                if (slice) onSelectProvider?.(slice);
              }
            }}
            className="h-52 w-full aspect-auto"
          >
            <EvilPieChart.Tooltip
              valueFormatter={(_val, _key, payload) => {
                const row = payload as
                  | { amountEtb?: number; percentage?: number; count?: number }
                  | undefined;
                return `${formatEtb(row?.amountEtb ?? 0)} (${(row?.percentage ?? 0).toFixed(1)}%)`;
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
        </div>

        <div className="space-y-2 md:col-span-7">
          {items.map((slice, idx) => {
            const slug = sanitizeChartKey(slice.providerCode || slice.providerId || '', `provider_${idx}`);
            const entryColor = chartConfig[slug]?.colors?.light?.[0] ?? LUSSO_CHART_COLORS.espresso;
            const isDimmed = selectedSlug !== null && selectedSlug !== slug;
            return (
              <button
                key={slice.providerId || slice.providerCode}
                type="button"
                onClick={() => onSelectProvider?.(slice)}
                className={`block w-full border border-espresso/10 bg-ivory/35 p-2.5 text-left transition-all hover:border-espresso/40 hover:bg-ivory/70 ${
                  isDimmed ? 'opacity-55' : 'opacity-100'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0"
                      style={{ backgroundColor: entryColor }}
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium text-espresso">{slice.providerName}</span>
                    <span className="text-[11px] text-espresso-soft">
                      · {providerCategoryLabel(slice.category)} · {slice.count} txn(s)
                    </span>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="font-medium text-espresso">
                      {formatEtb(slice.netVerifiedEtb)}
                    </span>
                    <span className="ml-1.5 text-[11px] text-espresso-soft">
                      ({slice.percentage.toFixed(1)}%)
                    </span>
                  </div>
                </div>
                {slice.pendingEtb > 0 && (
                  <p className="mt-1 pl-4 text-[11px] tabular-nums text-amber-800">
                    Pending verification: {formatEtb(slice.pendingEtb)}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function BusinessPerformanceRadials({
  stats,
  isLoading = false,
}: {
  stats: AdminDashboardOverview['stats'];
  isLoading?: boolean;
}) {
  const nonCancelled = Math.max(0, stats.totalOrders - stats.cancelledOrders);
  const completionPct =
    nonCancelled > 0 ? Math.min(100, Math.round((stats.completedOrders / nonCancelled) * 100)) : 0;
  const collectionPct =
    stats.totalOrderValueEtb > 0
      ? Math.min(100, Math.round((stats.verifiedRevenueEtb / stats.totalOrderValueEtb) * 100))
      : 0;
  const verifiedCount = stats.verifiedPaymentsCount ?? 0;
  const totalPaymentReviews = verifiedCount + stats.pendingPaymentsCount;
  const verificationPct =
    totalPaymentReviews > 0 ? Math.min(100, Math.round((verifiedCount / totalPaymentReviews) * 100)) : 0;

  const radialConfig: ChartConfig = useMemo(
    () => ({
      completion_rate: {
        label: 'Order Fulfillment',
        colors: { light: [LUSSO_CHART_COLORS.emerald] },
      },
      collection_ratio: {
        label: 'Verified Collection',
        colors: { light: [LUSSO_CHART_COLORS.gold] },
      },
      verification_rate: {
        label: 'Payment Verification',
        colors: { light: [LUSSO_CHART_COLORS.crimson] },
      },
    }),
    []
  );

  const radialData = useMemo(
    () => [
      {
        metric: 'verification_rate',
        value: verificationPct,
        detail: `${verifiedCount} of ${totalPaymentReviews} txns`,
        color: LUSSO_CHART_COLORS.crimson,
        label: 'Payment Verification Rate',
      },
      {
        metric: 'collection_ratio',
        value: collectionPct,
        detail: `${formatEtb(stats.verifiedRevenueEtb)} of ${formatEtb(stats.totalOrderValueEtb)}`,
        color: LUSSO_CHART_COLORS.gold,
        label: 'Verified Collection Ratio',
      },
      {
        metric: 'completion_rate',
        value: completionPct,
        detail: `${stats.completedOrders} of ${nonCancelled} active/completed orders`,
        color: LUSSO_CHART_COLORS.emerald,
        label: 'Order Fulfillment Rate',
      },
    ],
    [
      verificationPct,
      verifiedCount,
      totalPaymentReviews,
      collectionPct,
      stats.verifiedRevenueEtb,
      stats.totalOrderValueEtb,
      completionPct,
      stats.completedOrders,
      nonCancelled,
    ]
  );

  if (!isLoading && stats.totalOrders === 0 && totalPaymentReviews === 0) {
    return (
      <ChartEmptyState message="Operational ratios will populate once orders and payments are recorded." />
    );
  }

  return (
    <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
      <div className="sm:col-span-5">
        <EvilRadialChart
          config={radialConfig}
          data={radialData}
          nameKey="metric"
          max={100}
          variant="full"
          innerRadius="32%"
          outerRadius="96%"
          isLoading={isLoading}
          className="h-52 w-full aspect-auto"
        >
          <EvilRadialChart.Tooltip
            valueFormatter={(val, _key, payload) => {
              const row = payload as { detail?: string } | undefined;
              return `${Number(val ?? 0)}% (${row?.detail ?? ''})`;
            }}
          />
          <EvilRadialChart.RadialBar dataKey="value" barSize={12} isClickable />
        </EvilRadialChart>
      </div>

      <div className="space-y-3 sm:col-span-7">
        {[...radialData].reverse().map((row) => (
          <div key={row.metric} className="border-b border-espresso/8 pb-2 last:border-b-0 last:pb-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-2 font-medium text-espresso">
                <span
                  className="h-2.5 w-2.5 shrink-0"
                  style={{ backgroundColor: row.color }}
                  aria-hidden="true"
                />
                <span>{row.label}</span>
              </span>
              <span className="font-mono font-semibold tabular-nums text-espresso">
                {row.value}%
              </span>
            </div>
            <p className="mt-0.5 pl-4 text-[11px] tabular-nums text-espresso-soft">{row.detail}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
