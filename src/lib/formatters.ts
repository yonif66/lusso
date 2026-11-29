export function formatEtb(amount: number): string {
  const formatted = new Intl.NumberFormat('en-ET', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
  return `ETB ${formatted}`;
}

export function formatProductPrice(
  priceEtb: number,
  isPriceConfirmed = true
): string {
  if (!isPriceConfirmed) {
    return 'Price awaiting confirmation';
  }
  return formatEtb(priceEtb);
}

export function parsePhoneNumbers(
  phoneLabel: string
): Array<{ display: string; href: string }> {
  if (!phoneLabel || !/\d{6,}/.test(phoneLabel)) {
    return [];
  }
  return phoneLabel
    .split(/[·,|/]+/)
    .map((segment) => segment.trim())
    .filter((segment) => /\d{6,}/.test(segment))
    .map((display) => {
      const cleaned = display.replace(/[^+\d]/g, '');
      return {
        display,
        href: `tel:${cleaned}`,
      };
    });
}

export function formatAddisDateTime(isoString?: string): string {
  if (!isoString) return 'Pending update';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Addis_Ababa',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}
