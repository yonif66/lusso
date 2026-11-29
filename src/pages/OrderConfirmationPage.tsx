import { useEffect, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, Copy } from 'lucide-react';
import { AppLink } from '../components/ui/AppLink';
import { OrderTrackingSkeleton } from '../components/ui/Skeletons';
import { CheckoutStepper } from '../components/ui/WorkflowStepper';
import { formatAddisDateTime, formatEtb } from '../lib/formatters';
import { orderService } from '../services/patisserieRepository';
import { useCart } from '../state/CartContext';
import { useRouter } from '../state/RouterContext';
import type { OrderRecord } from '../types/patisserie';

export function OrderConfirmationPage() {
  const { lastCreatedOrder } = useCart();
  const { search } = useRouter();
  const params = new URLSearchParams(search);
  const tokenParam = params.get('token');

  const [order, setOrder] = useState<OrderRecord | null>(lastCreatedOrder);
  const [isLoading, setIsLoading] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  const handleCopyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(true);
      window.setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      // Fallback: ignore if clipboard API unavailable
    }
  };

  useEffect(() => {
    if (
      tokenParam &&
      (!lastCreatedOrder || lastCreatedOrder.trackingToken !== tokenParam)
    ) {
      setIsLoading(true);
      orderService
        .trackOrderByToken(tokenParam)
        .then((found) => {
          if (found) setOrder(found);
        })
        .finally(() => setIsLoading(false));
    } else if (lastCreatedOrder) {
      setOrder(lastCreatedOrder);
    }
  }, [tokenParam, lastCreatedOrder]);

  if (isLoading) {
    return (
      <div className="py-14 lg:py-20">
        <div className="mx-auto max-w-3xl px-6 lg:px-10">
          <OrderTrackingSkeleton />
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="py-16 lg:py-24">
        <div className="mx-auto max-w-2xl border border-espresso/12 bg-white px-6 py-14 text-center">
          <h1 className="font-display text-3xl font-normal uppercase tracking-[0.06em] text-espresso">
            Order Confirmation
          </h1>
          <p className="mt-3 text-sm font-extralight text-espresso-soft">
            No active order confirmation was found in this session. Use your secure tracking token on the Order Tracking page or place a new order from our menu.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <AppLink
              to="/track-order"
              className="inline-flex min-h-[46px] items-center bg-espresso px-6 py-3 text-xs font-light uppercase tracking-[0.16em] text-ivory transition-colors hover:bg-crimson"
            >
              Track an Order
            </AppLink>
            <AppLink
              to="/menu"
              className="inline-flex min-h-[46px] items-center border border-espresso/25 px-6 py-3 text-xs font-light uppercase tracking-[0.16em] text-espresso transition-colors hover:border-espresso"
            >
              Explore Menu
            </AppLink>
          </div>
        </div>
      </div>
    );
  }

  const authoritativeTotal =
    order.totalEtb ?? order.subtotalEtb ?? order.provisionalSubtotalEtb;

  return (
    <div className="py-14 lg:py-20">
      <div className="mx-auto max-w-3xl px-6 lg:px-10">
        <div className="mb-8">
          <CheckoutStepper activeStage="confirmation" />
        </div>

        <div className="border border-espresso/12 bg-white p-8 sm:p-10">
          <div className="flex items-start gap-4">
            <CheckCircle2 className="mt-1 h-7 w-7 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <p className="text-xs font-light uppercase tracking-[0.2em] text-gold-muted">
                Thank You · Order Confirmed &amp; Registered
              </p>
              <h1 className="mt-1 font-display text-3xl font-normal uppercase tracking-[0.05em] text-espresso sm:text-4xl">
                Order Reference: {order.orderReference}
              </h1>
              <p className="mt-2 text-xs font-extralight text-espresso-soft">
                Placed {formatAddisDateTime(order.createdAtIso)} (Africa/Addis_Ababa) · Our patisserie counter will review and confirm preparation shortly.
              </p>
            </div>
          </div>

          {order.trackingToken && (
            <div className="mt-6 border border-gold/40 bg-ivory p-4 text-xs leading-relaxed text-espresso">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-light uppercase tracking-[0.14em]">
                  Private Order Tracking Token
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyToken(order.trackingToken!)}
                  className="lusso-tap inline-flex min-h-[36px] items-center gap-1.5 border border-espresso/20 bg-white px-3 py-1 text-[11px] font-light uppercase tracking-[0.12em] text-espresso transition-colors hover:border-espresso"
                >
                  {copiedToken ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy Token</span>
                    </>
                  )}
                </button>
              </div>
              <p className="mt-2 select-all font-mono text-xs tracking-wider text-espresso">
                {order.trackingToken}
              </p>
              <p className="mt-1 font-extralight text-espresso-soft">
                Keep this private token to track preparation updates without disclosing personal contact details.
              </p>
            </div>
          )}

          <div className="mt-8 grid grid-cols-1 gap-6 border-t border-espresso/12 pt-6 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
                Order Status
              </p>
              <p className="mt-1 font-light uppercase tracking-[0.1em] text-espresso">
                {order.status}
              </p>
            </div>
            <div>
              <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
                Payment Status
              </p>
              <p className="mt-1 font-light uppercase tracking-[0.1em] text-espresso">
                {(order.paymentStatus || 'unpaid').replace(/_/g, ' ')}
              </p>
            </div>
            <div>
              <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
                Fulfillment
              </p>
              <p className="mt-1 font-light text-espresso">{order.fulfillmentLabel}</p>
            </div>
            {order.preferredTime && (
              <div>
                <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
                  Preferred Time
                </p>
                <p className="mt-1 font-extralight text-espresso">{order.preferredTime}</p>
              </div>
            )}
          </div>

          <div className="mt-8 border-t border-espresso/12 pt-6">
            <h2 className="font-display text-base font-normal uppercase tracking-[0.16em] text-espresso">
              Order Items
            </h2>
            <ul className="mt-4 divide-y divide-espresso/8">
              {order.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-light text-espresso">
                      {item.quantity} × {item.productName}
                    </p>
                    {item.variantLabel && (
                      <p className="text-xs font-extralight text-espresso-soft">{item.variantLabel}</p>
                    )}
                  </div>
                  <span className="font-light tabular-nums text-espresso">
                    {item.unitPriceEtb === 0
                      ? 'Price awaiting confirmation'
                      : formatEtb(item.lineTotalEtb)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex items-baseline justify-between border-t border-espresso/12 pt-4">
              <span className="text-xs font-light uppercase tracking-[0.16em] text-espresso">
                Authoritative Total
              </span>
              <span className="text-2xl font-light tabular-nums text-espresso">
                {formatEtb(authoritativeTotal)}
              </span>
            </div>
            {order.items.some((i) => i.unitPriceEtb === 0) && (
              <p className="mt-2 text-xs font-light text-gold-muted">
                Note: Pricing for Cookies &amp; Ladyfingers items in this order will be confirmed directly by our counter team.
              </p>
            )}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-espresso/12 pt-6">
            {order.trackingToken && (
              <AppLink
                to={`/track-order?token=${encodeURIComponent(order.trackingToken)}`}
                className="lusso-tap inline-flex min-h-[48px] items-center gap-2 bg-crimson px-7 py-3 text-xs font-light uppercase tracking-[0.18em] text-white transition-colors hover:bg-crimson-hover"
              >
                <span>Track Order Status</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </AppLink>
            )}
            <AppLink
              to="/menu"
              className="lusso-tap inline-flex min-h-[48px] items-center border border-espresso/25 px-6 py-3 text-xs font-light uppercase tracking-[0.16em] text-espresso transition-colors hover:border-espresso"
            >
              Back to Menu
            </AppLink>
          </div>
        </div>
      </div>
    </div>
  );
}
