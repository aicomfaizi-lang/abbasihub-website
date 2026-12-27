import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  GitCompareArrows,
  Headphones,
  Heart,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  Moon,
  Play,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Sun,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { COUNTRIES, CURRENCY_LIST, LANGUAGES } from '../data/localization';
import { CountryCode, CurrencyCode, LanguageCode } from '../types/marketplace';
import { formatPrice } from '../data/catalog';
import { ProductVisual } from './VisualAssets';
import { useSiteConfig } from '../context/SiteConfigContext';
import { OnlineStatusDot } from './OfflineCenter';
import { getMainProductImage } from '../lib/productImages';
import { BrandLogoMark } from './BrandLogoMark';
import { ModeSwitcherToggle } from './ModeSwitcherToggle';
import { LoginDropdown } from './LoginDropdown';
import { ALL_COUNTRIES } from '../lib/nearbyBazaar';
import { safeArray } from '../lib/safeArrays';

interface HeaderProps {
  onHeightChange?: (height: number) => void;
}

export const Header: React.FC<HeaderProps> = ({ onHeightChange }) => {
  const {
    navigate,
    categories,
    products,
    sellers,
    searchQuery,
    searchCategory,
    setSearchQuery,
    setSearchCategory,
    currency,
    setCurrency,
    autoDetectCurrency,
    formatCurrency,
    country,
    setCountry,
    language,
    setLanguage,
    t,
    ap,
    translateCat,
    detectedLocaleNote,
    firebaseUser,
    isAdmin,
    hasSellerRole,
    sellerStatus,
    activeMode,
    switchMode,
    logout,
    cartCount,
    wishlist,
    compareList,
    darkMode,
    toggleDarkMode,
    demoMode,
    showToast,
    cityList,
    selectedCountry,
    setSelectedCountry,
    selectedCity,
    setSelectedCity,
    setOnlyMyCity,
  } = useMarketplace();
  const { config, websiteName, websiteTagline, hasCustomTagline } = useSiteConfig();
  const headerRef = useRef<HTMLElement | null>(null);
  const logoHoldTimerRef = useRef<number | null>(null);
  const logoHoldTriggeredRef = useRef(false);

  const clearLogoHoldTimer = () => {
    if (logoHoldTimerRef.current !== null) {
      window.clearTimeout(logoHoldTimerRef.current);
      logoHoldTimerRef.current = null;
    }
  };

  useEffect(() => clearLogoHoldTimer, []);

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
  }, [onHeightChange, detectedLocaleNote]);

  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const safeWishlist = useMemo(() => safeArray(wishlist), [wishlist]);
  const safeCompareList = useMemo(() => safeArray(compareList), [compareList]);
  const safeCityList = useMemo(() => safeArray<string>(cityList), [cityList]);

  const activeCategories = useMemo(
    () => safeArray(categories).filter((c) => c.active !== false),
    [categories],
  );

  const suggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { prods: [], cats: [], stores: [] };
    return {
      prods: safeArray(products)
        .filter(
          (p) =>
            (p.title || '').toLowerCase().includes(q) ||
            (p.brand || '').toLowerCase().includes(q) ||
            (p.categoryName || '').toLowerCase().includes(q),
        )
        .slice(0, 5),
      cats: activeCategories
        .filter(
          (c) =>
            (c.name || '').toLowerCase().includes(q) ||
            translateCat(c.id, c.name).toLowerCase().includes(q),
        )
        .slice(0, 3),
      stores: safeArray(sellers).filter((s) => (s.storeName || '').toLowerCase().includes(q)).slice(0, 2),
    };
  }, [activeCategories, products, searchQuery, sellers, translateCat]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    navigate('category', { categoryId: searchCategory || 'all', searchQuery });
  };

  return (
    <header ref={headerRef} className="w-full bg-white shadow-sm fixed top-0 left-0 right-0 z-40">
      {/* Top Announcement Bar */}
      <div className="text-white text-xs" style={{ backgroundColor: config.theme.mainColor }}>
        <div className="max-w-[1400px] mx-auto px-3 sm:px-6 min-h-[36px] py-1 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1 overflow-hidden">
            <span className="flex items-center gap-1.5 whitespace-nowrap truncate font-medium text-[11px] sm:text-xs">
              <Truck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.freeShipping}</span>
            </span>
            <span className="hidden lg:flex items-center gap-1.5 whitespace-nowrap shrink-0 text-blue-100">
              <ShieldCheck className="w-3.5 h-3.5" />
              {t.secureShopping}
            </span>
            <button
              onClick={() => navigate('support')}
              className="hidden xl:flex items-center gap-1.5 whitespace-nowrap shrink-0 text-blue-100 hover:text-white cursor-pointer"
            >
              <Headphones className="w-3.5 h-3.5" />
              {t.support247}
            </button>
          </div>

          <div className="flex items-center gap-1 sm:gap-2.5 shrink-0 ms-auto">
            {demoMode && (
              <span
                data-no-translate="true"
                className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider shrink-0 shadow-2xs"
              >
                DEMO MODE
              </span>
            )}
            <button
              onClick={() => navigate('track-order')}
              className="hidden md:inline whitespace-nowrap hover:underline cursor-pointer"
            >
              {t.trackOrder}
            </button>

            {/* 30 Languages Selector */}
            <select
              aria-label="Language"
              data-no-translate="true"
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="bg-white/15 hover:bg-white/25 text-white rounded px-1.5 py-0.5 text-[11px] font-medium outline-none cursor-pointer max-w-[92px] sm:max-w-[116px]"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code} className="text-slate-900">
                  {lang.flag} {lang.nativeName}
                </option>
              ))}
            </select>

            {/* 30 Countries Selector (Auto-sets Currency) */}
            <select
              aria-label="Country"
              value={country}
              onChange={(e) => setCountry(e.target.value as CountryCode)}
              className="hidden sm:block bg-white/15 hover:bg-white/25 text-white rounded px-1.5 py-0.5 text-[11px] font-medium outline-none cursor-pointer max-w-[100px]"
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code} className="text-slate-900">
                  {c.flag} {c.name}
                </option>
              ))}
            </select>

            {/* 30 Currencies Selector (with Auto-Detect option) */}
            <select
              aria-label={ap.currency}
              data-no-translate="true"
              value={currency}
              onChange={(e) => {
                if (e.target.value === '__AUTO__') {
                  void autoDetectCurrency().then(() => showToast(ap.autoDetectedToast, 'info'));
                } else {
                  setCurrency(e.target.value as CurrencyCode);
                }
              }}
              className="bg-white/15 hover:bg-white/25 text-white rounded px-1.5 py-0.5 text-[11px] font-medium outline-none cursor-pointer max-w-[88px] sm:max-w-[106px]"
            >
              <option value="__AUTO__" className="text-slate-900 font-semibold">
                🌐 {ap.autoDetect}
              </option>
              {CURRENCY_LIST.map((cur) => (
                <option key={cur.code} value={cur.code} className="text-slate-900">
                  {cur.flag} {cur.code}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Header */}
      <div className="max-w-[1400px] mx-auto px-2.5 sm:px-6 py-2 sm:py-3 flex flex-wrap md:flex-nowrap items-center gap-2 sm:gap-4 md:gap-6">
        {/* Mobile Row 1 wrapper (keeps Menu + Logo + Name on left, Login/SignUp + Cart directly across on right) */}
        <div className="w-full flex items-center justify-between gap-1.5 sm:gap-3 flex-nowrap md:contents">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 md:order-1 md:shrink-0">
            {/* Mobile Menu Button */}
            <button
              aria-label="Open menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 sm:p-2 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Brand Logo (3-second press-and-hold opens Secret Admin Login) */}
            <button
              type="button"
              onPointerDown={(e) => {
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                clearLogoHoldTimer();
                logoHoldTriggeredRef.current = false;
                logoHoldTimerRef.current = window.setTimeout(() => {
                  logoHoldTimerRef.current = null;
                  logoHoldTriggeredRef.current = true;
                  navigate('admin-dashboard');
                }, 3000);
              }}
              onPointerUp={clearLogoHoldTimer}
              onPointerLeave={clearLogoHoldTimer}
              onPointerCancel={clearLogoHoldTimer}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => {
                if (logoHoldTriggeredRef.current) {
                  logoHoldTriggeredRef.current = false;
                  return;
                }
                navigate('home');
              }}
              className="flex items-center gap-1.5 sm:gap-2 min-w-0 cursor-pointer text-start select-none [touch-action:manipulation]"
            >
              <BrandLogoMark
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl"
                textClassName="text-base sm:text-xl font-display font-extrabold"
              />
              <div className="min-w-0">
                <div className="font-display font-extrabold text-sm sm:text-xl leading-none tracking-tight text-slate-900 truncate">
                  {websiteName === 'ABBASIHUB' ? (
                    <>
                      ABBASI<span style={{ color: config.theme.mainColor }}>HUB</span>
                    </>
                  ) : (
                    websiteName
                  )}
                </div>
                <div className="hidden sm:block text-[10px] text-slate-500 mt-0.5 leading-none max-w-[180px] truncate">
                  {hasCustomTagline ? websiteTagline : t.tagline}
                </div>
              </div>
              {!firebaseUser && (
                <span
                  data-no-translate="true"
                  className="hidden sm:inline-flex px-2 py-0.5 rounded-md bg-blue-100 text-[#0B5ED7] text-[10px] font-extrabold uppercase tracking-wider shrink-0"
                >
                  BUYER
                </span>
              )}
            </button>
          </div>

          {/* Action Icons (always aligned across from Logo & Name on mobile row 1) */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 ms-auto md:order-3">
            <OnlineStatusDot className="me-0.5 sm:me-2" />
            {/* After Login: Buyer / Seller Mode Switcher + Account Dropdown. Before Login: Single Login dropdown */}
            {!firebaseUser ? (
              <LoginDropdown />
            ) : (
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <ModeSwitcherToggle />
              <div className="relative">
              <button
                onClick={() => setShowAccountMenu((o) => !o)}
                className="flex items-center gap-1.5 px-2 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label={t.myAccount}
              >
                <User className="w-5 h-5 text-slate-700" />
                <div className="hidden xl:block text-start leading-tight">
                  <div className="text-[11px] text-slate-500">{t.account}</div>
                  <div className="text-xs font-semibold text-slate-900 flex items-center gap-0.5 max-w-[110px] truncate">
                    {firebaseUser.displayName?.split(' ')[0] || t.myAccount}
                    <ChevronDown className="w-3 h-3 shrink-0" />
                  </div>
                </div>
              </button>

            {showAccountMenu && firebaseUser && (
              <div
                onMouseLeave={() => setShowAccountMenu(false)}
                className="absolute end-0 top-12 w-56 bg-white rounded-xl border border-slate-200 shadow-lg py-2 z-50"
              >
                <div className="px-4 py-2 border-b border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {firebaseUser.displayName}
                    </div>
                    <span
                      data-no-translate="true"
                      className="px-1.5 py-0.5 rounded bg-blue-100 text-[#0B5ED7] text-[9px] font-extrabold uppercase shrink-0"
                    >
                      BUYER
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 truncate">{firebaseUser.email}</div>
                </div>
                <button
                  onClick={() => { setShowAccountMenu(false); navigate('account', { accountSection: 'menu' }); }}
                  className="w-full px-4 py-2 text-sm text-start text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Buyer Account
                </button>
                <button
                  onClick={() => { setShowAccountMenu(false); navigate('track-order'); }}
                  className="w-full px-4 py-2 text-sm text-start text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  My Orders
                </button>
                <button
                  onClick={() => { setShowAccountMenu(false); navigate('wishlist'); }}
                  className="w-full px-4 py-2 text-sm text-start text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {t.wishlist} ({safeWishlist.length})
                </button>
                <button
                  onClick={() => { setShowAccountMenu(false); navigate('settings'); }}
                  className="w-full px-4 py-2 text-sm text-start text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {ap.settings}
                </button>
                {!isAdmin && (
                  <button
                    onClick={() => {
                      setShowAccountMenu(false);
                      if (hasSellerRole) {
                        switchMode('seller');
                      } else {
                        navigate('seller-onboarding');
                      }
                    }}
                    className="w-full px-4 py-2 text-sm text-start font-semibold text-[#0B1F3A] hover:bg-blue-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Store className="w-4 h-4 text-[#0B5ED7] shrink-0" />
                    <span className="truncate">
                      {hasSellerRole
                        ? 'Switch to Seller Mode'
                        : sellerStatus === 'pending'
                          ? 'Seller Pending Approval'
                          : sellerStatus === 'rejected'
                            ? 'Seller Application Rejected'
                            : 'Become a Seller'}
                    </span>
                  </button>
                )}
                <div className="border-t border-slate-100 mt-1 pt-1">
                  <button
                    onClick={() => { setShowAccountMenu(false); void logout(); }}
                    className="w-full px-4 py-2 text-sm text-start text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    {ap.signOut}
                  </button>
                </div>
              </div>
            )}
              </div>
            </div>
          )}

          <button
            onClick={() => navigate('wishlist')}
            aria-label={t.wishlist}
            className="hidden sm:flex items-center gap-1.5 px-2 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer relative"
          >
            <Heart className="w-5 h-5 text-slate-700" />
            <div className="hidden xl:block text-start leading-tight">
              <div className="text-[11px] text-slate-500">{t.wishlist}</div>
              <div className="text-xs font-semibold text-slate-900 tabular-nums">({safeWishlist.length})</div>
            </div>
            {safeWishlist.length > 0 && (
              <span className="xl:hidden absolute top-1 end-1 w-4 h-4 rounded-full bg-[#0B5ED7] text-white text-[10px] font-bold flex items-center justify-center">
                {safeWishlist.length}
              </span>
            )}
          </button>

          <button
            onClick={() => navigate('compare')}
            aria-label={t.compare}
            className="hidden md:flex items-center gap-1.5 px-2 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer relative"
          >
            <GitCompareArrows className="w-5 h-5 text-slate-700" />
            <div className="hidden xl:block text-start leading-tight">
              <div className="text-[11px] text-slate-500">{t.compare}</div>
              <div className="text-xs font-semibold text-slate-900 tabular-nums">({safeCompareList.length})</div>
            </div>
          </button>

          <button
            onClick={() => navigate('cart')}
            aria-label={t.cart}
            className="flex items-center gap-1.5 p-1.5 sm:px-2 sm:py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer relative"
          >
            <ShoppingCart className="w-5 h-5 text-slate-700" />
            <div className="hidden xl:block text-start leading-tight">
              <div className="text-[11px] text-slate-500">{t.cart}</div>
              <div className="text-xs font-semibold text-slate-900 tabular-nums">({cartCount})</div>
            </div>
            {cartCount > 0 && (
              <span className="xl:hidden absolute top-0.5 end-0.5 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {cartCount}
              </span>
            )}
          </button>
          </div>
        </div>

        {/* Central Search Bar (full width second row on narrow mobile!) */}
        <form onSubmit={handleSearchSubmit} className="w-full md:flex-1 md:order-2 max-w-2xl relative mx-auto">
          <div className="flex items-center h-10 sm:h-11 rounded-lg border-2 border-[#0B5ED7] bg-white overflow-hidden focus-within:ring-2 focus-within:ring-blue-100">
            <select
              aria-label={t.allCategories}
              value={searchCategory}
              onChange={(e) => setSearchCategory(e.target.value)}
              className="hidden lg:block h-full px-3 bg-slate-50 text-xs font-medium text-slate-700 border-e border-slate-200 outline-none cursor-pointer max-w-[140px]"
            >
              <option value="all">{t.allCategories}</option>
              {activeCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {translateCat(cat.id, cat.name)}
                </option>
              ))}
            </select>
            <div className="hidden sm:flex items-center h-full bg-blue-50/60 border-e border-slate-200 px-2 gap-1.5 shrink-0">
              <MapPin className="w-3.5 h-3.5 text-[#0B5ED7] shrink-0" />
              <select
                aria-label="Country filter"
                value={selectedCountry}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedCountry(next);
                  if (!next) {
                    setSelectedCity('');
                    setOnlyMyCity(false);
                  }
                }}
                className="h-full bg-transparent text-xs font-bold text-[#0B1F3A] outline-none cursor-pointer max-w-[115px]"
              >
                <option value="">All Locations</option>
                {ALL_COUNTRIES.map((countryName) => (
                  <option key={countryName} value={countryName}>
                    {countryName}
                  </option>
                ))}
              </select>
              <input
                type="text"
                list="header-buyer-cities"
                aria-label="City filter"
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value)}
                placeholder="City"
                maxLength={60}
                className="w-[74px] lg:w-[88px] h-7 px-1.5 rounded border border-slate-200 bg-white text-[11px] font-semibold text-[#0B1F3A] placeholder:text-slate-400 outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSuggestions(true);
              }}
              placeholder={t.searchPlaceholder}
              className="flex-1 h-full px-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none min-w-0"
            />
            <button
              type="submit"
              aria-label="Search"
              className="h-full px-4 bg-[#0B5ED7] text-white hover:bg-[#094BB0] transition-colors flex items-center justify-center cursor-pointer shrink-0"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
          <div className="flex sm:hidden items-center gap-1.5 mt-1.5">
            <div className="flex items-center flex-1 min-w-0 h-8 rounded-lg border border-slate-200 bg-blue-50/60 px-2">
              <MapPin className="w-3.5 h-3.5 text-[#0B5ED7] shrink-0 me-1" />
              <select
                aria-label="Country filter mobile"
                value={selectedCountry}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedCountry(next);
                  if (!next) {
                    setSelectedCity('');
                    setOnlyMyCity(false);
                  }
                }}
                className="flex-1 min-w-0 h-full bg-transparent text-xs font-semibold text-[#0B1F3A] outline-none cursor-pointer"
              >
                <option value="">All Locations</option>
                {ALL_COUNTRIES.map((countryName) => (
                  <option key={countryName} value={countryName}>
                    {countryName}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              list="header-buyer-cities"
              aria-label="City filter mobile"
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              placeholder="City (optional)"
              maxLength={60}
              className="w-32 h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 outline-none focus:border-[#0B5ED7]"
            />
          </div>
          <datalist id="header-buyer-cities">
            {safeCityList.map((cityName) => (
              <option key={cityName} value={cityName} />
            ))}
          </datalist>

          {/* Live Search Suggestions */}
          {showSuggestions && searchQuery.trim().length > 0 && (
            <div className="absolute start-0 end-0 top-12 bg-white rounded-xl border border-slate-200 shadow-lg p-3 z-50">
              {suggestions.prods.length === 0 &&
              suggestions.cats.length === 0 &&
              suggestions.stores.length === 0 ? (
                <div className="text-sm text-slate-500 py-3 text-center">
                  No results found for &quot;{searchQuery}&quot;
                </div>
              ) : (
                <div className="space-y-3">
                  {suggestions.cats.length > 0 && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-400 px-2 mb-1">{t.categories}</div>
                      <div className="flex flex-wrap gap-1.5 px-2">
                        {suggestions.cats.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={() => navigate('category', { categoryId: c.id })}
                            className="text-xs px-2.5 py-1 rounded-md bg-blue-50 text-[#0B5ED7] font-medium hover:bg-blue-100 cursor-pointer"
                          >
                            {translateCat(c.id, c.name)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {suggestions.stores.length > 0 && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-400 px-2 mb-1">{t.verifiedStorefronts}</div>
                      {suggestions.stores.map((s) => (
                        <button
                          key={s.sellerId}
                          type="button"
                          onMouseDown={() => navigate('seller-store', { sellerId: s.sellerId })}
                          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 text-start text-sm cursor-pointer"
                        >
                          <Store className="w-4 h-4 text-[#0B5ED7]" />
                          <span className="font-medium text-slate-800">{s.storeName}</span>
                          <span className="text-xs text-slate-400">· {s.city}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {suggestions.prods.length > 0 && (
                    <div>
                      {suggestions.prods.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={() => navigate('product', { productId: p.id })}
                          className="w-full flex items-center gap-3 px-2 py-1.5 rounded-lg hover:bg-slate-50 text-start cursor-pointer"
                        >
                          <div className="w-9 h-9 rounded-md border border-slate-100 bg-white overflow-hidden shrink-0">
                            <ProductVisual imageUrl={getMainProductImage(p)} visualKey={p.visualKey} title={p.title} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-slate-800 truncate">{p.title}</div>
                            <div className="text-xs text-slate-500 truncate">
                              {p.sellerName} · {translateCat(p.categoryId, p.categoryName)}
                            </div>
                          </div>
                          <div className="text-xs font-bold text-[#0B5ED7] tabular-nums shrink-0">
                            {formatCurrency(p.price)}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </form>
      </div>

      {/* Auto-detected currency hint (subtle, single line when auto-selected) */}
      {detectedLocaleNote && (
        <div className="bg-blue-50/70 border-t border-blue-100/70 text-[11px] text-slate-600 text-center py-1 px-3">
          {t.autoCurrencyNotice} ({detectedLocaleNote})
        </div>
      )}

      {/* Secondary Navigation Bar */}
      <nav className="border-t border-slate-100 bg-white hidden lg:block">
        <div className="max-w-[1400px] mx-auto px-6 h-11 flex items-center justify-between gap-4">
          <div className="flex items-center gap-5 text-sm font-medium text-slate-700 overflow-x-auto no-scrollbar">
            <button
              onClick={() => navigate('category', { categoryId: 'all' })}
              className="h-8 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold flex items-center gap-2 hover:bg-[#094BB0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
              {t.allCategories}
            </button>
            <button
              type="button"
              onClick={() => navigate('videos')}
              className="h-8 px-4 rounded-lg bg-gradient-to-r from-pink-500 via-fuchsia-500 to-purple-600 hover:brightness-110 text-white text-xs font-bold flex items-center gap-1.5 shadow-[0_2px_10px_rgba(192,38,211,0.35)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-white text-white" />
              Videos
            </button>
            <button
              type="button"
              onClick={() => navigate('buyer-requests')}
              className="h-8 px-3.5 rounded-lg bg-[#0B1F3A] hover:bg-[#0B5ED7] text-white text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5" />
              I Want This
            </button>
            <button onClick={() => navigate('category', { categoryId: 'deals' })} className="hover:text-[#0B5ED7] transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              {t.todaysDeals}
            </button>
            <button onClick={() => navigate('category', { categoryId: 'bestsellers' })} className="hover:text-[#0B5ED7] transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              {t.bestSellers}
            </button>
            <button onClick={() => navigate('category', { categoryId: 'new' })} className="hover:text-[#0B5ED7] transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              {t.newArrivals}
            </button>
            <button onClick={() => navigate('category', { categoryId: 'electronics' })} className="hover:text-[#0B5ED7] transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              {t.electronics}
            </button>
            <button onClick={() => navigate('category', { categoryId: 'fashion' })} className="hover:text-[#0B5ED7] transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              {t.fashion}
            </button>
            <button onClick={() => navigate('category', { categoryId: 'home-kitchen' })} className="hover:text-[#0B5ED7] transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              {t.homeKitchen}
            </button>
            <button onClick={() => navigate('category', { categoryId: 'beauty' })} className="hover:text-[#0B5ED7] transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              {t.beauty}
            </button>
            <button onClick={() => navigate('category', { categoryId: 'books' })} className="hover:text-[#0B5ED7] transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              {t.books}
            </button>
          </div>
        </div>
      </nav>

      {/* Mobile Slide-Over Drawer (portaled above Header & MobileBottomNav) */}
      {mobileMenuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[70] lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/45"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 w-72 max-w-[85vw] h-[100dvh] max-h-[100dvh] bg-white shadow-2xl flex flex-col overflow-hidden">
              {/* Pinned Top */}
              <div className="shrink-0 px-4 py-3.5 border-b border-slate-100 flex items-center justify-between bg-white">
                <div className="flex items-center gap-2 min-w-0">
                  <BrandLogoMark
                    className="w-7 h-7 rounded-lg"
                    textClassName="text-sm font-display font-extrabold"
                  />
                  <div className="font-display font-extrabold text-lg text-slate-900 truncate">
                    {websiteName === 'ABBASIHUB' ? (
                      <>
                        ABBASI<span style={{ color: config.theme.mainColor }}>HUB</span>
                      </>
                    ) : (
                      websiteName
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Middle */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
                {/* Mobile Locale Selectors */}
                <div className="p-4 bg-slate-50 border-b border-slate-100 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-500">
                    {ap.language} · {ap.country} · {ap.currency}
                  </div>
                  <select
                    data-no-translate="true"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>{l.flag} {l.nativeName} ({l.name})</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      data-no-translate="true"
                      value={country}
                      onChange={(e) => setCountry(e.target.value as CountryCode)}
                      className="h-9 px-2 rounded-lg border border-slate-200 bg-white text-xs font-medium"
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>{c.flag} {c.name}</option>
                      ))}
                    </select>
                    <select
                      data-no-translate="true"
                      value={currency}
                      onChange={(e) => {
                        if (e.target.value === '__AUTO__') {
                          void autoDetectCurrency().then(() => showToast(ap.autoDetectedToast, 'info'));
                        } else {
                          setCurrency(e.target.value as CurrencyCode);
                        }
                      }}
                      className="h-9 px-2 rounded-lg border border-slate-200 bg-white text-xs font-medium"
                    >
                      <option value="__AUTO__">🌐 {ap.autoDetect}</option>
                      {CURRENCY_LIST.map((cur) => (
                        <option key={cur.code} value={cur.code}>{cur.flag} {cur.code}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="p-4 space-y-4">
                  {/* Logged-out Login Options OR Logged-in Mode Switcher */}
                  {!firebaseUser ? (
                    <div className="pb-3 border-b border-slate-100 space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                        Account Sign In
                      </div>
                      <LoginDropdown fullWidth onAfterSelect={() => setMobileMenuOpen(false)} />
                    </div>
                  ) : !isAdmin && (
                    <div className="pb-3 border-b border-slate-100">
                      <ModeSwitcherToggle
                        variant="panel"
                        onAfterSelect={() => setMobileMenuOpen(false)}
                      />
                    </div>
                  )}

                  {/* My Wallet (Buyer Wallet Only) */}
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-3 mb-1.5">
                      Buyer Wallet
                    </div>
                    <button
                      type="button"
                      onClick={() => { setMobileMenuOpen(false); navigate('account'); }}
                      className="w-full text-start px-3 py-2.5 rounded-lg text-sm font-semibold text-[#0B5ED7] bg-blue-50/70 hover:bg-blue-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Wallet className="w-4 h-4 shrink-0" />
                      <span>Buyer Wallet</span>
                    </button>
                  </div>

                  {/* My Shopping */}
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-3 mb-1.5">
                      My Shopping
                    </div>
                    <button onClick={() => { setMobileMenuOpen(false); navigate('home'); }} className="w-full text-start px-3 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 cursor-pointer">{t.home}</button>
                    <button onClick={() => { setMobileMenuOpen(false); navigate('buyer-requests'); }} className="w-full text-start px-3 py-2 rounded-lg text-sm font-bold text-[#0B5ED7] bg-blue-50/70 hover:bg-blue-50 flex items-center gap-2 cursor-pointer">
                      <Megaphone className="w-4 h-4 shrink-0" />
                      I Want This
                    </button>
                    <button onClick={() => { setMobileMenuOpen(false); navigate('category', { categoryId: 'deals' }); }} className="w-full text-start px-3 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 cursor-pointer">{t.todaysDeals}</button>
                    <button onClick={() => { setMobileMenuOpen(false); navigate('category', { categoryId: 'bestsellers' }); }} className="w-full text-start px-3 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 cursor-pointer">{t.bestSellers}</button>
                    <button onClick={() => { setMobileMenuOpen(false); navigate('wishlist'); }} className="w-full text-start px-3 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 cursor-pointer">{t.wishlist} ({safeWishlist.length})</button>
                    <button onClick={() => { setMobileMenuOpen(false); navigate('track-order'); }} className="w-full text-start px-3 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 cursor-pointer">My Orders</button>
                  </div>

                  {/* Categories */}
                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-3 mb-2">{t.categories}</div>
                    {activeCategories.map((cat) => (
                      <button
                        key={cat.id}
                        onClick={() => { setMobileMenuOpen(false); navigate('category', { categoryId: cat.id }); }}
                        className="w-full text-start px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {translateCat(cat.id, cat.name)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Pinned Bottom: Settings + Dark Mode + Become a Seller (ONLY when non-seller) */}
              <div className="shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-slate-200 bg-white space-y-1.5 shadow-[0_-4px_12px_rgba(15,23,42,0.04)]">
                <button
                  type="button"
                  role="switch"
                  aria-checked={darkMode}
                  onClick={toggleDarkMode}
                  className="w-full px-3 py-2.5 rounded-lg flex items-center justify-between gap-2 text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    {darkMode ? (
                      <Moon className="w-4 h-4 text-[#0B5ED7] shrink-0" />
                    ) : (
                      <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                    )}
                    <span>{ap.darkMode}</span>
                  </span>
                  <span
                    className={`w-10 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      darkMode ? 'bg-[#0B5ED7]' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                        darkMode ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate('settings');
                  }}
                  className="w-full px-3 py-2.5 rounded-lg flex items-center gap-2.5 text-sm font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 cursor-pointer"
                >
                  <Settings className="w-4 h-4 text-[#0B5ED7] shrink-0" />
                  <span>{ap.settings}</span>
                </button>

                {firebaseUser ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void logout();
                    }}
                    className="w-full px-3 py-2.5 rounded-lg flex items-center justify-center gap-2 text-sm font-bold text-red-600 bg-red-50 hover:bg-red-100 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>{ap.signOut}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate('signup', { authRole: 'seller' });
                    }}
                    className="w-full px-3 py-2.5 rounded-lg flex items-center justify-center gap-2 text-sm font-bold text-white bg-[#0B5ED7] hover:bg-[#094BB0] cursor-pointer"
                  >
                    <Store className="w-4 h-4 shrink-0" />
                    <span>Join as Seller</span>
                  </button>
                )}
              </div>
            </aside>
          </div>,
          document.body,
        )}
    </header>
  );
};
