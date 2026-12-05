import { useEffect, useState } from 'react';
import { Package, PackageCheck, X, ZoomIn } from 'lucide-react';
import { formatProductPrice } from '../../lib/formatters';
import { useCart } from '../../state/CartContext';
import type { Product } from '../../types/patisserie';
import { AppLink } from '../ui/AppLink';
import { SafeImage } from '../ui/SafeImage';

interface ProductCardProps {
  product: Product;
  showQuickAdd?: boolean;
}

export function ProductCard({ product, showQuickAdd = true }: ProductCardProps) {
  const { addToCart } = useCart();
  const [justAdded, setJustAdded] = useState(false);
  const [isCloseUpOpen, setIsCloseUpOpen] = useState(false);

  const startingPrice =
    product.variants.length > 0
      ? Math.min(...product.variants.map((v) => v.priceEtb))
      : product.priceEtb;

  const defaultVariant = product.variants.find((v) => v.isAvailable);

  useEffect(() => {
    if (!justAdded) return;
    const timer = window.setTimeout(() => setJustAdded(false), 1600);
    return () => window.clearTimeout(timer);
  }, [justAdded]);

  const handleQuickAdd = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!product.isAvailable) return;
    addToCart(product, defaultVariant, 1);
    setJustAdded(true);
  };

  const handleToggleCloseUp = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsCloseUpOpen((prev) => !prev);
  };

  return (
    <article className="group flex flex-col">
      <div
        className="relative aspect-[3/4] w-full overflow-hidden bg-ivory-deep"
        onPointerEnter={(e) => {
          if (product.hoverImageUrl && e.pointerType === 'mouse') {
            setIsCloseUpOpen(true);
          }
        }}
        onPointerLeave={(e) => {
          if (product.hoverImageUrl && e.pointerType === 'mouse') {
            setIsCloseUpOpen(false);
          }
        }}
      >
        <AppLink
          to={`/product/${product.slug}`}
          className="block h-full w-full focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-espresso"
        >
          <SafeImage
            src={product.imageUrl}
            alt={product.name}
            className="h-full w-full object-cover object-center transition-transform duration-500 ease-out md:group-hover:scale-[1.03]"
          />
          {product.hoverImageUrl && (
            <SafeImage
              src={product.hoverImageUrl}
              alt=""
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-300 ease-out ${
                isCloseUpOpen ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}
        </AppLink>

        {!product.isAvailable && (
          <span className="absolute top-2.5 left-2.5 z-10 border border-espresso/20 bg-ivory/95 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-espresso-soft">
            Sold Out
          </span>
        )}

        {justAdded && (
          <span
            role="status"
            aria-live="polite"
            className="lusso-toast-enter absolute top-2.5 right-2.5 z-10 border border-espresso/15 bg-espresso px-2.5 py-1 text-[10px] font-light uppercase tracking-[0.14em] text-ivory shadow-sm"
          >
            Added to Box
          </span>
        )}

        {product.hoverImageUrl && (
          <button
            type="button"
            onClick={handleToggleCloseUp}
            aria-pressed={isCloseUpOpen}
            aria-label={
              isCloseUpOpen
                ? `Show main image of ${product.name}`
                : `Show close-up image of ${product.name}`
            }
            title={isCloseUpOpen ? 'Show main image' : 'View close-up'}
            className={`lusso-tap absolute bottom-2.5 left-2.5 z-10 flex h-11 w-11 items-center justify-center border shadow-sm backdrop-blur-[2px] transition-all duration-150 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-espresso md:h-10 md:w-10 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 ${
              isCloseUpOpen
                ? 'border-espresso bg-espresso text-ivory [@media(hover:hover)]:opacity-100'
                : 'border-espresso/20 bg-ivory/95 text-espresso hover:border-espresso hover:bg-espresso hover:text-ivory'
            }`}
          >
            {isCloseUpOpen ? (
              <X className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
            ) : (
              <ZoomIn className="h-4 w-4 stroke-[1.5]" aria-hidden="true" />
            )}
          </button>
        )}

        {showQuickAdd && (
          <button
            type="button"
            disabled={!product.isAvailable}
            onClick={handleQuickAdd}
            title={
              product.isAvailable
                ? `Add ${product.name} to Box`
                : `${product.name} is currently unavailable`
            }
            aria-label={
              product.isAvailable
                ? `Add ${product.name} to Box`
                : `${product.name} is currently unavailable`
            }
            className={`lusso-tap absolute right-2.5 bottom-2.5 z-10 flex h-11 w-11 items-center justify-center border shadow-sm backdrop-blur-[2px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-espresso md:h-10 md:w-10 ${
              !product.isAvailable
                ? 'cursor-not-allowed border-espresso/15 bg-ivory/80 text-espresso/40'
                : justAdded
                  ? 'border-crimson bg-crimson text-white'
                  : 'border-espresso/20 bg-ivory/95 text-espresso hover:border-crimson hover:bg-crimson hover:text-white'
            }`}
          >
            {justAdded ? (
              <PackageCheck className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
            ) : (
              <Package className="h-4 w-4 stroke-[1.5]" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      <h3 className="mt-3 font-display text-base leading-snug font-normal uppercase tracking-[0.06em] text-espresso sm:mt-3.5 sm:text-lg">
        <AppLink
          to={`/product/${product.slug}`}
          className="transition-colors duration-200 hover:text-crimson"
        >
          {product.name}
        </AppLink>
      </h3>

      <p className="mt-1 text-xs font-light tabular-nums text-espresso-soft sm:text-sm">
        {formatProductPrice(startingPrice, product.isPriceConfirmed !== false)}
      </p>
    </article>
  );
}
