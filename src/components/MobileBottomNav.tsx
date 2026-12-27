import React from 'react';
import {
  Grid2X2,
  Home,
  LayoutDashboard,
  Package,
  Play,
  PlusCircle,
  ShoppingBag,
  ShoppingCart,
  Store,
  User,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  BUYER_BOTTOM_NAV_IDS,
  BottomNavRole,
  SELLER_BOTTOM_NAV_IDS,
  resolveBottomNavRole,
} from '../lib/roleRouting';
import { SellerNavTab } from '../types/marketplace';

export { BUYER_BOTTOM_NAV_IDS, SELLER_BOTTOM_NAV_IDS, resolveBottomNavRole };
export type { BottomNavRole };

const SELLER_ACCOUNT_SECTION_TABS: SellerNavTab[] = [
  'account',
  'inventory',
  'reports',
  'analytics',
  'payouts',
  'wallet',
  'transactions',
  'payout-history',
  'reviews',
  'feedback',
  'shipping',
  'settings',
  'verification',
  'team',
  'support',
  'notifications',
];

interface BottomNavItemConfig {
  id: string;
  label: string;
  ariaLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  active: boolean;
  badge?: number;
  badgeTone?: 'blue' | 'red';
  raised?: boolean;
}

const BottomNavBarShell: React.FC<{
  ariaLabel: string;
  items: BottomNavItemConfig[];
}> = ({ ariaLabel, items }) => (
  <nav
    aria-label={ariaLabel}
    className="min-[769px]:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] pb-[env(safe-area-inset-bottom)]"
  >
    <div className="max-w-3xl mx-auto h-16 px-1 sm:px-4 grid grid-cols-5 items-center">
      {items.map((item) => {
        const Icon = item.icon;
        const badgeValue = item.badge && item.badge > 0 ? item.badge : 0;
        const badgeBg = item.badgeTone === 'blue' ? 'bg-[#0B5ED7]' : 'bg-red-600';
        if (item.raised) {
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.ariaLabel}
              aria-current={item.active ? 'page' : undefined}
              onClick={item.onClick}
              className="relative flex flex-col items-center justify-end min-w-0 w-full h-full pb-1.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50 rounded-lg group"
            >
              <span
                className={`absolute -top-[18px] left-1/2 -translate-x-1/2 w-[52px] h-[52px] rounded-full border-[3px] border-white bg-gradient-to-br from-pink-500 via-fuchsia-500 to-purple-600 flex items-center justify-center transition-all duration-200 ${
                  item.active
                    ? 'shadow-[0_0_24px_rgba(236,72,153,0.8),0_0_38px_rgba(147,51,234,0.65)] ring-2 ring-pink-300/70 scale-[1.03]'
                    : 'shadow-[0_6px_16px_rgba(192,38,211,0.4)] group-hover:brightness-110'
                }`}
              >
                <Icon className="w-5 h-5 text-white fill-white ml-0.5 shrink-0" />
              </span>
              <span
                className={`text-[10px] sm:text-[11px] leading-none truncate max-w-full ${
                  item.active
                    ? 'text-fuchsia-600 dark:text-pink-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-800 dark:group-hover:text-slate-200 font-medium'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        }
        return (
          <button
            key={item.id}
            type="button"
            aria-label={badgeValue > 0 ? `${item.ariaLabel} (${badgeValue})` : item.ariaLabel}
            aria-current={item.active ? 'page' : undefined}
            onClick={item.onClick}
            className={`relative flex flex-col items-center justify-center min-w-0 w-full min-h-[44px] h-full px-1 gap-0.5 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5ED7]/40 rounded-lg ${
              item.active
                ? 'text-[#0B5ED7] font-semibold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium'
            }`}
          >
            {item.active && (
              <span
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-[#0B5ED7]"
              />
            )}
            <span className="relative inline-flex items-center justify-center">
              <Icon className="w-5 h-5 shrink-0" />
              {badgeValue > 0 && (
                <span
                  aria-hidden="true"
                  className={`absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full ${badgeBg} text-white text-[9px] font-bold flex items-center justify-center tabular-nums ring-2 ring-white dark:ring-slate-900`}
                >
                  {badgeValue > 99 ? '99+' : badgeValue}
                </span>
              )}
            </span>
            <span className="text-[10px] sm:text-[11px] leading-tight truncate max-w-full">
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  </nav>
);

export const BuyerBottomNav: React.FC = () => {
  const { view, navigate, cartCount, unreadNotificationsCount } = useMarketplace();

  const items: BottomNavItemConfig[] = [
    {
      id: 'home',
      label: 'Home',
      ariaLabel: 'Home',
      icon: Home,
      onClick: () => navigate('home'),
      active: view === 'home',
    },
    {
      id: 'categories',
      label: 'Categories',
      ariaLabel: 'Categories',
      icon: Grid2X2,
      onClick: () => navigate('category', { categoryId: 'all' }),
      active: view === 'category',
    },
    {
      id: 'videos',
      label: 'Videos',
      ariaLabel: 'Videos',
      icon: Play,
      onClick: () => navigate('videos'),
      active: view === 'videos',
      raised: true,
    },
    {
      id: 'cart',
      label: 'Cart',
      ariaLabel: 'Cart',
      icon: ShoppingCart,
      onClick: () => navigate('cart'),
      active: view === 'cart' || view === 'checkout',
      badge: cartCount,
      badgeTone: 'red',
    },
    {
      id: 'account',
      label: 'Account',
      ariaLabel: 'Buyer Account',
      icon: User,
      onClick: () => navigate('account', { accountSection: 'menu' }),
      active:
        view === 'account' ||
        view === 'track-order' ||
        view === 'support' ||
        view === 'settings',
      badge: unreadNotificationsCount,
      badgeTone: 'red',
    },
  ];

  return <BottomNavBarShell ariaLabel="Buyer Bottom Navigation" items={items} />;
};

export const SellerBottomNav: React.FC = () => {
  const {
    view,
    sellerActiveTab,
    openSellerTab,
    sellerPendingOrdersCount,
    unreadNotificationsCount,
  } = useMarketplace();

  const isSellerAccountGroupActive =
    (view === 'seller-dashboard' && SELLER_ACCOUNT_SECTION_TABS.includes(sellerActiveTab)) ||
    view === 'seller-store' ||
    view === 'settings' ||
    view === 'support';

  const items: BottomNavItemConfig[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      ariaLabel: 'Seller Dashboard',
      icon: LayoutDashboard,
      onClick: () => openSellerTab('overview'),
      active: view === 'seller-dashboard' && sellerActiveTab === 'overview',
    },
    {
      id: 'products',
      label: 'Products',
      ariaLabel: 'Seller Products',
      icon: Package,
      onClick: () => openSellerTab('products'),
      active: view === 'seller-dashboard' && sellerActiveTab === 'products',
    },
    {
      id: 'add-product',
      label: 'Add Product',
      ariaLabel: 'Add Product',
      icon: PlusCircle,
      onClick: () => openSellerTab('add-product'),
      active: view === 'seller-dashboard' && sellerActiveTab === 'add-product',
    },
    {
      id: 'orders',
      label: 'Orders',
      ariaLabel: 'Seller Orders',
      icon: ShoppingBag,
      onClick: () => openSellerTab('orders'),
      active: view === 'seller-dashboard' && sellerActiveTab === 'orders',
      badge: sellerPendingOrdersCount,
      badgeTone: 'red',
    },
    {
      id: 'account',
      label: 'Account',
      ariaLabel: 'Seller Account',
      icon: Store,
      onClick: () => openSellerTab('account'),
      active: isSellerAccountGroupActive,
      badge: unreadNotificationsCount,
      badgeTone: 'red',
    },
  ];

  return <BottomNavBarShell ariaLabel="Seller Bottom Navigation" items={items} />;
};

export const MobileBottomNav: React.FC = () => {
  const { isAdmin, view, activeMode, hasSellerRole } = useMarketplace();
  const role = resolveBottomNavRole({ isAdmin, view, activeMode, hasSellerRole });

  if (role === 'none') return null;
  if (role === 'seller') return <SellerBottomNav />;
  return <BuyerBottomNav />;
};
