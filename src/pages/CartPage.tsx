import { Package } from 'lucide-react';
import { CartItem } from '../components/storefront/CartItem';
import { CartSummary } from '../components/storefront/CartSummary';
import { AppLink } from '../components/ui/AppLink';
import { SectionHeading } from '../components/ui/SectionHeading';
import { CheckoutStepper } from '../components/ui/WorkflowStepper';
import { useCart } from '../state/CartContext';

export function CartPage() {
  const {
    items,
    totalItemCount,
    provisionalSubtotalEtb,
    hasUnconfirmedPrices,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCart();

  return (
    <div className="py-14 lg:py-20">
      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        <SectionHeading
          kicker="Your Selection"
          title="My Box"
          subtitle="Review your chosen pastries and desserts before continuing to guest checkout."
        />

        {items.length === 0 ? (
          <div className="mt-12 border border-espresso/12 bg-white px-6 py-16 text-center">
            <Package
              className="mx-auto h-8 w-8 text-gold-muted"
              aria-hidden="true"
            />
            <h2 className="mt-4 font-display text-2xl font-normal uppercase tracking-[0.06em] text-espresso">
              Your Box Is Empty
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm font-extralight text-espresso-soft">
              Explore our tiramisu, handcrafted cakes, daily pastries, and espresso pairings to start an order.
            </p>
            <AppLink
              to="/menu"
              className="lusso-tap mt-8 inline-flex min-h-[48px] items-center bg-crimson px-8 py-3 text-xs font-light uppercase tracking-[0.18em] text-white transition-colors hover:bg-crimson-hover"
            >
              Explore Menu
            </AppLink>
          </div>
        ) : (
          <>
            <div className="mt-8">
              <CheckoutStepper activeStage="bag" />
            </div>

            <div className="mt-8 grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <div className="border-t border-espresso/12 bg-white px-6 sm:px-8">
                  {items.map((item) => (
                    <CartItem
                      key={item.cartKey}
                      item={item}
                      onUpdateQuantity={updateQuantity}
                      onRemove={removeItem}
                    />
                  ))}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-extralight text-espresso-soft">
                    Box items are saved locally in your browser for this session.
                  </span>
                  <button
                    type="button"
                    onClick={clearCart}
                    className="lusso-tap min-h-[40px] px-2 text-xs font-light uppercase tracking-[0.14em] text-espresso-soft underline-offset-4 hover:text-crimson hover:underline"
                  >
                    Clear Box
                  </button>
                </div>
              </div>

            <div className="lg:sticky lg:top-28 lg:col-span-4">
              <CartSummary
                itemCount={totalItemCount}
                provisionalSubtotalEtb={provisionalSubtotalEtb}
                hasUnconfirmedPrices={hasUnconfirmedPrices}
              />
            </div>
          </div>
          </>
        )}
      </div>
    </div>
  );
}
