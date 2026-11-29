import { ArrowRight } from 'lucide-react';
import { formatEtb } from '../../lib/formatters';
import { AppLink } from '../ui/AppLink';

interface CartSummaryProps {
  itemCount: number;
  provisionalSubtotalEtb: number;
  hasUnconfirmedPrices?: boolean;
  ctaHref?: string;
  ctaLabel?: string;
}

export function CartSummary({
  itemCount,
  provisionalSubtotalEtb,
  hasUnconfirmedPrices = false,
  ctaHref = '/checkout',
  ctaLabel = 'Proceed to Checkout',
}: CartSummaryProps) {
  return (
    <aside className="border border-espresso/12 bg-white p-6 sm:p-8">
      <h2 className="font-display text-2xl font-normal uppercase tracking-[0.06em] text-espresso">
        Order Summary
      </h2>

      <dl className="mt-6 space-y-3 border-b border-espresso/12 pb-6 text-sm font-extralight">
        <div className="flex items-center justify-between">
          <dt className="text-espresso-soft">Items in box</dt>
          <dd className="font-light tabular-nums text-espresso">{itemCount}</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-espresso-soft">Provisional subtotal</dt>
          <dd className="font-light tabular-nums text-espresso">
            {formatEtb(provisionalSubtotalEtb)}
          </dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-espresso-soft">Fulfillment &amp; fees</dt>
          <dd className="text-xs text-espresso-soft">Confirmed at next step</dd>
        </div>
      </dl>

      <div className="mt-5 flex items-baseline justify-between">
        <span className="text-xs font-light uppercase tracking-[0.16em] text-espresso">
          Box Total
        </span>
        <span className="text-2xl font-light tabular-nums text-espresso">
          {formatEtb(provisionalSubtotalEtb)}
        </span>
      </div>

      {hasUnconfirmedPrices && (
        <p className="mt-2 text-xs font-light text-gold-muted">
          + Cookies &amp; Ladyfingers items awaiting price confirmation
        </p>
      )}

      <p className="mt-4 text-xs font-extralight leading-relaxed text-espresso-soft">
        Provisional browser calculation for preview. Authoritative pricing and product availability are verified by the Lusso Pastry backend upon order submission.
      </p>

      <AppLink
        to={ctaHref}
        className="lusso-tap mt-6 flex min-h-[48px] w-full items-center justify-center gap-2 bg-crimson px-6 py-3 text-xs font-light uppercase tracking-[0.18em] text-white transition-colors duration-150 hover:bg-crimson-hover"
      >
        <span>{ctaLabel}</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </AppLink>

      <AppLink
        to="/menu"
        className="mt-3 flex min-h-[42px] w-full items-center justify-center text-xs font-light uppercase tracking-[0.16em] text-espresso-soft underline-offset-4 hover:text-espresso hover:underline"
      >
        Continue Browsing Menu
      </AppLink>
    </aside>
  );
}
