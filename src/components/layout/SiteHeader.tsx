import { useEffect, useState } from 'react';
import { Menu, Package } from 'lucide-react';
import lussoLogoImg from '../../assets/images/logo.png';
import { useCart } from '../../state/CartContext';
import { useRouter } from '../../state/RouterContext';
import { AppLink } from '../ui/AppLink';
import { MobileNavigation } from './MobileNavigation';

export function SiteHeader() {
  const { totalItemCount, lastAddedNotice, dismissNotice } = useCart();
  const { pathname } = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isHome = pathname === '/';

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const navLinkClass = (targetPath: string) => {
    const isActive =
      targetPath === '/'
        ? pathname === '/'
        : pathname === targetPath || pathname.startsWith(`${targetPath}/`);

    return `font-nav relative py-1 text-xs xl:text-sm uppercase tracking-[0.14em] xl:tracking-[0.2em] whitespace-nowrap shrink-0 transition-colors duration-150 ${
      isActive
        ? 'text-crimson after:absolute after:bottom-0 after:left-0 after:h-[1px] after:w-full after:bg-crimson'
        : 'text-espresso hover:text-crimson'
    }`;
  };

  return (
    <>
      <header
        className={`${
          isHome
            ? 'fixed top-0 left-0 right-0 z-40 border-b border-espresso/10 bg-ivory/80 backdrop-blur-md'
            : 'sticky top-0 z-40 border-b border-espresso/10 bg-ivory/95 backdrop-blur-sm'
        }`}
      >
        <div className="mx-auto grid h-16 max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 sm:gap-4 sm:px-6 lg:h-[5rem] lg:gap-4 lg:px-6 xl:gap-8 xl:px-10">
          {/* Mobile menu button + Desktop left nav (3 items) */}
          <div className="flex min-w-0 items-center justify-start">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="flex h-11 w-11 items-center justify-center text-espresso transition-colors hover:text-crimson lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <nav
              aria-label="Primary navigation left"
              className="hidden items-center gap-4 xl:gap-7 lg:flex"
            >
              <AppLink to="/menu" className={navLinkClass('/menu')}>
                Menu
              </AppLink>
              <AppLink to="/our-story" className={navLinkClass('/our-story')}>
                Our Story
              </AppLink>
              <AppLink to="/contact" className={navLinkClass('/contact')}>
                Contact
              </AppLink>
            </nav>
          </div>

          {/* Centered Lusso Pastry logo (reduced by 10% from prior sizes) */}
          <div className="flex justify-center">
            <AppLink
              to="/"
              aria-label="Lusso Pastry — Home"
              className="inline-flex shrink-0 items-center transition-opacity duration-150 hover:opacity-85 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-espresso"
            >
              <img
                src={lussoLogoImg}
                alt="Lusso Pastry"
                className="h-[2.025rem] w-auto object-contain sm:h-[3.1725rem] lg:h-[3.46275rem]"
              />
            </AppLink>
          </div>

          {/* Desktop right nav (3 items total including Box) */}
          <div className="flex min-w-0 items-center justify-end gap-4 xl:gap-7">
            <nav
              aria-label="Primary navigation right"
              className="hidden items-center gap-4 xl:gap-7 lg:flex"
            >
              <AppLink to="/track-order" className={navLinkClass('/track-order')}>
                Track Order
              </AppLink>
              <AppLink to="/account" className={navLinkClass('/account')}>
                Account
              </AppLink>
            </nav>

            <AppLink
              to="/cart"
              aria-label={`My Box with ${totalItemCount} items`}
              className="font-nav inline-flex min-h-[44px] shrink-0 items-center gap-1.5 px-1.5 text-xs xl:text-sm uppercase tracking-[0.14em] xl:tracking-[0.2em] text-espresso whitespace-nowrap transition-colors hover:text-crimson"
            >
              <Package className="h-4 w-4 stroke-[1.5]" aria-hidden="true" />
              <span className="hidden sm:inline">Box</span>
              <span className="tabular-nums text-espresso-soft">({totalItemCount})</span>
            </AppLink>
          </div>
        </div>

        {lastAddedNotice && (
          <div
            role="status"
            aria-live="polite"
            className="border-t border-espresso/10 bg-espresso px-4 py-2.5 text-center text-xs tracking-wide text-ivory"
          >
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 sm:justify-center">
              <span>{lastAddedNotice}</span>
              <div className="flex shrink-0 items-center gap-4">
                <AppLink
                  to="/cart"
                  onClick={dismissNotice}
                  className="underline underline-offset-4 hover:text-gold"
                >
                  View Box
                </AppLink>
                <button
                  type="button"
                  onClick={dismissNotice}
                  aria-label="Dismiss notification"
                  className="text-ivory/70 hover:text-ivory"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      <MobileNavigation isOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
    </>
  );
}
