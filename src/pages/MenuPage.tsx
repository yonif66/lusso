import { useCallback, useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { CategoryNavigation } from '../components/storefront/CategoryNavigation';
import { ProductGrid } from '../components/storefront/ProductGrid';
import { SectionHeading } from '../components/ui/SectionHeading';
import { catalogueService } from '../services/patisserieRepository';
import { useRouter } from '../state/RouterContext';
import type { Category, Product } from '../types/patisserie';

export function MenuPage() {
  const { search, navigate } = useRouter();
  const initialCategory = new URLSearchParams(search).get('category') || 'all';

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const paramCat = new URLSearchParams(search).get('category') || 'all';
    setSelectedCategory(paramCat);
  }, [search]);

  useEffect(() => {
    catalogueService
      .listCategories()
      .then(setCategories)
      .catch(() => {
        // Categories error is handled alongside products
      });
  }, []);

  const loadProducts = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const results = await catalogueService.listProducts({
        categorySlug: selectedCategory,
        searchQuery: searchQuery.trim(),
      });
      setProducts(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load the menu.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedCategory, searchQuery]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const handleCategorySelect = (slug: string) => {
    setSelectedCategory(slug);
    if (slug === 'all') {
      navigate('/menu');
    } else {
      navigate(`/menu?category=${encodeURIComponent(slug)}`);
    }
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    handleCategorySelect('all');
  };

  const hasActiveFilter = selectedCategory !== 'all' || searchQuery.trim().length > 0;

  return (
    <div className="py-14 lg:py-20">
      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        <SectionHeading
          kicker="Official Selection"
          title="Pasticceria & Café Menu"
          subtitle="Explore our handcrafted Italian-inspired creations by category."
        />

        {/* Category Filter & Search Controls */}
        <div className="mt-10 flex flex-col gap-6 border-y border-espresso/12 py-6 lg:flex-row lg:items-center lg:justify-between">
          <CategoryNavigation
            categories={categories}
            activeSlug={selectedCategory}
            onSelectCategory={handleCategorySelect}
          />

          <div className="relative w-full shrink-0 lg:w-80">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-espresso-soft"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tiramisu, cakes, pastries..."
              aria-label="Search menu items"
              className="min-h-[44px] w-full border border-espresso/20 bg-white pl-10 pr-10 text-sm font-light text-espresso placeholder:font-extralight placeholder:text-espresso-soft/60 focus:border-espresso focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="lusso-tap absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-espresso-soft hover:text-espresso"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Live Result Summary */}
        {!isLoading && !error && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-espresso-soft">
            <p aria-live="polite">
              Showing <span className="font-normal tabular-nums text-espresso">{products.length}</span>{' '}
              {products.length === 1 ? 'creation' : 'creations'}
              {searchQuery.trim() ? ` matching “${searchQuery.trim()}”` : ''}
            </p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="lusso-tap min-h-[36px] border border-espresso/20 bg-white px-3 py-1 text-[11px] font-light uppercase tracking-[0.14em] text-espresso transition-colors hover:border-crimson hover:text-crimson"
              >
                Clear Filters
              </button>
            )}
          </div>
        )}

        {/* Category Sections */}
        <div className="mt-8">
          <ProductGrid
            products={products}
            categories={categories}
            isLoading={isLoading}
            error={error}
            onRetry={() => void loadProducts()}
            onResetFilters={handleResetFilters}
            showQuickAdd
          />
        </div>
      </div>
    </div>
  );
}
