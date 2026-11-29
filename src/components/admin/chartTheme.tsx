import type { ChartConfig } from '@/src/components/evilcharts/ui/recharts-chart';
import { formatEtb } from '../../lib/formatters';

export const LUSSO_CHART_COLORS = {
  crimson: '#D72F2E',
  crimsonSoft: '#E25B5A',
  espresso: '#30231F',
  espressoSoft: '#5A4A44',
  gold: '#C6A170',
  goldMuted: '#8B6837',
  emerald: '#15803D',
  emeraldSoft: '#2E9E5B',
  amber: '#B45309',
  taupe: '#9D887E',
  sand: '#D4B999',
  plum: '#6D3D4A',
} as const;

export const LUSSO_SERIES_PALETTE = [
  LUSSO_CHART_COLORS.crimson,
  LUSSO_CHART_COLORS.espresso,
  LUSSO_CHART_COLORS.gold,
  LUSSO_CHART_COLORS.emerald,
  LUSSO_CHART_COLORS.goldMuted,
  LUSSO_CHART_COLORS.plum,
  LUSSO_CHART_COLORS.taupe,
  LUSSO_CHART_COLORS.amber,
] as const;

export function sanitizeChartKey(raw: string, fallbackPrefix = 'series'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallbackPrefix;
}

export function formatCompactEtb(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}${m >= 10 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}${k >= 100 ? k.toFixed(0) : k >= 10 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `${sign}${Math.round(abs)}`;
}

export function formatShortPeriodLabel(period: string): string {
  if (!period) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) {
    const dt = new Date(`${period}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: 'UTC',
        month: 'short',
        day: 'numeric',
      }).format(dt);
    }
  }
  if (/^\d{4}-\d{2}$/.test(period)) {
    const dt = new Date(`${period}-01T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: 'UTC',
        month: 'short',
        year: '2-digit',
      }).format(dt);
    }
  }
  return period;
}

export function formatFullPeriodLabel(period: unknown): string {
  const str = String(period ?? '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const dt = new Date(`${str}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: 'UTC',
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(dt);
    }
  }
  return str;
}

export function truncateAxisText(text: string, maxLen = 18): string {
  if (!text) return '';
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

export function makeSingleColorConfig(
  entries: Array<{ key: string; label: string; color: string }>
): ChartConfig {
  const config: ChartConfig = {};
  for (const entry of entries) {
    config[entry.key] = {
      label: entry.label,
      colors: { light: [entry.color] },
    };
  }
  return config;
}

export function formatTooltipEtb(value: unknown): string {
  const num = Number(value ?? 0);
  return Number.isFinite(num) ? formatEtb(num) : String(value ?? '');
}

export function ChartEmptyState({
  message,
  heightClass = 'h-56',
}: {
  message: string;
  heightClass?: string;
}) {
  return (
    <div
      className={`flex ${heightClass} items-center justify-center border border-dashed border-espresso/15 bg-ivory/40 px-4 text-center text-xs text-espresso-soft`}
    >
      {message}
    </div>
  );
}
