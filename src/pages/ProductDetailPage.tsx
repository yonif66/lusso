import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { ProductDetails } from '../components/storefront/ProductDetails';
import { ProductGrid } from '../components/storefront/ProductGrid';
import { AppLink } from '../components/ui/AppLink';
import { SectionHeading } from '../components/ui/SectionHeading';
import { ProductDetailSkeleton } from '../components/ui/Skeletons';
import { catalogueService } from '../services/patisserieRepository';
import type { Product } from '../types/patisserie';

interface ProductDetailPageProps {
  slug: string;
}

export function ProductDetailPage({ slug }: ProductDetailPageProps) {
  const [product, setProduct] = useState<Product | null>(null);
  const [relatedProducts, setRelatedProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);

  const retryLoad = useCallback(() => {
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const fetchDetail = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const found = await catalogueService.getProductBySlug(slug);
        if (!active) return;
        setProduct(found);

        if (found) {
          const all = await catalogueService.listProducts();
          if (!active) return;
          const others = all
            .filter((item) => item.id !== found.id)
            .sort((a, b) =>
              a.categoryId === found.categoryId && b.categoryId !== found.categoryId
                ? -1
                : 1
            )
            .slice(0, 3);
          setRelatedProducts(others);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load product details.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void fetchDetail();
    return () => {
      active = false;
    };
  }, [slug, reloadKey]);

  return (
    <div className="py-12 lg:py-16">
      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        <nav aria-label="Breadcrumb" className="mb-8">
          <AppLink
            to="/menu"
            className="inline-flex min-h-[40px] items-center gap-2 text-xs font-light uppercase tracking-[0.16em] text-espresso-soft transition-colors hover:text-espresso"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Menu</span>
          </AppLink>
        </nav>

        {isLoading ? (
          <ProductDetailSkeleton />
        ) : error ? (
          <div role="alert" className="border border-crimson/25 bg-white p-10 text-center">
            <h2 className="font-display text-2xl font-normal uppercase text-espresso">
              Unable to Load Product
            </h2>
            <p className="mt-2 text-sm font-extralight text-espresso-soft">{error}</p>
            <button
              type="button"
              onClick={retryLoad}
              className="lusso-tap mt-6 inline-flex min-h-[44px] items-center gap-2 border border-espresso px-6 py-2.5 text-xs font-light uppercase tracking-[0.16em] text-espresso transition-colors hover:bg-espresso hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : !product ? (
          <div className="border border-espresso/12 bg-white p-12 text-center">
            <h1 className="font-display text-3xl font-normal uppercase tracking-[0.06em] text-espresso">
              Creation Not Found
            </h1>
            <p className="mt-3 text-sm font-extralight text-espresso-soft">
              The requested pastry creation could not be found in the current menu.
            </p>
            <AppLink
              to="/menu"
              className="mt-6 inline-flex min-h-[46px] items-center bg-espresso px-6 py-3 text-xs font-light uppercase tracking-[0.16em] text-ivory transition-colors hover:bg-crimson"
            >
              Return to Menu
            </AppLink>
          </div>
        ) : (
          <>
            <ProductDetails product={product} />

            {relatedProducts.length > 0 && (
              <section className="mt-20 border-t border-espresso/12 pt-16">
                <SectionHeading
                  kicker="Pair With"
                  title="More From Lusso Pastry"
                />
                <div className="mt-10">
                  <ProductGrid products={relatedProducts} />
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
