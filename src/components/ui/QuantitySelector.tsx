import { Minus, Plus } from 'lucide-react';

interface QuantitySelectorProps {
  quantity: number;
  onChange: (nextQuantity: number) => void;
  min?: number;
  max?: number;
  itemName?: string;
}

export function QuantitySelector({
  quantity,
  onChange,
  min = 1,
  max = 50,
  itemName = 'item',
}: QuantitySelectorProps) {
  return (
    <div
      className="inline-flex items-center border border-espresso/20 bg-white"
      role="group"
      aria-label={`Quantity selector for ${itemName}`}
    >
      <button
        type="button"
        onClick={() => onChange(Math.max(min, quantity - 1))}
        disabled={quantity <= min}
        aria-label={`Decrease quantity of ${itemName}`}
        className="lusso-tap flex h-11 w-11 items-center justify-center text-espresso transition-colors duration-150 hover:bg-ivory-deep disabled:cursor-not-allowed disabled:opacity-35 sm:h-10 sm:w-10"
      >
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <span
        className="min-w-[2.75rem] px-2 text-center text-sm font-light tabular-nums text-espresso"
        aria-live="polite"
      >
        {quantity}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, quantity + 1))}
        disabled={quantity >= max}
        aria-label={`Increase quantity of ${itemName}`}
        className="lusso-tap flex h-11 w-11 items-center justify-center text-espresso transition-colors duration-150 hover:bg-ivory-deep disabled:cursor-not-allowed disabled:opacity-35 sm:h-10 sm:w-10"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
