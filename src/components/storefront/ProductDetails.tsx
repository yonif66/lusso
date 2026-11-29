import { useEffect, useState } from 'react';
import { trackAnalyticsEvent } from '../../lib/analytics';
import { formatEtb, formatProductPrice } from '../../lib/formatters';
import { useCart } from '../../state/CartContext';
import type { Product, ProductVariant } from '../../types/patisserie';
import { AddToCartButton } from '../ui/AddToCartButton';
import { AppLink } from '../ui/AppLink';
import { QuantitySelector } from '../ui/QuantitySelector';
import { SafeImage } from '../ui/SafeImage';

interface ProductDetailsProps {
  product: Product;
}

const AWAITING_INFO_COPY = 'Awaiting business-provided information';

export function ProductDetails({ product }: ProductDetailsProps) {
  const { addToCart } = useCart();

  const initialVariant =
    product.variants.find((v) => v.isAvailable) || product.variants[0];

  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | undefined>(
    initialVariant
  );
  const [quantity, setQuantity] = useState(1);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  useEffect(() => {
    setSelectedVariant(product.variants.find((v) => v.isAvailable) || product.variants[0]);
    setQuantity(1);
    setActiveImageIndex(0);
    trackAnalyticsEvent('view_item', {
      item_id: product.slug,
      item_name: product.name,
      category: product.categoryName,
      currency: 'ETB',
      value: Number(product.priceEtb || 0),
    });
  }, [product]);

  const gallery =
    product.galleryImages && product.galleryImages.length > 0
      ? product.galleryImages
      : product.imageUrl
        ? [product.imageUrl]
        : [];

  const activeImage = gallery[activeImageIndex] || product.imageUrl;
  const activePrice = selectedVariant ? selectedVariant.priceEtb : product.priceEtb;
  const isOrderable =
    product.isAvailable && (!selectedVariant || selectedVariant.isAvailable);

  const nutritionalEntries = product.nutritionalInfo
    ? Object.entries(product.nutritionalInfo).filter(
        ([key, val]) => Boolean(key.trim()) && Boolean(String(val || '').trim())
      )
    : [];

  const hasIngredients = Boolean(product.ingredients && product.ingredients.trim().length > 0);
  const hasAllergens = Boolean(product.allergens && product.allergens.length > 0);

  const handleAdd = () => {
    if (!isOrderable) return;
    addToCart(product, selectedVariant, quantity);
  };

  return (
    <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-14">
      {/* Product Photograph & Optional Gallery */}
      <div className="lg:sticky lg:top-28 lg:col-span-7">
        <div className="aspect-[4/3] w-full overflow-hidden border border-espresso/10 bg-ivory-deep">
          <SafeImage
            src={activeImage}
            alt={product.name}
            loading="eager"
            className="h-full w-full object-cover"
          />
        </div>

        {gallery.length > 1 && (
          <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
            {gallery.map((imgUrl, idx) => {
              const isSelected = idx === activeImageIndex;
              return (
                <button
                  key={`${product.id}-img-${idx}`}
                  type="button"
                  onClick={() => setActiveImageIndex(idx)}
                  aria-label={`View image ${idx + 1} of ${product.name}`}
                  aria-pressed={isSelected}
                  className={`aspect-[4/3] w-24 shrink-0 overflow-hidden border transition-opacity ${
                    isSelected
                      ? 'border-espresso ring-1 ring-espresso'
                      : 'border-espresso/15 opacity-70 hover:opacity-100'
                  }`}
                >
                  <SafeImage
                    src={imgUrl}
                    alt={`${product.name} view ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Contiguous Purchase & Product Information Module */}
      <div className="lg:col-span-5">
        <div className="flex items-center gap-2 text-xs font-light uppercase tracking-[0.18em] text-espresso-soft">
          <span>{product.categoryName}</span>
          <span aria-hidden="true">·</span>
          <span className={isOrderable ? 'text-gold-muted' : 'text-crimson'}>
            {isOrderable ? 'Available Today' : 'Currently Sold Out'}
          </span>
        </div>

        <h1 className="mt-3 font-display text-3xl font-normal uppercase tracking-[0.05em] text-espresso sm:text-4xl">
          {product.name}
        </h1>

        <p className="mt-4 text-2xl font-light tabular-nums text-espresso">
          {formatProductPrice(activePrice, product.isPriceConfirmed !== false)}
        </p>

        <p className="mt-5 text-base font-extralight leading-relaxed text-espresso-soft">
          {product.description}
        </p>

        {/* Variant Selection */}
        {product.variants.length > 0 && (
          <div className="mt-8 border-t border-espresso/12 pt-6">
            <p className="text-xs font-light uppercase tracking-[0.18em] text-espresso">
              Select Format
            </p>
            <div className="mt-3 space-y-2.5" role="radiogroup" aria-label="Product options">
              {product.variants.map((variant) => {
                const isSelected = selectedVariant?.id === variant.id;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={!variant.isAvailable}
                    onClick={() => setSelectedVariant(variant)}
                    className={`flex min-h-[48px] w-full items-center justify-between border px-4 py-3 text-left transition-colors duration-150 ${
                      !variant.isAvailable
                        ? 'cursor-not-allowed border-espresso/10 bg-ivory-deep/50 text-espresso-soft/50'
                        : isSelected
                          ? 'border-espresso bg-white text-espresso ring-1 ring-espresso'
                          : 'border-espresso/15 bg-white text-espresso hover:border-espresso/45'
                    }`}
                  >
                    <div>
                      <span className="block text-sm font-light">{variant.label}</span>
                      {variant.servingNote && (
                        <span className="block text-xs font-extralight text-espresso-soft">
                          {variant.servingNote}
                        </span>
                      )}
                    </div>
                    <span className="text-sm font-light tabular-nums">
                      {variant.isAvailable ? formatEtb(variant.priceEtb) : 'Sold Out'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Quantity & Add to Box */}
        <div className="mt-8 border-t border-espresso/12 pt-6">
          <div className="flex flex-wrap items-center gap-4">
            <QuantitySelector
              quantity={quantity}
              onChange={setQuantity}
              itemName={product.name}
            />
            <AddToCartButton
              onAdd={handleAdd}
              disabled={!isOrderable}
              label={
                product.isPriceConfirmed === false
                  ? 'Add to Box'
                  : `Add to Box · ${formatEtb(activePrice * quantity)}`
              }
              className="flex-1"
            />
          </div>

          <div className="mt-4 flex items-center justify-between text-xs font-extralight text-espresso-soft">
            <span>
              {product.isPriceConfirmed === false
                ? 'Price awaiting confirmation from Lusso Pastry'
                : 'Official menu price in ETB'}
            </span>
            <AppLink
              to="/cart"
              className="font-light text-espresso underline underline-offset-4 hover:text-crimson"
            >
              View Box
            </AppLink>
          </div>
        </div>

        {/* Serving Note & Verified Business Disclosures */}
        <div className="mt-8 space-y-5 border-t border-espresso/12 pt-6 text-xs font-extralight leading-relaxed text-espresso-soft">
          {product.servingSuggestion && (
            <div>
              <h2 className="font-light uppercase tracking-[0.16em] text-espresso">
                Serving Note
              </h2>
              <p className="mt-1.5">{product.servingSuggestion}</p>
            </div>
          )}

          <div>
            <h2 className="font-light uppercase tracking-[0.16em] text-espresso">
              Ingredients
            </h2>
            <p className="mt-1.5">
              {hasIngredients ? product.ingredients : AWAITING_INFO_COPY}
            </p>
          </div>

          <div>
            <h2 className="font-light uppercase tracking-[0.16em] text-espresso">
              Nutrition Information
            </h2>
            {nutritionalEntries.length > 0 ? (
              <dl className="mt-2 divide-y divide-espresso/10 border-y border-espresso/10">
                {nutritionalEntries.map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between py-1.5">
                    <dt className="capitalize text-espresso-soft">{label}</dt>
                    <dd className="font-light tabular-nums text-espresso">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-1.5">{AWAITING_INFO_COPY}</p>
            )}
          </div>

          <div>
            <h2 className="font-light uppercase tracking-[0.16em] text-espresso">
              Allergen Information
            </h2>
            <p className="mt-1.5">
              {hasAllergens ? product.allergens?.join(' · ') : AWAITING_INFO_COPY}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
