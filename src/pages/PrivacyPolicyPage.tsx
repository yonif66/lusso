import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, ShieldAlert } from 'lucide-react';
import { AppLink } from '../components/ui/AppLink';
import { newsletterService } from '../services/patisserieRepository';
import { useBusinessSettings } from '../state/BusinessSettingsContext';
import { useCookieConsent } from '../state/CookieConsentContext';

export function PrivacyPolicyPage() {
  const { settings } = useBusinessSettings();
  const { openPreferences, analyticsConsented } = useCookieConsent();
  const { brandName, legalSettings, contactPlaceholders } = settings;

  const [unsubEmail, setUnsubEmail] = useState('');
  const [unsubReason, setUnsubReason] = useState('');
  const [unsubWebsite, setUnsubWebsite] = useState('');
  const [unsubLoading, setUnsubLoading] = useState(false);
  const [unsubFeedback, setUnsubFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleUnsubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = unsubEmail.trim();
    if (!cleaned) {
      setUnsubFeedback({
        type: 'error',
        message: 'Please enter the email address you wish to unsubscribe.',
      });
      return;
    }

    setUnsubLoading(true);
    setUnsubFeedback(null);
    try {
      const res = await newsletterService.unsubscribe({
        email: cleaned.toLowerCase(),
        reason: unsubReason.trim() || undefined,
        website: unsubWebsite,
      });
      setUnsubFeedback({ type: 'success', message: res.message });
      setUnsubEmail('');
      setUnsubReason('');
    } catch (err) {
      setUnsubFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to process unsubscribe request right now. Please try again.',
      });
    } finally {
      setUnsubLoading(false);
    }
  };

  return (
    <div className="py-14 lg:py-20">
      <div className="mx-auto max-w-3xl px-6 lg:px-10">
        <p className="text-xs font-light uppercase tracking-[0.22em] text-gold-muted">
          {brandName} · Privacy &amp; Data Protection
        </p>
        <h1 className="mt-3 font-display text-4xl font-normal uppercase tracking-[0.06em] text-espresso sm:text-5xl">
          Privacy Policy
        </h1>
        <p className="mt-4 text-sm font-light leading-relaxed text-espresso-soft">
          This Privacy Policy explains what personal information {brandName} collects through our
          online menu, ordering workflow, account portal, newsletter, and contact inquiries, how we
          use it, and how you can manage your preferences.
        </p>

        {legalSettings.privacyReviewStatus !== 'confirmed' && (
          <div className="mt-6 flex items-start gap-3 border border-gold/50 bg-ivory-deep/70 px-4 py-3.5 text-xs font-light leading-relaxed text-espresso">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-crimson" aria-hidden="true" />
            <div>
              <strong className="font-normal uppercase tracking-[0.12em]">
                Legal &amp; Business Confirmation Notice:
              </strong>{' '}
              Certain business registration details, retention periods, and dedicated privacy
              inbox details below are flagged as <span className="font-normal">[Requires Legal Review]</span>{' '}
              until confirmed by {brandName} management in Admin Settings.
            </div>
          </div>
        )}

        <div className="mt-10 space-y-8 border-t border-espresso/12 pt-8 text-sm font-light leading-relaxed text-espresso-soft">
          <section>
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              1. Who Operates This Website
            </h2>
            <dl className="mt-3 space-y-1.5 text-xs">
              <div className="flex flex-wrap gap-2">
                <dt className="font-normal text-espresso">Business Name:</dt>
                <dd>{legalSettings.legalEntityName}</dd>
              </div>
              <div className="flex flex-wrap gap-2">
                <dt className="font-normal text-espresso">Location:</dt>
                <dd>{legalSettings.registeredAddress}</dd>
              </div>
              <div className="flex flex-wrap gap-2">
                <dt className="font-normal text-espresso">Telephone:</dt>
                <dd>{contactPlaceholders.phoneLabel}</dd>
              </div>
              <div className="flex flex-wrap gap-2">
                <dt className="font-normal text-espresso">Privacy Contact:</dt>
                <dd>{legalSettings.privacyContactEmail}</dd>
              </div>
            </dl>
          </section>

          <section>
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              2. Information We Collect &amp; Why
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5">
              <li>
                <strong className="font-normal text-espresso">Orders &amp; Checkout Requests:</strong>{' '}
                Your full name, Ethiopian mobile phone number, optional email address, fulfillment
                choice (pickup or Addis Ababa delivery request), delivery landmark/address, preferred
                timing, and optional notes are collected solely to prepare, confirm, and coordinate
                your pastry order.
              </li>
              <li>
                <strong className="font-normal text-espresso">Payment Recording Details:</strong>{' '}
                Payments at {brandName} are completed in-person or via local bank/mobile transfer
                (such as cash, Commercial Bank of Ethiopia, Awash Bank, Telebirr, or other
                configured providers) and recorded/verified by our staff. We do not collect or store
                raw credit/debit card numbers or online banking PINs on this website.
              </li>
              <li>
                <strong className="font-normal text-espresso">Customer Accounts:</strong> When you
                optionally register an account, we store your name, email address, phone number,
                and encrypted authentication credentials to let you review past orders.
              </li>
              <li>
                <strong className="font-normal text-espresso">Contact Inquiries:</strong> Name,
                phone or email, subject, and message submitted via our Contact page are stored so our
                team can reply to your request.
              </li>
              <li>
                <strong className="font-normal text-espresso">Newsletter Subscriptions:</strong>{' '}
                When you enter your email and actively tick the consent checkbox in our footer
                form, we store your email address, consent status, and consent timestamp to share
                seasonal releases and offers.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              3. Cookies &amp; Browser Storage
            </h2>
            <p className="mt-2.5">
              We use strictly necessary storage for your Shopping Box items, cookie preference
              record, and an <code className="text-xs text-espresso">HttpOnly</code> session cookie
              when you sign in. Authentication tokens are not stored in browser{' '}
              <code className="text-xs text-espresso">localStorage</code>.
            </p>
            <p className="mt-2">
              Optional analytics cookies are disabled by default and load only if you grant
              consent. Current analytics preference:{' '}
              <strong className="font-normal text-espresso">
                {analyticsConsented ? 'Allowed' : 'Disabled (Strictly Necessary Only)'}
              </strong>
              .
            </p>
            <div className="mt-3">
              <button
                type="button"
                onClick={openPreferences}
                className="lusso-tap inline-flex min-h-[42px] items-center border border-espresso/25 px-4 py-2 text-xs font-light uppercase tracking-[0.14em] text-espresso transition-colors hover:border-espresso hover:bg-espresso hover:text-ivory"
              >
                Manage Cookie Preferences
              </button>
            </div>
          </section>

          <section>
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              4. Data Sharing, Security &amp; Retention
            </h2>
            <p className="mt-2.5">
              We do not sell or rent customer contact information to third-party advertisers. Order
              and inquiry data are accessible only to authorized {brandName} staff according to role
              permissions, and hosted using encrypted transport (HTTPS) with role-restricted backend
              controls.
            </p>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-xs">
              <li>
                <strong className="font-normal text-espresso">Order &amp; Financial Records:</strong>{' '}
                {legalSettings.orderDataRetentionNote}
              </li>
              <li>
                <strong className="font-normal text-espresso">Contact Inquiries:</strong>{' '}
                {legalSettings.inquiryRetentionNote}
              </li>
            </ul>
          </section>

          <section id="unsubscribe" className="border border-espresso/15 bg-white p-6">
            <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
              5. Unsubscribe From Newsletter &amp; Manage Your Data
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-espresso-soft">
              You may withdraw newsletter consent at any time using the form below, or call our
              Summit Fiyel Bet team directly on{' '}
              <a
                href="tel:0911153845"
                className="tabular-nums text-espresso underline decoration-espresso/30 underline-offset-4 hover:text-crimson"
              >
                0911153845
              </a>{' '}
              or{' '}
              <a
                href="tel:0920654828"
                className="tabular-nums text-espresso underline decoration-espresso/30 underline-offset-4 hover:text-crimson"
              >
                0920654828
              </a>{' '}
              for access, correction, or deletion requests.
            </p>

            <form onSubmit={handleUnsubscribe} noValidate className="mt-4 space-y-3">
              {/* Anti-spam honeypot field hidden from human visitors */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="unsub-website">Leave blank</label>
                <input
                  id="unsub-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={unsubWebsite}
                  onChange={(e) => setUnsubWebsite(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="unsub-email"
                    className="block text-[11px] uppercase tracking-[0.14em] text-espresso"
                  >
                    Email Address
                  </label>
                  <input
                    id="unsub-email"
                    type="email"
                    required
                    value={unsubEmail}
                    onChange={(e) => setUnsubEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 min-h-[42px] w-full border border-espresso/20 px-3 text-xs text-espresso"
                  />
                </div>
                <div>
                  <label
                    htmlFor="unsub-reason"
                    className="block text-[11px] uppercase tracking-[0.14em] text-espresso"
                  >
                    Reason (Optional)
                  </label>
                  <input
                    id="unsub-reason"
                    type="text"
                    value={unsubReason}
                    onChange={(e) => setUnsubReason(e.target.value)}
                    placeholder="Optional feedback"
                    className="mt-1 min-h-[42px] w-full border border-espresso/20 px-3 text-xs text-espresso"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={unsubLoading}
                className="lusso-tap min-h-[42px] bg-espresso px-5 py-2 text-xs font-light uppercase tracking-[0.14em] text-ivory transition-colors hover:bg-crimson disabled:opacity-55"
              >
                {unsubLoading ? 'Updating...' : 'Unsubscribe From Updates'}
              </button>

              {unsubFeedback && (
                <div
                  role={unsubFeedback.type === 'error' ? 'alert' : 'status'}
                  className={`flex items-start gap-2 border px-3.5 py-2.5 text-xs ${
                    unsubFeedback.type === 'success'
                      ? 'border-gold/50 bg-ivory text-espresso'
                      : 'border-crimson/50 bg-crimson/10 text-espresso'
                  }`}
                >
                  {unsubFeedback.type === 'success' && (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-crimson" aria-hidden="true" />
                  )}
                  <span>{unsubFeedback.message}</span>
                </div>
              )}
            </form>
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
            <AppLink to="/terms" className="text-espresso underline underline-offset-4 hover:text-crimson">
              Terms &amp; Conditions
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
