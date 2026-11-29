import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { HeroSection } from '../components/storefront/HeroSection';
import { HorizontalProductCarousel } from '../components/storefront/HorizontalProductCarousel';
import { AppLink } from '../components/ui/AppLink';
import { SafeImage } from '../components/ui/SafeImage';
import { EDITORIAL_ASSETS } from '../data/sampleCatalogue';
import { catalogueService } from '../services/patisserieRepository';
import { useBusinessSettings } from '../state/BusinessSettingsContext';
import type { Product } from '../types/patisserie';

const TIRAMISU_ORDER = [
  'classic-tiramisu',
  'chocolate-tiramisu',
  'cheesecake-tiramisu',
  'strawberry-tiramisu',
  'pistachio-tiramisu',
  'biscoff-tiramisu',
  'brownie-caramel-tiramisu',
  'passion-fruit-tiramisu',
  'ube-tiramisu',
];

const CAKES_ORDER = [
  'opera-cake',
  'chocolate-cake',
  'cheesecake',
  'red-velvet',
];

const PASTRIES_ORDER = [
  'plain-croissant',
  'chocolate-croissants',
  'almond-croissant',
  'cinnamon-roll',
  'danish',
];

const ICE_CREAM_ORDER = [
  'chocolate-gelato',
  'vanilla-gelato',
  'strawberry-gelato',
  'oreo-gelato',
  'pistachios-gelato',
];

const COOKIES_ORDER = [
  'regular-cookies',
  'coffee-cookies',
  'ladyfingers-to-go',
];

function sortBySlugOrder(items: Product[], orderList: string[]): Product[] {
  const rank = new Map(orderList.map((slug, idx) => [slug, idx]));
  return [...items].sort((a, b) => {
    const rankA = rank.get(a.slug) ?? Number.MAX_SAFE_INTEGER;
    const rankB = rank.get(b.slug) ?? Number.MAX_SAFE_INTEGER;
    return rankA - rankB;
  });
}

export function HomePage() {
  const { settings } = useBusinessSettings();
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHomepageData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const allProducts = await catalogueService.listProducts();
      setProducts(allProducts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load storefront selection.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHomepageData();
  }, [loadHomepageData]);

  const tiramisuProducts = useMemo(
    () =>
      sortBySlugOrder(
        products.filter((p) => p.categorySlug === 'tiramisu'),
        TIRAMISU_ORDER
      ),
    [products]
  );

  const cakeProducts = useMemo(
    () =>
      sortBySlugOrder(
        products.filter((p) => p.categorySlug === 'cakes'),
        CAKES_ORDER
      ),
    [products]
  );

  const pastryProducts = useMemo(
    () =>
      sortBySlugOrder(
        products.filter((p) => p.categorySlug === 'pastries'),
        PASTRIES_ORDER
      ),
    [products]
  );

  const iceCreamProducts = useMemo(
    () =>
      sortBySlugOrder(
        products.filter((p) => p.categorySlug === 'ice-cream'),
        ICE_CREAM_ORDER
      ),
    [products]
  );

  const cookieProducts = useMemo(
    () =>
      sortBySlugOrder(
        products.filter((p) => p.categorySlug === 'cookies-and-ladyfingers'),
        COOKIES_ORDER
      ),
    [products]
  );

  return (
    <div className="w-full overflow-x-hidden">
      {settings.cmsContent.announcementEnabled && settings.cmsContent.announcementText.trim() && (
        <div className="border-b border-gold/30 bg-espresso px-6 py-2.5 text-center text-xs font-light tracking-[0.14em] text-ivory">
          {settings.cmsContent.announcementText}
        </div>
      )}

      {/* 1. Edge-to-Edge 3-Slide Photographic Hero Carousel */}
      <HeroSection />

      {/* 2. Tiramisu Collection (9 items — 2.6s Horizontal Carousel) */}
      <HorizontalProductCarousel
        kicker="Signature Selection"
        title="Our Tiramisu Collection"
        products={tiramisuProducts}
        autoAdvanceMs={2600}
        isLoading={isLoading}
        error={error}
        onRetry={() => void loadHomepageData()}
        viewAllHref="/menu?category=tiramisu"
        viewAllLabel="All Tiramisu"
        sectionClassName="py-16 lg:py-24"
      />

      {/* 3. Cakes Collection (4 items — Horizontal Row / Carousel) */}
      {(isLoading || cakeProducts.length > 0) && (
        <HorizontalProductCarousel
          kicker="Pasticceria Signatures"
          title="Our Cakes Collection"
          products={cakeProducts}
          autoAdvanceMs={2600}
          isLoading={isLoading}
          error={error}
          onRetry={() => void loadHomepageData()}
          viewAllHref="/menu?category=cakes"
          viewAllLabel="All Cakes"
          sectionClassName="border-t border-espresso/10 bg-white py-16 lg:py-24"
        />
      )}

      {/* 4. Pastries Collection (5 items — 2.6s Horizontal Carousel) */}
      {(isLoading || pastryProducts.length > 0) && (
        <HorizontalProductCarousel
          kicker="Morning Viennoiserie"
          title="Our Pastries Collection"
          products={pastryProducts}
          autoAdvanceMs={2600}
          isLoading={isLoading}
          error={error}
          onRetry={() => void loadHomepageData()}
          viewAllHref="/menu?category=pastries"
          viewAllLabel="All Pastries"
          sectionClassName="border-t border-espresso/10 py-16 lg:py-24"
        />
      )}

      {/* 5. Ice Cream Collection (5 items — 2.6s Horizontal Carousel) */}
      <HorizontalProductCarousel
        kicker="Small-Batch Italian Gelato"
        title="Our Ice Cream Collection"
        products={iceCreamProducts}
        autoAdvanceMs={2600}
        isLoading={isLoading}
        error={error}
        onRetry={() => void loadHomepageData()}
        viewAllHref="/menu?category=ice-cream"
        viewAllLabel="All Ice Cream"
        sectionClassName="border-t border-espresso/10 bg-white py-16 lg:py-24"
      />

      {/* 6. Cookies & Ladyfingers Collection (3 items — Horizontal Row / Carousel on Mobile) */}
      {(isLoading || cookieProducts.length > 0) && (
        <HorizontalProductCarousel
          kicker="House-Baked To Go"
          title="Cookies & Ladyfingers Collection"
          products={cookieProducts}
          autoAdvanceMs={2600}
          isLoading={isLoading}
          error={error}
          onRetry={() => void loadHomepageData()}
          viewAllHref="/menu?category=cookies-and-ladyfingers"
          viewAllLabel="All Cookies"
          sectionClassName="border-t border-espresso/10 py-16 lg:py-24"
        />
      )}

      {/* 7. Brand Story & Boutique Location */}
      <section className="border-t border-espresso/10 bg-white py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-6 lg:px-10">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="lg:col-span-6">
              <div className="aspect-[4/3] h-full w-full overflow-hidden border border-espresso/10 bg-ivory-deep lg:aspect-auto lg:min-h-[440px]">
                <SafeImage
                  src={EDITORIAL_ASSETS.storyAtelier}
                  alt="Pastry chef dusting dark cocoa over plated Lusso Pastry desserts"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            <div className="flex flex-col justify-center lg:col-span-6 lg:py-8">
              <p className="text-xs font-light uppercase tracking-[0.22em] text-gold-muted">
                {settings.addressLine} · {settings.cityCountry}
              </p>
              <h2 className="mt-3 font-display text-3xl font-normal uppercase tracking-[0.06em] text-espresso sm:text-4xl">
                Lusso Pastry Kitchen
              </h2>
              <p className="mt-5 text-base font-extralight leading-relaxed text-espresso-soft sm:text-lg">
                {settings.cmsContent.aboutIntro}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <AppLink
                  to="/our-story"
                  className="inline-flex min-h-[46px] items-center gap-2 border border-espresso px-7 py-3 text-xs font-light uppercase tracking-[0.16em] text-espresso transition-colors hover:bg-espresso hover:text-ivory"
                >
                  <span>Our Story</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </AppLink>
                <AppLink
                  to="/contact"
                  className="inline-flex min-h-[46px] items-center px-4 py-3 text-xs font-light uppercase tracking-[0.16em] text-espresso-soft underline-offset-4 transition-colors hover:text-espresso hover:underline"
                >
                  Location &amp; Contact
                </AppLink>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
