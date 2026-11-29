/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy } from 'react';
import { SiteFooter } from './components/layout/SiteFooter';
import { SiteHeader } from './components/layout/SiteHeader';
import { CookieConsentBanner } from './components/privacy/CookieConsentBanner';
import { RouteMetadata } from './components/seo/RouteMetadata';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { HomePage } from './pages/HomePage';
import { MenuPage } from './pages/MenuPage';
import { OrderConfirmationPage } from './pages/OrderConfirmationPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { AuthProvider } from './state/AuthContext';
import { BusinessSettingsProvider } from './state/BusinessSettingsContext';
import { CartProvider } from './state/CartContext';
import { CookieConsentProvider } from './state/CookieConsentContext';
import { RouterProvider, useRouter } from './state/RouterContext';

const AdminDashboardPage = lazy(() =>
  import('./pages/admin/AdminDashboardPage').then((m) => ({
    default: m.AdminDashboardPage,
  }))
);
const AccountPage = lazy(() =>
  import('./pages/AccountPage').then((m) => ({ default: m.AccountPage }))
);
const OrderTrackingPage = lazy(() =>
  import('./pages/OrderTrackingPage').then((m) => ({ default: m.OrderTrackingPage }))
);
const OurStoryPage = lazy(() =>
  import('./pages/OurStoryPage').then((m) => ({ default: m.OurStoryPage }))
);
const ContactPage = lazy(() =>
  import('./pages/ContactPage').then((m) => ({ default: m.ContactPage }))
);
const PrivacyPolicyPage = lazy(() =>
  import('./pages/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const TermsPage = lazy(() =>
  import('./pages/TermsPage').then((m) => ({ default: m.TermsPage }))
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

function RouteLoadingFallback() {
  return (
    <div
      aria-live="polite"
      className="flex min-h-[45vh] items-center justify-center bg-ivory px-6 py-16"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-espresso/20 border-t-crimson" />
        <p className="text-xs font-light uppercase tracking-[0.2em] text-espresso-soft">
          Loading Lusso Pastry…
        </p>
      </div>
    </div>
  );
}

function StorefrontRoutes() {
  const { pathname } = useRouter();
  const normalizedPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');

  if (normalizedPath === '/') {
    return <HomePage />;
  }
  if (normalizedPath === '/menu') {
    return <MenuPage />;
  }
  if (normalizedPath.startsWith('/product/')) {
    const slug = decodeURIComponent(normalizedPath.slice('/product/'.length));
    return <ProductDetailPage slug={slug} />;
  }
  if (normalizedPath === '/cart') {
    return <CartPage />;
  }
  if (normalizedPath === '/checkout') {
    return <CheckoutPage />;
  }
  if (normalizedPath === '/order-confirmation') {
    return <OrderConfirmationPage />;
  }
  if (normalizedPath === '/track-order') {
    return <OrderTrackingPage />;
  }
  if (normalizedPath === '/our-story') {
    return <OurStoryPage />;
  }
  if (normalizedPath === '/contact') {
    return <ContactPage />;
  }
  if (normalizedPath === '/privacy') {
    return <PrivacyPolicyPage />;
  }
  if (normalizedPath === '/terms') {
    return <TermsPage />;
  }
  if (normalizedPath === '/account') {
    return <AccountPage />;
  }

  return <NotFoundPage />;
}

function AppShell() {
  const { pathname } = useRouter();
  const normalizedPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  const isAdminRoute = normalizedPath === '/admin' || normalizedPath.startsWith('/admin/');

  if (isAdminRoute) {
    return (
      <>
        <RouteMetadata />
        <Suspense fallback={<RouteLoadingFallback />}>
          <AdminDashboardPage />
        </Suspense>
      </>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-ivory text-espresso">
      <RouteMetadata />
      <SiteHeader />
      <main className="flex-1">
        <Suspense fallback={<RouteLoadingFallback />}>
          <StorefrontRoutes />
        </Suspense>
      </main>
      <SiteFooter />
      <CookieConsentBanner />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RouterProvider>
        <CookieConsentProvider>
          <AuthProvider>
            <BusinessSettingsProvider>
              <CartProvider>
                <AppShell />
              </CartProvider>
            </BusinessSettingsProvider>
          </AuthProvider>
        </CookieConsentProvider>
      </RouterProvider>
    </ErrorBoundary>
  );
}
