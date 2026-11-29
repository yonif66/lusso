import { useEffect, useState } from 'react';
import { Check, Package } from 'lucide-react';

interface AddToCartButtonProps {
  onAdd: () => void;
  disabled?: boolean;
  label?: string;
  variant?: 'primary' | 'secondary';
  className?: string;
}

export function AddToCartButton({
  onAdd,
  disabled = false,
  label = 'Add to Box',
  variant = 'primary',
  className = '',
}: AddToCartButtonProps) {
  const [justAdded, setJustAdded] = useState(false);

  useEffect(() => {
    if (!justAdded) return;
    const timer = window.setTimeout(() => setJustAdded(false), 1600);
    return () => window.clearTimeout(timer);
  }, [justAdded]);

  const handleClick = () => {
    if (disabled) return;
    onAdd();
    setJustAdded(true);
  };

  const baseStyles =
    'lusso-tap inline-flex min-h-[44px] items-center justify-center gap-2 px-6 py-2.5 text-xs font-light uppercase tracking-[0.16em] whitespace-nowrap shrink-0 transition-colors duration-150';

  const variantStyles = disabled
    ? 'cursor-not-allowed border border-espresso/15 bg-ivory-deep text-espresso-soft/60'
    : justAdded
      ? 'border border-espresso bg-espresso text-white'
      : variant === 'primary'
        ? 'border border-crimson bg-crimson text-white hover:border-crimson-hover hover:bg-crimson-hover'
        : 'border border-espresso/30 bg-transparent text-espresso hover:border-espresso hover:bg-espresso hover:text-white';

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      aria-live="polite"
      className={`${baseStyles} ${variantStyles} ${className}`}
    >
      {disabled ? (
        <span>Currently Unavailable</span>
      ) : justAdded ? (
        <>
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Added to Box</span>
        </>
      ) : (
        <>
          <Package className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
