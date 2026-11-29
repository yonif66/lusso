import { useEffect } from 'react';
import { Package, X } from 'lucide-react';
import lussoLogoImg from '../../assets/images/logo.png';
import { useCart } from '../../state/CartContext';
import { useRouter } from '../../state/RouterContext';
import { AppLink } from '../ui/AppLink';

interface MobileNavigationProps {
  isOpen: boolean;
  onClose: () => void;
}

const MOBILE_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Menu', to: '/menu' },
  { label: 'Our Story', to: '/our-story' },
  { label: 'Track Order', to: '/track-order' },
  { label: 'Contact', to: '/contact' },
  { label: 'Account', to: '/account' },
];

export function MobileNavigation({ isOpen, onClose }: MobileNavigationProps) {
  const { totalItemCount } = useCart();
  const { pathname } = useRouter();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile navigation"
    >
      <div
        className="fixed inset-0 bg-espresso/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col justify-between bg-ivory px-6 py-6 shadow-xl">
        <div>
          <div className="flex items-center justify-between border-b border-espresso/12 pb-5">
            <AppLink
              to="/"
              onClick={onClose}
              aria-label="Lusso Pastry — Home"
              className="inline-flex items-center"
            >
              <img
                src={lussoLogoImg}
                alt="Lusso Pastry"
                className="h-[1.8rem] w-auto object-contain"
              />
            </AppLink>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className="flex h-11 w-11 items-center justify-center text-espresso hover:text-crimson"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Mobile links" className="mt-8 flex flex-col gap-1">
            {MOBILE_LINKS.map((item) => {
              const active =
                item.to === '/' ? pathname === '/' : pathname.startsWith(item.to);
              return (
                <AppLink
                  key={item.to}
                  to={item.to}
                  onClick={onClose}
                  className={`font-nav flex min-h-[48px] items-center border-b border-espresso/8 text-base uppercase tracking-[0.2em] transition-colors ${
                    active ? 'text-crimson' : 'text-espresso hover:text-crimson'
                  }`}
                >
                  {item.label}
                </AppLink>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-espresso/12 pt-5">
          <AppLink
            to="/cart"
            onClick={onClose}
            className="font-nav flex min-h-[48px] w-full items-center justify-between bg-espresso px-5 py-3 text-sm uppercase tracking-[0.2em] text-ivory transition-colors hover:bg-crimson"
          >
            <span className="inline-flex items-center gap-2">
              <Package className="h-4 w-4 stroke-[1.5]" aria-hidden="true" />
              <span>My Box</span>
            </span>
            <span className="tabular-nums">{totalItemCount} items</span>
          </AppLink>
          <p className="mt-4 text-xs text-espresso-soft">
            Summit Fiyel Bet, Addis Ababa, Ethiopia
          </p>
        </div>
      </aside>
    </div>
  );
}
