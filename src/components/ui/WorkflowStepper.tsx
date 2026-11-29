import { Check, XCircle } from 'lucide-react';
import type { ClosingReportStatus, OrderStatus } from '../../types/patisserie';

export interface WorkflowStepItem {
  key: string;
  label: string;
  sublabel?: string;
  status: 'completed' | 'current' | 'upcoming' | 'cancelled';
}

export function WorkflowStepper({
  steps,
  ariaLabel = 'Workflow progress',
  compact = false,
}: {
  steps: WorkflowStepItem[];
  ariaLabel?: string;
  compact?: boolean;
}) {
  return (
    <nav aria-label={ariaLabel} className="w-full overflow-x-auto no-scrollbar">
      <ol
        className={`grid min-w-0 gap-2 ${
          steps.length <= 4
            ? 'grid-cols-2 sm:grid-cols-4'
            : steps.length === 5
              ? 'grid-cols-2 sm:grid-cols-5'
              : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
        }`}
      >
        {steps.map((step, index) => {
          const isCompleted = step.status === 'completed';
          const isCurrent = step.status === 'current';
          const isCancelled = step.status === 'cancelled';

          return (
            <li
              key={step.key}
              aria-current={isCurrent ? 'step' : undefined}
              className={`relative flex items-center gap-2.5 border transition-colors ${
                compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
              } ${
                isCancelled
                  ? 'border-crimson/35 bg-crimson/5 text-crimson'
                  : isCurrent
                    ? 'border-espresso bg-espresso text-ivory'
                    : isCompleted
                      ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950'
                      : 'border-espresso/12 bg-white text-espresso-soft'
              }`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center border text-[11px] font-medium tabular-nums ${
                  isCancelled
                    ? 'border-crimson bg-crimson text-white'
                    : isCurrent
                      ? 'border-gold bg-crimson text-white'
                      : isCompleted
                        ? 'border-emerald-600 bg-emerald-700 text-white'
                        : 'border-espresso/20 bg-ivory text-espresso-soft'
                }`}
              >
                {isCancelled ? (
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : isCompleted ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  index + 1
                )}
              </span>

              <div className="min-w-0">
                <p
                  className={`truncate text-[11px] uppercase tracking-[0.12em] ${
                    isCurrent
                      ? 'font-medium text-ivory'
                      : isCompleted
                        ? 'font-medium text-emerald-950'
                        : isCancelled
                          ? 'font-medium text-crimson'
                          : 'font-normal text-espresso-soft'
                  }`}
                >
                  {step.label}
                </p>
                {step.sublabel && (
                  <p
                    className={`truncate text-[10px] ${
                      isCurrent ? 'text-ivory/80' : 'text-espresso-soft/85'
                    }`}
                  >
                    {step.sublabel}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function CheckoutStepper({
  activeStage,
}: {
  activeStage: 'bag' | 'details' | 'review' | 'confirmation';
}) {
  const order = ['bag', 'details', 'review', 'confirmation'] as const;
  const activeIdx = order.indexOf(activeStage);

  const steps: WorkflowStepItem[] = [
    { key: 'bag', label: '1. My Box', sublabel: 'Review items' },
    { key: 'details', label: '2. Guest Details', sublabel: 'Contact & pickup' },
    { key: 'review', label: '3. Final Review', sublabel: 'Verify order' },
    { key: 'confirmation', label: '4. Confirmed', sublabel: 'Order reference' },
  ].map((s, idx) => ({
    ...s,
    status:
      idx < activeIdx
        ? 'completed'
        : idx === activeIdx
          ? activeStage === 'confirmation'
            ? 'completed'
            : 'current'
          : 'upcoming',
  }));

  return <WorkflowStepper steps={steps} ariaLabel="Checkout progress" />;
}

const ORDER_SEQUENCE: Array<{ status: Exclude<OrderStatus, 'cancelled'>; label: string }> = [
  { status: 'pending', label: 'Pending' },
  { status: 'confirmed', label: 'Confirmed' },
  { status: 'preparing', label: 'Preparing' },
  { status: 'ready', label: 'Ready' },
  { status: 'completed', label: 'Completed' },
];

export function OrderProgressStepper({
  status,
  compact = false,
}: {
  status: OrderStatus;
  compact?: boolean;
}) {
  if (status === 'cancelled') {
    const steps: WorkflowStepItem[] = [
      { key: 'pending', label: 'Order Placed', status: 'completed' },
      { key: 'cancelled', label: 'Cancelled', sublabel: 'Closed order', status: 'cancelled' },
    ];
    return <WorkflowStepper steps={steps} ariaLabel="Order status progression" compact={compact} />;
  }

  const activeIdx = ORDER_SEQUENCE.findIndex((s) => s.status === status);
  const steps: WorkflowStepItem[] = ORDER_SEQUENCE.map((s, idx) => ({
    key: s.status,
    label: s.label,
    status:
      status === 'completed'
        ? 'completed'
        : idx < activeIdx
          ? 'completed'
          : idx === activeIdx
            ? 'current'
            : 'upcoming',
  }));

  return <WorkflowStepper steps={steps} ariaLabel="Order fulfillment stages" compact={compact} />;
}

export function DailyClosingStepper({
  hasSession,
  hasTransactions,
  pendingElectronicCount = 0,
  hasCountedCash,
  hasVarianceChecked,
  reportStatus,
}: {
  hasSession: boolean;
  hasTransactions: boolean;
  pendingElectronicCount?: number;
  hasCountedCash: boolean;
  hasVarianceChecked: boolean;
  reportStatus: ClosingReportStatus | null;
}) {
  const isSubmitted =
    reportStatus === 'submitted' ||
    reportStatus === 'approved' ||
    reportStatus === 'correction_requested' ||
    reportStatus === 'rejected';
  const isApproved = reportStatus === 'approved';
  const transactionsVerified =
    pendingElectronicCount === 0 && (hasTransactions || isSubmitted || isApproved);

  const stageStates: Array<WorkflowStepItem['status']> = [
    hasSession ? 'completed' : 'current',
    !hasSession ? 'upcoming' : transactionsVerified ? 'completed' : 'current',
    !hasSession ? 'upcoming' : hasCountedCash ? 'completed' : 'current',
    !hasSession ? 'upcoming' : isSubmitted || hasVarianceChecked ? 'completed' : 'current',
    isApproved
      ? 'completed'
      : reportStatus === 'submitted'
        ? 'completed'
        : hasSession && hasCountedCash
          ? 'current'
          : 'upcoming',
    isApproved
      ? 'completed'
      : reportStatus === 'rejected' || reportStatus === 'correction_requested'
        ? 'cancelled'
        : reportStatus === 'submitted'
          ? 'current'
          : 'upcoming',
  ];

  const txSublabel =
    pendingElectronicCount > 0
      ? `${pendingElectronicCount} pending verify`
      : transactionsVerified
        ? hasTransactions
          ? 'Cash & digital verified'
          : 'No pending transfers'
        : 'Record or confirm sales';

  const labels = [
    { key: 'float', label: 'Opening Float', sublabel: hasSession ? 'Session open' : 'Start shift' },
    { key: 'txns', label: 'Transactions', sublabel: txSublabel },
    { key: 'count', label: 'Cash Count', sublabel: 'Physical drawer' },
    { key: 'reconcile', label: 'Reconcile', sublabel: 'Check variance' },
    { key: 'submit', label: 'Submission', sublabel: isSubmitted ? 'Submitted' : 'Lock draft' },
    {
      key: 'approval',
      label: 'Approval',
      sublabel: isApproved
        ? 'Approved & locked'
        : reportStatus === 'correction_requested'
          ? 'Needs correction'
          : reportStatus === 'rejected'
            ? 'Rejected'
            : 'Owner review',
    },
  ];

  const steps: WorkflowStepItem[] = labels.map((item, idx) => ({
    ...item,
    status: stageStates[idx],
  }));

  return <WorkflowStepper steps={steps} ariaLabel="Daily closing workflow" compact />;
}
