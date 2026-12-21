import React, { useState } from 'react';
import { CheckCircle2, Clock, Info, XCircle } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MarketplaceProvider, useMarketplace } from './context/MarketplaceContext';
import { SiteConfigProvider, useSiteConfig } from './context/SiteConfigContext';
import { Header } from './components/Header';
import { SimplePageHeader } from './components/SimplePageHeader';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { QuickViewModal } from './components/QuickViewModal';
import { OfflineDownloadModal, OfflineStatusBanner } from './components/OfflineCenter';
import { HomePage } from './pages/HomePage';
import { CategoryPage } from './pages/CategoryPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { SellerStorefrontPage } from './pages/SellerStorefrontPage';
import { CartCheckoutPage } from './pages/CartCheckoutPage';
import { SellerOnboardingPage } from './pages/SellerOnboardingPage';
import { SellerDashboardPage } from './pages/SellerDashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import {
  AccountPage,
  ComparePage,
  SupportPage,
  TrackOrderPage,
  WishlistPage,
} from './pages/BuyerHubPages';
import { SettingsPage } from './pages/SettingsPage';
import { ForgotPasswordPage, LoginPage, SignUpPage } from './pages/AuthPages';

const MarketplaceShell: React.FC = () => {
  const { view, toast, darkMode, firebaseUser, isAdmin, hasSellerRole, sellerStatus } = useMarketplace();
  const { config } = useSiteConfig();
  const [homeHeaderHeight, setHomeHeaderHeight] = useState<number>(148);
  const [simpleHeaderHeight, setSimpleHeaderHeight] = useState<number>(56);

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
  const isStandaloneRoleShell = isStandaloneAdmin || isStandaloneSeller;
  const isHomePage = view === 'home';

  return (
    <div
      className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col text-slate-900 dark:text-slate-100"
      style={{ backgroundColor: darkMode ? '#0B1120' : config.theme.backgroundColor || '#F4F6F9' }}
    >
      {!isStandaloneRoleShell && (
        isHomePage ? (
          <Header onHeightChange={setHomeHeaderHeight} />
        ) : (
          <SimplePageHeader onHeightChange={setSimpleHeaderHeight} />
        )
      )}

      <main
        className={`flex-1 ${!isStandaloneRoleShell ? (isHomePage ? '' : 'pb-20') : ''}`}
        style={
          isStandaloneRoleShell
            ? undefined
            : { paddingTop: isHomePage ? `${homeHeaderHeight}px` : `${simpleHeaderHeight}px` }
        }
      >
        {Boolean(firebaseUser) && !isAdmin && !hasSellerRole && sellerStatus === 'pending' && (
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 pt-3">
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-amber-900">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Your Seller Request is Pending - Waiting for Admin Approval</span>
            </div>
          </div>
        )}
        {renderView()}
      </main>

      {!isStandaloneRoleShell && isHomePage && <Footer />}
      {!isStandaloneRoleShell && <MobileBottomNav />}
      {!isStandaloneRoleShell && <QuickViewModal />}
      <OfflineStatusBanner />
      <OfflineDownloadModal />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 left-4 right-4 sm:left-auto z-50 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-start gap-2.5 sm:max-w-sm ${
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
