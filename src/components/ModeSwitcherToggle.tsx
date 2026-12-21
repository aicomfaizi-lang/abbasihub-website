import React from 'react';
import { ShoppingBag, Store } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';

interface Props {
  active?: 'buyer' | 'seller';
  tone?: 'dark' | 'light';
  compact?: boolean;
}

/**
 * Top Toggle [ Buyer Mode | Seller Mode ]
 * Shown ONLY when the signed-in user has BOTH 'buyer' and 'seller' roles.
 * Super Admin is strictly separate and never sees this toggle.
 */
export const ModeSwitcherToggle: React.FC<Props> = ({
  active,
  tone = 'light',
  compact = false,
}) => {
  const { isDualRole, activeMode, switchMode } = useMarketplace();
  if (!isDualRole) return null;

  const current = active || activeMode;

  const containerCls =
    tone === 'dark'
      ? 'bg-white/10 border-white/20'
      : 'bg-slate-100 border-slate-200';

  const inactiveCls =
    tone === 'dark'
      ? 'text-blue-100 hover:text-white'
      : 'text-slate-600 hover:text-slate-900';

  const activeBuyerCls =
    tone === 'dark'
      ? 'bg-white text-[#0B5ED7] shadow-xs'
      : 'bg-[#0B5ED7] text-white shadow-xs';

  const activeSellerCls =
    tone === 'dark'
      ? 'bg-emerald-400 text-[#0F2942] shadow-xs'
      : 'bg-emerald-600 text-white shadow-xs';

  return (
    <div
      role="tablist"
      aria-label="Account Mode Switcher"
      className={`inline-flex items-center p-0.5 rounded-xl border ${containerCls} shrink-0`}
    >
      <button
        type="button"
        role="tab"
        aria-selected={current === 'buyer'}
        onClick={() => switchMode('buyer')}
        className={`inline-flex items-center gap-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
          compact ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-xs'
        } ${current === 'buyer' ? activeBuyerCls : inactiveCls}`}
      >
        <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
        <span>Buyer Mode</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={current === 'seller'}
        onClick={() => switchMode('seller')}
        className={`inline-flex items-center gap-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
          compact ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-xs'
        } ${current === 'seller' ? activeSellerCls : inactiveCls}`}
      >
        <Store className="w-3.5 h-3.5 shrink-0" />
        <span>Seller Mode</span>
      </button>
    </div>
  );
};
