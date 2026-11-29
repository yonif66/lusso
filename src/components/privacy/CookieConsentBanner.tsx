import { useEffect, useState } from 'react';
import { Cookie, ShieldCheck, X } from 'lucide-react';
import { useCookieConsent } from '../../state/CookieConsentContext';
import { AppLink } from '../ui/AppLink';

export function CookieConsentBanner() {
  const {
    hasResponded,
    analyticsConsented,
    isPreferencesModalOpen,
    acceptAll,
    rejectOptional,
    savePreferences,
    openPreferences,
    closePreferences,
  } = useCookieConsent();

  const [draftAnalytics, setDraftAnalytics] = useState(analyticsConsented);

  useEffect(() => {
    setDraftAnalytics(analyticsConsented);
  }, [analyticsConsented, isPreferencesModalOpen]);

  useEffect(() => {
    if (!isPreferencesModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closePreferences();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPreferencesModalOpen, closePreferences]);

  return (
    <>
      {!hasResponded && !isPreferencesModalOpen && (
        <aside
          aria-label="Cookie consent notice"
          className="fixed inset-x-0 bottom-0 z-50 border-t border-espresso/20 bg-espresso text-ivory shadow-2xl"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-4 lg:flex-row lg:items-center lg:justify-between lg:px-10">
            <div className="flex items-start gap-3">
              <Cookie className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
              <div className="max-w-2xl text-xs font-light leading-relaxed text-ivory/90">
                <p>
                  Lusso Pastry uses strictly necessary session storage and cookies for cart items,
                  order placement, and secure sign-in. Optional analytics cookies remain off unless
                  you choose to allow them. Read our{' '}
                  <AppLink
                    to="/privacy"
                    className="text-ivory underline decoration-gold/70 underline-offset-4 hover:text-gold"
                  >
                    Privacy Policy
                  </AppLink>
                  .
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={openPreferences}
                className="lusso-tap min-h-[40px] border border-ivory/30 px-4 py-2 text-[11px] font-light uppercase tracking-[0.14em] text-ivory transition-colors hover:border-gold hover:text-gold"
              >
                Manage Preferences
              </button>
              <button
                type="button"
                onClick={rejectOptional}
                className="lusso-tap min-h-[40px] border border-ivory/35 bg-ivory/10 px-4 py-2 text-[11px] font-light uppercase tracking-[0.14em] text-ivory transition-colors hover:bg-ivory/20"
              >
                Reject Optional
              </button>
              <button
                type="button"
                onClick={acceptAll}
                className="lusso-tap min-h-[40px] bg-gold px-5 py-2 text-[11px] font-normal uppercase tracking-[0.14em] text-espresso transition-colors hover:bg-ivory"
              >
                Accept All
              </button>
            </div>
          </div>
        </aside>
      )}

      {isPreferencesModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/60 p-4 backdrop-blur-[2px]"
          onClick={closePreferences}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cookie-preferences-title"
            className="lusso-modal-enter w-full max-w-lg border border-espresso/15 bg-ivory p-6 text-espresso shadow-2xl sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-espresso/12 pb-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-crimson" aria-hidden="true" />
                <h2
                  id="cookie-preferences-title"
                  className="font-display text-2xl font-normal uppercase tracking-[0.06em] text-espresso"
                >
                  Cookie Preferences
                </h2>
              </div>
              <button
                type="button"
                onClick={closePreferences}
                aria-label="Close cookie preferences"
                className="inline-flex h-10 w-10 items-center justify-center border border-espresso/15 text-espresso transition-colors hover:border-espresso"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-4 text-xs font-light leading-relaxed text-espresso-soft">
              Choose which browser storage and cookies Lusso Pastry may use during your visit. You
              can change these preferences at any time from the footer or Privacy Policy page.
            </p>

            <div className="mt-5 space-y-4">
              {/* Strictly Necessary */}
              <div className="border border-espresso/15 bg-white p-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="font-display text-sm uppercase tracking-[0.08em] text-espresso">
                      Strictly Necessary
                    </p>
                    <p className="mt-1 text-xs font-light leading-relaxed text-espresso-soft">
                      Required for Shopping Box persistence, checkout validation, secure
                      authentication cookies, and saving your cookie preference. Always active.
                    </p>
                  </div>
                  <span className="shrink-0 border border-espresso/20 bg-ivory px-2.5 py-1 text-[10px] font-normal uppercase tracking-[0.14em] text-espresso">
                    Always On
                  </span>
                </div>
              </div>

              {/* Optional Analytics */}
              <label className="flex cursor-pointer items-start justify-between gap-4 border border-espresso/15 bg-white p-4 transition-colors hover:border-espresso/30">
                <div>
                  <span className="font-display text-sm uppercase tracking-[0.08em] text-espresso">
                    Analytics (Optional)
                  </span>
                  <p className="mt-1 text-xs font-light leading-relaxed text-espresso-soft">
                    Helps us understand which pastry collections visitors view most so we can
                    improve the storefront. Disabled by default and never includes personal
                    contact details or admin dashboards.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draftAnalytics}
                  onChange={(e) => setDraftAnalytics(e.target.checked)}
                  className="mt-1 h-5 w-5 shrink-0 accent-crimson"
                />
              </label>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-espresso/12 pt-5">
              <button
                type="button"
                onClick={rejectOptional}
                className="lusso-tap min-h-[42px] border border-espresso/25 px-4 py-2 text-[11px] font-light uppercase tracking-[0.14em] text-espresso transition-colors hover:border-espresso"
              >
                Reject Optional
              </button>
              <button
                type="button"
                onClick={() => savePreferences(draftAnalytics)}
                className="lusso-tap min-h-[42px] bg-espresso px-5 py-2 text-[11px] font-light uppercase tracking-[0.14em] text-ivory transition-colors hover:bg-crimson"
              >
                Save Preferences
              </button>
              <button
                type="button"
                onClick={acceptAll}
                className="lusso-tap min-h-[42px] bg-crimson px-5 py-2 text-[11px] font-normal uppercase tracking-[0.14em] text-white transition-colors hover:bg-crimson-hover"
              >
                Accept All
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
