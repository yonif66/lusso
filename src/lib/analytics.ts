const env =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env
    : ({} as Record<string, string | undefined>);

const GA_MEASUREMENT_ID = (env.VITE_GA_MEASUREMENT_ID || '').trim();
const VALID_GA_ID_REGEX = /^G-[A-Z0-9]{4,20}$/i;

let analyticsConsentGranted = false;
let scriptInjected = false;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function isAnalyticsConfigured(): boolean {
  return VALID_GA_ID_REGEX.test(GA_MEASUREMENT_ID);
}

export function isAnalyticsActive(): boolean {
  if (!analyticsConsentGranted || !isAnalyticsConfigured()) return false;
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
    return false;
  }
  return true;
}

function ensureGtagLoaded(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!analyticsConsentGranted || !isAnalyticsConfigured() || scriptInjected) return;
  if (window.location.pathname.startsWith('/admin')) return;

  scriptInjected = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag('js', new Date());
  window.gtag('config', GA_MEASUREMENT_ID, {
    anonymize_ip: true,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    send_page_view: false,
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;
  document.head.appendChild(script);
}

export function setAnalyticsConsentEnabled(enabled: boolean): void {
  analyticsConsentGranted = Boolean(enabled);
  if (typeof window !== 'undefined' && GA_MEASUREMENT_ID) {
    (window as unknown as Record<string, unknown>)[`ga-disable-${GA_MEASUREMENT_ID}`] = !enabled;
  }
  if (enabled) {
    ensureGtagLoaded();
  }
}

export function trackPageView(pathname: string, title: string): void {
  if (pathname.startsWith('/admin')) return;
  if (!isAnalyticsActive() || !window.gtag) return;
  window.gtag('event', 'page_view', {
    page_path: pathname,
    page_title: title,
  });
}

export type LussoAnalyticsEvent =
  | 'view_item'
  | 'add_to_cart'
  | 'begin_checkout'
  | 'purchase'
  | 'newsletter_signup'
  | 'contact_inquiry';

export function trackAnalyticsEvent(
  eventName: LussoAnalyticsEvent,
  params?: Record<string, string | number | boolean>
): void {
  if (!isAnalyticsActive() || !window.gtag) return;
  // Never pass PII fields (email, phone, name, address)
  window.gtag('event', eventName, params || {});
}
