import { Check, Circle, XCircle } from 'lucide-react';
import { formatAddisDateTime } from '../../lib/formatters';
import type { OrderRecord, OrderStatus } from '../../types/patisserie';

interface OrderStatusTimelineProps {
  order: OrderRecord;
}

const ORDERED_STEPS: { status: Exclude<OrderStatus, 'cancelled'>; label: string; description: string }[] = [
  {
    status: 'pending',
    label: 'Pending',
    description: 'Order reference registered and awaiting confirmation.',
  },
  {
    status: 'confirmed',
    label: 'Confirmed',
    description: 'Accepted by our Summit Fiyel Bet pastry team.',
  },
  {
    status: 'preparing',
    label: 'Preparing',
    description: 'Hand-assembled and finished in the pastry kitchen.',
  },
  {
    status: 'ready',
    label: 'Ready',
    description: 'Prepared and boxed for pickup or dispatch.',
  },
  {
    status: 'completed',
    label: 'Completed',
    description: 'Order fulfilled and handed over.',
  },
];

export function OrderStatusTimeline({ order }: OrderStatusTimelineProps) {
  const isCancelled = order.status === 'cancelled';
  const currentStepIndex = ORDERED_STEPS.findIndex((step) => step.status === order.status);

  const historyByStatus = new Map(
    order.statusHistory.map((entry) => [entry.status, entry])
  );

  if (isCancelled) {
    const cancelEvent = historyByStatus.get('cancelled');
    return (
      <div className="border border-crimson/30 bg-white p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-crimson" aria-hidden="true" />
          <div>
            <p className="text-xs font-light uppercase tracking-[0.18em] text-crimson">
              Order Status · Cancelled
            </p>
            <h3 className="mt-1 font-display text-2xl font-normal uppercase tracking-[0.05em] text-espresso">
              This Order Has Been Cancelled
            </h3>
            {cancelEvent?.timestampIso && (
              <p className="mt-2 text-xs text-espresso-soft">
                Updated {formatAddisDateTime(cancelEvent.timestampIso)} (Addis Ababa time)
              </p>
            )}
            {cancelEvent?.note && (
              <p className="mt-3 text-sm text-espresso-soft">{cancelEvent.note}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="border border-espresso/12 bg-white p-6 sm:p-8">
      <h3 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
        Order Progress
      </h3>

      <ol className="mt-6 space-y-6">
        {ORDERED_STEPS.map((step, index) => {
          const historyEntry = historyByStatus.get(step.status);
          const isReached = currentStepIndex >= index;
          const isCurrent = currentStepIndex === index;

          return (
            <li key={step.status} className="relative flex items-start gap-4">
              {index < ORDERED_STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`absolute left-[13px] top-8 h-[calc(100%+0.5rem)] w-[1px] ${
                    currentStepIndex > index ? 'bg-espresso' : 'bg-espresso/15'
                  }`}
                />
              )}

              <span
                className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center border ${
                  isCurrent
                    ? 'border-crimson bg-crimson text-white'
                    : isReached
                      ? 'border-espresso bg-espresso text-white'
                      : 'border-espresso/25 bg-ivory text-espresso-soft'
                }`}
              >
                {isReached ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Circle className="h-2.5 w-2.5" aria-hidden="true" />
                )}
              </span>

              <div className="flex-1 pb-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p
                    className={`text-sm font-light uppercase tracking-[0.12em] ${
                      isCurrent
                        ? 'text-crimson'
                        : isReached
                          ? 'text-espresso'
                          : 'text-espresso-soft/65'
                    }`}
                  >
                    {index + 1}. {step.label}
                    {isCurrent && (
                      <span className="ml-2 font-sans text-[11px] font-light normal-case tracking-normal text-crimson">
                        (Current Stage)
                      </span>
                    )}
                  </p>

                  {historyEntry?.timestampIso && (
                    <span className="text-xs tabular-nums text-espresso-soft">
                      {formatAddisDateTime(historyEntry.timestampIso)}
                    </span>
                  )}
                </div>

                <p className="mt-1 text-sm text-espresso-soft">
                  {historyEntry?.note || step.description}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
