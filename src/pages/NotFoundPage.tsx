import { AppLink } from '../components/ui/AppLink';

export function NotFoundPage() {
  return (
    <div className="py-24 text-center">
      <div className="mx-auto max-w-lg px-6">
        <p className="text-xs font-light uppercase tracking-[0.22em] text-gold-muted">
          404 · Page Not Found
        </p>
        <h1 className="mt-3 font-display text-4xl font-normal uppercase tracking-[0.06em] text-espresso">
          We Could Not Find That Page
        </h1>
        <p className="mt-4 text-sm font-extralight leading-relaxed text-espresso-soft">
          The page you requested may have been moved or is no longer available. Return to the
          Lusso Pastry homepage or explore our current menu.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <AppLink
            to="/"
            className="inline-flex min-h-[46px] items-center bg-espresso px-6 py-3 text-xs font-light uppercase tracking-[0.16em] text-ivory transition-colors hover:bg-crimson"
          >
            Homepage
          </AppLink>
          <AppLink
            to="/menu"
            className="inline-flex min-h-[46px] items-center border border-espresso/25 px-6 py-3 text-xs font-light uppercase tracking-[0.16em] text-espresso transition-colors hover:border-espresso"
          >
            View Menu
          </AppLink>
        </div>
      </div>
    </div>
  );
}
