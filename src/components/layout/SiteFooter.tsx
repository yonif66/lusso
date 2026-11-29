import React, { useState } from 'react';
import { CheckCircle2, Instagram, Phone } from 'lucide-react';
import { trackAnalyticsEvent } from '../../lib/analytics';
import { parsePhoneNumbers } from '../../lib/formatters';
import { formatOpeningTime, getAddisAbabaWeekdayKey } from '../../lib/openingHours';
import { newsletterService } from '../../services/patisserieRepository';
import { useBusinessSettings } from '../../state/BusinessSettingsContext';
import { useCookieConsent } from '../../state/CookieConsentContext';
import { AppLink } from '../ui/AppLink';

const OFFICIAL_PHONES = [
  { display: '0911153845', href: 'tel:0911153845' },
  { display: '0920654828', href: 'tel:0920654828' },
];

const TIKTOK_URL = 'https://shorturl.at/fCv3G';
const INSTAGRAM_URL = 'https://www.instagram.com/lusso.pastry/';

const EXPLORE_LINKS = [
  { label: 'Menu', to: '/menu' },
  { label: 'About', to: '/our-story' },
  { label: 'Contact', to: '/contact' },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.76a8.18 8.18 0 0 0 4.76 1.52V6.83a4.84 4.84 0 0 1-1-.14Z" />
    </svg>
  );
}

export function SiteFooter() {
  const { settings } = useBusinessSettings();
  const { openPreferences } = useCookieConsent();
  const { brandName, contactPlaceholders, openingHours } = settings;
  const parsedPhones = parsePhoneNumbers(contactPlaceholders.phoneLabel);
  const phones = parsedPhones.length > 0 ? parsedPhones : OFFICIAL_PHONES;
  const todayKey = getAddisAbabaWeekdayKey();

  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setFeedback({ type: 'error', message: 'Please enter your email address.' });
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setFeedback({ type: 'error', message: 'Please enter a valid email address.' });
      return;
    }
    if (!consentGiven) {
      setFeedback({
        type: 'error',
        message: 'Please confirm your consent to receive Lusso Pastry updates.',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const response = await newsletterService.subscribe({
        email: trimmedEmail.toLowerCase(),
        consentGiven: true,
        source: 'footer',
        website,
      });
      trackAnalyticsEvent('newsletter_signup', { source: 'footer' });
      setFeedback({
        type: 'success',
        message: response.message || 'Thank you for subscribing to Lusso Pastry updates.',
      });
      setEmail('');
      setConsentGiven(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to complete subscription right now. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer className="border-t border-espresso/12 bg-espresso text-ivory">
      <div className="mx-auto max-w-7xl px-6 py-12 lg:px-10 lg:py-16">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-12 lg:items-start lg:gap-8">
          {/* 1. Brand, Official Phones & Social Links */}
          <div className="lg:col-span-3">
            <AppLink
              to="/"
              className="inline-block font-nav text-2xl uppercase tracking-[0.22em] text-ivory transition-opacity duration-150 hover:opacity-85"
            >
              {brandName}
            </AppLink>
            <p className="mt-3 max-w-xs text-sm font-extralight leading-relaxed text-ivory/85">
              Italian-inspired luxury pasticceria and espresso café.
            </p>

            <div className="mt-5 flex flex-col items-start gap-1 text-sm font-extralight">
              {phones.map((phone) => (
                <a
                  key={phone.href}
                  href={phone.href}
                  className="inline-flex min-h-[40px] items-center gap-2.5 tabular-nums text-ivory/90 underline decoration-ivory/30 underline-offset-4 transition-colors duration-150 hover:text-gold hover:decoration-gold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold"
                >
                  <Phone className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
                  <span>{phone.display}</span>
                </a>
              ))}
            </div>

            <div className="mt-4 flex items-center gap-3">
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Visit Lusso Pastry on Instagram"
                className="inline-flex h-11 w-11 items-center justify-center border border-ivory/25 text-ivory/90 transition-all duration-150 hover:-translate-y-0.5 hover:border-gold hover:text-gold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold"
              >
                <Instagram className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              </a>

              <a
                href={TIKTOK_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Visit Lusso Pastry on TikTok"
                className="inline-flex h-11 w-11 items-center justify-center border border-ivory/25 text-ivory/90 transition-all duration-150 hover:-translate-y-0.5 hover:border-gold hover:text-gold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold"
              >
                <TikTokIcon className="h-4 w-4" />
              </a>
            </div>
          </div>

          {/* 2. Explore (Strictly 3 Links: Menu, About, Contact) */}
          <nav aria-label="Footer explore links" className="lg:col-span-2">
            <h3 className="font-display text-sm font-normal uppercase tracking-[0.2em] text-gold">
              Explore
            </h3>
            <ul className="mt-4 flex flex-col items-start gap-1">
              {EXPLORE_LINKS.map((link) => (
                <li key={link.to}>
                  <AppLink
                    to={link.to}
                    className="inline-flex min-h-[40px] items-center text-sm font-extralight tracking-[0.04em] text-ivory/90 underline-offset-4 transition-colors duration-150 hover:text-gold hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold"
                  >
                    {link.label}
                  </AppLink>
                </li>
              ))}
            </ul>
          </nav>

          {/* 3. Opening Hours */}
          <div className="lg:col-span-3">
            <h3 className="font-display text-sm font-normal uppercase tracking-[0.2em] text-gold">
              Opening Hours
            </h3>
            {openingHours.isConfirmed ? (
              <ul className="mt-4 space-y-1.5 text-xs">
                {openingHours.days.map((entry) => {
                  const isToday = entry.day === todayKey;
                  return (
                    <li
                      key={entry.day}
                      aria-current={isToday ? 'date' : undefined}
                      className={`flex items-center justify-between gap-4 border-l-2 py-0.5 pl-2.5 ${
                        isToday
                          ? 'border-gold font-normal text-ivory'
                          : 'border-transparent font-extralight text-ivory/85'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span>{entry.label}</span>
                        {isToday && (
                          <span className="text-[10px] uppercase tracking-[0.14em] text-gold">
                            Today
                          </span>
                        )}
                      </span>
                      <span className="tabular-nums whitespace-nowrap">
                        {entry.isClosed
                          ? 'Closed'
                          : `${formatOpeningTime(entry.openTime)} – ${formatOpeningTime(entry.closeTime)}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="mt-4 space-y-1.5 text-sm font-extralight text-ivory/85">
                <p>{openingHours.note || 'Opening hours coming soon'}</p>
                <p className="text-xs text-ivory/75">Addis Ababa (EAT)</p>
              </div>
            )}
          </div>

          {/* 4. Newsletter Signup ("Stay in the Loop") */}
          <div className="lg:col-span-4">
            <h3 className="font-display text-sm font-normal uppercase tracking-[0.2em] text-gold">
              Stay in the Loop
            </h3>
            <p className="mt-3 text-sm font-extralight leading-relaxed text-ivory/85">
              Be the first to discover new creations, special offers, and updates from Lusso Pastry.
            </p>

            <form onSubmit={handleSubscribe} noValidate className="mt-4 space-y-3">
              {/* Anti-spam honeypot field hidden from human visitors */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="footer-newsletter-website">Leave blank</label>
                <input
                  id="footer-newsletter-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <label htmlFor="footer-newsletter-email" className="sr-only">
                  Email address
                </label>
                <input
                  id="footer-newsletter-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (feedback?.type === 'error') setFeedback(null);
                  }}
                  placeholder="Enter your email address"
                  aria-invalid={feedback?.type === 'error' ? 'true' : 'false'}
                  className="min-h-[44px] w-full flex-1 border border-ivory/30 bg-ivory/10 px-3.5 text-sm font-light text-ivory placeholder:font-extralight placeholder:text-ivory/65 focus:border-gold focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] shrink-0 bg-gold px-6 py-2.5 text-xs font-normal uppercase tracking-[0.16em] text-espresso transition-colors duration-150 hover:bg-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? 'Subscribing...' : 'Subscribe'}
                </button>
              </div>

              <label
                htmlFor="footer-newsletter-consent"
                className="flex cursor-pointer items-start gap-2.5 py-1 text-xs font-extralight leading-relaxed text-ivory/85"
              >
                <input
                  id="footer-newsletter-consent"
                  type="checkbox"
                  checked={consentGiven}
                  onChange={(e) => {
                    setConsentGiven(e.target.checked);
                    if (feedback?.type === 'error') setFeedback(null);
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-gold"
                />
                <span>
                  I agree to receive occasional updates and offers from {brandName}. View our{' '}
                  <AppLink
                    to="/privacy"
                    className="text-ivory underline decoration-ivory/50 underline-offset-4 transition-colors hover:text-gold hover:decoration-gold"
                  >
                    Privacy Policy
                  </AppLink>
                  .
                </span>
              </label>

              {feedback && (
                <div
                  role={feedback.type === 'error' ? 'alert' : 'status'}
                  className={`flex items-start gap-2 border px-3.5 py-2.5 text-xs font-light ${
                    feedback.type === 'success'
                      ? 'border-gold/60 bg-gold/15 text-ivory'
                      : 'border-crimson/80 bg-crimson/25 text-ivory'
                  }`}
                >
                  {feedback.type === 'success' && (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                  )}
                  <span>{feedback.message}</span>
                </div>
              )}
            </form>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-ivory/20 pt-6 text-xs tracking-wide text-ivory/80 sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {new Date().getFullYear()} {brandName}. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <AppLink
              to="/privacy"
              className="underline decoration-ivory/35 underline-offset-4 transition-colors hover:text-gold hover:decoration-gold"
            >
              Privacy Policy
            </AppLink>
            <AppLink
              to="/terms"
              className="underline decoration-ivory/35 underline-offset-4 transition-colors hover:text-gold hover:decoration-gold"
            >
              Terms &amp; Conditions
            </AppLink>
            <button
              type="button"
              onClick={openPreferences}
              className="underline decoration-ivory/35 underline-offset-4 transition-colors hover:text-gold hover:decoration-gold"
            >
              Cookie Preferences
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
