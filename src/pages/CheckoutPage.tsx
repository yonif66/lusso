import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { CheckoutForm } from '../components/storefront/CheckoutForm';
import { AppLink } from '../components/ui/AppLink';
import { SectionHeading } from '../components/ui/SectionHeading';
import { CheckoutStepper } from '../components/ui/WorkflowStepper';
import { trackAnalyticsEvent } from '../lib/analytics';
import { formatEtb, formatProductPrice } from '../lib/formatters';
import { generateIdempotencyKey, orderService } from '../services/patisserieRepository';
import { useCart } from '../state/CartContext';
import { useRouter } from '../state/RouterContext';
import type { CheckoutFormData, PromotionValidationResult } from '../types/patisserie';

export function CheckoutPage() {
  const {
    items,
    totalItemCount,
    provisionalSubtotalEtb,
    hasUnconfirmedPrices,
    clearCart,
    setLastCreatedOrder,
  } = useCart();
  const { navigate } = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReviewStep, setIsReviewStep] = useState(false);
  const [promoPreview, setPromoPreview] = useState<PromotionValidationResult | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    generateIdempotencyKey()
  );

  useEffect(() => {
    if (items.length > 0) {
      trackAnalyticsEvent('begin_checkout', {
        currency: 'ETB',
        item_count: totalItemCount,
        value: Number(provisionalSubtotalEtb.toFixed(2)),
      });
    }
    // Emit once when entering checkout with items
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmitOrder = async (formData: CheckoutFormData) => {
    setIsSubmitting(true);
    try {
      const createdOrder = await orderService.createOrder(
        formData,
        items,
        idempotencyKey
      );
      trackAnalyticsEvent('purchase', {
        transaction_id: createdOrder.orderReference,
        currency: 'ETB',
        value: Number(createdOrder.totalEtb ?? createdOrder.provisionalSubtotalEtb ?? 0),
        fulfillment_method: createdOrder.fulfillmentMethod,
      });
      setLastCreatedOrder(createdOrder);
      clearCart();
      setIdempotencyKey(generateIdempotencyKey());
      const query = createdOrder.trackingToken
        ? `token=${encodeURIComponent(createdOrder.trackingToken)}`
        : `ref=${encodeURIComponent(createdOrder.orderReference)}`;
      navigate(`/order-confirmation?${query}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="py-14 lg:py-20">
      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        <AppLink
          to="/cart"
          className="mb-6 inline-flex min-h-[40px] items-center gap-2 text-xs font-light uppercase tracking-[0.16em] text-espresso-soft transition-colors hover:text-espresso"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Return to Box</span>
        </AppLink>

        <SectionHeading
          kicker="Guest Ordering"
          title="Checkout"
          subtitle="Complete your guest contact details and select your preferred fulfillment option."
        />

        {items.length === 0 ? (
          <div className="mt-10 border border-espresso/12 bg-white px-6 py-14 text-center">
            <h2 className="font-display text-2xl font-normal uppercase tracking-[0.06em] text-espresso">
              No Items Ready for Checkout
            </h2>
            <p className="mt-2 text-sm font-extralight text-espresso-soft">
              Add pastries or desserts to your box before proceeding to checkout.
            </p>
            <AppLink
              to="/menu"
              className="mt-6 inline-flex min-h-[46px] items-center bg-crimson px-8 py-3 text-xs font-light uppercase tracking-[0.18em] text-white transition-colors hover:bg-crimson-hover"
            >
              Browse Menu
            </AppLink>
          </div>
        ) : (
          <>
            <div className="mt-8">
              <CheckoutStepper activeStage={isReviewStep ? 'review' : 'details'} />
            </div>

            <div className="mt-8 grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <CheckoutForm
                  items={items}
                  provisionalSubtotalEtb={provisionalSubtotalEtb}
                  isSubmitting={isSubmitting}
                  promoPreview={promoPreview}
                  onPromoPreviewChange={setPromoPreview}
                  onStepChange={setIsReviewStep}
                  onSubmitOrder={handleSubmitOrder}
                />
              </div>

            <aside className="border border-espresso/12 bg-white p-6 sm:p-8 lg:sticky lg:top-28 lg:col-span-4">
              <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
                Box Summary ({totalItemCount})
              </h2>

              <ul className="mt-5 divide-y divide-espresso/10">
                {items.map((item) => (
                  <li
                    key={item.cartKey}
                    className="flex items-start justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <p className="font-light text-espresso">
                        {item.quantity} × {item.productName}
                      </p>
                      {item.variantLabel && (
                        <p className="text-xs font-extralight text-espresso-soft">{item.variantLabel}</p>
                      )}
                    </div>
                    <span className="shrink-0 font-light tabular-nums text-espresso">
                      {item.isPriceConfirmed === false
                        ? formatProductPrice(item.unitPriceEtb, false)
                        : formatEtb(item.unitPriceEtb * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 space-y-2.5 border-t border-espresso/12 pt-5">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-light uppercase tracking-[0.16em] text-espresso">
                    Estimated Subtotal
                  </span>
                  <span className="text-lg font-light tabular-nums text-espresso">
                    {formatEtb(provisionalSubtotalEtb)}
                  </span>
                </div>

                {promoPreview?.valid && (
                  <>
                    <div className="flex items-baseline justify-between text-xs text-emerald-800">
                      <span className="uppercase tracking-[0.12em]">
                        Promo ({promoPreview.code})
                      </span>
                      <span className="tabular-nums font-medium">
                        -{formatEtb(promoPreview.discountEtb)}
                      </span>
                    </div>
                    {promoPreview.deliveryFeeEtb > 0 && (
                      <div className="flex items-baseline justify-between text-xs text-espresso-soft">
                        <span className="uppercase tracking-[0.12em]">Delivery Fee</span>
                        <span className="tabular-nums">
                          {formatEtb(promoPreview.deliveryFeeEtb)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-baseline justify-between border-t border-espresso/10 pt-2.5">
                      <span className="text-xs font-normal uppercase tracking-[0.16em] text-espresso">
                        Estimated Total
                      </span>
                      <span className="text-2xl font-light tabular-nums text-espresso">
                        {formatEtb(promoPreview.estimatedTotalEtb)}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {hasUnconfirmedPrices && (
                <p className="mt-2 text-xs font-light text-gold-muted">
                  + Items awaiting price confirmation from Lusso Pastry
                </p>
              )}

              <p className="mt-4 text-xs font-extralight leading-relaxed text-espresso-soft">
                Authoritative pricing and item availability are confirmed by the Lusso Pastry server upon order submission.
              </p>
            </aside>
          </div>
          </>
        )}
      </div>
    </div>
  );
}
