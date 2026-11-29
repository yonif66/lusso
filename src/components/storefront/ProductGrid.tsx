import type { Category, Product } from '../../types/patisserie';
import { ProductGridSkeleton } from '../ui/Skeletons';
import { ProductCard } from './ProductCard';

interface ProductGridProps {
  products: Product[];
  categories?: Category[];
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onResetFilters?: () => void;
  showQuickAdd?: boolean;
}

const CATEGORY_ORDER = [
  'tiramisu',
  'cakes',
  'pastries',
  'ice-cream',
  'cookies-and-ladyfingers',
];

const PRODUCT_ORDER_BY_SLUG: Record<string, number> = {
  // Tiramisu
  'classic-tiramisu': 1,
  'chocolate-tiramisu': 2,
  'cheesecake-tiramisu': 3,
  'strawberry-tiramisu': 4,
  'pistachio-tiramisu': 5,
  'biscoff-tiramisu': 6,
  'brownie-caramel-tiramisu': 7,
  'passion-fruit-tiramisu': 8,
  'ube-tiramisu': 9,
  // Cakes
  'opera-cake': 10,
  'chocolate-cake': 11,
  cheesecake: 12,
  'red-velvet': 13,
  // Pastries
  'plain-croissant': 14,
  'chocolate-croissants': 15,
  'almond-croissant': 16,
  'cinnamon-roll': 17,
  danish: 18,
  // Ice Cream
  'chocolate-gelato': 19,
  'vanilla-gelato': 20,
  'strawberry-gelato': 21,
  'oreo-gelato': 22,
  'pistachios-gelato': 23,
  // Cookies & Ladyfingers
  'regular-cookies': 24,
  'coffee-cookies': 25,
  'ladyfingers-to-go': 26,
};

function CategoryProductSection({
  categoryName,
  items,
  showQuickAdd,
}: {
  categoryName: string;
  items: Product[];
  showQuickAdd: boolean;
}) {
  return (
    <section aria-label={categoryName} className="space-y-6">
      <div className="border-b border-espresso/12 pb-3">
        <h2 className="font-display text-2xl font-normal uppercase tracking-[0.08em] text-espresso sm:text-3xl">
          {categoryName}
        </h2>
      </div>

      {/* Responsive vertical grid: 2 cols mobile, 3 cols tablet, 4 cols desktop */}
      <div className="grid grid-cols-2 gap-x-3.5 gap-y-8 sm:gap-x-5 sm:gap-y-10 md:grid-cols-3 lg:grid-cols-4">
        {items.map((product) => (
          <ProductCard key={product.id} product={product} showQuickAdd={showQuickAdd} />
        ))}
      </div>
    </section>
  );
}

export function ProductGrid({
  products,
  categories = [],
  isLoading = false,
  error = null,
  onRetry,
  onResetFilters,
  showQuickAdd = true,
}: ProductGridProps) {
  if (isLoading) {
    return <ProductGridSkeleton sections={2} cardsPerSection={4} />;
  }

  if (error) {
    return (
      <div
        role="alert"
        className="border border-crimson/25 bg-white px-6 py-12 text-center"
      >
        <h3 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
          Unable to Load Creations
        </h3>
        <p className="mt-2 text-sm font-extralight text-espresso-soft">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="lusso-tap mt-6 inline-flex min-h-[44px] items-center border border-espresso px-6 py-2.5 text-xs font-light uppercase tracking-[0.16em] text-espresso transition-colors hover:bg-espresso hover:text-white"
          >
            Try Again
          </button>
        )}
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="border border-espresso/12 bg-white px-6 py-16 text-center">
        <h3 className="font-display text-2xl font-normal uppercase tracking-[0.06em] text-espresso">
          No Matching Creations
        </h3>
        <p className="mx-auto mt-2 max-w-md text-sm font-extralight text-espresso-soft">
          No items matched your current category or search query. Try another flavor or reset filters to view our full menu.
        </p>
        {onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="lusso-tap mt-6 inline-flex min-h-[44px] items-center bg-espresso px-6 py-2.5 text-xs font-light uppercase tracking-[0.16em] text-ivory transition-colors hover:bg-crimson"
          >
            Show All Menu Items
          </button>
        )}
      </div>
    );
  }

  const categoryNameBySlug = new Map<string, string>(
    categories.map((cat) => [cat.slug, cat.name])
  );
  const grouped = new Map<string, { name: string; items: Product[] }>();

  for (const product of products) {
    const slug = product.categorySlug || 'other';
    const existing = grouped.get(slug);
    if (existing) {
      existing.items.push(product);
    } else {
      grouped.set(slug, {
        name: categoryNameBySlug.get(slug) || product.categoryName || slug,
        items: [product],
      });
    }
  }

  const orderedGroups = Array.from(grouped.entries())
    .sort(([slugA], [slugB]) => {
      const idxA = CATEGORY_ORDER.indexOf(slugA);
      const idxB = CATEGORY_ORDER.indexOf(slugB);
      const rankA = idxA === -1 ? Number.MAX_SAFE_INTEGER : idxA;
      const rankB = idxB === -1 ? Number.MAX_SAFE_INTEGER : idxB;
      if (rankA !== rankB) return rankA - rankB;
      return slugA.localeCompare(slugB);
    })
    .map(([slug, group]) => ({
      slug,
      name: group.name,
      items: [...group.items].sort((a, b) => {
        const orderA = PRODUCT_ORDER_BY_SLUG[a.slug] ?? Number.MAX_SAFE_INTEGER;
        const orderB = PRODUCT_ORDER_BY_SLUG[b.slug] ?? Number.MAX_SAFE_INTEGER;
        if (orderA !== orderB) return orderA - orderB;
        return a.name.localeCompare(b.name);
      }),
    }));

  return (
    <div className="space-y-14 lg:space-y-16">
      {orderedGroups.map((group) => (
        <CategoryProductSection
          key={group.slug}
          categoryName={group.name}
          items={group.items}
          showQuickAdd={showQuickAdd}
        />
      ))}
    </div>
  );
}
