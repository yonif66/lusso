import type { BusinessProfile, OpeningHoursConfig } from '../types/patisserie';

export const DEFAULT_OPENING_HOURS: OpeningHoursConfig = {
  isConfirmed: false,
  timezone: 'Africa/Addis_Ababa',
  note: 'Opening hours coming soon',
  days: [
    { day: 'monday', label: 'Monday', isClosed: false, openTime: null, closeTime: null },
    { day: 'tuesday', label: 'Tuesday', isClosed: false, openTime: null, closeTime: null },
    { day: 'wednesday', label: 'Wednesday', isClosed: false, openTime: null, closeTime: null },
    { day: 'thursday', label: 'Thursday', isClosed: false, openTime: null, closeTime: null },
    { day: 'friday', label: 'Friday', isClosed: false, openTime: null, closeTime: null },
    { day: 'saturday', label: 'Saturday', isClosed: false, openTime: null, closeTime: null },
    { day: 'sunday', label: 'Sunday', isClosed: false, openTime: null, closeTime: null },
  ],
};

export const LUSSO_BUSINESS_PROFILE: BusinessProfile = {
  brandName: 'Lusso Pastry',
  tagline: 'Italian-Inspired Pasticceria & Espresso Café',
  branchName: 'Summit Fiyel Bet Flagship',
  addressLine: 'Summit Fiyel Bet',
  cityCountry: 'Addis Ababa, Ethiopia',
  timezone: 'Africa/Addis_Ababa',
  currency: 'ETB',
  contactPlaceholders: {
    phoneLabel: '0911153845 · 0920654828',
    emailLabel: 'Contact email to be confirmed',
    hoursSummary: 'Opening hours coming soon',
    hoursWeekend: 'Schedule to be confirmed by Lusso Pastry',
    instagramHandle: 'Instagram handle pending confirmation',
    tiktokHandle: 'Social channel pending confirmation',
  },
  openingHours: DEFAULT_OPENING_HOURS,
  fulfillmentOptions: [
    {
      id: 'pickup',
      title: 'Boutique Pickup',
      subtitle: 'Collect at Summit Fiyel Bet, Addis Ababa',
      policyNote: 'Prepared fresh for counter collection at our Summit Fiyel Bet pastry house.',
      enabled: true,
      requiresAddress: false,
    },
    {
      id: 'delivery',
      title: 'Local Delivery Request',
      subtitle: 'Addis Ababa (zones & delivery fees configurable)',
      policyNote:
        'Delivery availability, zone eligibility, and applicable fees are subject to store confirmation.',
      enabled: true,
      requiresAddress: true,
    },
  ],
};
