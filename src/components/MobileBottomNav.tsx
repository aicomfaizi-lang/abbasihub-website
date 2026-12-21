import React from 'react';
import { Grid2X2, Heart, Home, ShoppingCart, Store, Wallet } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';

export const MobileBottomNav: React.FC = () => {
  const { view, navigate, cartCount, wishlist, isSellerAccount, switchMode, t, ap } = useMarketplace();

  const items = [
    {
      id: 'home',
      label: t.home,
      icon: Home,
      onClick: () => navigate('home'),
      active: view === 'home',
    },
    {
      id: 'cats',
      label: t.categories,
      icon: Grid2X2,
      onClick: () => navigate('category', { categoryId: 'all' }),
      active: view === 'category',
    },
    {
      id: 'cart',
      label: t.cart,
      icon: ShoppingCart,
      onClick: () => navigate('cart'),
      active: view === 'cart' || view === 'checkout',
      badge: cartCount,
    },
    isSellerAccount
      ? {
          id: 'sell',
          label: t.sell,
          icon: Store,
          onClick: () => switchMode('seller'),
          active: view === 'seller-dashboard',
        }
      : {
          id: 'wishlist',
          label: t.wishlist,
          icon: Heart,
          onClick: () => navigate('wishlist'),
          active: view === 'wishlist',
          badge: wishlist.length,
        },
    {
      id: 'acct',
      label: ap.buyerWallet.split(' ').slice(-1)[0] || ap.buyerWallet,
      ariaLabel: ap.buyerWallet,
      icon: Wallet,
      onClick: () => navigate('account'),
      active: view === 'account',
    },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 h-16 px-2 shadow-[0_-2px_10px_rgba(0,0,0,0.05)]">
      <div className="max-w-[1400px] mx-auto h-full flex items-center justify-around">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={'ariaLabel' in item ? item.ariaLabel : item.label}
              onClick={item.onClick}
              className={`relative flex flex-col items-center justify-center flex-1 min-w-0 px-0.5 h-full gap-0.5 text-[10px] sm:text-[11px] font-medium cursor-pointer transition-colors ${
                item.active ? 'text-[#0B5ED7]' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="truncate max-w-full">{item.label}</span>
              {Boolean(item.badge && item.badge > 0) && (
                <span className="absolute top-1.5 right-1/2 translate-x-4 w-4 h-4 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};

