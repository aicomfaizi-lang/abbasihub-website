import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, Clock, ShoppingBag, Store } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';

interface ModeSwitcherToggleProps {
  tone?: 'light' | 'dark';
  compact?: boolean;
  variant?: 'dropdown' | 'panel';
  onAfterSelect?: () => void;
}

/**
 * Compact, accessible Buyer / Seller Mode Switcher for ABBASIHUB headers & mobile drawers.
 * - Buyer Mode: crisp Blue theme (#0B5ED7) with ShoppingBag icon
 * - Seller Mode: professional Dark Blue theme (#0B1F3A) with Store icon
 * - Shows a Checkmark next to the currently active mode
 * - Unregistered buyers see "Become a Seller / Register as Seller" instead of full Seller Mode
 */
export const ModeSwitcherToggle: React.FC<ModeSwitcherToggleProps> = ({
  tone = 'light',
  compact = false,
  variant = 'dropdown',
  onAfterSelect,
}) => {
  const {
    firebaseUser,
    isAdmin,
    hasSellerRole,
    sellerStatus,
    activeMode,
    switchMode,
    navigate,
  } = useMarketplace();
  const { websiteName } = useSiteConfig();

  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!firebaseUser || isAdmin) {
    return null;
  }

  const isSellerModeActive = activeMode === 'seller' && hasSellerRole;

  const handleSelectBuyer = () => {
    setOpen(false);
    switchMode('buyer');
    onAfterSelect?.();
  };

  const handleSelectSeller = () => {
    setOpen(false);
    if (hasSellerRole) {
      switchMode('seller');
    } else {
      navigate('seller-onboarding');
    }
    onAfterSelect?.();
  };

  // Full-width responsive panel variant for mobile navigation drawers
  if (variant === 'panel') {
    return (
      <div
        data-no-translate="true"
        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 p-2 space-y-1.5"
      >
        <div className="px-2 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Switch Workspace Mode
        </div>

        <button
          type="button"
          onClick={handleSelectBuyer}
          aria-pressed={!isSellerModeActive}
          className={`w-full px-3 py-2.5 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
            !isSellerModeActive
              ? 'bg-[#0B5ED7] text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-blue-50/60'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                !isSellerModeActive
                  ? 'bg-white/20 text-white'
                  : 'bg-[#0B5ED7]/10 text-[#0B5ED7]'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-bold leading-tight truncate">Buyer Mode</span>
              <span
                className={`block text-[10px] leading-tight truncate ${
                  !isSellerModeActive ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Shop, Cart, Orders &amp; Wallet
              </span>
            </span>
          </span>
          {!isSellerModeActive && <Check className="w-4 h-4 shrink-0" />}
        </button>

        <button
          type="button"
          onClick={handleSelectSeller}
          aria-pressed={isSellerModeActive}
          className={`w-full px-3 py-2.5 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
            isSellerModeActive
              ? 'bg-[#0B1F3A] text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                isSellerModeActive
                  ? 'bg-white/15 text-white'
                  : 'bg-[#0B1F3A] text-white'
              }`}
            >
              {sellerStatus === 'pending' && !hasSellerRole ? (
                <Clock className="w-4 h-4 text-amber-300" />
              ) : (
                <Store className="w-4 h-4" />
              )}
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-bold leading-tight truncate">
                {hasSellerRole
                  ? 'Seller Mode'
                  : sellerStatus === 'pending'
                    ? 'Seller Application Pending'
                    : sellerStatus === 'rejected'
                      ? 'Seller Application Rejected'
                      : 'Become a Seller'}
              </span>
              <span
                className={`block text-[10px] leading-tight truncate ${
                  isSellerModeActive ? 'text-blue-200' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {hasSellerRole
                  ? 'Dashboard, Products, Orders & Wallet'
                  : sellerStatus === 'pending'
                    ? 'Awaiting Admin Approval'
                    : sellerStatus === 'rejected'
                      ? 'View feedback & re-apply'
                      : `Register as Seller on ${websiteName}`}
              </span>
            </span>
          </span>
          {isSellerModeActive ? (
            <Check className="w-4 h-4 shrink-0" />
          ) : (
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          )}
        </button>
      </div>
    );
  }

  // Trigger styles for Header / Top Bar dropdown
  const triggerClass = isSellerModeActive
    ? tone === 'dark'
      ? 'bg-[#0B1F3A] hover:bg-[#08172C] text-white border border-white/25 shadow-xs'
      : 'bg-[#0B1F3A] hover:bg-[#102D55] text-white border border-[#0B1F3A] shadow-xs'
    : tone === 'dark'
      ? 'bg-white text-[#0B5ED7] hover:bg-blue-50 border border-white shadow-xs'
      : 'bg-[#0B5ED7] hover:bg-[#094BB0] text-white border border-[#0B5ED7] shadow-xs';

  return (
    <div ref={rootRef} data-no-translate="true" className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Active mode: ${isSellerModeActive ? 'Seller Mode' : 'Buyer Mode'}. Switch mode`}
        className={`h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-lg inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B5ED7] ${triggerClass}`}
      >
        {isSellerModeActive ? (
          <Store className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
        ) : (
          <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
        )}
        <span className={compact ? 'hidden sm:inline' : 'hidden min-[380px]:inline'}>
          {isSellerModeActive ? 'Seller Mode' : 'Buyer Mode'}
        </span>
        <span className={compact ? 'sm:hidden' : 'min-[380px]:hidden'}>
          {isSellerModeActive ? 'Seller' : 'Buyer'}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Switch between Buyer and Seller Mode"
          className="absolute end-0 top-10 sm:top-11 w-64 sm:w-72 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 z-50 text-slate-900 dark:text-slate-100"
        >
          <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Account Mode
          </div>

          {/* Buyer Mode Option (Blue Theme + ShoppingBag + Checkmark when active) */}
          <button
            type="button"
            role="menuitemradio"
            aria-checked={!isSellerModeActive}
            onClick={handleSelectBuyer}
            className={`w-full px-2.5 py-2.5 rounded-lg flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
              !isSellerModeActive
                ? 'bg-[#EBF3FF] dark:bg-blue-950/60 text-[#0B5ED7] dark:text-blue-300'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  !isSellerModeActive
                    ? 'bg-[#0B5ED7] text-white'
                    : 'bg-blue-50 dark:bg-blue-900/40 text-[#0B5ED7]'
                }`}
              >
                <ShoppingBag className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold leading-tight truncate">Buyer Mode</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight truncate mt-0.5">
                  Shop, Cart, Orders &amp; Wallet
                </div>
              </div>
            </div>
            {!isSellerModeActive && (
              <span className="w-5 h-5 rounded-full bg-[#0B5ED7] text-white flex items-center justify-center shrink-0">
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
            )}
          </button>

          {/* Seller Mode Option (Dark Blue Theme + Store + Checkmark when active) OR Become a Seller */}
          <button
            type="button"
            role="menuitemradio"
            aria-checked={isSellerModeActive}
            onClick={handleSelectSeller}
            className={`w-full mt-1 px-2.5 py-2.5 rounded-lg flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
              isSellerModeActive
                ? 'bg-[#0B1F3A] text-white'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  isSellerModeActive
                    ? 'bg-white/15 text-white'
                    : 'bg-[#0B1F3A] text-white'
                }`}
              >
                {sellerStatus === 'pending' && !hasSellerRole ? (
                  <Clock className="w-4 h-4 text-amber-300" />
                ) : (
                  <Store className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold leading-tight truncate">
                  {hasSellerRole
                    ? 'Seller Mode'
                    : sellerStatus === 'pending'
                      ? 'Seller Pending Approval'
                      : sellerStatus === 'rejected'
                        ? 'Seller App Rejected'
                        : 'Become a Seller'}
                </div>
                <div
                  className={`text-[11px] leading-tight truncate mt-0.5 ${
                    isSellerModeActive
                      ? 'text-blue-200'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {hasSellerRole
                    ? 'Dashboard, Products & Inventory'
                    : sellerStatus === 'pending'
                      ? 'View application status'
                      : sellerStatus === 'rejected'
                        ? 'View feedback & re-apply'
                        : 'Register as Seller · Open Store'}
                </div>
              </div>
            </div>
            {isSellerModeActive ? (
              <span className="w-5 h-5 rounded-full bg-white text-[#0B1F3A] flex items-center justify-center shrink-0">
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
            ) : (
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
          </button>
        </div>
      )}
    </div>
  );
};
