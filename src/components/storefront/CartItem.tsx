import { Trash2 } from 'lucide-react';
import { formatEtb, formatProductPrice } from '../../lib/formatters';
import type { CartItemData } from '../../types/patisserie';
import { AppLink } from '../ui/AppLink';
import { QuantitySelector } from '../ui/QuantitySelector';
import { SafeImage } from '../ui/SafeImage';

interface CartItemProps {
  item: CartItemData;
  onUpdateQuantity: (cartKey: string, nextQty: number) => void;
  onRemove: (cartKey: string) => void;
}

export function CartItem({ item, onUpdateQuantity, onRemove }: CartItemProps) {
  const lineSubtotal = item.unitPriceEtb * item.quantity;

  return (
    <article className="flex flex-col gap-5 border-b border-espresso/12 py-6 sm:flex-row sm:items-center">
      <AppLink
        to={`/product/${item.productSlug}`}
        className="aspect-[4/3] w-full shrink-0 overflow-hidden bg-ivory-deep sm:w-32"
      >
        <SafeImage src={item.imageUrl} alt={item.productName} />
      </AppLink>

      <div className="flex flex-1 flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-light uppercase tracking-[0.16em] text-espresso-soft">
            {item.categoryName}
          </p>
          <h3 className="mt-1 font-display text-lg font-normal uppercase tracking-[0.04em] text-espresso">
            <AppLink
              to={`/product/${item.productSlug}`}
              className="transition-colors hover:text-crimson"
            >
              {item.productName}
            </AppLink>
          </h3>
          {item.variantLabel && (
            <p className="mt-1 text-sm font-extralight text-espresso-soft">{item.variantLabel}</p>
          )}
          <p className="mt-1 text-xs font-extralight tabular-nums text-espresso-soft">
            Unit price: {formatProductPrice(item.unitPriceEtb, item.isPriceConfirmed !== false)}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 sm:justify-end sm:gap-6">
          <QuantitySelector
            quantity={item.quantity}
            onChange={(next) => onUpdateQuantity(item.cartKey, next)}
            itemName={item.productName}
          />

          <div className="min-w-[6.5rem] text-right">
            <p className="text-sm font-light tabular-nums text-espresso">
              {item.isPriceConfirmed === false
                ? 'Price awaiting confirmation'
                : formatEtb(lineSubtotal)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onRemove(item.cartKey)}
            aria-label={`Remove ${item.productName} from box`}
            className="lusso-tap flex h-11 w-11 items-center justify-center text-espresso-soft transition-colors hover:text-crimson sm:h-10 sm:w-10"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
