import React, { useEffect } from 'react';
import {
  AlertTriangle,
  Archive,
  Ban,
  CheckCircle2,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Clock,
  Inbox,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ClosingReportStatus,
  DataScopeFilter,
  IngredientRecord,
  OrderPaymentStatus,
  OrderStatus,
  PaymentVerificationStatus,
  UserRoleCode,
} from '../../types/patisserie';
import { TableSkeleton } from '../ui/Skeletons';

export const ROLE_LABELS: Record<UserRoleCode, string> = {
  owner_super_admin: 'Owner / Super Admin',
  manager: 'Manager',
  cashier: 'Cashier',
  kitchen_staff: 'Kitchen Staff',
  inventory_staff: 'Inventory Staff',
  customer: 'Customer',
};

export function formatRoleList(roles: UserRoleCode[]): string {
  return roles.map((r) => ROLE_LABELS[r] || r.replace(/_/g, ' ')).join(', ');
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'default',
  onClick,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'crimson' | 'gold' | 'emerald';
  onClick?: () => void;
}) {
  const accentText =
    tone === 'crimson'
      ? 'text-crimson'
      : tone === 'gold'
        ? 'text-gold-muted'
        : tone === 'emerald'
          ? 'text-emerald-700'
          : 'text-espresso';

  const borderTone =
    tone === 'crimson'
      ? 'border-crimson/30'
      : tone === 'gold'
        ? 'border-gold/55'
        : 'border-espresso/12';

  const content = (
    <>
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-espresso-soft">
        {label}
      </p>
      <p
        className={`mt-2 font-display text-2xl font-normal tracking-tight tabular-nums sm:text-3xl ${accentText}`}
      >
        {value}
      </p>
      {hint && <p className="mt-1.5 text-xs text-espresso-soft">{hint}</p>}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`lusso-tap block w-full border ${borderTone} bg-white p-5 text-left transition-colors hover:border-espresso`}
      >
        {content}
      </button>
    );
  }

  return <div className={`border ${borderTone} bg-white p-5`}>{content}</div>;
}

export function OrderStatusLabel({ status }: { status: OrderStatus }) {
  const cfg: Record<
    OrderStatus,
    { cls: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>> }
  > = {
    pending: { cls: 'border-amber-300 bg-amber-50 text-amber-900', icon: Clock },
    confirmed: { cls: 'border-sky-300 bg-sky-50 text-sky-900', icon: CheckCircle2 },
    preparing: { cls: 'border-indigo-300 bg-indigo-50 text-indigo-900', icon: ChefHat },
    ready: { cls: 'border-emerald-300 bg-emerald-50 text-emerald-900', icon: PackageCheck },
    completed: { cls: 'border-espresso/20 bg-ivory text-espresso', icon: ShieldCheck },
    cancelled: { cls: 'border-crimson/35 bg-crimson/5 text-crimson', icon: Ban },
  };
  const { cls, icon: Icon } = cfg[status];

  return (
    <span
      className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.1em] whitespace-nowrap ${cls}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function PaymentStatusLabel({ status }: { status: OrderPaymentStatus }) {
  const cfg: Record<
    OrderPaymentStatus,
    { label: string; cls: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>> }
  > = {
    unpaid: {
      label: 'Unpaid',
      cls: 'border-espresso/20 bg-ivory text-espresso-soft',
      icon: Clock,
    },
    pending: {
      label: 'Pending Verify',
      cls: 'border-amber-300 bg-amber-50 text-amber-900',
      icon: AlertTriangle,
    },
    partially_paid: {
      label: 'Partial Paid',
      cls: 'border-gold/50 bg-gold/10 text-espresso',
      icon: Clock,
    },
    paid: {
      label: 'Paid',
      cls: 'border-emerald-300 bg-emerald-50 text-emerald-900',
      icon: CheckCircle2,
    },
    rejected: {
      label: 'Rejected',
      cls: 'border-crimson/35 bg-crimson/5 text-crimson',
      icon: XCircle,
    },
    failed: {
      label: 'Failed',
      cls: 'border-crimson/35 bg-crimson/5 text-crimson',
      icon: XCircle,
    },
    refunded: {
      label: 'Refunded',
      cls: 'border-slate-300 bg-slate-50 text-slate-700',
      icon: RotateCcw,
    },
    partially_refunded: {
      label: 'Part Refunded',
      cls: 'border-amber-300 bg-amber-50 text-amber-900',
      icon: RotateCcw,
    },
    reversed: {
      label: 'Reversed',
      cls: 'border-slate-300 bg-slate-50 text-slate-700',
      icon: RotateCcw,
    },
  };
  const item = cfg[status];
  const Icon = item.icon;

  return (
    <span
      className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.1em] whitespace-nowrap ${item.cls}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{item.label}</span>
    </span>
  );
}

export function ClosingStatusLabel({ status }: { status: ClosingReportStatus }) {
  const cfg: Record<
    ClosingReportStatus,
    { label: string; cls: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>> }
  > = {
    draft: { label: 'Draft', cls: 'border-espresso/20 bg-ivory text-espresso-soft', icon: Clock },
    submitted: {
      label: 'Submitted',
      cls: 'border-sky-300 bg-sky-50 text-sky-900',
      icon: CheckCircle2,
    },
    approved: {
      label: 'Approved',
      cls: 'border-emerald-300 bg-emerald-50 text-emerald-900',
      icon: ShieldCheck,
    },
    rejected: {
      label: 'Rejected',
      cls: 'border-crimson/35 bg-crimson/5 text-crimson',
      icon: XCircle,
    },
    correction_requested: {
      label: 'Correction Requested',
      cls: 'border-amber-300 bg-amber-50 text-amber-900',
      icon: AlertTriangle,
    },
  };
  const item = cfg[status];
  const Icon = item.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.1em] whitespace-nowrap ${item.cls}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{item.label}</span>
    </span>
  );
}

export function DataScopeSelector({
  value,
  onChange,
  demoActive,
}: {
  value: DataScopeFilter;
  onChange: (next: DataScopeFilter) => void;
  demoActive?: boolean;
}) {
  const options: Array<{ id: DataScopeFilter; label: string }> = [
    { id: 'all', label: 'All Records' },
    { id: 'real', label: 'Real Only' },
    { id: 'demo', label: 'Demo Only' },
  ];
  return (
    <div
      role="group"
      aria-label="Data scope filter"
      className="flex max-w-full flex-wrap items-center border border-espresso/15 bg-ivory/60 p-0.5"
    >
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          aria-pressed={value === opt.id}
          className={`lusso-tap min-h-[34px] px-2.5 py-1 text-[11px] uppercase tracking-[0.1em] whitespace-nowrap transition-colors sm:px-3 sm:tracking-[0.12em] ${
            value === opt.id
              ? 'bg-espresso text-ivory font-medium'
              : 'text-espresso-soft hover:text-espresso'
          }`}
        >
          {opt.label}
          {opt.id === 'demo' && demoActive ? ' · Active' : ''}
        </button>
      ))}
    </div>
  );
}

export function VerificationStatusLabel({ status }: { status: PaymentVerificationStatus }) {
  const cfg: Record<
    PaymentVerificationStatus,
    { cls: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>> }
  > = {
    pending: { cls: 'border-amber-300 bg-amber-50 text-amber-900', icon: Clock },
    verified: { cls: 'border-emerald-300 bg-emerald-50 text-emerald-900', icon: CheckCircle2 },
    rejected: { cls: 'border-crimson/35 bg-crimson/5 text-crimson', icon: XCircle },
  };
  const { cls, icon: Icon } = cfg[status];
  return (
    <span
      className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.1em] whitespace-nowrap ${cls}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function StockStatusLabel({ status }: { status: IngredientRecord['status'] }) {
  const map: Record<
    IngredientRecord['status'],
    { label: string; cls: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>> }
  > = {
    in_stock: {
      label: 'In Stock',
      cls: 'border-emerald-300 bg-emerald-50 text-emerald-900',
      icon: CheckCircle2,
    },
    low_stock: {
      label: 'Low Stock',
      cls: 'border-amber-300 bg-amber-50 text-amber-900',
      icon: AlertTriangle,
    },
    out_of_stock: {
      label: 'Out of Stock',
      cls: 'border-crimson/35 bg-crimson/5 text-crimson',
      icon: XCircle,
    },
    archived: {
      label: 'Archived',
      cls: 'border-espresso/20 bg-ivory text-espresso-soft',
      icon: Archive,
    },
  };
  const cfg = map[status];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.1em] whitespace-nowrap ${cfg.cls}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function PaginationBar({
  total,
  limit,
  offset,
  onPageChange,
}: {
  total: number;
  limit: number;
  offset: number;
  onPageChange: (nextOffset: number) => void;
}) {
  if (total <= limit) return null;
  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = offset + 1;
  const end = Math.min(total, offset + limit);

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-espresso/10 px-4 py-3 text-xs text-espresso-soft">
      <span className="tabular-nums">
        Showing {start}–{end} of {total}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(0, offset - limit))}
          disabled={offset === 0}
          className="lusso-tap inline-flex min-h-[38px] items-center gap-1 border border-espresso/20 px-3 py-1.5 text-xs text-espresso transition-colors hover:border-espresso disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Previous</span>
        </button>
        <span className="px-2 tabular-nums text-espresso">
          Page {currentPage} / {totalPages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(offset + limit)}
          disabled={offset + limit >= total}
          className="lusso-tap inline-flex min-h-[38px] items-center gap-1 border border-espresso/20 px-3 py-1.5 text-xs text-espresso transition-colors hover:border-espresso disabled:opacity-40"
        >
          <span>Next</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="border border-espresso/12 bg-white px-6 py-12 text-center">
      <Inbox className="mx-auto h-7 w-7 text-gold-muted" aria-hidden="true" />
      <h3 className="mt-3 font-display text-lg uppercase tracking-[0.06em] text-espresso">
        {title}
      </h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-espresso-soft">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="lusso-tap mt-5 inline-flex min-h-[42px] items-center bg-espresso px-5 py-2 text-xs uppercase tracking-[0.16em] text-ivory transition-colors hover:bg-crimson"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function LoadingTableSkeleton({
  rows = 5,
  columns = 5,
}: {
  rows?: number;
  columns?: number;
}) {
  return <TableSkeleton rows={rows} columns={columns} />;
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-4 border border-crimson/35 bg-white p-4 text-sm text-crimson"
    >
      <div className="flex items-center gap-2.5">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="lusso-tap inline-flex min-h-[38px] items-center gap-1.5 border border-crimson/40 px-3 py-1.5 text-xs uppercase tracking-[0.14em] text-crimson transition-colors hover:bg-crimson hover:text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: { type: 'success' | 'error'; message: string } | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;
  const isErr = toast.type === 'error';
  return (
    <div
      role={isErr ? 'alert' : 'status'}
      aria-live={isErr ? 'assertive' : 'polite'}
      className={`lusso-toast-enter fixed right-5 bottom-5 z-50 flex max-w-md items-center gap-3 border px-4 py-3 text-sm shadow-lg ${
        isErr
          ? 'border-crimson/40 bg-white text-crimson'
          : 'border-espresso/20 bg-espresso text-ivory'
      }`}
    >
      {isErr ? (
        <AlertTriangle className="h-4 w-4 shrink-0 text-crimson" aria-hidden="true" />
      ) : (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
      )}
      <span className="flex-1">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="p-1 opacity-75 hover:opacity-100"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  tone = 'danger',
  isBusy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  isBusy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isBusy, onCancel]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onCancel();
        }
      }}
    >
      <div className="lusso-modal-enter w-full max-w-md border border-espresso/20 bg-white p-6 shadow-xl">
        <h3
          id="confirm-dialog-title"
          className="font-display text-xl uppercase tracking-[0.06em] text-espresso"
        >
          {title}
        </h3>
        <p className="mt-2.5 text-sm leading-relaxed text-espresso-soft">{message}</p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isBusy}
            className="lusso-tap min-h-[42px] border border-espresso/25 px-4 py-2 text-xs uppercase tracking-[0.14em] text-espresso hover:border-espresso"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isBusy}
            className={`lusso-tap min-h-[42px] px-5 py-2 text-xs uppercase tracking-[0.14em] text-white disabled:opacity-50 ${
              tone === 'danger'
                ? 'bg-crimson hover:bg-crimson-hover'
                : 'bg-espresso hover:bg-crimson'
            }`}
          >
            {isBusy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

