import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { AppLink } from '../components/ui/AppLink';
import { useBusinessSettings } from '../state/BusinessSettingsContext';

export function TermsPage() {
  const { settings } = useBusinessSettings();
  const { brandName, legalSettings, contactPlaceholders } = settings;

  return (
    <div className="py-14 lg:py-20">
      <div className="mx-auto max-w-3xl px-6 lg:px-10">
        <p className="text-xs font-light uppercase tracking-[0.22em] text-gold-muted">
          {brandName} · Ordering &amp; Website Terms
        </p>
        <h1 className="mt-3 font-display text-4xl font-normal uppercase tracking-[0.06em] text-espresso sm:text-5xl">
          Terms &amp; Conditions
        </h1>
        <p className="mt-4 text-sm font-light leading-relaxed text-espresso-soft">
          These Terms &amp; Conditions govern browsing, order requests, café pickup, and delivery
          coordination through the {brandName} website.
        </p>

        {legalSettings.privacyReviewStatus !== 'confirmed' && (
          <div className="mt-6 flex items-start gap-3 border border-gold/50 bg-ivory-deep/70 px-4 py-3.5 text-xs font-light leading-relaxed text-espresso">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-crimson" aria-hidden="true" />
            <div>
              <strong className="font-normal uppercase tracking-[0.12em]">
                Review Notice:
              </strong>{' '}
              Storefront legal entity, cancellation timelines, and delivery zone rules below remain
              configurable in Admin Settings and are marked{' '}
              <span className="font-normal">[Requires Legal Review]</span> until confirmed by
              management.
            </div>
          </div>
        )}

        <div className="mt-10 space-y-8 border-t border-espresso/12 pt-8 text-sm font-light leading-relaxed text-espresso-soft">
          <section>
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              1. Menu Availability &amp; Pricing (ETB)
            </h2>
            <p className="mt-2.5">
              All published menu prices are shown in Ethiopian Birr (ETB). Artisanal pastries, cakes,
              and seasonal items are prepared in small batches at Summit Fiyel Bet and remain subject
              to daily availability. Where an item displays a placeholder or unconfirmed custom-order
              quote, final pricing is confirmed directly by our team prior to preparation.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              2. Online Order Submission &amp; Confirmation
            </h2>
            <p className="mt-2.5">
              Submitting your Shopping Box online creates an order request reference with a tracking
              link. Order preparation begins after staff confirmation and any required payment
              arrangement. Promotional codes remain subject to eligibility rules, minimum order
              thresholds, and active validity dates.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              3. Payment Methods &amp; Verification
            </h2>
            <p className="mt-2.5">
              {brandName} accepts payment in person or via supported local payment channels (such as
              physical Cash, Commercial Bank of Ethiopia, Awash Bank, Telebirr, or other channels
              configured by the café). The website does not process automated online card or bank
              charges directly; bank and mobile transfers require staff reference verification before
              being marked verified.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              4. Pickup &amp; Addis Ababa Delivery Coordination
            </h2>
            <p className="mt-2.5">{legalSettings.deliveryCoordinationNotice}</p>
          </section>

          <section>
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              5. Cancellations, Changes &amp; Refunds
            </h2>
            <p className="mt-2.5">{legalSettings.cancellationAndRefundNotice}</p>
          </section>

          <section>
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              6. Allergens &amp; Dietary Notice
            </h2>
            <p className="mt-2.5">
              Our kitchen crafts pastries containing dairy, eggs, wheat/gluten, tree nuts, cocoa,
              and coffee. While allergen notes are listed on product pages, cross-contact in a
              shared pasticceria environment cannot be completely eliminated. Please contact our team
              before ordering if you have severe food allergies.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              7. Acceptable Use &amp; Contact
            </h2>
            <p className="mt-2.5">
              Automated scraping, abusive form submissions, or unauthorized attempts to access
              staff or administrative routes are prohibited. For questions regarding these terms,
              contact {legalSettings.legalEntityName} at{' '}
              <span className="text-espresso">{contactPlaceholders.phoneLabel}</span>.
            </p>
          </section>
        </div>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-espresso/12 pt-8">
          <AppLink
            to="/"
            className="inline-flex min-h-[44px] items-center gap-2 border border-espresso/25 px-6 py-2.5 text-xs font-light uppercase tracking-[0.16em] text-espresso transition-colors hover:border-espresso hover:bg-espresso hover:text-ivory"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Homepage</span>
          </AppLink>
          <div className="flex flex-wrap gap-4 text-xs">
            <AppLink to="/privacy" className="text-espresso underline underline-offset-4 hover:text-crimson">
              Privacy Policy
            </AppLink>
            <AppLink to="/contact" className="text-espresso underline underline-offset-4 hover:text-crimson">
              Contact Us
            </AppLink>
          </div>
        </div>
      </div>
    </div>
  );
}
