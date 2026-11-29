import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { API_CONFIG, API_ENDPOINTS } from '../config/api';
import { DEFAULT_OPENING_HOURS, LUSSO_BUSINESS_PROFILE } from '../config/business';
import type {
  BusinessProfile,
  CmsContentConfig,
  LegalSettingsConfig,
  OpeningHoursConfig,
  OpeningHoursDayEntry,
} from '../types/patisserie';

const DEFAULT_CMS_CONTENT: CmsContentConfig = {
  announcementEnabled: false,
  announcementText: '',
  aboutHeadline: 'Crafted With Italian Inspiration & Addis Ababa Warmth',
  aboutIntro:
    'Lusso Pastry was envisioned as an unhurried Italian-inspired pastry sanctuary in Addis Ababa—where layered tiramisu, handcrafted desserts, and specialty Ethiopian coffee share the same table.',
  aboutStoryParagraph1:
    'Our kitchen approaches dessert-making with Italian-inspired pasticceria discipline: balanced sweetness, crisp pastry lamination, silky mascarpone creams, and clean natural finishes without artificial excess.',
  aboutStoryParagraph2:
    'Around Summit Fiyel Bet, Lusso Pastry brings together morning pastries, signature tiramisu variations, bespoke celebration cakes, and small-batch gelato alongside carefully dialed Ethiopian single-origin espresso.',
};

export const DEFAULT_LEGAL_SETTINGS: LegalSettingsConfig = {
  legalEntityName: 'Lusso Pastry [Requires Business Confirmation & Legal Review]',
  registeredAddress:
    'Summit Fiyel Bet, Addis Ababa, Ethiopia [Street/Building Details Require Confirmation]',
  privacyContactEmail:
    'Pending confirmation via 0911153845 / 0920654828 [Requires Legal Review]',
  privacyReviewStatus: 'requires_legal_review',
  orderDataRetentionNote:
    'Retained for order fulfillment, financial reconciliation, and accounting audit integrity unless deletion is requested and permitted by law [Requires Legal Review].',
  inquiryRetentionNote:
    'Contact inquiries are retained only as long as needed to respond and coordinate customer requests [Requires Legal Review].',
  cancellationAndRefundNotice:
    'Order modifications, cancellations, or refund requests must be coordinated directly with Lusso Pastry staff via 0911153845 or 0920654828 prior to preparation [Requires Business/Legal Review].',
  deliveryCoordinationNotice:
    'Addis Ababa delivery availability, dispatch timing, and applicable delivery fees are confirmed directly by our team upon order review [Requires Business Confirmation].',
};

function normalizeOpeningHours(raw: unknown): OpeningHoursConfig {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_OPENING_HOURS;
  }
  const obj = raw as Partial<OpeningHoursConfig>;
  const rawDays = Array.isArray(obj.days) ? obj.days : [];
  const byDay = new Map<string, Partial<OpeningHoursDayEntry>>();
  for (const item of rawDays) {
    if (item && typeof item === 'object' && typeof (item as { day?: string }).day === 'string') {
      byDay.set((item as { day: string }).day.toLowerCase(), item as Partial<OpeningHoursDayEntry>);
    }
  }

  const days: OpeningHoursDayEntry[] = DEFAULT_OPENING_HOURS.days.map((fallback) => {
    const match = byDay.get(fallback.day);
    if (!match) return fallback;
    return {
      day: fallback.day,
      label: typeof match.label === 'string' && match.label.trim() ? match.label.trim() : fallback.label,
      isClosed: Boolean(match.isClosed),
      openTime:
        typeof match.openTime === 'string' && match.openTime.trim() ? match.openTime.trim() : null,
      closeTime:
        typeof match.closeTime === 'string' && match.closeTime.trim() ? match.closeTime.trim() : null,
    };
  });

  const hasValidConfirmedDays =
    Boolean(obj.isConfirmed) &&
    days.every((entry) => entry.isClosed || (Boolean(entry.openTime) && Boolean(entry.closeTime)));

  return {
    isConfirmed: hasValidConfirmedDays,
    timezone: 'Africa/Addis_Ababa',
    note:
      typeof obj.note === 'string' && obj.note.trim()
        ? obj.note.trim()
        : DEFAULT_OPENING_HOURS.note,
    days,
  };
}

function normalizeLegalSettings(raw: unknown): LegalSettingsConfig {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_LEGAL_SETTINGS;
  }
  const obj = raw as Partial<LegalSettingsConfig>;
  return {
    legalEntityName: obj.legalEntityName?.trim() || DEFAULT_LEGAL_SETTINGS.legalEntityName,
    registeredAddress: obj.registeredAddress?.trim() || DEFAULT_LEGAL_SETTINGS.registeredAddress,
    privacyContactEmail:
      obj.privacyContactEmail?.trim() || DEFAULT_LEGAL_SETTINGS.privacyContactEmail,
    privacyReviewStatus:
      obj.privacyReviewStatus === 'confirmed' ? 'confirmed' : 'requires_legal_review',
    orderDataRetentionNote:
      obj.orderDataRetentionNote?.trim() || DEFAULT_LEGAL_SETTINGS.orderDataRetentionNote,
    inquiryRetentionNote:
      obj.inquiryRetentionNote?.trim() || DEFAULT_LEGAL_SETTINGS.inquiryRetentionNote,
    cancellationAndRefundNotice:
      obj.cancellationAndRefundNotice?.trim() || DEFAULT_LEGAL_SETTINGS.cancellationAndRefundNotice,
    deliveryCoordinationNotice:
      obj.deliveryCoordinationNotice?.trim() || DEFAULT_LEGAL_SETTINGS.deliveryCoordinationNotice,
  };
}

export interface PublicBusinessSettings extends BusinessProfile {
  cmsContent: CmsContentConfig;
  legalSettings: LegalSettingsConfig;
}

const INITIAL_SETTINGS: PublicBusinessSettings = {
  ...LUSSO_BUSINESS_PROFILE,
  cmsContent: DEFAULT_CMS_CONTENT,
  legalSettings: DEFAULT_LEGAL_SETTINGS,
};

interface BusinessSettingsContextValue {
  settings: PublicBusinessSettings;
  isLoaded: boolean;
  refreshSettings: () => Promise<void>;
}

const BusinessSettingsContext = createContext<BusinessSettingsContextValue>({
  settings: INITIAL_SETTINGS,
  isLoaded: false,
  refreshSettings: async () => undefined,
});

export function BusinessSettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<PublicBusinessSettings>(INITIAL_SETTINGS);
  const [isLoaded, setIsLoaded] = useState(false);

  const refreshSettings = useCallback(async () => {
    try {
      const response = await fetch(
        `${API_CONFIG.restApiBaseUrl}${API_ENDPOINTS.businessProfile}`
      );
      if (!response.ok) return;
      const payload = (await response.json()) as {
        success?: boolean;
        data?: Record<string, unknown>;
      };
      if (!payload.success || !payload.data) return;

      const bp = (payload.data.business_profile || {}) as Partial<BusinessProfile>;
      const contact = (payload.data.contact_info || {}) as Partial<
        BusinessProfile['contactPlaceholders']
      >;
      const cms = (payload.data.cms_content || {}) as Partial<CmsContentConfig>;
      const openingHours = normalizeOpeningHours(payload.data.opening_hours);
      const legalSettings = normalizeLegalSettings(payload.data.legal_settings);

      setSettings({
        ...LUSSO_BUSINESS_PROFILE,
        brandName: bp.brandName || LUSSO_BUSINESS_PROFILE.brandName,
        tagline: bp.tagline || LUSSO_BUSINESS_PROFILE.tagline,
        branchName: bp.branchName || LUSSO_BUSINESS_PROFILE.branchName,
        addressLine: bp.addressLine || LUSSO_BUSINESS_PROFILE.addressLine,
        cityCountry: bp.cityCountry || LUSSO_BUSINESS_PROFILE.cityCountry,
        timezone: bp.timezone || LUSSO_BUSINESS_PROFILE.timezone,
        contactPlaceholders: {
          phoneLabel:
            contact.phoneLabel || LUSSO_BUSINESS_PROFILE.contactPlaceholders.phoneLabel,
          emailLabel:
            contact.emailLabel || LUSSO_BUSINESS_PROFILE.contactPlaceholders.emailLabel,
          hoursSummary:
            contact.hoursSummary || LUSSO_BUSINESS_PROFILE.contactPlaceholders.hoursSummary,
          hoursWeekend:
            contact.hoursWeekend || LUSSO_BUSINESS_PROFILE.contactPlaceholders.hoursWeekend,
          instagramHandle:
            contact.instagramHandle ||
            LUSSO_BUSINESS_PROFILE.contactPlaceholders.instagramHandle,
          tiktokHandle:
            contact.tiktokHandle || LUSSO_BUSINESS_PROFILE.contactPlaceholders.tiktokHandle,
        },
        openingHours,
        legalSettings,
        cmsContent: {
          announcementEnabled: Boolean(cms.announcementEnabled),
          announcementText: String(cms.announcementText || ''),
          aboutHeadline: cms.aboutHeadline || DEFAULT_CMS_CONTENT.aboutHeadline,
          aboutIntro: cms.aboutIntro || DEFAULT_CMS_CONTENT.aboutIntro,
          aboutStoryParagraph1:
            cms.aboutStoryParagraph1 || DEFAULT_CMS_CONTENT.aboutStoryParagraph1,
          aboutStoryParagraph2:
            cms.aboutStoryParagraph2 || DEFAULT_CMS_CONTENT.aboutStoryParagraph2,
        },
      });
    } catch {
      // Keep fallback settings if offline
    } finally {
      setIsLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshSettings();
  }, [refreshSettings]);

  return (
    <BusinessSettingsContext.Provider value={{ settings, isLoaded, refreshSettings }}>
      {children}
    </BusinessSettingsContext.Provider>
  );
}

export function useBusinessSettings() {
  return useContext(BusinessSettingsContext);
}
