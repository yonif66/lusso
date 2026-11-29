import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { LUSSO_BUSINESS_PROFILE } from '../../config/business';
import { formatEtb, formatProductPrice } from '../../lib/formatters';
import { orderService } from '../../services/patisserieRepository';
import { useAuth } from '../../state/AuthContext';
import type {
  CartItemData,
  CheckoutFormData,
  FulfillmentMethod,
  PromotionValidationResult,
} from '../../types/patisserie';

interface CheckoutFormProps {
  items: CartItemData[];
  provisionalSubtotalEtb: number;
  isSubmitting: boolean;
  promoPreview?: PromotionValidationResult | null;
  onPromoPreviewChange?: (preview: PromotionValidationResult | null) => void;
  onStepChange?: (isReview: boolean) => void;
  onSubmitOrder: (data: CheckoutFormData) => Promise<void>;
}

interface ValidationErrors {
  customerName?: string;
  phoneNumber?: string;
  email?: string;
  deliveryAddress?: string;
}

function validateForm(values: CheckoutFormData): ValidationErrors {
  const errors: ValidationErrors = {};

  if (!values.customerName.trim() || values.customerName.trim().length < 2) {
    errors.customerName = 'Please enter your full name (at least 2 characters).';
  }

  const normalizedPhone = values.phoneNumber.replace(/[\s()-]/g, '');
  if (!/^(\+?251|0)?[79]\d{8}$/.test(normalizedPhone)) {
    errors.phoneNumber =
      'Enter a valid Ethiopian mobile number (e.g., 0911 000 000 or +251 911 000 000).';
  }

  if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = 'Please enter a valid email address or leave this field blank.';
  }

  if (
    values.fulfillmentMethod === 'delivery' &&
    (!values.deliveryAddress.trim() || values.deliveryAddress.trim().length < 6)
  ) {
    errors.deliveryAddress =
      'Please provide your Addis Ababa area, street, or nearby landmark for delivery review.';
  }

  return errors;
}

export function CheckoutForm({
  items,
  provisionalSubtotalEtb,
  isSubmitting,
  promoPreview = null,
  onPromoPreviewChange,
  onStepChange,
  onSubmitOrder,
}: CheckoutFormProps) {
  const { user } = useAuth();

  const [values, setValues] = useState<CheckoutFormData>({
    customerName: user?.fullName || '',
    phoneNumber: user?.phone || '',
    email: user?.email || '',
    fulfillmentMethod: 'pickup',
    deliveryAddress: '',
    preferredTime: '',
    customerNotes: '',
    promotionCode: '',
  });

  useEffect(() => {
    if (!user) return;
    setValues((prev) => ({
      ...prev,
      customerName: prev.customerName || user.fullName || '',
      phoneNumber: prev.phoneNumber || user.phone || '',
      email: prev.email || user.email || '',
    }));
  }, [user]);

  const [errors, setErrors] = useState<ValidationErrors>({});
  const [isReviewStep, setIsReviewStep] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [promoFeedback, setPromoFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const selectedFulfillment = LUSSO_BUSINESS_PROFILE.fulfillmentOptions.find(
    (opt) => opt.id === values.fulfillmentMethod
  );

  const handleFieldChange = <K extends keyof CheckoutFormData>(
    field: K,
    nextValue: CheckoutFormData[K]
  ) => {
    setValues((prev) => ({ ...prev, [field]: nextValue }));
    if (field === 'promotionCode') {
      setPromoFeedback(null);
      onPromoPreviewChange?.(null);
    }
    if (field in errors) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleApplyPromo = async () => {
    const code = (values.promotionCode || '').trim().toUpperCase();
    if (!code) {
      setPromoFeedback({ type: 'error', message: 'Enter a promotion code first.' });
      onPromoPreviewChange?.(null);
      return;
    }
    setValidatingPromo(true);
    setPromoFeedback(null);
    try {
      const result = await orderService.validatePromotion({
        code,
        items,
        fulfillmentMethod: values.fulfillmentMethod,
        phoneNumber: values.phoneNumber,
      });
      if (result.valid) {
        setValues((prev) => ({ ...prev, promotionCode: result.code }));
        onPromoPreviewChange?.(result);
        setPromoFeedback({ type: 'success', message: result.message });
      } else {
        onPromoPreviewChange?.(null);
        setPromoFeedback({ type: 'error', message: result.message });
      }
    } catch (err) {
      onPromoPreviewChange?.(null);
      setPromoFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to validate promotion code.',
      });
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleClearPromo = () => {
    setValues((prev) => ({ ...prev, promotionCode: '' }));
    setPromoFeedback(null);
    onPromoPreviewChange?.(null);
  };

  const updateReviewStep = (next: boolean) => {
    setIsReviewStep(next);
    onStepChange?.(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleProceedToReview = (event: React.FormEvent) => {
    event.preventDefault();
    const validationErrors = validateForm(values);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      const firstId = validationErrors.customerName
        ? 'checkout-name'
        : validationErrors.phoneNumber
          ? 'checkout-phone'
          : validationErrors.email
            ? 'checkout-email'
            : 'checkout-address';
      window.requestAnimationFrame(() => {
        const el = document.getElementById(firstId);
        if (el) {
          el.focus();
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
      return;
    }
    setErrors({});
    updateReviewStep(true);
  };

  const handleConfirmOrder = async () => {
    setSubmitError(null);
    try {
      await onSubmitOrder(values);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit order. Please try again.'
      );
    }
  };

  if (isReviewStep) {
    return (
      <div className="border border-espresso/12 bg-white p-6 sm:p-8">
        <p className="text-xs font-light uppercase tracking-[0.2em] text-gold-muted">
          Step 2 of 2 · Final Review
        </p>
        <h2 className="mt-2 font-display text-2xl font-normal uppercase tracking-[0.06em] text-espresso">
          Review Your Order Details
        </h2>

        <div className="mt-6 space-y-5 border-t border-espresso/12 pt-6 text-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
                Guest Name
              </p>
              <p className="mt-1 font-light text-espresso">{values.customerName}</p>
            </div>
            <div>
              <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
                Phone Number
              </p>
              <p className="mt-1 font-light tabular-nums text-espresso">
                {values.phoneNumber}
              </p>
            </div>
            {values.email && (
              <div>
                <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
                  Email
                </p>
                <p className="mt-1 text-espresso">{values.email}</p>
              </div>
            )}
            <div>
              <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
                Fulfillment
              </p>
              <p className="mt-1 font-light text-espresso">
                {selectedFulfillment?.title}
              </p>
            </div>
          </div>

          {values.fulfillmentMethod === 'delivery' && (
            <div>
              <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
                Delivery Location / Landmark
              </p>
              <p className="mt-1 text-espresso">{values.deliveryAddress}</p>
            </div>
          )}

          {values.preferredTime && (
            <div>
              <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
                Preferred Time
              </p>
              <p className="mt-1 text-espresso">{values.preferredTime}</p>
            </div>
          )}

          {values.customerNotes && (
            <div>
              <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
                Notes
              </p>
              <p className="mt-1 text-espresso">{values.customerNotes}</p>
            </div>
          )}

          {values.promotionCode?.trim() && (
            <div>
              <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
                Promotion Code
              </p>
              <p className="mt-1 font-mono text-xs uppercase tracking-[0.12em] text-espresso">
                {values.promotionCode.trim()}
              </p>
            </div>
          )}

          <div className="border-t border-espresso/12 pt-4">
            <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso-soft">
              Selected Creations ({items.reduce((acc, item) => acc + item.quantity, 0)})
            </p>
            <ul className="mt-3 divide-y divide-espresso/8">
              {items.map((item) => (
                <li
                  key={item.cartKey}
                  className="flex items-center justify-between gap-4 py-2 text-sm"
                >
                  <span>
                    {item.quantity} × {item.productName}
                    {item.variantLabel ? ` (${item.variantLabel})` : ''}
                  </span>
                  <span className="font-light tabular-nums">
                    {item.isPriceConfirmed === false
                      ? formatProductPrice(item.unitPriceEtb, false)
                      : formatEtb(item.unitPriceEtb * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3 space-y-2 border-t border-espresso/12 pt-3 font-light">
              <div className="flex items-center justify-between">
                <span>Estimated Subtotal</span>
                <span className="tabular-nums">{formatEtb(provisionalSubtotalEtb)}</span>
              </div>
              {promoPreview?.valid && (
                <>
                  <div className="flex items-center justify-between text-emerald-800">
                    <span>
                      Promo ({promoPreview.code}
                      {promoPreview.name ? ` · ${promoPreview.name}` : ''})
                    </span>
                    <span className="tabular-nums">-{formatEtb(promoPreview.discountEtb)}</span>
                  </div>
                  {promoPreview.deliveryFeeEtb > 0 && (
                    <div className="flex items-center justify-between text-espresso-soft">
                      <span>Configured Delivery Fee</span>
                      <span className="tabular-nums">{formatEtb(promoPreview.deliveryFeeEtb)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between border-t border-espresso/10 pt-2 font-normal text-espresso">
                    <span>Estimated Total</span>
                    <span className="tabular-nums">{formatEtb(promoPreview.estimatedTotalEtb)}</span>
                  </div>
                </>
              )}
            </div>
            {items.some((item) => item.isPriceConfirmed === false) && (
              <p className="mt-2 text-xs font-light text-gold-muted">
                Includes items whose price will be confirmed directly by Lusso Pastry.
              </p>
            )}
          </div>
        </div>

        <div className="mt-6 border border-gold/40 bg-ivory p-4 text-xs leading-relaxed text-espresso">
          <p className="font-light uppercase tracking-[0.14em]">
            Authoritative Pricing &amp; Payment Policy
          </p>
          <p className="mt-1 font-extralight text-espresso-soft">
            Final prices and item availability are verified by the Lusso Pastry server upon submission. Payment is recorded and verified separately by our counter team at pickup or via bank transfer verification.
          </p>
        </div>

        {submitError && (
          <p role="alert" className="mt-4 text-sm font-light text-crimson">
            {submitError}
          </p>
        )}

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <button
            type="button"
            onClick={() => updateReviewStep(false)}
            disabled={isSubmitting}
            className="lusso-tap min-h-[48px] border border-espresso/25 px-6 py-3 text-xs font-light uppercase tracking-[0.16em] text-espresso transition-colors hover:border-espresso"
          >
            Edit Details
          </button>

          <button
            type="button"
            onClick={handleConfirmOrder}
            disabled={isSubmitting}
            className="lusso-tap inline-flex min-h-[48px] items-center justify-center gap-2 bg-crimson px-8 py-3 text-xs font-light uppercase tracking-[0.18em] text-white transition-colors hover:bg-crimson-hover disabled:opacity-60"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{isSubmitting ? 'Submitting Order...' : 'Confirm Order'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleProceedToReview}
      noValidate
      className="border border-espresso/12 bg-white p-6 sm:p-8"
    >
      <p className="text-xs font-light uppercase tracking-[0.2em] text-gold-muted">
        Step 1 of 2 · Guest Checkout
      </p>
      <h2 className="mt-2 font-display text-2xl font-normal uppercase tracking-[0.06em] text-espresso">
        Contact &amp; Fulfillment Details
      </h2>
      <p className="mt-2 text-sm text-espresso-soft">
        No account registration required. Enter your contact details below to review your order.
      </p>

      <div className="mt-8 space-y-6">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div>
            <label
              htmlFor="checkout-name"
              className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
            >
              Full Name <span className="text-crimson">*</span>
            </label>
            <input
              id="checkout-name"
              type="text"
              required
              value={values.customerName}
              onChange={(e) => handleFieldChange('customerName', e.target.value)}
              placeholder="e.g., Selamawit Tadesse"
              aria-invalid={Boolean(errors.customerName)}
              className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm text-espresso placeholder:text-espresso-soft/50 focus:border-espresso focus:bg-white focus:outline-none"
            />
            {errors.customerName && (
              <p className="mt-1.5 text-xs text-crimson">{errors.customerName}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="checkout-phone"
              className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
            >
              Phone Number <span className="text-crimson">*</span>
            </label>
            <input
              id="checkout-phone"
              type="tel"
              required
              value={values.phoneNumber}
              onChange={(e) => handleFieldChange('phoneNumber', e.target.value)}
              placeholder="0911 000 000 or +251 911 000 000"
              aria-invalid={Boolean(errors.phoneNumber)}
              aria-describedby="checkout-phone-hint"
              className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm tabular-nums text-espresso placeholder:text-espresso-soft/50 focus:border-espresso focus:bg-white focus:outline-none"
            />
            <p id="checkout-phone-hint" className="mt-1 text-[11px] text-espresso-soft">
              Accepts local (09...) or international (+251...) Ethiopian mobile formats.
            </p>
            {errors.phoneNumber && (
              <p className="mt-1 text-xs text-crimson">{errors.phoneNumber}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div>
            <label
              htmlFor="checkout-email"
              className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
            >
              Email Address <span className="text-espresso-soft">(Optional)</span>
            </label>
            <input
              id="checkout-email"
              type="email"
              value={values.email}
              onChange={(e) => handleFieldChange('email', e.target.value)}
              placeholder="guest@example.com"
              aria-invalid={Boolean(errors.email)}
              className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm text-espresso placeholder:text-espresso-soft/50 focus:border-espresso focus:bg-white focus:outline-none"
            />
            {errors.email && (
              <p className="mt-1.5 text-xs text-crimson">{errors.email}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="checkout-time"
              className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
            >
              Preferred Time <span className="text-espresso-soft">(Optional)</span>
            </label>
            <input
              id="checkout-time"
              type="text"
              value={values.preferredTime}
              onChange={(e) => handleFieldChange('preferredTime', e.target.value)}
              placeholder="e.g., Today at 16:00"
              className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm text-espresso placeholder:text-espresso-soft/50 focus:border-espresso focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-light uppercase tracking-[0.14em] text-espresso">
            Fulfillment Method <span className="text-crimson">*</span>
          </span>
          <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {LUSSO_BUSINESS_PROFILE.fulfillmentOptions
              .filter((option) => option.enabled)
              .map((option) => {
                const active = values.fulfillmentMethod === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() =>
                      handleFieldChange('fulfillmentMethod', option.id as FulfillmentMethod)
                    }
                    aria-pressed={active}
                    className={`border p-4 text-left transition-colors ${
                      active
                        ? 'border-espresso bg-ivory/70 ring-1 ring-espresso'
                        : 'border-espresso/15 bg-white hover:border-espresso/40'
                    }`}
                  >
                    <span className="block text-sm font-light text-espresso">
                      {option.title}
                    </span>
                    <span className="mt-1 block text-xs text-espresso-soft">
                      {option.subtitle}
                    </span>
                  </button>
                );
              })}
          </div>
          {selectedFulfillment && (
            <p className="mt-2 text-xs text-espresso-soft">
              {selectedFulfillment.policyNote}
            </p>
          )}
        </div>

        {values.fulfillmentMethod === 'delivery' && (
          <div>
            <label
              htmlFor="checkout-address"
              className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
            >
              Addis Ababa Address / Nearby Landmark <span className="text-crimson">*</span>
            </label>
            <input
              id="checkout-address"
              type="text"
              required
              value={values.deliveryAddress}
              onChange={(e) => handleFieldChange('deliveryAddress', e.target.value)}
              placeholder="e.g., Summit Fiyel Bet, near ..."
              aria-invalid={Boolean(errors.deliveryAddress)}
              className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm text-espresso placeholder:text-espresso-soft/50 focus:border-espresso focus:bg-white focus:outline-none"
            />
            {errors.deliveryAddress && (
              <p className="mt-1.5 text-xs text-crimson">{errors.deliveryAddress}</p>
            )}
          </div>
        )}

        <div>
          <label
            htmlFor="checkout-notes"
            className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
          >
            Special Requests or Dietary Notes{' '}
            <span className="text-espresso-soft">(Optional)</span>
          </label>
          <textarea
            id="checkout-notes"
            rows={3}
            value={values.customerNotes}
            onChange={(e) => handleFieldChange('customerNotes', e.target.value)}
            placeholder="Gift inscription, allergy reminder, or counter instructions..."
            className="mt-2 w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm text-espresso placeholder:text-espresso-soft/50 focus:border-espresso focus:bg-white focus:outline-none"
          />
        </div>

        <div className="max-w-md">
          <label
            htmlFor="checkout-promo"
            className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
          >
            Promotion Code <span className="text-espresso-soft">(Optional)</span>
          </label>
          <div className="mt-2 flex items-stretch gap-2">
            <input
              id="checkout-promo"
              type="text"
              value={values.promotionCode || ''}
              onChange={(e) => handleFieldChange('promotionCode', e.target.value.toUpperCase())}
              placeholder="e.g., LUSSO10"
              className="min-h-[44px] flex-1 border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 font-mono text-xs uppercase tracking-[0.14em] text-espresso placeholder:text-espresso-soft/50 focus:border-espresso focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleApplyPromo()}
              disabled={validatingPromo || !(values.promotionCode || '').trim()}
              className="min-h-[44px] border border-espresso px-4 py-2 text-xs font-light uppercase tracking-[0.14em] text-espresso transition-colors hover:bg-espresso hover:text-ivory disabled:opacity-45"
            >
              {validatingPromo ? 'Checking...' : 'Apply'}
            </button>
            {(promoPreview?.valid || (values.promotionCode || '').trim()) && (
              <button
                type="button"
                onClick={handleClearPromo}
                className="min-h-[44px] border border-espresso/20 px-3 py-2 text-xs font-light uppercase tracking-[0.12em] text-espresso-soft hover:border-espresso hover:text-espresso"
              >
                Clear
              </button>
            )}
          </div>
          {promoFeedback && (
            <p
              role={promoFeedback.type === 'error' ? 'alert' : 'status'}
              className={`mt-1.5 text-xs ${
                promoFeedback.type === 'success' ? 'text-emerald-800' : 'text-crimson'
              }`}
            >
              {promoFeedback.message}
            </p>
          )}
        </div>
      </div>

      <div className="mt-8 border-t border-espresso/12 pt-6">
        <button
          type="submit"
          className="lusso-tap min-h-[48px] w-full bg-crimson px-8 py-3 text-xs font-light uppercase tracking-[0.18em] text-white transition-colors duration-150 hover:bg-crimson-hover sm:w-auto"
        >
          Review Order
        </button>
      </div>
    </form>
  );
}
