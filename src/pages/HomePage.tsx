import React, { useMemo, useState } from 'react';
import {
  Armchair,
  ArrowRight,
  Baby,
  BookOpen,
  Briefcase,
  Car,
  ChevronRight,
  Dumbbell,
  Headphones,
  Home,
  Laptop,
  LayoutGrid,
  Monitor,
  Moon,
  PawPrint,
  Refrigerator,
  RotateCcw,
  Settings,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Sun,
  Trees,
  Truck,
  Utensils,
  Watch,
  Wrench,
} from 'lucide-react';
import { motion, MotionConfig } from 'motion/react';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { FEATURED_BRANDS } from '../data/catalog';
import { ProductCard } from '../components/ProductCard';
import { DynamicHeroSlider } from '../components/DynamicHeroSlider';
import { DynamicDealsSlider } from '../components/DynamicDealsSlider';

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Monitor,
  Smartphone,
  Laptop,
  Refrigerator,
  Shirt,
  ShoppingBag,
  Sparkles,
  Home,
  Armchair,
  BookOpen,
  Dumbbell,
  Baby,
  Utensils,
  Car,
  Wrench,
  Briefcase,
  PawPrint,
  Watch,
  Trees,
  LayoutGrid,
};

export const HomePage: React.FC = () => {
  const {
    categories: marketplaceCategories,
    products: marketplaceProducts,
    sellers,
    navigate,
    mySellerStore,
    darkMode,
    toggleDarkMode,
    hasSellerRole,
    t,
    translateCat,
  } = useMarketplace();
  const { config } = useSiteConfig();

  const categories = useMemo(() => {
    const configCatMap = new Map(config.categories.map((c) => [c.id, c]));
    return marketplaceCategories
      .filter((c) => c.active !== false)
      .map((c) => {
        const override = configCatMap.get(c.id);
        return {
          ...c,
          imageUrl: override?.imageUrl || '',
          customLink: override?.customLink || '',
        };
      });
  }, [config.categories, marketplaceCategories]);

  const products = useMemo(() => {
    return marketplaceProducts.filter(
      (p) => !p.isSample && !String(p.ownerId || '').startsWith('system-seller-'),
    );
  }, [marketplaceProducts]);

  const [hoveredCatId, setHoveredCatId] = useState<string | null>(null);
  const [showAllCats, setShowAllCats] = useState(false);

  const visibleSidebarCats = showAllCats ? categories : categories.slice(0, 11);
  const trendingFiltered = products.filter((p) => p.isTrending);
  const trendingProducts = (trendingFiltered.length > 0 ? trendingFiltered : products).slice(0, 5);
  const bestSellerFiltered = products.filter((p) => p.isBestSeller);
  const bestSellers = (bestSellerFiltered.length > 0 ? bestSellerFiltered : products).slice(0, 5);
  const newArrivalFiltered = products.filter((p) => p.isNewArrival);
  const sortedNewest = useMemo(
    () => [...products].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    [products],
  );
  const newArrivals = (newArrivalFiltered.length > 0 ? newArrivalFiltered : sortedNewest).slice(0, 5);
  const electronics = products
    .filter((p) => ['electronics', 'mobile-phones', 'computers'].includes(p.categoryId))
    .slice(0, 5);

  const hoveredCat = categories.find((c) => c.id === hoveredCatId);

  const revealHeadingProps = {
    initial: { opacity: 0, y: 18 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.25 },
    transition: { duration: 0.62, ease: [0.16, 1, 0.3, 1] as const },
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 pt-4 pb-8 space-y-8">
      {/* Hero Row: Category Sidebar + Main Banner + Trust Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-4 items-stretch">
        {/* Category Sidebar (Desktop) */}
        <aside
          className="hidden lg:flex flex-col bg-white rounded-xl border border-slate-200/80 relative py-2"
          onMouseLeave={() => setHoveredCatId(null)}
        >
          {visibleSidebarCats.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.iconName] || LayoutGrid;
            return (
              <button
                key={cat.id}
                onMouseEnter={() => setHoveredCatId(cat.id)}
                onClick={() => navigate('category', { categoryId: cat.id })}
                className={`w-full px-3.5 py-2 flex items-center justify-between gap-2 text-[13px] transition-colors cursor-pointer text-left ${
                  hoveredCatId === cat.id
                    ? 'bg-blue-50 text-[#0B5ED7] font-semibold'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0 text-slate-500" />
                  <span className="truncate">{translateCat(cat.id, cat.name)}</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            );
          })}

          <button
            onClick={() => setShowAllCats((v) => !v)}
            className="mt-auto px-3.5 py-2.5 border-t border-slate-100 text-xs font-semibold text-[#0B5ED7] hover:bg-blue-50 flex items-center justify-between cursor-pointer"
          >
            <span>{showAllCats ? t.showLess : t.viewAllCategories}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <div className="border-t border-slate-200 mt-1 pt-1.5 px-2 space-y-1">
            <button
              type="button"
              role="switch"
              aria-checked={darkMode}
              onClick={toggleDarkMode}
              className="w-full px-2 py-2 rounded-lg flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                {darkMode ? (
                  <Moon className="w-3.5 h-3.5 text-[#0B5ED7]" />
                ) : (
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                )}
                <span>Dark Mode</span>
              </span>
              <span
                className={`w-8 h-4 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                  darkMode ? 'bg-[#0B5ED7]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`w-3 h-3 rounded-full bg-white shadow-xs transition-transform ${
                    darkMode ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate('settings')}
              className="w-full px-2 py-2 rounded-lg flex items-center gap-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-slate-500" />
              <span>Settings</span>
            </button>
          </div>

          {/* Expandable Subcategory Flyout */}
          {hoveredCat && (
            <div className="absolute left-[244px] top-0 w-64 min-h-[260px] bg-white rounded-xl border border-slate-200 shadow-xl p-4 z-30">
              <div className="font-display font-bold text-sm text-slate-900 mb-3 pb-2 border-b border-slate-100">
                {hoveredCat.name}
              </div>
              <ul className="space-y-1.5">
                {hoveredCat.subcategories.map((sub) => (
                  <li key={sub}>
                    <button
                      onClick={() => navigate('category', { categoryId: hoveredCat.id, searchQuery: sub })}
                      className="text-sm text-slate-600 hover:text-[#0B5ED7] hover:underline cursor-pointer"
                    >
                      {sub}
                    </button>
                  </li>
                ))}
              </ul>
              <button
                onClick={() => navigate('category', { categoryId: hoveredCat.id })}
                className="mt-4 text-xs font-semibold text-[#0B5ED7] flex items-center gap-1 hover:underline cursor-pointer"
              >
                Shop all {hoveredCat.name} <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          )}
        </aside>

        {/* Right Column: Dynamic Hero Slider */}
        <div className="flex flex-col">
          <DynamicHeroSlider />
        </div>
      </div>

      {/* 3. Trust Benefits */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.65, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 bg-white rounded-xl border border-slate-200/80 divide-y md:divide-y-0 md:divide-x divide-slate-100"
      >
        {[
          { icon: Truck, title: t.trustFastDelivery, sub: t.trustFastDeliverySub },
          { icon: ShieldCheck, title: t.trustBuyerProtection, sub: t.trustBuyerProtectionSub },
          { icon: Headphones, title: t.trustSupport, sub: t.trustSupportSub },
          { icon: RotateCcw, title: t.trustEasyReturns, sub: t.trustEasyReturnsSub },
          { icon: Star, title: t.trustMarketplace, sub: t.trustMarketplaceSub },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="px-4 py-3 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#0B5ED7] flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">{item.title}</div>
                <div className="text-[11px] text-slate-500 truncate">{item.sub}</div>
              </div>
            </div>
          );
        })}
      </motion.section>

      {/* 4. Today's Deal (Dynamic Animated Slider) */}
      <DynamicDealsSlider />

      {/* 5. Popular Categories */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <motion.h2 {...revealHeadingProps} className="font-display font-bold text-lg text-slate-900">{t.popularCategories}</motion.h2>
          <button
            onClick={() => navigate('category', { categoryId: 'all' })}
            className="text-xs font-semibold text-[#0B5ED7] hover:underline flex items-center gap-1 cursor-pointer"
          >
            {t.viewAll} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-5 lg:grid-cols-10 gap-2.5">
          {categories.slice(0, 10).map((cat) => {
            const Icon = CATEGORY_ICONS[cat.iconName] || LayoutGrid;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  const link = cat.customLink?.trim();
                  if (link && (link.startsWith('http://') || link.startsWith('https://'))) {
                    const a = document.createElement('a');
                    a.href = link;
                    a.target = '_blank';
                    a.rel = 'noopener noreferrer';
                    a.click();
                  } else {
                    navigate('category', { categoryId: cat.id });
                  }
                }}
                className="bg-white rounded-xl border border-slate-200/80 hover:border-[#0B5ED7]/50 hover:shadow-sm p-3 flex flex-col items-center gap-2 transition-all cursor-pointer"
              >
                <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#0B5ED7] flex items-center justify-center overflow-hidden">
                  {cat.imageUrl ? (
                    <img src={cat.imageUrl} alt={cat.name} className="w-full h-full object-cover" />
                  ) : (
                    <Icon className="w-5 h-5" />
                  )}
                </div>
                <span className="text-[11px] font-semibold text-slate-800 text-center leading-tight line-clamp-2">
                  {translateCat(cat.id, cat.name)}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 6. Trending Products */}
      <section className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-5">
        <div className="flex items-center justify-between mb-4 gap-2">
          <motion.h2 {...revealHeadingProps} className="font-display font-bold text-base sm:text-lg text-slate-900 flex items-center gap-2 truncate">
            <Star className="w-5 h-5 text-amber-400 fill-amber-400 shrink-0" />
            <span className="truncate">{t.trendingProducts}</span>
          </motion.h2>
          <button
            onClick={() => navigate('category', { categoryId: 'all' })}
            className="text-xs font-semibold text-[#0B5ED7] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
          >
            {t.viewAll} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        {trendingProducts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center space-y-2">
            <div className="text-base font-display font-bold text-slate-800">
              No Products Yet
            </div>
            <p className="text-xs text-slate-500">
              Real products published by approved sellers will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
            {trendingProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      {/* Best Sellers */}
      {bestSellers.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-5">
          <div className="flex items-center justify-between mb-4 gap-2">
            <motion.h2 {...revealHeadingProps} className="font-display font-bold text-base sm:text-lg text-slate-900 truncate">{t.bestSellers}</motion.h2>
            <button
              onClick={() => navigate('category', { categoryId: 'bestsellers' })}
              className="text-xs font-semibold text-[#0B5ED7] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              {t.viewAll} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
            {bestSellers.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* New Arrivals */}
      {newArrivals.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-5">
          <div className="flex items-center justify-between mb-4 gap-2">
            <motion.h2 {...revealHeadingProps} className="font-display font-bold text-base sm:text-lg text-slate-900 truncate">{t.newArrivals}</motion.h2>
            <button
              onClick={() => navigate('category', { categoryId: 'new' })}
              className="text-xs font-semibold text-[#0B5ED7] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              {t.viewAll} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
            {newArrivals.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Trending Electronics */}
      {electronics.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-5">
          <div className="flex items-center justify-between mb-4 gap-2">
            <motion.h2 {...revealHeadingProps} className="font-display font-bold text-base sm:text-lg text-slate-900 truncate">{t.trendingElectronics}</motion.h2>
            <button
              onClick={() => navigate('category', { categoryId: 'electronics' })}
              className="text-xs font-semibold text-[#0B5ED7] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              {t.viewAll} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
            {electronics.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* 10. Approved Seller Quick Banner (HIDDEN for non-sellers & pending sellers) */}
      {hasSellerRole && (
        <section className="rounded-2xl bg-gradient-to-br from-[#ECFDF5] via-[#D1FAE5] to-[#A7F3D0] dark:from-slate-900 dark:via-slate-800 dark:to-slate-900 border border-emerald-200 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Store className="w-6 h-6" />
            </div>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.68, ease: [0.16, 1, 0.3, 1] }}
            >
              <h2 className="font-display font-extrabold text-xl leading-tight text-slate-900 mb-1">
                Manage Your Seller Store
              </h2>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed max-w-2xl">
                Switch to Seller Mode to add products, process seller orders, and withdraw from your Seller Wallet.
              </p>
            </motion.div>
          </div>
          <button
            onClick={() => navigate('seller-dashboard')}
            className="w-full md:w-auto px-6 h-10 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            Open Seller Mode <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* 11. Verified Seller Storefronts */}
      <section>
        <div className="flex items-center justify-between mb-4 gap-2">
          <motion.h2 {...revealHeadingProps} className="font-display font-bold text-base sm:text-lg text-slate-900 truncate">{t.verifiedStorefronts}</motion.h2>
          {hasSellerRole && (
            <button
              onClick={() => navigate('seller-dashboard')}
              className="text-xs font-semibold text-[#0B5ED7] hover:underline cursor-pointer shrink-0"
            >
              Seller Dashboard
            </button>
          )}
        </div>
        {sellers.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200/80 p-6 text-center text-xs text-slate-500">
            No approved seller storefronts published yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {sellers.slice(0, 4).map((seller) => (
              <button
                key={seller.sellerId}
                onClick={() => navigate('seller-store', { sellerId: seller.sellerId })}
                className="bg-white rounded-xl border border-slate-200/80 hover:border-[#0B5ED7]/40 hover:shadow-md transition-all overflow-hidden text-start cursor-pointer"
              >
                <div className={`h-16 bg-gradient-to-r ${seller.bannerStyle} relative overflow-hidden`}>
                  {seller.banner && (
                    <img
                      src={seller.banner}
                      alt={`${seller.storeName} banner`}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="p-4 pt-0 -mt-5 relative z-10">
                  <div className="flex items-end justify-between mb-2">
                    <div className={`w-11 h-11 rounded-full ${seller.logoColor || 'bg-[#0B5ED7]'} text-white font-display font-bold text-base flex items-center justify-center ring-2 ring-white shadow-sm overflow-hidden shrink-0`}>
                      {seller.logo ? (
                        <img
                          src={seller.logo}
                          alt={seller.storeName || 'Store'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        (seller.storeName || 'S').charAt(0).toUpperCase()
                      )}
                    </div>
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1 tabular-nums">
                      <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                      {(Number(seller.rating) || 5).toFixed(1)}
                    </span>
                  </div>
                  <div className="font-display font-bold text-sm text-slate-900 truncate">
                    {seller.storeName || 'ABBASIHUB Store'}
                  </div>
                  <div className="text-xs text-slate-500 truncate mb-2">
                    {seller.city || 'Pakistan'}, {seller.country || 'Pakistan'} · {seller.totalProducts ?? 0}
                  </div>
                  <div className="text-xs text-slate-600 line-clamp-2">{seller.tagline}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Featured Brands */}
      <section className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5">
        <motion.h2 {...revealHeadingProps} className="font-display font-bold text-base text-slate-900 mb-4">{t.featuredBrands}</motion.h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 sm:gap-3">
          {FEATURED_BRANDS.map((brand) => (
            <button
              key={brand}
              onClick={() => navigate('category', { categoryId: 'all', searchQuery: brand })}
              className="h-11 sm:h-12 rounded-lg border border-slate-200 hover:border-[#0B5ED7] hover:text-[#0B5ED7] text-xs font-display font-bold text-slate-700 transition-colors cursor-pointer"
            >
              {brand}
            </button>
          ))}
        </div>
      </section>

      {/* 13. About ABBASIHUB (Editable from Admin) */}
      {(config.about.title || config.about.text) && (
        <section id="about" className="scroll-mt-36 bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-8 grid grid-cols-1 md:grid-cols-[1fr_280px] gap-6 items-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.68, ease: [0.16, 1, 0.3, 1] }}
          >
            <h2 className="font-display font-bold text-lg sm:text-xl text-slate-900 mb-2">
              {config.about.title}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">{config.about.text}</p>
          </motion.div>
          {config.about.image && (
            <div className="rounded-xl overflow-hidden border border-slate-100 h-44 bg-slate-50">
              <img
                src={config.about.image}
                alt={config.about.title}
                className="w-full h-full object-cover"
              />
            </div>
          )}
        </section>
      )}

      {/* Testimonials Section (Editable from Admin) */}
      {config.testimonials.length > 0 && (
        <section>
          <motion.h2 {...revealHeadingProps} className="font-display font-bold text-lg text-slate-900 mb-4">Customer Reviews</motion.h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {config.testimonials.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-xl border border-slate-200/80 p-4 flex flex-col gap-3"
              >
                <div className="flex items-center gap-3">
                  {item.photo ? (
                    <img
                      src={item.photo}
                      alt={item.name}
                      className="w-10 h-10 rounded-full object-cover shrink-0 border border-slate-200"
                    />
                  ) : (
                    <div
                      className="w-10 h-10 rounded-full text-white text-sm font-bold flex items-center justify-center shrink-0"
                      style={{ backgroundColor: config.theme.mainColor }}
                    >
                      {(item.name?.[0] || 'C').toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="text-sm font-bold text-slate-900">{item.name}</div>
                    <div className="flex items-center gap-0.5 text-amber-400">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star key={i} className="w-3 h-3 fill-amber-400" />
                      ))}
                    </div>
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">&ldquo;{item.text}&rdquo;</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
    </MotionConfig>
  );
};
