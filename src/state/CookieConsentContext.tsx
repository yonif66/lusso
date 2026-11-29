import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { setAnalyticsConsentEnabled } from '../lib/analytics';

export interface CookieConsentPreferences {
  version: number;
  strictlyNecessary: true;
  analytics: boolean;
  respondedAtIso: string;
}

const COOKIE_CONSENT_STORAGE_KEY = 'lusso_cookie_consent_v1';
const CURRENT_POLICY_VERSION = 1;

function readStoredConsent(): CookieConsentPreferences | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentPreferences>;
    if (
      parsed.version !== CURRENT_POLICY_VERSION ||
      typeof parsed.analytics !== 'boolean' ||
      typeof parsed.respondedAtIso !== 'string'
    ) {
      return null;
    }
    return {
      version: CURRENT_POLICY_VERSION,
      strictlyNecessary: true,
      analytics: parsed.analytics,
      respondedAtIso: parsed.respondedAtIso,
    };
  } catch {
    return null;
  }
}

function saveStoredConsent(pref: CookieConsentPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(pref));
  } catch {
    // Ignore storage restriction
  }
}

interface CookieConsentContextValue {
  preferences: CookieConsentPreferences | null;
  hasResponded: boolean;
  analyticsConsented: boolean;
  isPreferencesModalOpen: boolean;
  acceptAll: () => void;
  rejectOptional: () => void;
  savePreferences: (analytics: boolean) => void;
  openPreferences: () => void;
  closePreferences: () => void;
}

const CookieConsentContext = createContext<CookieConsentContextValue | undefined>(undefined);

export function CookieConsentProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState<CookieConsentPreferences | null>(() =>
    readStoredConsent()
  );
  const [isPreferencesModalOpen, setIsPreferencesModalOpen] = useState(false);

  const analyticsConsented = Boolean(preferences?.analytics);

  useEffect(() => {
    setAnalyticsConsentEnabled(analyticsConsented);
  }, [analyticsConsented]);

  const commitPreferences = useCallback((analytics: boolean) => {
    const next: CookieConsentPreferences = {
      version: CURRENT_POLICY_VERSION,
      strictlyNecessary: true,
      analytics,
      respondedAtIso: new Date().toISOString(),
    };
    saveStoredConsent(next);
    setPreferences(next);
    setIsPreferencesModalOpen(false);
  }, []);

  const acceptAll = useCallback(() => commitPreferences(true), [commitPreferences]);
  const rejectOptional = useCallback(() => commitPreferences(false), [commitPreferences]);
  const savePreferences = useCallback(
    (analytics: boolean) => commitPreferences(analytics),
    [commitPreferences]
  );

  const openPreferences = useCallback(() => setIsPreferencesModalOpen(true), []);
  const closePreferences = useCallback(() => setIsPreferencesModalOpen(false), []);

  const value = useMemo<CookieConsentContextValue>(
    () => ({
      preferences,
      hasResponded: Boolean(preferences),
      analyticsConsented,
      isPreferencesModalOpen,
      acceptAll,
      rejectOptional,
      savePreferences,
      openPreferences,
      closePreferences,
    }),
    [
      preferences,
      analyticsConsented,
      isPreferencesModalOpen,
      acceptAll,
      rejectOptional,
      savePreferences,
      openPreferences,
      closePreferences,
    ]
  );

  return (
    <CookieConsentContext.Provider value={value}>
      {children}
    </CookieConsentContext.Provider>
  );
}

export function useCookieConsent(): CookieConsentContextValue {
  const ctx = useContext(CookieConsentContext);
  if (!ctx) {
    throw new Error('useCookieConsent must be used within a CookieConsentProvider.');
  }
  return ctx;
}
