import { useEffect } from 'react';
import { trackPageView } from '../../lib/analytics';
import { formatOpeningTime } from '../../lib/openingHours';
import { useBusinessSettings } from '../../state/BusinessSettingsContext';
import { useRouter } from '../../state/RouterContext';

interface RouteSeoMeta {
  title: string;
  description: string;
  noIndex?: boolean;
  ogType?: 'website' | 'product';
}

const KNOWN_PUBLIC_PATHS = new Set([
  '/',
  '/menu',
  '/our-story',
  '/contact',
  '/privacy',
  '/terms',
]);

const PRIVATE_PATHS = new Set([
  '/account',
  '/cart',
  '/checkout',
  '/order-confirmation',
  '/track-order',
]);

function humanizeSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function resolveRouteSeo(pathname: string, brandName: string): RouteSeoMeta {
  const path = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');

  if (path === '/') {
    return {
      title: `${brandName} | Italian-Inspired Pasticceria & Café — Addis Ababa`,
      description:
        'Artisanal tiramisu, handcrafted celebration cakes, laminated butter pastries, small-batch gelato, and Ethiopian coffee in Summit Fiyel Bet, Addis Ababa.',
      ogType: 'website',
    };
  }
  if (path === '/menu') {
    return {
      title: `Menu | ${brandName} — Addis Ababa`,
      description:
        'Browse our full ETB pastry menu: nine signature tiramisu creations, handcrafted cakes, croissants, gelato, and Savoiardi ladyfingers to go.',
      ogType: 'website',
    };
  }
  if (path.startsWith('/product/')) {
    const slug = decodeURIComponent(path.slice('/product/'.length));
    const itemLabel = humanizeSlug(slug) || 'Artisanal Creation';
    return {
      title: `${itemLabel} | ${brandName} — Addis Ababa`,
      description: `Order ${itemLabel} fresh from ${brandName} in Summit Fiyel Bet, Addis Ababa, with café pickup or local delivery.`,
      ogType: 'product',
    };
  }
  if (path === '/our-story') {
    return {
      title: `Our Story | ${brandName} — Summit Fiyel Bet`,
      description:
        'Discover the Italian-inspired pastry craftsmanship and Ethiopian specialty coffee culture at Lusso Pastry in Addis Ababa.',
      ogType: 'website',
    };
  }
  if (path === '/contact') {
    return {
      title: `Contact & Café Hours | ${brandName} — Addis Ababa`,
      description:
        'Visit Lusso Pastry at Summit Fiyel Bet in Addis Ababa, check opening hours, or send a custom cake and catering inquiry.',
      ogType: 'website',
    };
  }
  if (path === '/privacy') {
    return {
      title: `Privacy Policy & Cookie Preferences | ${brandName}`,
      description:
        'Read how Lusso Pastry handles order, account, contact, newsletter, and optional analytics data, and manage cookie preferences.',
      ogType: 'website',
    };
  }
  if (path === '/terms') {
    return {
      title: `Terms & Conditions | ${brandName}`,
      description:
        'Review guest ordering, ETB pricing, manual bank/cash payment verification, pickup, and delivery terms for Lusso Pastry.',
      ogType: 'website',
    };
  }
  if (path === '/cart') {
    return {
      title: `Shopping Box | ${brandName}`,
      description: 'Review your selected pastries and desserts before checkout.',
      noIndex: true,
    };
  }
  if (path === '/checkout') {
    return {
      title: `Checkout | ${brandName}`,
      description: 'Submit your pastry order for pickup or local delivery in Addis Ababa.',
      noIndex: true,
    };
  }
  if (path === '/order-confirmation') {
    return {
      title: `Order Confirmation | ${brandName}`,
      description: 'Your order confirmation details and tracking link.',
      noIndex: true,
    };
  }
  if (path === '/track-order') {
    return {
      title: `Track Order | ${brandName}`,
      description: 'Check live preparation status for your Lusso Pastry order.',
      noIndex: true,
    };
  }
  if (path === '/account') {
    return {
      title: `Guest Account | ${brandName}`,
      description: 'Sign in or manage your Lusso Pastry profile and order history.',
      noIndex: true,
    };
  }
  if (path === '/admin' || path.startsWith('/admin/')) {
    return {
      title: `Staff Operations Console | ${brandName}`,
      description: 'Internal staff operations portal.',
      noIndex: true,
    };
  }

  return {
    title: `Page Not Found | ${brandName}`,
    description: 'The requested page could not be found on Lusso Pastry.',
    noIndex: true,
  };
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function isPlaceholderValue(val: string | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  return !trimmed || trimmed.includes('[Placeholder') || trimmed.includes('[Requires');
}

export function RouteMetadata() {
  const { pathname } = useRouter();
  const { settings } = useBusinessSettings();

  useEffect(() => {
    const normalizedPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
    const meta = resolveRouteSeo(normalizedPath, settings.brandName || 'Lusso Pastry');
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://lussopastry.netlify.app';
    const canonicalUrl = `${origin}${normalizedPath}`;
    const ogImageUrl = `${origin}/og-lusso-pastry.jpg`;

    document.title = meta.title;
    upsertMeta('name', 'description', meta.description);
    upsertMeta(
      'name',
      'robots',
      meta.noIndex
        ? 'noindex, nofollow'
        : KNOWN_PUBLIC_PATHS.has(normalizedPath) || normalizedPath.startsWith('/product/')
          ? 'index, follow'
          : PRIVATE_PATHS.has(normalizedPath)
            ? 'noindex, nofollow'
            : 'noindex, nofollow'
    );

    upsertMeta('property', 'og:title', meta.title);
    upsertMeta('property', 'og:description', meta.description);
    upsertMeta('property', 'og:type', meta.ogType || 'website');
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:image', ogImageUrl);
    upsertMeta('property', 'og:site_name', settings.brandName || 'Lusso Pastry');

    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', meta.title);
    upsertMeta('name', 'twitter:description', meta.description);
    upsertMeta('name', 'twitter:image', ogImageUrl);

    upsertCanonical(canonicalUrl);

    // Schema.org Bakery structured data (excludes admin/private routes)
    const ldId = 'lusso-structured-data';
    const existingScript = document.getElementById(ldId);

    if (meta.noIndex) {
      if (existingScript) existingScript.remove();
    } else {
      const schemaPayload: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@type': ['Bakery', 'CafeOrCoffeeShop'],
        name: settings.brandName || 'Lusso Pastry',
        url: origin,
        image: ogImageUrl,
        priceRange: 'ETB',
        servesCuisine: ['Italian-inspired Pastries', 'Tiramisu', 'Gelato', 'Coffee'],
        address: {
          '@type': 'PostalAddress',
          streetAddress: settings.addressLine || 'Summit Fiyel Bet',
          addressLocality: 'Addis Ababa',
          addressCountry: 'ET',
        },
      };

      if (!isPlaceholderValue(settings.contactPlaceholders.phoneLabel)) {
        schemaPayload.telephone = settings.contactPlaceholders.phoneLabel;
      }
      if (!isPlaceholderValue(settings.contactPlaceholders.emailLabel)) {
        schemaPayload.email = settings.contactPlaceholders.emailLabel;
      }
      if (settings.openingHours.isConfirmed) {
        const specs = settings.openingHours.days
          .map((entry) => {
            if (!entry || entry.isClosed || !entry.openTime || !entry.closeTime) return null;
            return {
              '@type': 'OpeningHoursSpecification',
              dayOfWeek: entry.label,
              opens: formatOpeningTime(entry.openTime),
              closes: formatOpeningTime(entry.closeTime),
            };
          })
          .filter(Boolean);
        if (specs.length > 0) {
          schemaPayload.openingHoursSpecification = specs;
        }
      }

      let scriptEl = existingScript as HTMLScriptElement | null;
      if (!scriptEl) {
        scriptEl = document.createElement('script');
        scriptEl.id = ldId;
        scriptEl.type = 'application/ld+json';
        document.head.appendChild(scriptEl);
      }
      scriptEl.textContent = JSON.stringify(schemaPayload);
    }

    trackPageView(normalizedPath, meta.title);
  }, [pathname, settings]);

  return null;
}
