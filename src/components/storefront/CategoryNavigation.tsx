import type { Category } from '../../types/patisserie';

interface CategoryNavigationProps {
  categories: Category[];
  activeSlug: string;
  onSelectCategory: (slug: string) => void;
}

export function CategoryNavigation({
  categories,
  activeSlug,
  onSelectCategory,
}: CategoryNavigationProps) {
  const baseBtn =
    'lusso-tap min-h-[44px] px-4 py-2 text-xs font-light uppercase tracking-[0.14em] whitespace-nowrap shrink-0 transition-colors duration-150';

  return (
    <nav
      aria-label="Product categories"
      className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
    >
      <button
        type="button"
        onClick={() => onSelectCategory('all')}
        aria-pressed={activeSlug === 'all'}
        className={`${baseBtn} ${
          activeSlug === 'all'
            ? 'border border-espresso bg-espresso text-ivory'
            : 'border border-espresso/15 bg-white text-espresso hover:border-espresso/45'
        }`}
      >
        All Creations
      </button>

      {categories.map((category) => {
        const isActive = activeSlug === category.slug;
        return (
          <button
            key={category.id}
            type="button"
            onClick={() => onSelectCategory(category.slug)}
            aria-pressed={isActive}
            className={`${baseBtn} ${
              isActive
                ? 'border border-espresso bg-espresso text-ivory'
                : 'border border-espresso/15 bg-white text-espresso hover:border-espresso/45'
            }`}
          >
            {category.name}
          </button>
        );
      })}
    </nav>
  );
}
