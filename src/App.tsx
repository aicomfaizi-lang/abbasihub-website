import React, { Suspense, lazy, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Info, XCircle } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MarketplaceProvider, useMarketplace } from './context/MarketplaceContext';
import { SiteConfigProvider, useSiteConfig } from './context/SiteConfigContext';
import { Header } from './components/Header';
import { SimplePageHeader } from './components/SimplePageHeader';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { QuickViewModal } from './components/QuickViewModal';
import { OfflineDownloadModal } from './components/OfflineCenter';
import { HomePage } from './pages/HomePage';

const loadCategoryPage = () =>
  import('./pages/CategoryPage').then((m) => ({ default: m.CategoryPage }));
const loadProductDetailPage = () =>
  import('./pages/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage }));
const loadSellerStorefrontPage = () =>
  import('./pages/SellerStorefrontPage').then((m) => ({ default: m.SellerStorefrontPage }));
const loadCartCheckoutPage = () =>
  import('./pages/CartCheckoutPage').then((m) => ({ default: m.CartCheckoutPage }));
const loadSellerOnboardingPage = () =>
  import('./pages/SellerOnboardingPage').then((m) => ({ default: m.SellerOnboardingPage }));
const loadSellerDashboardPage = () =>
  import('./pages/SellerDashboardPage').then((m) => ({ default: m.SellerDashboardPage }));
const loadAdminDashboardPage = () =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }));
const loadBuyerHubPages = () => import('./pages/BuyerHubPages');
const loadSettingsPage = () =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }));
const loadAuthPages = () => import('./pages/AuthPages');

const CategoryPage = lazy(loadCategoryPage);
const ProductDetailPage = lazy(loadProductDetailPage);
const SellerStorefrontPage = lazy(loadSellerStorefrontPage);
const CartCheckoutPage = lazy(loadCartCheckoutPage);
const SellerOnboardingPage = lazy(loadSellerOnboardingPage);
const SellerDashboardPage = lazy(loadSellerDashboardPage);
const AdminDashboardPage = lazy(loadAdminDashboardPage);
const AccountPage = lazy(() => loadBuyerHubPages().then((m) => ({ default: m.AccountPage })));
const loadVideosPage = () =>
  import('./pages/VideosPage').then((m) => ({ default: m.VideosPage }));
const VideosPage = lazy(loadVideosPage);
const loadMujheYeChahiyePage = () =>
  import('./pages/MujheYeChahiyePage').then((m) => ({ default: m.MujheYeChahiyePage }));
const MujheYeChahiyePage = lazy(loadMujheYeChahiyePage);
const WishlistPage = lazy(() => loadBuyerHubPages().then((m) => ({ default: m.WishlistPage })));
const ComparePage = lazy(() => loadBuyerHubPages().then((m) => ({ default: m.ComparePage })));
const TrackOrderPage = lazy(() => loadBuyerHubPages().then((m) => ({ default: m.TrackOrderPage })));
const SupportPage = lazy(() => loadBuyerHubPages().then((m) => ({ default: m.SupportPage })));
const SettingsPage = lazy(loadSettingsPage);
const LoginPage = lazy(() => loadAuthPages().then((m) => ({ default: m.LoginPage })));
const SignUpPage = lazy(() => loadAuthPages().then((m) => ({ default: m.SignUpPage })));
const ForgotPasswordPage = lazy(() =>
  loadAuthPages().then((m) => ({ default: m.ForgotPasswordPage })),
);

import { BrandLogoMark } from './components/BrandLogoMark';

const RouteLoadingFallback: React.FC = () => {
  const { websiteName } = useSiteConfig();
  return (
    <div className="min-h-[55vh] flex flex-col items-center justify-center gap-3 px-4 py-16">
      <div className="flex items-center gap-2.5">
        <BrandLogoMark className="w-10 h-10 rounded-xl" textClassName="text-lg font-display font-extrabold" />
        <span className="font-display font-extrabold text-lg text-slate-900 tracking-tight">
          {websiteName}
        </span>
      </div>
      <div className="w-7 h-7 rounded-full border-3 border-[#0B5ED7]/20 border-t-[#0B5ED7] animate-spin" />
      <span className="text-xs font-medium text-slate-500">Loading {websiteName}...</span>
    </div>
  );
};

const MarketplaceShell: React.FC = () => {
  const { view, toast, darkMode, firebaseUser, isAdmin, hasSellerRole, sellerStatus, networkStatus } =
    useMarketplace();
  const { config } = useSiteConfig();
  const [homeHeaderHeight, setHomeHeaderHeight] = useState<number>(148);
  const [simpleHeaderHeight, setSimpleHeaderHeight] = useState<number>(56);

  // Quietly warm lazy route chunks while online so navigating works seamlessly offline.
  useEffect(() => {
    if (networkStatus === 'offline' || typeof window === 'undefined') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const prefetchCoreRoutes = () => {
      const loaders: Array<() => Promise<unknown>> = [
        loadCategoryPage,
        loadProductDetailPage,
        loadSellerStorefrontPage,
        loadCartCheckoutPage,
        loadBuyerHubPages,
        loadVideosPage,
        loadMujheYeChahiyePage,
        loadSettingsPage,
        loadAuthPages,
        loadSellerOnboardingPage,
      ];
      if (hasSellerRole) loaders.push(loadSellerDashboardPage);
      if (isAdmin) loaders.push(loadAdminDashboardPage);

      for (const load of loaders) {
        void load().catch(() => {});
      }
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(prefetchCoreRoutes, { timeout: 3000 });
      return () => {
        win.cancelIdleCallback?.(id);
      };
    }

    const timer = window.setTimeout(prefetchCoreRoutes, 1500);
    return () => window.clearTimeout(timer);
  }, [networkStatus, hasSellerRole, isAdmin]);

  const renderView = () => {
    switch (view) {
      case 'home':
        return <HomePage />;
      case 'category':
        return <CategoryPage />;
      case 'product':
        return <ProductDetailPage />;
      case 'seller-store':
        return <SellerStorefrontPage />;
      case 'cart':
        return <CartCheckoutPage mode="cart" />;
      case 'checkout':
        return <CartCheckoutPage mode="checkout" />;
      case 'seller-onboarding':
        return <SellerOnboardingPage />;
      case 'seller-dashboard':
        return <SellerDashboardPage />;
      case 'admin-dashboard':
        return <AdminDashboardPage />;
      case 'account':
        return <AccountPage />;
      case 'videos':
        return <VideosPage />;
      case 'buyer-requests':
        return <MujheYeChahiyePage />;
      case 'wishlist':
        return <WishlistPage />;
      case 'compare':
        return <ComparePage />;
      case 'track-order':
        return <TrackOrderPage />;
      case 'support':
        return <SupportPage />;
      case 'settings':
        return <SettingsPage />;
      case 'login':
        return <LoginPage />;
      case 'signup':
        return <SignUpPage />;
      case 'forgot-password':
        return <ForgotPasswordPage />;
      default:
        return <HomePage />;
    }
  };

  const isStandaloneAdmin = view === 'admin-dashboard';
  const isStandaloneSeller = view === 'seller-dashboard';
  const isVideosPage = view === 'videos';
  const isStandaloneRoleShell = isStandaloneAdmin || isStandaloneSeller;
  const isHomePage = view === 'home';

  return (
    <div
      className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col text-slate-900 dark:text-slate-100"
      style={{
        backgroundColor: isVideosPage
          ? '#000000'
          : darkMode
            ? '#0B1120'
            : config.theme.backgroundColor || '#F4F6F9',
      }}
    >
      {!isStandaloneRoleShell && !isVideosPage && (
        isHomePage ? (
          <Header onHeightChange={setHomeHeaderHeight} />
        ) : (
          <SimplePageHeader onHeightChange={setSimpleHeaderHeight} />
        )
      )}

      <main
        className={`flex-1 ${!isStandaloneAdmin && !isVideosPage ? 'pb-24 min-[769px]:pb-0' : ''}`}
        style={
          isStandaloneRoleShell || isVideosPage
            ? undefined
            : { paddingTop: isHomePage ? `${homeHeaderHeight}px` : `${simpleHeaderHeight}px` }
        }
      >
        {Boolean(firebaseUser) &&
          !isAdmin &&
          !hasSellerRole &&
          sellerStatus === 'pending' &&
          view !== 'seller-onboarding' && (
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 pt-3">
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-amber-900">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Your Seller Request is Pending - Waiting for Admin Approval</span>
            </div>
          </div>
        )}
        <Suspense fallback={<RouteLoadingFallback />}>{renderView()}</Suspense>
      </main>

      {!isStandaloneRoleShell && isHomePage && <Footer />}
      {!isStandaloneAdmin && <MobileBottomNav />}
      {!isStandaloneRoleShell && <QuickViewModal />}
      <OfflineDownloadModal />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 min-[769px]:bottom-6 left-4 right-4 sm:left-auto z-50 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-start gap-2.5 sm:max-w-sm ${
            toast.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : toast.type === 'info'
              ? 'bg-slate-900 border-slate-800 text-white'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {toast.type === 'error' ? (
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : toast.type === 'info' ? (
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="min-w-0 break-words">{toast.text}</span>
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <SiteConfigProvider>
        <MarketplaceProvider>
          <MarketplaceShell />
        </MarketplaceProvider>
      </SiteConfigProvider>
    </ErrorBoundary>
  );
}
