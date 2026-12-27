import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Eye,
  Heart,
  MapPin,
  Megaphone,
  MessageCircle,
  Play,
  Share2,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { formatPrice } from '../data/catalog';
import { hasProductVideo } from '../lib/productVideos';
import { buildSellerWhatsAppUrl } from '../lib/sellerBadges';
import { getSellerLocationLabel, partitionByBuyerLocation } from '../lib/nearbyBazaar';
import {
  incrementVideoYehiChahiyeTap,
  resolveVideoYehiChahiyeAction,
  saveBuyerRequestPrefill,
} from '../lib/videoYehiChahiye';
import { SellerBadgePill } from '../components/SellerBadgePill';
import { ProductVideoPlayer } from '../components/ProductVideoPlayer';
import { Product } from '../types/marketplace';
import { safeArray } from '../lib/safeArrays';

export const VideosPage: React.FC = () => {
  const {
    products,
    sellers,
    currency,
    wishlist,
    toggleWishlist,
    addToCart,
    navigate,
    goBack,
    firebaseUser,
    setPostLoginRedirect,
    showToast,
    getSellerBadgeInfo,
    selectedCountry,
    selectedCity,
    onlyMyCity,
    setOnlyMyCity,
  } = useMarketplace();
  const { websiteName } = useSiteConfig();

  const safeProducts = useMemo(() => safeArray(products), [products]);
  const safeSellers = useMemo(() => safeArray(sellers), [sellers]);
  const safeWishlist = useMemo(() => safeArray<string>(wishlist), [wishlist]);

  const sellerLocationMap = useMemo(() => {
    const map = new Map<string, { city?: string; country?: string }>();
    for (const s of safeSellers) {
      map.set(s.sellerId, { city: s.city, country: s.country });
    }
    return map;
  }, [safeSellers]);

  const rawVideoProducts = useMemo(() => {
    return safeProducts.filter(
      (p) =>
        p.status === 'active' &&
        p.moderationStatus !== 'rejected' &&
        p.moderationStatus !== 'suspended' &&
        hasProductVideo(p),
    );
  }, [safeProducts]);

  const cityPartition = useMemo(
    () =>
      partitionByBuyerLocation(
        rawVideoProducts,
        (p) => sellerLocationMap.get(p.sellerId),
        selectedCountry,
        selectedCity,
        onlyMyCity,
      ),
    [onlyMyCity, rawVideoProducts, selectedCity, selectedCountry, sellerLocationMap],
  );

  const videoProducts = useMemo(
    () => [...cityPartition.sameCity, ...cityPartition.otherCities],
    [cityPartition.otherCities, cityPartition.sameCity],
  );
  const firstOtherCityIndex = cityPartition.hasActiveCityFilter ? cityPartition.sameCity.length : -1;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Array<HTMLElement | null>>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  // Track which vertical snap slide is currently in view so ONLY ONE video plays at a time
  useEffect(() => {
    const root = containerRef.current;
    if (!root || videoProducts.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          const idxAttr = entry.target.getAttribute('data-video-index');
          const idx = idxAttr ? Number(idxAttr) : -1;
          if (idx >= 0 && entry.intersectionRatio > bestRatio) {
            bestRatio = entry.intersectionRatio;
            bestIdx = idx;
          }
        }
        if (bestIdx >= 0 && bestRatio >= 0.55) {
          setActiveIndex(bestIdx);
        }
      },
      {
        root,
        threshold: [0.25, 0.55, 0.8],
      },
    );

    slideRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [videoProducts.length]);

  // Keep activeIndex in range if the list shrinks
  useEffect(() => {
    if (activeIndex >= videoProducts.length && videoProducts.length > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, videoProducts.length]);

  const wheelLockRef = useRef<number>(0);

  const scrollToSlide = useCallback((idx: number) => {
    const clamped = Math.max(0, Math.min(videoProducts.length - 1, idx));
    const target = slideRefs.current[clamped];
    if (target) {
      setActiveIndex(clamped);
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [videoProducts.length]);

  // Desktop keyboard navigation: ArrowUp / ArrowDown moves to previous / next video
  useEffect(() => {
    if (videoProducts.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToSlide(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToSlide(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, scrollToSlide, videoProducts.length]);

  // Desktop mouse wheel navigation: single notch moves smoothly to next/previous video
  useEffect(() => {
    if (videoProducts.length <= 1) return;
    const root = containerRef.current;
    if (!root) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 18) return;
      // Use stepped paging on desktop viewports so wheel works smoothly on dark side gutters too
      if (window.innerWidth <= 768) return;
      e.preventDefault();
      const now = Date.now();
      if (now - wheelLockRef.current < 420) return;
      wheelLockRef.current = now;
      if (e.deltaY > 0) {
        scrollToSlide(activeIndex + 1);
      } else {
        scrollToSlide(activeIndex - 1);
      }
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
  }, [activeIndex, scrollToSlide, videoProducts.length]);

  const handleBuyNow = (product: Product) => {
    addToCart(product, 1, safeArray<string>(product.variants)[0]);
    if (!firebaseUser) {
      setPostLoginRedirect('checkout');
      showToast('Please login as Buyer to continue to checkout.', 'info');
      navigate('login', { authRole: 'buyer' });
      return;
    }
    navigate('checkout');
  };

  const productIdSet = useMemo(() => new Set(safeProducts.map((p) => p.id)), [safeProducts]);

  const handleYehiChahiye = (product: Product) => {
    void incrementVideoYehiChahiyeTap(product.id);
    const action = resolveVideoYehiChahiyeAction(product, productIdSet);
    if (action.mode === 'buyer-request') {
      saveBuyerRequestPrefill(action.prefill);
      navigate('buyer-requests');
      return;
    }
    navigate('product', { productId: action.targetProductId });
  };

  const handleShare = async (product: Product) => {
    const shareUrl = `${window.location.origin}/videos#${encodeURIComponent(product.id)}`;
    const shareText = `${product.title} — ${formatPrice(product.price, currency)}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: product.title,
          text: shareText,
          url: shareUrl,
        });
        return;
      }
    } catch {
      // User dismissed native share sheet or unsupported — fallback to clipboard
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
        showToast('Video link copied to clipboard!', 'success');
        return;
      }
    } catch {
      // fallback below
    }
    showToast('Ready to share this product video.', 'info');
  };

  if (videoProducts.length === 0) {
    return (
      <div className="min-h-[calc(100dvh-4rem)] min-[769px]:min-h-dvh bg-[#070B14] text-white flex flex-col items-center justify-center px-6 text-center pb-24 min-[769px]:pb-0">
        <button
          type="button"
          onClick={goBack}
          aria-label="Go back"
          className="fixed top-4 left-4 z-30 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center backdrop-blur-xs cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="videos-empty-pulse w-[140px] h-[140px] rounded-full bg-gradient-to-br from-pink-500 via-fuchsia-500 to-purple-600 p-[3px] shadow-[0_0_38px_rgba(236,72,153,0.42),0_0_68px_rgba(147,51,234,0.32)]">
          <div className="w-full h-full rounded-full bg-[#0B0F1A] flex flex-col items-center justify-center gap-1.5">
            <Play className="w-12 h-12 text-white fill-white ml-1 drop-shadow-[0_0_12px_rgba(236,72,153,0.55)]" />
            <span className="font-display font-extrabold text-sm tracking-[0.22em] text-white uppercase">
              PLAY
            </span>
          </div>
        </div>

        <h1 className="mt-7 font-display font-bold text-2xl tracking-tight text-white">
          No Videos Yet
        </h1>
        <p className="mt-2 text-xs sm:text-sm text-slate-400 max-w-xs leading-relaxed">
          Product videos from sellers will appear here. Check back soon.
        </p>
        <button
          type="button"
          onClick={() => navigate('home')}
          className="mt-6 h-11 px-6 rounded-xl bg-gradient-to-r from-pink-500 via-fuchsia-500 to-purple-600 hover:brightness-110 text-white text-sm font-bold shadow-[0_8px_24px_rgba(192,38,211,0.35)] cursor-pointer transition-all"
        >
          Explore Products
        </button>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[calc(100dvh-4rem)] min-[769px]:h-dvh bg-[#070B14] text-white overflow-hidden">
      {/* Slim Top Overlay Header */}
      <div className="pointer-events-none absolute top-0 left-0 right-0 z-30 flex items-center justify-between px-4 pt-3.5 pb-6 bg-gradient-to-b from-black/65 to-transparent">
        <div className="pointer-events-auto flex items-center gap-2.5">
          <button
            type="button"
            onClick={goBack}
            aria-label="Go back"
            className="w-9 h-9 rounded-full bg-black/45 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-xs border border-white/15 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="font-display font-bold text-base tracking-tight drop-shadow-sm">
            Videos
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {cityPartition.hasActiveCityFilter && (
            <button
              type="button"
              onClick={() => setOnlyMyCity(!onlyMyCity)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border backdrop-blur-xs cursor-pointer transition-colors ${
                onlyMyCity
                  ? 'bg-[#0B5ED7] border-[#0B5ED7] text-white'
                  : 'bg-black/45 border-white/25 text-white hover:bg-black/70'
              }`}
            >
              My City Only
            </button>
          )}
          <span className="text-xs font-semibold text-white/85 bg-black/40 backdrop-blur-xs px-2.5 py-1 rounded-full tabular-nums">
            {activeIndex + 1} / {videoProducts.length}
          </span>
        </div>
      </div>

      {/* Desktop prev/next controls */}
      {videoProducts.length > 1 && (
        <div className="hidden min-[769px]:flex flex-col gap-2 absolute right-6 top-1/2 -translate-y-1/2 z-30">
          <button
            type="button"
            disabled={activeIndex <= 0}
            onClick={() => scrollToSlide(Math.max(0, activeIndex - 1))}
            aria-label="Previous video"
            className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-30 text-white flex items-center justify-center backdrop-blur-xs border border-white/20 cursor-pointer transition-colors"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <button
            type="button"
            disabled={activeIndex >= videoProducts.length - 1}
            onClick={() => scrollToSlide(Math.min(videoProducts.length - 1, activeIndex + 1))}
            aria-label="Next video"
            className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-30 text-white flex items-center justify-center backdrop-blur-xs border border-white/20 cursor-pointer transition-colors"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Vertical Full-Screen Snap Feed */}
      <div
        ref={containerRef}
        className="w-full h-full overflow-y-scroll snap-y snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {safeArray(videoProducts).map((product, index) => {
          const isActive = index === activeIndex;
          const isSaved = safeWishlist.includes(product.id);
          const inStock = Math.max(0, Number(product.stock) || 0) > 0;
          const sellerObj = safeSellers.find((s) => s.sellerId === product.sellerId);
          const sellerBadge = getSellerBadgeInfo(product.sellerId, sellerObj);
          const whatsappUrl = sellerBadge.canShowWhatsApp
            ? buildSellerWhatsAppUrl({
                phone: sellerObj?.whatsappNumber,
                productTitle: product.title,
                formattedPrice: formatPrice(product.price, currency),
                websiteName,
              })
            : '';

          return (
            <section
              key={product.id}
              data-video-index={index}
              ref={(el) => {
                slideRefs.current[index] = el;
              }}
              className="relative w-full h-full snap-start snap-always flex items-center justify-center bg-[#070B14]"
            >
              {/* Centered 450px full-height mobile-style feed on desktop, edge-to-edge on mobile */}
              <div className="relative w-full h-full min-[769px]:max-w-[450px] min-[769px]:h-dvh overflow-hidden bg-black min-[769px]:shadow-[0_0_50px_rgba(0,0,0,0.85)] min-[769px]:border-x min-[769px]:border-white/10">
                <ProductVideoPlayer product={product} isActive={isActive} />

                {/* Bottom gradient overlay for legibility */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-black/90 via-black/50 to-transparent z-10" />

                {/* Right-side vertical action bar (Wishlist, Share, View Product) */}
                <div className="absolute right-3 bottom-24 z-20 flex flex-col items-center gap-4">
                  <button
                    type="button"
                    onClick={() => toggleWishlist(product.id)}
                    aria-label={isSaved ? 'Remove from wishlist' : 'Add to wishlist'}
                    className="flex flex-col items-center gap-1 text-white cursor-pointer group"
                  >
                    <span
                      className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-xs border transition-colors ${
                        isSaved
                          ? 'bg-red-600 border-red-400 text-white'
                          : 'bg-black/50 border-white/20 text-white group-hover:bg-black/75'
                      }`}
                    >
                      <Heart className={`w-5 h-5 ${isSaved ? 'fill-white' : ''}`} />
                    </span>
                    <span className="text-[11px] font-semibold drop-shadow-sm">
                      {isSaved ? 'Saved' : 'Wishlist'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleShare(product)}
                    aria-label="Share product video"
                    className="flex flex-col items-center gap-1 text-white cursor-pointer group"
                  >
                    <span className="w-11 h-11 rounded-full bg-black/50 group-hover:bg-black/75 border border-white/20 flex items-center justify-center backdrop-blur-xs transition-colors">
                      <Share2 className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-semibold drop-shadow-sm">Share</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('product', { productId: product.id })}
                    aria-label="View Product"
                    className="flex flex-col items-center gap-1 text-white cursor-pointer group"
                  >
                    <span className="w-11 h-11 rounded-full bg-black/50 group-hover:bg-black/75 border border-white/20 flex items-center justify-center backdrop-blur-xs transition-colors">
                      <Eye className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-semibold drop-shadow-sm">View</span>
                  </button>
                </div>

                {/* Bottom overlay: seller store, product title, price, Buy Now & View Product */}
                <div className="absolute left-4 right-18 bottom-8 min-[769px]:bottom-5 z-20 space-y-2.5">
                  {firstOtherCityIndex >= 0 && index >= firstOtherCityIndex && (
                    <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 border border-white/25 backdrop-blur-xs text-[10px] font-bold text-amber-200">
                      <MapPin className="w-2.5 h-2.5" />
                      From Other Cities
                    </div>
                  )}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => navigate('seller-store', { sellerId: product.sellerId })}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90 hover:text-white cursor-pointer"
                    >
                      <Store className="w-3.5 h-3.5 text-blue-300" />
                      <span className="truncate max-w-[180px]">{product.sellerName}</span>
                    </button>
                    <SellerBadgePill
                      level={sellerBadge.level}
                      config={sellerBadge.levelConfig}
                      size="xs"
                    />
                    {getSellerLocationLabel(sellerObj) && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-black/50 border border-white/20 text-[10px] font-semibold text-white/90">
                        <MapPin className="w-2.5 h-2.5 text-blue-300" />
                        {getSellerLocationLabel(sellerObj)}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    <h2 className="font-display font-bold text-base leading-snug text-white line-clamp-2 drop-shadow-sm">
                      {product.title}
                    </h2>
                    <div className="flex items-baseline gap-2">
                      <span className="text-lg font-extrabold text-white tabular-nums drop-shadow-sm">
                        {formatPrice(product.price, currency)}
                      </span>
                      {product.previousPrice && product.previousPrice > product.price && (
                        <span className="text-xs text-white/65 line-through tabular-nums">
                          {formatPrice(product.previousPrice, currency)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2 pt-0.5 flex-wrap">
                    <button
                      type="button"
                      disabled={!inStock}
                      onClick={() => handleBuyNow(product)}
                      className="flex-1 min-w-[96px] h-10 px-3 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] disabled:bg-slate-600 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-lg cursor-pointer transition-colors"
                    >
                      <ShoppingBag className="w-4 h-4 shrink-0" />
                      {inStock ? 'Buy Now' : 'Out of Stock'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleYehiChahiye(product)}
                      className="h-10 px-3 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:brightness-110 text-white text-xs font-bold inline-flex items-center justify-center gap-1 shadow-lg cursor-pointer transition-all whitespace-nowrap"
                    >
                      <Megaphone className="w-3.5 h-3.5 shrink-0" />
                      I Want This
                    </button>
                    {whatsappUrl && (
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Chat on WhatsApp about ${product.title}`}
                        className="h-10 w-10 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white inline-flex items-center justify-center shadow-lg transition-colors shrink-0"
                      >
                        <MessageCircle className="w-5 h-5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
