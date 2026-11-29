import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { OrderStatusTimeline } from '../components/storefront/OrderStatusTimeline';
import { AppLink } from '../components/ui/AppLink';
import { SectionHeading } from '../components/ui/SectionHeading';
import { OrderTrackingSkeleton } from '../components/ui/Skeletons';
import { OrderProgressStepper } from '../components/ui/WorkflowStepper';
import { formatAddisDateTime, formatEtb } from '../lib/formatters';
import { orderService } from '../services/patisserieRepository';
import { useRouter } from '../state/RouterContext';
import type { OrderRecord } from '../types/patisserie';

export function OrderTrackingPage() {
  const { search } = useRouter();
  const initialToken = new URLSearchParams(search).get('token') || '';

  const [tokenInput, setTokenInput] = useState(initialToken);
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lookupToken = useCallback(async (tokenToFind: string) => {
    const trimmed = tokenToFind.trim();
    if (!trimmed) {
      setError('Please enter your private order tracking token.');
      return;
    }

    setIsLoading(true);
    setError(null);
    setHasSearched(true);
    try {
      const found = await orderService.trackOrderByToken(trimmed);
      setOrder(found);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to look up order status.'
      );
      setOrder(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialToken) {
      setTokenInput(initialToken);
      void lookupToken(initialToken);
    }
  }, [initialToken, lookupToken]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void lookupToken(tokenInput);
  };

  return (
    <div className="py-14 lg:py-20">
      <div className="mx-auto max-w-4xl px-6 lg:px-10">
        <SectionHeading
          kicker="Order Status"
          title="Track Your Order"
          subtitle="Enter the private tracking token issued on your order confirmation to view live preparation progress."
        />

        <form
          onSubmit={handleSubmit}
          className="mt-10 border border-espresso/12 bg-white p-6 sm:p-8"
        >
          <label
            htmlFor="track-token"
            className="block text-xs font-light uppercase tracking-[0.16em] text-espresso"
          >
            Private Order Tracking Token
          </label>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-espresso-soft"
                aria-hidden="true"
              />
              <input
                id="track-token"
                type="text"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste your 32-character tracking token"
                className="min-h-[48px] w-full border border-espresso/20 bg-ivory/40 pl-10 pr-4 text-sm font-light tracking-wider text-espresso placeholder:font-extralight placeholder:tracking-normal placeholder:text-espresso-soft/60 focus:border-espresso focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="lusso-tap min-h-[48px] bg-crimson px-8 py-3 text-xs font-light uppercase tracking-[0.18em] text-white whitespace-nowrap transition-colors hover:bg-crimson-hover disabled:opacity-60"
            >
              {isLoading ? 'Checking...' : 'Check Status'}
            </button>
          </div>

          <p className="mt-4 text-xs font-extralight text-espresso-soft">
            Signed-in guests can also inspect their orders from{' '}
            <AppLink to="/account" className="underline underline-offset-4 hover:text-espresso">
              My Account
            </AppLink>
            .
          </p>
        </form>

        {error && (
          <div role="alert" className="mt-6 border border-crimson/30 bg-white p-5 text-sm font-light text-crimson">
            {error}
          </div>
        )}

        {isLoading && <OrderTrackingSkeleton />}

        {!isLoading && hasSearched && !order && !error && (
          <div className="mt-8 border border-espresso/12 bg-white p-10 text-center">
            <h2 className="font-display text-2xl font-normal uppercase tracking-[0.06em] text-espresso">
              Order Record Not Found
            </h2>
            <p className="mt-2 text-sm font-extralight text-espresso-soft">
              No matching order was found for the provided tracking token. Please verify the token from your order confirmation page.
            </p>
          </div>
        )}

        {order && !isLoading && (
          <div className="mt-8 space-y-6">
            <OrderProgressStepper status={order.status} />

            <div className="border border-espresso/12 bg-white p-6 sm:p-8">
              <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-espresso/12 pb-5">
                <div>
                  <p className="text-xs font-light uppercase tracking-[0.18em] text-gold-muted">
                    Reference {order.orderReference}
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-normal uppercase tracking-[0.05em] text-espresso">
                    {order.fulfillmentLabel}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-right">
                  <div>
                    <p className="text-xs font-extralight tabular-nums text-espresso-soft">
                      Placed {formatAddisDateTime(order.createdAtIso)}
                    </p>
                    <p className="mt-1 text-xs font-light uppercase tracking-[0.14em] text-espresso">
                      Payment: {(order.paymentStatus || 'unpaid').replace(/_/g, ' ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void lookupToken(tokenInput)}
                    className="lusso-tap inline-flex min-h-[38px] items-center gap-1.5 border border-espresso/20 px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] text-espresso hover:border-espresso"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              <ul className="mt-4 divide-y divide-espresso/8">
                {order.items.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-4 py-2.5 text-sm font-extralight"
                  >
                    <span>
                      {item.quantity} × {item.productName}
                      {item.variantLabel ? ` (${item.variantLabel})` : ''}
                    </span>
                    <span className="font-light tabular-nums">
                      {formatEtb(item.lineTotalEtb)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex items-baseline justify-between border-t border-espresso/12 pt-4 text-sm font-light">
                <span>Order Total</span>
                <span className="tabular-nums">
                  {formatEtb(order.totalEtb ?? order.subtotalEtb ?? order.provisionalSubtotalEtb)}
                </span>
              </div>
            </div>

            <OrderStatusTimeline order={order} />
          </div>
        )}
      </div>
    </div>
  );
}
