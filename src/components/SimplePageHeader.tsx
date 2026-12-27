import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Search, ShoppingCart, X } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { AppView } from '../types/marketplace';
import { OnlineStatusDot } from './OfflineCenter';
import { ModeSwitcherToggle } from './ModeSwitcherToggle';

function getPageTitle(view: AppView, categoryName?: string, websiteName = 'ABBASIHUB'): string {
  switch (view) {
    case 'category':
      return categoryName || 'Categories';
    case 'product':
      return 'Product Details';
    case 'seller-store':
      return 'Storefront';
    case 'cart':
      return 'Cart';
    case 'checkout':
      return 'Checkout';
    case 'seller-onboarding':
      return 'Seller Registration';
    case 'seller-dashboard':
      return 'Seller Account';
    case 'account':
      return 'Buyer Account';
    case 'videos':
      return 'Videos';
    case 'buyer-requests':
      return 'I Want This';
    case 'wishlist':
      return 'Wishlist';
    case 'compare':
      return 'Compare';
    case 'track-order':
      return 'My Orders';
    case 'support':
      return 'Help & Support';
    case 'settings':
      return 'Settings';
    case 'login':
      return 'Login';
    case 'signup':
      return 'Create Account';
    case 'forgot-password':
      return 'Forgot Password';
    default:
      return websiteName;
  }
}

export const SimplePageHeader: React.FC<{ onHeightChange?: (height: number) => void }> = ({
  onHeightChange,
}) => {
  const {
    view,
    categories,
    selectedCategoryId,
    searchQuery,
    setSearchQuery,
    cartCount,
    firebaseUser,
    isAdmin,
    hasSellerRole,
    activeMode,
    demoMode,
    navigate,
    goBack,
    translateCat,
  } = useMarketplace();
  const { websiteName } = useSiteConfig();
  const [searchOpen, setSearchOpen] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const isSellerView = Boolean(firebaseUser) && ((activeMode === 'seller' && hasSellerRole) || view === 'seller-onboarding');

  useEffect(() => {
    if (!onHeightChange) return;
    const el = headerRef.current;
    if (!el) return;
    const report = () => {
      onHeightChange(Math.ceil(el.getBoundingClientRect().height));
    };
    report();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onHeightChange, isSellerView, searchOpen]);

  const currentCat =
    view === 'category' &&
    selectedCategoryId !== 'all' &&
    selectedCategoryId !== 'deals' &&
    selectedCategoryId !== 'bestsellers' &&
    selectedCategoryId !== 'new'
      ? categories.find((c) => c.id === selectedCategoryId)
      : undefined;

  const title = getPageTitle(
    view,
    view === 'category'
      ? selectedCategoryId === 'deals'
        ? "Today's Deals"
        : selectedCategoryId === 'bestsellers'
          ? 'Best Sellers'
          : selectedCategoryId === 'new'
            ? 'New Arrivals'
            : currentCat
              ? translateCat(currentCat.id, currentCat.name)
              : 'Categories'
      : undefined,
    websiteName,
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchOpen(false);
    navigate('category', { categoryId: 'all', searchQuery });
  };

  return (
    <header
      ref={headerRef}
      className="fixed top-0 left-0 right-0 z-40 bg-white border-b border-slate-200 shadow-2xs"
    >
      <div className="max-w-[1400px] mx-auto h-14 px-3 sm:px-6 flex items-center justify-between gap-2">
        {searchOpen && !isSellerView ? (
          <form onSubmit={handleSubmit} className="flex items-center gap-2 w-full">
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              aria-label="Close search"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products..."
              className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-900 outline-none focus:border-[#0B5ED7]"
            />
            <button
              type="submit"
              className="h-9 px-3.5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              Go
            </button>
          </form>
        ) : (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => (activeMode === 'seller' && hasSellerRole ? navigate('seller-dashboard') : goBack())}
                aria-label="Go back"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h1 className="font-display font-bold text-base sm:text-lg text-slate-900 truncate">
                {title}
              </h1>
              {!firebaseUser && (
                <span
                  data-no-translate="true"
                  className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider shrink-0 bg-blue-100 text-[#0B5ED7]"
                >
                  BUYER
                </span>
              )}
              {demoMode && (
                <span
                  data-no-translate="true"
                  className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider shrink-0"
                >
                  DEMO MODE
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <OnlineStatusDot className="me-0.5 sm:me-1" />
              {firebaseUser && !isAdmin && <ModeSwitcherToggle compact />}
              {!isSellerView && (
                <>
                  <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    aria-label="Search"
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
                  >
                    <Search className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('cart')}
                    aria-label="Cart"
                    className="relative w-9 h-9 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
                  >
                    <ShoppingCart className="w-5 h-5" />
                    {cartCount > 0 && (
                      <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {cartCount}
                      </span>
                    )}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </header>
  );
};

