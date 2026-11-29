import type { OpeningHoursDayKey } from '../types/patisserie';

const WEEKDAY_MAP: Record<string, OpeningHoursDayKey> = {
  monday: 'monday',
  tuesday: 'tuesday',
  wednesday: 'wednesday',
  thursday: 'thursday',
  friday: 'friday',
  saturday: 'saturday',
  sunday: 'sunday',
};

export function getAddisAbabaWeekdayKey(date: Date = new Date()): OpeningHoursDayKey {
  try {
    const weekday = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Addis_Ababa',
      weekday: 'long',
    })
      .format(date)
      .trim()
      .toLowerCase();

    return WEEKDAY_MAP[weekday] || 'monday';
  } catch {
    const jsDay = date.getUTCDay();
    const fallback: OpeningHoursDayKey[] = [
      'sunday',
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
    ];
    return fallback[jsDay] || 'monday';
  }
}

export function formatOpeningTime(time24: string | null): string {
  if (!time24) return '';
  const match = /^(\d{2}):(\d{2})$/.exec(time24.trim());
  if (!match) return time24;
  const hour24 = Number(match[1]);
  const minutes = match[2];
  if (Number.isNaN(hour24) || hour24 < 0 || hour24 > 23) return time24;
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minutes} ${period}`;
}
