import React, { useMemo, useState } from 'react';
import { Filter, MapPin, SlidersHorizontal, Star, X } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { ProductCard } from '../components/ProductCard';
import { sortProductsWithPremiumFirst } from '../lib/sellerBadges';
import { partitionByBuyerLocation } from '../lib/nearbyBazaar';
import { safeArray } from '../lib/safeArrays';

export const CategoryPage: React.FC = () => {
  const {
    categories,
    products,
    sellers,
    selectedCategoryId,
    searchQuery,
    setSearchQuery,
    navigate,
    t,
    translateCat,
    getSellerBadgeInfo,
    selectedCountry,
    selectedCity,
    onlyMyCity,
    setOnlyMyCity,
  } = useMarketplace();

  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [maxPrice, setMaxPrice] = useState<number>(250000);
  const [minRating, setMinRating] = useState<number>(0);
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'rating'>('featured');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const safeCategories = useMemo(() => safeArray(categories), [categories]);
  const safeProducts = useMemo(() => safeArray(products), [products]);
  const safeSellers = useMemo(() => safeArray(sellers), [sellers]);

  const activeCategories = useMemo(
    () => safeCategories.filter((c) => c.active !== false),
    [safeCategories],
  );
  const currentCategory = safeCategories.find((c) => c.id === selectedCategoryId);
  const currentSubcategories = safeArray<string>(currentCategory?.subcategories);

  const pageTitle =
    selectedCategoryId === 'deals'
      ? t.todaysDeals
      : selectedCategoryId === 'bestsellers'
      ? t.bestSellers
      : selectedCategoryId === 'new'
      ? t.newArrivals
      : currentCategory
      ? translateCat(currentCategory.id, currentCategory.name)
      : searchQuery
      ? `"${searchQuery}"`
      : t.allCategories;

  const brands = useMemo(
    () => Array.from(new Set(safeProducts.map((p) => (p.brand || '').trim()).filter(Boolean))).sort(),
    [safeProducts],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = safeProducts.filter((p) => {
      if (selectedCategoryId === 'deals' && !p.isDeal && (!p.previousPrice || p.previousPrice <= p.price)) {
        return false;
      }
      if (selectedCategoryId === 'bestsellers' && !p.isBestSeller) return false;
      if (selectedCategoryId === 'new' && !p.isNewArrival) return false;
      if (
        selectedCategoryId !== 'all' &&
        selectedCategoryId !== 'deals' &&
        selectedCategoryId !== 'bestsellers' &&
        selectedCategoryId !== 'new' &&
        p.categoryId !== selectedCategoryId
      ) {
        return false;
      }
      if (q) {
        const hay = `${p.title || ''} ${p.brand || ''} ${p.categoryName || ''} ${p.sellerName || ''} ${p.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (selectedBrand !== 'all' && p.brand !== selectedBrand) return false;
      if ((Number(p.price) || 0) > maxPrice) return false;
      if ((Number(p.rating) || 0) < minRating) return false;
      if (inStockOnly && (Number(p.stock) || 0) <= 0) return false;
      return true;
    });

    if (sortBy === 'price-asc') return [...list].sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    if (sortBy === 'price-desc') return [...list].sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
    if (sortBy === 'rating') return [...list].sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0));
    // Default/featured & search: show Level 4 Premium Seller products first
    return sortProductsWithPremiumFirst(list, (sellerId) => getSellerBadgeInfo(sellerId).level);
  }, [getSellerBadgeInfo, inStockOnly, maxPrice, minRating, safeProducts, searchQuery, selectedBrand, selectedCategoryId, sortBy]);

  const sellerLocationMap = useMemo(() => {
    const map = new Map<string, { city?: string; country?: string }>();
    for (const s of safeSellers) {
      map.set(s.sellerId, { city: s.city, country: s.country });
    }
    return map;
  }, [safeSellers]);

  const cityPartition = useMemo(
    () =>
      partitionByBuyerLocation(
        filtered,
        (p) => sellerLocationMap.get(p.sellerId),
        selectedCountry,
        selectedCity,
        onlyMyCity,
      ),
    [filtered, onlyMyCity, selectedCity, selectedCountry, sellerLocationMap],
  );

  const totalVisibleCount = cityPartition.sameCity.length + cityPartition.otherCities.length;

  const resetFilters = () => {
    setSelectedBrand('all');
    setMaxPrice(250000);
    setMinRating(0);
    setInStockOnly(false);
    setSearchQuery('');
  };

  const FiltersPanel = (
    <div className="space-y-5">
      <div>
        <h3 className="font-display font-bold text-xs text-slate-900 mb-2">Categories</h3>
        <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
          <button
            onClick={() => navigate('category', { categoryId: 'all' })}
            className={`w-full text-start px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
              selectedCategoryId === 'all' ? 'bg-blue-50 text-[#0B5ED7] font-semibold' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.allCategories}
          </button>
          {activeCategories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => navigate('category', { categoryId: cat.id })}
              className={`w-full text-start px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                selectedCategoryId === cat.id ? 'bg-blue-50 text-[#0B5ED7] font-semibold' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {translateCat(cat.id, cat.name)}
            </button>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t border-slate-100">
        <h3 className="font-display font-bold text-xs text-slate-900 mb-2">
          Max Price: <span className="text-[#0B5ED7] tabular-nums">PKR {maxPrice.toLocaleString()}</span>
        </h3>
        <input
          type="range"
          min={1000}
          max={250000}
          step={1000}
          value={maxPrice}
          onChange={(e) => setMaxPrice(Number(e.target.value))}
          className="w-full accent-[#0B5ED7]"
        />
      </div>

      <div className="pt-4 border-t border-slate-100">
        <h3 className="font-display font-bold text-xs text-slate-900 mb-2">Brand</h3>
        <select
          value={selectedBrand}
          onChange={(e) => setSelectedBrand(e.target.value)}
          className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs text-slate-800 outline-none focus:border-[#0B5ED7]"
        >
          <option value="all">All Brands</option>
          {brands.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
      </div>

      <div className="pt-4 border-t border-slate-100">
        <h3 className="font-display font-bold text-xs text-slate-900 mb-2">Minimum Rating</h3>
        <div className="flex flex-wrap gap-1.5">
          {[0, 4, 4.5].map((r) => (
            <button
              key={r}
              onClick={() => setMinRating(r)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium border flex items-center gap-1 cursor-pointer ${
                minRating === r ? 'border-[#0B5ED7] bg-blue-50 text-[#0B5ED7]' : 'border-slate-200 text-slate-600'
              }`}
            >
              {r === 0 ? 'Any' : (<><Star className="w-3 h-3 text-amber-400 fill-amber-400" /> {r}+</>)}
            </button>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t border-slate-100">
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => setInStockOnly(e.target.checked)}
            className="accent-[#0B5ED7]"
          />
          In Stock Only
        </label>
      </div>

      <button
        onClick={resetFilters}
        className="w-full h-9 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
      >
        {t.clearFilters}
      </button>
    </div>
  );

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6">
      {/* Category Header Banner */}
      <div className="bg-gradient-to-r from-[#0A3A82] to-[#0B5ED7] rounded-2xl p-6 text-white mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-blue-200 mb-1">
            <button onClick={() => navigate('home')} className="hover:underline cursor-pointer">Home</button>
            <span className="mx-1.5">/</span>
            <span>{pageTitle}</span>
          </div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl">{pageTitle}</h1>
          {currentCategory && currentSubcategories.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              {currentSubcategories.map((sub) => (
                <button
                  key={sub}
                  onClick={() => setSearchQuery(sub)}
                  className="px-2.5 py-1 rounded-md bg-white/15 hover:bg-white/25 text-xs font-medium cursor-pointer"
                >
                  {sub}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="text-sm font-medium text-blue-100 tabular-nums shrink-0">
          {filtered.length} {t.productsFound}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
        {/* Desktop Filters */}
        <aside className="hidden lg:block bg-white rounded-xl border border-slate-200/80 p-4 sticky top-36">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 mb-4">
            <Filter className="w-4 h-4 text-[#0B5ED7]" />
            {t.filters}
          </div>
          {FiltersPanel}
        </aside>

        {/* Product Results */}
        <div>
          <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3 mb-4 flex items-center justify-between gap-3">
            <button
              onClick={() => setMobileFiltersOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {t.filters}
            </button>
            <div className="text-xs text-slate-500 hidden sm:block">
              <strong className="text-slate-900 tabular-nums">{totalVisibleCount}</strong> {t.productsFound}
              {searchQuery ? ` · "${searchQuery}"` : ''}
            </div>
            <div className="flex items-center gap-2 ms-auto flex-wrap">
              {cityPartition.hasActiveCityFilter && (
                <button
                  type="button"
                  onClick={() => setOnlyMyCity(!onlyMyCity)}
                  className={`h-8 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    onlyMyCity
                      ? 'bg-[#0B5ED7] border-[#0B5ED7] text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-[#0B5ED7]'
                  }`}
                >
                  <MapPin className="w-3 h-3" />
                  My City Only
                </button>
              )}
              <span className="text-xs text-slate-500">{t.sortLabel}:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 outline-none"
              >
                <option value="featured">Featured</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="rating">Top Rated</option>
              </select>
            </div>
          </div>

          {totalVisibleCount === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
              <p className="text-slate-800 font-display font-bold text-base mb-2">
                {safeProducts.length === 0 ? 'No Products Yet' : 'No matching products found'}
              </p>
              <p className="text-sm text-slate-500 mb-4">
                {safeProducts.length === 0
                  ? 'Real products published by approved sellers will appear here automatically.'
                  : onlyMyCity
                    ? `No products found in ${selectedCity || selectedCountry}. Try turning off "My City Only".`
                    : 'Try clearing your filters or searching for another keyword.'}
              </p>
              {safeProducts.length > 0 && (
                <div className="flex items-center justify-center gap-2">
                  {onlyMyCity && (
                    <button
                      onClick={() => setOnlyMyCity(false)}
                      className="px-4 py-2 rounded-lg border border-[#0B5ED7] text-[#0B5ED7] text-sm font-semibold hover:bg-blue-50 cursor-pointer"
                    >
                      Show All Locations
                    </button>
                  )}
                  <button
                    onClick={resetFilters}
                    className="px-5 py-2 rounded-lg bg-[#0B5ED7] text-white text-sm font-semibold hover:bg-[#094BB0] cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-8">
              {cityPartition.sameCity.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {cityPartition.sameCity.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              )}
              {cityPartition.hasActiveCityFilter && cityPartition.otherCities.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                    <MapPin className="w-4 h-4 text-slate-400" />
                    <h2 className="font-display font-bold text-base text-slate-900">
                      From Other Cities
                    </h2>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
                    {cityPartition.otherCities.map((p) => (
                      <ProductCard key={p.id} product={p} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Filters Drawer */}
      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileFiltersOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-white h-full p-5 overflow-y-auto shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display font-bold text-base">Filters</h3>
              <button onClick={() => setMobileFiltersOpen(false)}><X className="w-5 h-5" /></button>
            </div>
            {FiltersPanel}
          </div>
        </div>
      )}
    </div>
  );
};
