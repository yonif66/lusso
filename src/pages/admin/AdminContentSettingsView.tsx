import React, { useCallback, useEffect, useState } from 'react';
import { ErrorBanner, LoadingTableSkeleton } from '../../components/admin/AdminShared';
import { DEFAULT_OPENING_HOURS } from '../../config/business';
import { adminRepository } from '../../services/adminRepository';
import {
  DEFAULT_LEGAL_SETTINGS,
  useBusinessSettings,
} from '../../state/BusinessSettingsContext';
import type { OpeningHoursDayEntry, Product, SystemSettingRecord } from '../../types/patisserie';

export function AdminContentSettingsView({
  mode,
  onToast,
}: {
  mode: 'content' | 'settings';
  onToast: (type: 'success' | 'error', message: string) => void;
}) {
  const { settings, refreshSettings } = useBusinessSettings();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // CMS fields
  const [announcementEnabled, setAnnouncementEnabled] = useState(false);
  const [announcementText, setAnnouncementText] = useState('');
  const [aboutHeadline, setAboutHeadline] = useState('');
  const [aboutIntro, setAboutIntro] = useState('');
  const [aboutStoryParagraph1, setAboutStoryParagraph1] = useState('');
  const [aboutStoryParagraph2, setAboutStoryParagraph2] = useState('');
  const [phoneLabel, setPhoneLabel] = useState('');
  const [emailLabel, setEmailLabel] = useState('');
  const [hoursSummary, setHoursSummary] = useState('');
  const [hoursWeekend, setHoursWeekend] = useState('');
  const [instagramHandle, setInstagramHandle] = useState('');
  const [tiktokHandle, setTiktokHandle] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [featuredIds, setFeaturedIds] = useState<string[]>([]);

  // System settings fields
  const [allSettings, setAllSettings] = useState<SystemSettingRecord[]>([]);
  const [brandName, setBrandName] = useState('');
  const [tagline, setTagline] = useState('');
  const [branchName, setBranchName] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [cityCountry, setCityCountry] = useState('');
  const [dateFormat, setDateFormat] = useState('DD MMM YYYY, HH:mm');
  const [allowGuestCheckout, setAllowGuestCheckout] = useState(true);
  const [deliveryFeeEtb, setDeliveryFeeEtb] = useState('0');
  const [taxRatePercent, setTaxRatePercent] = useState('0');
  const [stockDeductionTrigger, setStockDeductionTrigger] = useState<
    'disabled' | 'order_confirmed' | 'order_preparing' | 'order_completed'
  >('disabled');
  const [reverseStockOnOrderCancel, setReverseStockOnOrderCancel] = useState(true);
  const [allowNegativeStockOnManualAdjustment, setAllowNegativeStockOnManualAdjustment] =
    useState(false);
  const [allowPromoCodes, setAllowPromoCodes] = useState(true);
  const [allowDiscountStacking, setAllowDiscountStacking] = useState(false);
  const [maxSingleDiscountPct, setMaxSingleDiscountPct] = useState('100');
  const [inAppNotificationsEnabled, setInAppNotificationsEnabled] = useState(true);
  const [smsNotificationsEnabled, setSmsNotificationsEnabled] = useState(false);
  const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState(false);
  const [openingHoursConfirmed, setOpeningHoursConfirmed] = useState(false);
  const [openingHoursDays, setOpeningHoursDays] = useState<OpeningHoursDayEntry[]>(
    DEFAULT_OPENING_HOURS.days
  );
  const [legalEntityName, setLegalEntityName] = useState(DEFAULT_LEGAL_SETTINGS.legalEntityName);
  const [registeredAddress, setRegisteredAddress] = useState(
    DEFAULT_LEGAL_SETTINGS.registeredAddress
  );
  const [privacyContactEmail, setPrivacyContactEmail] = useState(
    DEFAULT_LEGAL_SETTINGS.privacyContactEmail
  );
  const [privacyReviewStatus, setPrivacyReviewStatus] = useState<
    'requires_legal_review' | 'confirmed'
  >(DEFAULT_LEGAL_SETTINGS.privacyReviewStatus);
  const [orderDataRetentionNote, setOrderDataRetentionNote] = useState(
    DEFAULT_LEGAL_SETTINGS.orderDataRetentionNote
  );
  const [inquiryRetentionNote, setInquiryRetentionNote] = useState(
    DEFAULT_LEGAL_SETTINGS.inquiryRetentionNote
  );
  const [cancellationAndRefundNotice, setCancellationAndRefundNotice] = useState(
    DEFAULT_LEGAL_SETTINGS.cancellationAndRefundNotice
  );
  const [deliveryCoordinationNotice, setDeliveryCoordinationNotice] = useState(
    DEFAULT_LEGAL_SETTINGS.deliveryCoordinationNotice
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'content') {
        const cms = await adminRepository.getCms();
        const ps = cms.publicSettings;
        const copy = (ps.cms_content || {}) as Record<string, unknown>;
        const contact = (ps.contact_info || {}) as Record<string, unknown>;

        setAnnouncementEnabled(Boolean(copy.announcementEnabled));
        setAnnouncementText(String(copy.announcementText || ''));
        setAboutHeadline(
          String(copy.aboutHeadline || settings.cmsContent.aboutHeadline)
        );
        setAboutIntro(String(copy.aboutIntro || settings.cmsContent.aboutIntro));
        setAboutStoryParagraph1(
          String(copy.aboutStoryParagraph1 || settings.cmsContent.aboutStoryParagraph1)
        );
        setAboutStoryParagraph2(
          String(copy.aboutStoryParagraph2 || settings.cmsContent.aboutStoryParagraph2)
        );

        setPhoneLabel(
          String(contact.phoneLabel || settings.contactPlaceholders.phoneLabel)
        );
        setEmailLabel(
          String(contact.emailLabel || settings.contactPlaceholders.emailLabel)
        );
        setHoursSummary(
          String(contact.hoursSummary || settings.contactPlaceholders.hoursSummary)
        );
        setHoursWeekend(
          String(contact.hoursWeekend || settings.contactPlaceholders.hoursWeekend)
        );
        setInstagramHandle(
          String(contact.instagramHandle || settings.contactPlaceholders.instagramHandle)
        );
        setTiktokHandle(
          String(contact.tiktokHandle || settings.contactPlaceholders.tiktokHandle)
        );

        setProducts(cms.products);
        setFeaturedIds(cms.products.filter((p) => p.isFeatured).map((p) => p.id));
      } else {
        const list = await adminRepository.listSettings();
        setAllSettings(list);
        const byKey = new Map(list.map((s) => [s.settingKey, s.settingValue]));
        const bp = byKey.get('business_profile') || {};
        const reg = byKey.get('regional_settings') || {};
        const ord = byKey.get('order_settings') || {};
        const inv = byKey.get('inventory_settings') || {};
        const promo = byKey.get('promotion_settings') || {};
        const notif = byKey.get('notification_settings') || {};

        setBrandName(String(bp.brandName || settings.brandName));
        setTagline(String(bp.tagline || settings.tagline));
        setBranchName(String(bp.branchName || settings.branchName));
        setAddressLine(String(bp.addressLine || settings.addressLine));
        setCityCountry(String(bp.cityCountry || settings.cityCountry));
        setDateFormat(String(reg.dateFormat || 'DD MMM YYYY, HH:mm'));

        setAllowGuestCheckout(ord.allowGuestCheckout !== false);
        setDeliveryFeeEtb(String(ord.defaultDeliveryFeeEtb ?? ord.deliveryFeeEtb ?? 0));
        setTaxRatePercent(String(ord.taxRatePercent ?? 0));

        const triggerVal = String(inv.stockDeductionTrigger || 'disabled');
        setStockDeductionTrigger(
          triggerVal === 'order_confirmed' ||
            triggerVal === 'order_preparing' ||
            triggerVal === 'order_completed'
            ? triggerVal
            : 'disabled'
        );
        setReverseStockOnOrderCancel(inv.reverseStockOnOrderCancel !== false);
        setAllowNegativeStockOnManualAdjustment(
          Boolean(inv.allowNegativeStockOnManualAdjustment)
        );

        setAllowPromoCodes(promo.allowPromoCodes !== false);
        setAllowDiscountStacking(Boolean(promo.allowDiscountStacking));
        setMaxSingleDiscountPct(String(promo.maxSingleDiscountPct ?? 100));

        setInAppNotificationsEnabled(notif.inAppNotificationsEnabled !== false);
        setSmsNotificationsEnabled(Boolean(notif.smsNotificationsEnabled));
        setEmailNotificationsEnabled(Boolean(notif.emailNotificationsEnabled));

        const oh = byKey.get('opening_hours') || {};
        const rawDays = Array.isArray(oh.days) ? (oh.days as Partial<OpeningHoursDayEntry>[]) : [];
        const dayMap = new Map(
          rawDays
            .filter((d): d is Partial<OpeningHoursDayEntry> & { day: OpeningHoursDayEntry['day'] } =>
              Boolean(d && typeof d.day === 'string')
            )
            .map((d) => [d.day, d])
        );
        setOpeningHoursConfirmed(Boolean(oh.isConfirmed));
        setOpeningHoursDays(
          DEFAULT_OPENING_HOURS.days.map((fallback) => {
            const match = dayMap.get(fallback.day);
            if (!match) return fallback;
            return {
              day: fallback.day,
              label: typeof match.label === 'string' && match.label ? match.label : fallback.label,
              isClosed: Boolean(match.isClosed),
              openTime: typeof match.openTime === 'string' ? match.openTime : null,
              closeTime: typeof match.closeTime === 'string' ? match.closeTime : null,
            };
          })
        );

        const leg = byKey.get('legal_settings') || {};
        setLegalEntityName(
          String(leg.legalEntityName || DEFAULT_LEGAL_SETTINGS.legalEntityName)
        );
        setRegisteredAddress(
          String(leg.registeredAddress || DEFAULT_LEGAL_SETTINGS.registeredAddress)
        );
        setPrivacyContactEmail(
          String(leg.privacyContactEmail || DEFAULT_LEGAL_SETTINGS.privacyContactEmail)
        );
        setPrivacyReviewStatus(
          leg.privacyReviewStatus === 'confirmed' ? 'confirmed' : 'requires_legal_review'
        );
        setOrderDataRetentionNote(
          String(leg.orderDataRetentionNote || DEFAULT_LEGAL_SETTINGS.orderDataRetentionNote)
        );
        setInquiryRetentionNote(
          String(leg.inquiryRetentionNote || DEFAULT_LEGAL_SETTINGS.inquiryRetentionNote)
        );
        setCancellationAndRefundNotice(
          String(
            leg.cancellationAndRefundNotice || DEFAULT_LEGAL_SETTINGS.cancellationAndRefundNotice
          )
        );
        setDeliveryCoordinationNotice(
          String(
            leg.deliveryCoordinationNotice || DEFAULT_LEGAL_SETTINGS.deliveryCoordinationNotice
          )
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load settings.');
    } finally {
      setLoading(false);
    }
  }, [mode, settings]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveCms = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminRepository.updateCms({
        cmsContent: {
          announcementEnabled,
          announcementText: announcementText.trim(),
          aboutHeadline: aboutHeadline.trim(),
          aboutIntro: aboutIntro.trim(),
          aboutStoryParagraph1: aboutStoryParagraph1.trim(),
          aboutStoryParagraph2: aboutStoryParagraph2.trim(),
        },
        contactInfo: {
          phoneLabel: phoneLabel.trim(),
          emailLabel: emailLabel.trim(),
          hoursSummary: hoursSummary.trim(),
          hoursWeekend: hoursWeekend.trim(),
          instagramHandle: instagramHandle.trim(),
          tiktokHandle: tiktokHandle.trim(),
        },
        featuredProductIds: featuredIds,
      });
      await refreshSettings();
      onToast(
        'success',
        'Storefront CMS content updated and published to customer pages.'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save CMS updates.');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyMondayToSaturday = () => {
    const monday = openingHoursDays.find((d) => d.day === 'monday');
    if (!monday) return;
    setOpeningHoursDays((prev) =>
      prev.map((entry) =>
        entry.day === 'sunday'
          ? entry
          : {
              ...entry,
              isClosed: monday.isClosed,
              openTime: monday.openTime,
              closeTime: monday.closeTime,
            }
      )
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (openingHoursConfirmed) {
      const invalidDay = openingHoursDays.find(
        (entry) => !entry.isClosed && (!entry.openTime || !entry.closeTime)
      );
      if (invalidDay) {
        onToast(
          'error',
          `Enter both open and close times for ${invalidDay.label} (or mark it Closed) before publishing opening hours.`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const feeNum = Math.max(0, Number(deliveryFeeEtb) || 0);
      await Promise.all([
        adminRepository.upsertSetting({
          settingKey: 'business_profile',
          isPublic: true,
          settingValue: {
            brandName: brandName.trim(),
            tagline: tagline.trim(),
            branchName: branchName.trim(),
            addressLine: addressLine.trim(),
            cityCountry: cityCountry.trim(),
            timezone: 'Africa/Addis_Ababa',
            currency: 'ETB',
          },
          description: 'Store brand identity, address, currency, and timezone',
        }),
        adminRepository.upsertSetting({
          settingKey: 'opening_hours',
          isPublic: true,
          settingValue: {
            isConfirmed: openingHoursConfirmed,
            timezone: 'Africa/Addis_Ababa',
            note: 'Opening hours coming soon',
            days: openingHoursDays.map((entry) => ({
              day: entry.day,
              label: entry.label,
              isClosed: entry.isClosed,
              openTime: entry.isClosed ? null : entry.openTime || null,
              closeTime: entry.isClosed ? null : entry.closeTime || null,
            })),
          },
          description:
            'Structured weekly opening hours for Summit Fiyel Bet storefront and footer.',
        }),
        adminRepository.upsertSetting({
          settingKey: 'regional_settings',
          isPublic: true,
          settingValue: {
            currency: 'ETB',
            currencySymbol: 'ETB',
            timezone: 'Africa/Addis_Ababa',
            dateFormat: dateFormat.trim() || 'DD MMM YYYY, HH:mm',
          },
          description: 'Regional currency and Addis Ababa timezone formatting defaults.',
        }),
        adminRepository.upsertSetting({
          settingKey: 'order_settings',
          isPublic: false,
          settingValue: {
            allowGuestCheckout,
            deliveryFeeEtb: feeNum,
            defaultDeliveryFeeEtb: feeNum,
            taxRatePercent: Number(taxRatePercent) || 0,
            autoDeductInventory: stockDeductionTrigger !== 'disabled',
          },
          description: 'Operational checkout & delivery fee configuration',
        }),
        adminRepository.upsertSetting({
          settingKey: 'inventory_settings',
          isPublic: false,
          settingValue: {
            lowStockAlertThresholdMode: 'per_ingredient_reorder_level',
            stockDeductionTrigger,
            allowNegativeStockOnManualAdjustment,
            reverseStockOnOrderCancel,
          },
          description:
            'Inventory consumption trigger and stock reversal/safety rules.',
        }),
        adminRepository.upsertSetting({
          settingKey: 'promotion_settings',
          isPublic: true,
          settingValue: {
            allowPromoCodes,
            allowDiscountStacking,
            maxSingleDiscountPct: Math.min(100, Math.max(0, Number(maxSingleDiscountPct) || 100)),
          },
          description: 'Promotional code acceptance and stacking policy.',
        }),
        adminRepository.upsertSetting({
          settingKey: 'notification_settings',
          isPublic: false,
          settingValue: {
            inAppNotificationsEnabled,
            smsNotificationsEnabled,
            emailNotificationsEnabled,
            smsIntegrationStatus: 'inactive_credentials_required',
            emailIntegrationStatus: 'inactive_credentials_required',
          },
          description:
            'Notification channel status. External SMS/email remain inactive until provider credentials are configured.',
        }),
        adminRepository.upsertSetting({
          settingKey: 'legal_settings',
          isPublic: true,
          settingValue: {
            legalEntityName:
              legalEntityName.trim() || DEFAULT_LEGAL_SETTINGS.legalEntityName,
            registeredAddress:
              registeredAddress.trim() || DEFAULT_LEGAL_SETTINGS.registeredAddress,
            privacyContactEmail:
              privacyContactEmail.trim() || DEFAULT_LEGAL_SETTINGS.privacyContactEmail,
            privacyReviewStatus,
            orderDataRetentionNote:
              orderDataRetentionNote.trim() || DEFAULT_LEGAL_SETTINGS.orderDataRetentionNote,
            inquiryRetentionNote:
              inquiryRetentionNote.trim() || DEFAULT_LEGAL_SETTINGS.inquiryRetentionNote,
            cancellationAndRefundNotice:
              cancellationAndRefundNotice.trim() ||
              DEFAULT_LEGAL_SETTINGS.cancellationAndRefundNotice,
            deliveryCoordinationNotice:
              deliveryCoordinationNotice.trim() ||
              DEFAULT_LEGAL_SETTINGS.deliveryCoordinationNotice,
          },
          description:
            'Legal entity, privacy contact, retention schedules, and storefront terms notices.',
        }),
      ]);
      await refreshSettings();
      await load();
      onToast('success', 'System operational settings saved and audited.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingTableSkeleton rows={6} columns={3} />;
  }

  if (error) {
    return <ErrorBanner message={error} onRetry={() => void load()} />;
  }

  if (mode === 'content') {
    return (
      <form onSubmit={handleSaveCms} className="space-y-6 text-xs">
        {/* Announcement Banner */}
        <section className="border border-espresso/12 bg-white p-6">
          <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Storefront Announcement Banner
          </h2>
          <p className="mt-1 text-espresso-soft">
            Displays a subtle top announcement banner on the customer-facing homepage when enabled.
          </p>

          <div className="mt-4 space-y-4">
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-espresso">
              <input
                type="checkbox"
                checked={announcementEnabled}
                onChange={(e) => setAnnouncementEnabled(e.target.checked)}
                className="h-4 w-4 accent-espresso"
              />
              <span>Display Banner on Storefront Homepage</span>
            </label>
            <input
              type="text"
              value={announcementText}
              onChange={(e) => setAnnouncementText(e.target.value)}
              placeholder="e.g., Complimentary gift box wrapping on whole celebration cakes this week."
              className="min-h-[42px] w-full border border-espresso/20 px-3.5 text-sm text-espresso"
            />
          </div>
        </section>

        {/* Our Story & Editorial Copy */}
        <section className="border border-espresso/12 bg-white p-6">
          <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Editorial &amp; Our Story Copy
          </h2>
          <div className="mt-4 space-y-4">
            <div>
              <label className="block uppercase tracking-[0.14em] text-espresso">
                Headline
              </label>
              <input
                type="text"
                value={aboutHeadline}
                onChange={(e) => setAboutHeadline(e.target.value)}
                className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block uppercase tracking-[0.14em] text-espresso">
                Homepage &amp; Story Intro
              </label>
              <textarea
                rows={2}
                value={aboutIntro}
                onChange={(e) => setAboutIntro(e.target.value)}
                className="mt-1.5 w-full border border-espresso/20 p-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Story Paragraph 1
                </label>
                <textarea
                  rows={3}
                  value={aboutStoryParagraph1}
                  onChange={(e) => setAboutStoryParagraph1(e.target.value)}
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-xs"
                />
              </div>
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Story Paragraph 2
                </label>
                <textarea
                  rows={3}
                  value={aboutStoryParagraph2}
                  onChange={(e) => setAboutStoryParagraph2(e.target.value)}
                  className="mt-1.5 w-full border border-espresso/20 p-3 text-xs"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Boutique Contact Details */}
        <section className="border border-espresso/12 bg-white p-6">
          <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Boutique Contact &amp; Hours (Footer &amp; Contact Page)
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block uppercase tracking-[0.14em] text-espresso">Telephone</label>
              <input
                type="text"
                value={phoneLabel}
                onChange={(e) => setPhoneLabel(e.target.value)}
                className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block uppercase tracking-[0.14em] text-espresso">Email</label>
              <input
                type="text"
                value={emailLabel}
                onChange={(e) => setEmailLabel(e.target.value)}
                className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block uppercase tracking-[0.14em] text-espresso">
                Weekday Hours
              </label>
              <input
                type="text"
                value={hoursSummary}
                onChange={(e) => setHoursSummary(e.target.value)}
                className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block uppercase tracking-[0.14em] text-espresso">
                Weekend Hours
              </label>
              <input
                type="text"
                value={hoursWeekend}
                onChange={(e) => setHoursWeekend(e.target.value)}
                className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block uppercase tracking-[0.14em] text-espresso">Instagram</label>
              <input
                type="text"
                value={instagramHandle}
                onChange={(e) => setInstagramHandle(e.target.value)}
                className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block uppercase tracking-[0.14em] text-espresso">TikTok</label>
              <input
                type="text"
                value={tiktokHandle}
                onChange={(e) => setTiktokHandle(e.target.value)}
                className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
              />
            </div>
          </div>
        </section>

        {/* Featured Products Selection */}
        <section className="border border-espresso/12 bg-white p-6">
          <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
            Featured Menu Creations ({featuredIds.length} selected)
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((p) => {
              const checked = featuredIds.includes(p.id);
              return (
                <label
                  key={p.id}
                  className="flex cursor-pointer items-center gap-2.5 border border-espresso/10 px-3 py-2 hover:bg-ivory/40"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setFeaturedIds((prev) =>
                        e.target.checked
                          ? [...prev, p.id]
                          : prev.filter((id) => id !== p.id)
                      )
                    }
                    className="h-4 w-4 accent-espresso"
                  />
                  <span className="truncate text-espresso">{p.name}</span>
                </label>
              );
            })}
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="lusso-tap min-h-[44px] bg-crimson px-8 py-2.5 text-xs uppercase tracking-[0.18em] text-white hover:bg-crimson-hover disabled:opacity-50"
          >
            {saving ? 'Publishing...' : 'Publish Content Changes'}
          </button>
        </div>
      </form>
    );
  }

  // Settings mode (Categorized Operational Settings)
  return (
    <form onSubmit={handleSaveSettings} className="space-y-6 text-xs">
      {/* 1. Business Info */}
      <section className="border border-espresso/12 bg-white p-6">
        <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
          1. Business Information
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">Brand Name</label>
            <input
              type="text"
              required
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">Tagline</label>
            <input
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">Branch Name</label>
            <input
              type="text"
              required
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">Address Line</label>
            <input
              type="text"
              required
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">
              City &amp; Country
            </label>
            <input
              type="text"
              required
              value={cityCountry}
              onChange={(e) => setCityCountry(e.target.value)}
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
            />
          </div>
        </div>
      </section>

      {/* 2. Regional */}
      <section className="border border-espresso/12 bg-white p-6">
        <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
          2. Regional &amp; Formatting
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">Currency</label>
            <input
              type="text"
              disabled
              value="ETB (Ethiopian Birr)"
              className="mt-1.5 min-h-[40px] w-full border border-espresso/15 bg-ivory/60 px-3 text-sm text-espresso-soft"
            />
          </div>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">Timezone</label>
            <input
              type="text"
              disabled
              value="Africa/Addis_Ababa (EAT)"
              className="mt-1.5 min-h-[40px] w-full border border-espresso/15 bg-ivory/60 px-3 text-sm text-espresso-soft"
            />
          </div>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">Date Format</label>
            <input
              type="text"
              value={dateFormat}
              onChange={(e) => setDateFormat(e.target.value)}
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
            />
          </div>
        </div>
      </section>

      {/* 3. Order Settings */}
      <section className="border border-espresso/12 bg-white p-6">
        <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
          3. Order &amp; Checkout Settings
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">
              Default Delivery Fee (ETB)
            </label>
            <input
              type="number"
              min={0}
              value={deliveryFeeEtb}
              onChange={(e) => setDeliveryFeeEtb(e.target.value)}
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">
              Configured Tax Rate (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={taxRatePercent}
              onChange={(e) => setTaxRatePercent(e.target.value)}
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 pt-6 text-sm text-espresso">
            <input
              type="checkbox"
              checked={allowGuestCheckout}
              onChange={(e) => setAllowGuestCheckout(e.target.checked)}
              className="h-4 w-4 accent-espresso"
            />
            <span>Allow Guest Checkout</span>
          </label>
        </div>
      </section>

      {/* 4. Inventory Settings */}
      <section className="border border-espresso/12 bg-white p-6">
        <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
          4. Inventory &amp; Recipe Consumption Settings
        </h2>
        <p className="mt-1 text-espresso-soft">
          Configure whether approved/linked product recipes automatically deduct pantry ingredients
          when an order reaches a specific fulfillment stage. Defaults to Disabled.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">
              Order Stock Deduction Trigger
            </label>
            <select
              value={stockDeductionTrigger}
              onChange={(e) =>
                setStockDeductionTrigger(
                  e.target.value as
                    | 'disabled'
                    | 'order_confirmed'
                    | 'order_preparing'
                    | 'order_completed'
                )
              }
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
            >
              <option value="disabled">Disabled (Manual Stock Movements Only)</option>
              <option value="order_confirmed">On Order Confirmed</option>
              <option value="order_preparing">On Order Preparing</option>
              <option value="order_completed">On Order Completed</option>
            </select>
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 pt-6 text-sm text-espresso">
            <input
              type="checkbox"
              checked={reverseStockOnOrderCancel}
              onChange={(e) => setReverseStockOnOrderCancel(e.target.checked)}
              className="h-4 w-4 accent-espresso"
            />
            <span>Reverse Deducted Stock on Order Cancel</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 pt-6 text-sm text-espresso">
            <input
              type="checkbox"
              checked={allowNegativeStockOnManualAdjustment}
              onChange={(e) => setAllowNegativeStockOnManualAdjustment(e.target.checked)}
              className="h-4 w-4 accent-espresso"
            />
            <span>Allow Negative Stock on Manual Adjustment</span>
          </label>
        </div>
      </section>

      {/* 5. Promotion Settings */}
      <section className="border border-espresso/12 bg-white p-6">
        <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
          5. Promotion Settings
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="flex cursor-pointer items-center gap-2.5 pt-2 text-sm text-espresso">
            <input
              type="checkbox"
              checked={allowPromoCodes}
              onChange={(e) => setAllowPromoCodes(e.target.checked)}
              className="h-4 w-4 accent-espresso"
            />
            <span>Accept Promo Codes at Checkout</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 pt-2 text-sm text-espresso">
            <input
              type="checkbox"
              checked={allowDiscountStacking}
              onChange={(e) => setAllowDiscountStacking(e.target.checked)}
              className="h-4 w-4 accent-espresso"
            />
            <span>Allow Discount Stacking</span>
          </label>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">
              Max Single Discount (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              value={maxSingleDiscountPct}
              onChange={(e) => setMaxSingleDiscountPct(e.target.value)}
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* 6. Notification Settings */}
      <section className="border border-espresso/12 bg-white p-6">
        <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
          6. Notification Channel Settings
        </h2>
        <div className="mt-2 border border-gold/40 bg-ivory/60 px-3.5 py-2.5 text-xs text-espresso-soft">
          <strong className="font-medium text-espresso">External Provider Notice:</strong> External
          SMS and Email gateways remain <strong>inactive until provider credentials are configured</strong>{' '}
          on the server. In-app staff alerts operate natively without external gateways.
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-espresso">
            <input
              type="checkbox"
              checked={inAppNotificationsEnabled}
              onChange={(e) => setInAppNotificationsEnabled(e.target.checked)}
              className="h-4 w-4 accent-espresso"
            />
            <span>In-App Admin Notifications</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-espresso-soft">
            <input
              type="checkbox"
              checked={smsNotificationsEnabled}
              onChange={(e) => setSmsNotificationsEnabled(e.target.checked)}
              className="h-4 w-4 accent-espresso"
            />
            <span>SMS Alerts (Inactive — Credentials Required)</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-espresso-soft">
            <input
              type="checkbox"
              checked={emailNotificationsEnabled}
              onChange={(e) => setEmailNotificationsEnabled(e.target.checked)}
              className="h-4 w-4 accent-espresso"
            />
            <span>Email Alerts (Inactive — Credentials Required)</span>
          </label>
        </div>
      </section>

      {/* 7. Weekly Opening Hours */}
      <section className="border border-espresso/12 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              7. Boutique Opening Hours (Africa/Addis_Ababa)
            </h2>
            <p className="mt-1 text-espresso-soft">
              Configure official weekly hours for the footer and Contact page. When unpublished,
              the storefront displays a neutral &ldquo;Opening hours coming soon&rdquo; notice.
            </p>
          </div>
          <button
            type="button"
            onClick={handleApplyMondayToSaturday}
            className="lusso-tap min-h-[38px] border border-espresso/25 px-3.5 py-1.5 text-[11px] uppercase tracking-[0.14em] text-espresso transition-colors hover:border-espresso hover:bg-espresso hover:text-ivory"
          >
            Apply Monday to Mon – Sat
          </button>
        </div>

        <label className="mt-4 inline-flex cursor-pointer items-center gap-2.5 text-sm text-espresso">
          <input
            type="checkbox"
            checked={openingHoursConfirmed}
            onChange={(e) => setOpeningHoursConfirmed(e.target.checked)}
            className="h-4 w-4 accent-espresso"
          />
          <span>Publish confirmed opening hours to storefront &amp; footer</span>
        </label>

        <div className="mt-4 divide-y divide-espresso/10 border border-espresso/12">
          {openingHoursDays.map((entry) => (
            <div
              key={entry.day}
              className="grid grid-cols-1 items-center gap-3 px-4 py-3 sm:grid-cols-12"
            >
              <span className="font-medium text-espresso sm:col-span-3">{entry.label}</span>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-espresso sm:col-span-3">
                <input
                  type="checkbox"
                  checked={entry.isClosed}
                  onChange={(e) =>
                    setOpeningHoursDays((prev) =>
                      prev.map((d) =>
                        d.day === entry.day
                          ? {
                              ...d,
                              isClosed: e.target.checked,
                              openTime: e.target.checked ? null : d.openTime,
                              closeTime: e.target.checked ? null : d.closeTime,
                            }
                          : d
                      )
                    )
                  }
                  className="h-4 w-4 accent-espresso"
                />
                <span>Closed</span>
              </label>

              <div className="flex items-center gap-2 sm:col-span-3">
                <label
                  htmlFor={`hours-open-${entry.day}`}
                  className="w-10 text-[11px] uppercase tracking-[0.1em] text-espresso-soft"
                >
                  Open
                </label>
                <input
                  id={`hours-open-${entry.day}`}
                  type="time"
                  disabled={entry.isClosed}
                  value={entry.openTime || ''}
                  onChange={(e) =>
                    setOpeningHoursDays((prev) =>
                      prev.map((d) =>
                        d.day === entry.day ? { ...d, openTime: e.target.value || null } : d
                      )
                    )
                  }
                  className="min-h-[38px] flex-1 border border-espresso/20 px-2.5 text-xs tabular-nums disabled:bg-ivory/60 disabled:text-espresso-soft/50"
                />
              </div>

              <div className="flex items-center gap-2 sm:col-span-3">
                <label
                  htmlFor={`hours-close-${entry.day}`}
                  className="w-10 text-[11px] uppercase tracking-[0.1em] text-espresso-soft"
                >
                  Close
                </label>
                <input
                  id={`hours-close-${entry.day}`}
                  type="time"
                  disabled={entry.isClosed}
                  value={entry.closeTime || ''}
                  onChange={(e) =>
                    setOpeningHoursDays((prev) =>
                      prev.map((d) =>
                        d.day === entry.day ? { ...d, closeTime: e.target.value || null } : d
                      )
                    )
                  }
                  className="min-h-[38px] flex-1 border border-espresso/20 px-2.5 text-xs tabular-nums disabled:bg-ivory/60 disabled:text-espresso-soft/50"
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 8. Legal & Policy Information */}
      <section className="border border-espresso/12 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
              8. Legal &amp; Privacy Policy Details [Requires Legal Review]
            </h2>
            <p className="mt-1 text-espresso-soft">
              Values below are displayed on the public Privacy Policy and Terms &amp; Conditions
              pages. Keep status as &ldquo;Requires Legal Review&rdquo; until reviewed with legal
              counsel and business leadership.
            </p>
          </div>
          <select
            aria-label="Legal Review Status"
            value={privacyReviewStatus}
            onChange={(e) =>
              setPrivacyReviewStatus(
                e.target.value === 'confirmed' ? 'confirmed' : 'requires_legal_review'
              )
            }
            className="min-h-[38px] border border-espresso/25 px-3 text-xs text-espresso"
          >
            <option value="requires_legal_review">Status: Requires Legal Review</option>
            <option value="confirmed">Status: Business &amp; Legal Confirmed</option>
          </select>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">
              Legal Entity Name
            </label>
            <input
              type="text"
              value={legalEntityName}
              onChange={(e) => setLegalEntityName(e.target.value)}
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
            />
          </div>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">
              Registered Street Address
            </label>
            <input
              type="text"
              value={registeredAddress}
              onChange={(e) => setRegisteredAddress(e.target.value)}
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
            />
          </div>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">
              Privacy Contact Email / Channel
            </label>
            <input
              type="text"
              value={privacyContactEmail}
              onChange={(e) => setPrivacyContactEmail(e.target.value)}
              className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
            />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">
              Order &amp; Financial Retention Notice
            </label>
            <textarea
              rows={2}
              value={orderDataRetentionNote}
              onChange={(e) => setOrderDataRetentionNote(e.target.value)}
              className="mt-1.5 w-full border border-espresso/20 p-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">
              Contact Inquiry Retention Notice
            </label>
            <textarea
              rows={2}
              value={inquiryRetentionNote}
              onChange={(e) => setInquiryRetentionNote(e.target.value)}
              className="mt-1.5 w-full border border-espresso/20 p-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">
              Cancellation &amp; Refund Terms
            </label>
            <textarea
              rows={2}
              value={cancellationAndRefundNotice}
              onChange={(e) => setCancellationAndRefundNotice(e.target.value)}
              className="mt-1.5 w-full border border-espresso/20 p-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block uppercase tracking-[0.14em] text-espresso">
              Delivery Coordination Terms
            </label>
            <textarea
              rows={2}
              value={deliveryCoordinationNotice}
              onChange={(e) => setDeliveryCoordinationNotice(e.target.value)}
              className="mt-1.5 w-full border border-espresso/20 p-2.5 text-xs"
            />
          </div>
        </div>
      </section>

      <section className="border border-espresso/12 bg-white p-6">
        <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
          Stored Setting Keys ({allSettings.length})
        </h2>
        <div className="mt-3 divide-y divide-espresso/8">
          {allSettings.map((s) => (
            <div key={s.settingKey} className="flex flex-wrap justify-between gap-2 py-2.5">
              <div>
                <p className="font-mono font-medium text-espresso">{s.settingKey}</p>
                <p className="text-espresso-soft">{s.description || 'System configuration'}</p>
              </div>
              <span className="text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                {s.isPublic ? 'Public' : 'Internal'}
              </span>
            </div>
          ))}
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="lusso-tap min-h-[44px] bg-crimson px-8 py-2.5 text-xs uppercase tracking-[0.18em] text-white hover:bg-crimson-hover disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save System Settings'}
        </button>
      </div>
    </form>
  );
}
