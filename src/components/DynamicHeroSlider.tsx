import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { db } from '../lib/firebase';
import { hydrateHeroSliderConfig } from '../lib/externalImageUpload';
import { buildBannerOverlayBackground } from '../lib/bannerSettings';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { HERO_BANNER_IMAGE } from '../data/catalog';
import { HeroBannerSlide, HeroSliderConfig } from '../types/marketplace';

function handleBannerLink(
  rawLink: string | undefined,
  navigate: ReturnType<typeof useMarketplace>['navigate'],
  fallback: () => void,
) {
  const link = (rawLink || '').trim();
  if (!link) {
    fallback();
    return;
  }
  if (link.startsWith('https://') || link.startsWith('http://')) {
    const a = document.createElement('a');
    a.href = link;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
    return;
  }
  if (link.startsWith('#')) {
    const id = link.slice(1);
    if (id === 'deals') {
      navigate('category', { categoryId: 'deals' });
      return;
    }
    if (id === 'seller') {
      navigate('seller-onboarding');
      return;
    }
    if (id === 'shop') {
      navigate('category', { categoryId: 'all' });
      return;
    }
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
      return;
    }
  }
  if (link.startsWith('/category/')) {
    const catId = link.replace('/category/', '').split('/')[0] || 'all';
    navigate('category', { categoryId: catId });
    return;
  }
  fallback();
}

export const DynamicHeroSlider: React.FC = () => {
  const { navigate, mySellerStore, t } = useMarketplace();
  const { config, websiteName, bannerSettings } = useSiteConfig();
  const heroOverlayBg = useMemo(
    () => buildBannerOverlayBackground(bannerSettings.hero, 'to-right'),
    [bannerSettings.hero],
  );

  const HERO_CACHE_KEY = 'abbasihub_hero_slider_cache_v1';
  const [sliderConfig, setSliderConfig] = useState<HeroSliderConfig | null>(() => {
    try {
      const raw = localStorage.getItem(HERO_CACHE_KEY);
      return raw ? (JSON.parse(raw) as HeroSliderConfig) : null;
    } catch {
      return null;
    }
  });
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [isPaused, setIsPaused] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const resumeTimerRef = useRef<number | null>(null);
  const hydrationVersionRef = useRef(0);

  // Respect OS reduced-motion preference
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Cleanup resume timer on unmount
  useEffect(() => {
    return () => {
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
    };
  }, []);

  // Real-time Firestore listener on heroSlider + parallel hydration of per-slide Base64 docs
  useEffect(() => {
    let active = true;
    const unsub = onSnapshot(
      doc(db, 'config', 'heroSlider'),
      (snap) => {
        const version = ++hydrationVersionRef.current;
        if (!snap.exists()) {
          if (active) setSliderConfig(null);
          return;
        }
        void hydrateHeroSliderConfig(snap.data())
          .then((hydrated) => {
            if (active && hydrationVersionRef.current === version) {
              setSliderConfig(hydrated);
              try {
                localStorage.setItem(HERO_CACHE_KEY, JSON.stringify(hydrated));
              } catch {
                // ignore storage quota errors for large base64 banners
              }
            }
          })
          .catch(() => {
            // Keep existing slider state cleanly on transient error
          });
      },
      () => {
        // Silently keep fallback hero if offline or permission pending
      },
    );
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const slides: HeroBannerSlide[] = useMemo(() => {
    const remoteEnabled = (sliderConfig?.slides || []).filter(
      (s) => s.enabled && (s.desktopImageUrl || s.imageUrl),
    );
    if (remoteEnabled.length > 0) return remoteEnabled;

    // Graceful fallback to existing Admin SiteConfig hero if 0 dynamic slides enabled
    return [
      {
        id: 'fallback-hero',
        desktopImageUrl: config.hero.bannerImage || HERO_BANNER_IMAGE,
        mainHeading: config.hero.title.includes(websiteName)
          ? config.hero.title.replace(websiteName, '').trim()
          : config.hero.title,
        highlightedText: config.hero.title.includes(websiteName) ? websiteName : '',
        description: config.hero.subtitle || t.heroSubtitle,
        primaryBtnText: config.hero.buttonText || t.startShopping,
        primaryBtnLink: config.hero.buttonLink || '#shop',
        secondaryBtnText: t.exploreDeals,
        secondaryBtnLink: '#deals',
        altText: config.hero.title || `${websiteName} marketplace banner`,
        enabled: true,
        order: 0,
      },
    ];
  }, [config.hero, sliderConfig, t.exploreDeals, t.heroSubtitle, t.startShopping, websiteName]);

  const intervalMs = sliderConfig?.autoSlideIntervalMs || 5000;
  const speedMs = prefersReducedMotion ? 0 : sliderConfig?.transitionSpeedMs || 650;

  // Keep activeIndex in bounds when slides change
  useEffect(() => {
    if (activeIndex >= slides.length) {
      setActiveIndex(0);
      setDirection(1);
    }
  }, [activeIndex, slides.length]);

  // Preload next slide image for smooth zero-flicker transitions
  useEffect(() => {
    if (slides.length <= 1) return;
    const nextIdx =
      activeIndex + direction >= slides.length
        ? Math.max(0, slides.length - 2)
        : activeIndex + direction < 0
          ? Math.min(slides.length - 1, 1)
          : activeIndex + direction;
    const nextSlide = slides[Math.max(0, Math.min(slides.length - 1, nextIdx))];
    const nextDesktop = nextSlide?.desktopImageUrl || nextSlide?.imageUrl;
    if (nextDesktop) {
      const img = new Image();
      img.src = nextDesktop;
    }
    if (nextSlide?.mobileImageUrl) {
      const mImg = new Image();
      mImg.src = nextSlide.mobileImageUrl;
    }
  }, [activeIndex, direction, slides]);

  // Smooth ping-pong autoplay using timeout so arrow/dot/swipe interactions always reset the timer cleanly:
  // Slide 1 -> 2 -> ... -> Last -> reverse -> ... -> Slide 1 -> Repeat forever.
  useEffect(() => {
    if (slides.length <= 1 || isPaused || manualPaused || prefersReducedMotion) return;
    const timer = window.setTimeout(() => {
      if (direction === 1) {
        if (activeIndex >= slides.length - 1) {
          setDirection(-1);
          setActiveIndex(Math.max(0, activeIndex - 1));
        } else {
          setActiveIndex(activeIndex + 1);
        }
      } else {
        if (activeIndex <= 0) {
          setDirection(1);
          setActiveIndex(Math.min(slides.length - 1, activeIndex + 1));
        } else {
          setActiveIndex(activeIndex - 1);
        }
      }
    }, intervalMs);
    return () => window.clearTimeout(timer);
  }, [activeIndex, direction, intervalMs, isPaused, manualPaused, prefersReducedMotion, slides.length]);

  const pauseInteraction = () => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    setIsPaused(true);
  };

  const scheduleResumeAfter3Sec = () => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = window.setTimeout(() => {
      setIsPaused(false);
      resumeTimerRef.current = null;
    }, 3000);
  };

  const goPrev = () => {
    if (slides.length <= 1) return;
    setDirection(-1);
    setActiveIndex((prev) => (prev <= 0 ? slides.length - 1 : prev - 1));
  };

  const goNext = () => {
    if (slides.length <= 1) return;
    setDirection(1);
    setActiveIndex((prev) => (prev >= slides.length - 1 ? 0 : prev + 1));
  };

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    pauseInteraction();
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartX.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartX.current = null;
    if (startX !== null && endX !== null) {
      const delta = endX - startX;
      if (delta > 40) goPrev();
      else if (delta < -40) goNext();
    }
    scheduleResumeAfter3Sec();
  };

  return (
    <div
      className="relative flex-1 rounded-2xl overflow-hidden bg-gradient-to-r from-[#DBEAFE] via-[#EBF4FF] to-[#F8FAFC] dark:from-slate-900 dark:via-slate-900 dark:to-slate-800 border border-blue-100 min-h-[300px] sm:min-h-[340px] flex select-none"
      onMouseEnter={pauseInteraction}
      onMouseLeave={scheduleResumeAfter3Sec}
      onFocusCapture={pauseInteraction}
      onBlurCapture={scheduleResumeAfter3Sec}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured marketplace banners"
    >
      {/* Horizontal Ping-Pong Track */}
      <div
        dir="ltr"
        className="flex w-full h-full will-change-transform"
        style={{
          transform: `translate3d(-${activeIndex * 100}%, 0, 0)`,
          transition: speedMs > 0 ? `transform ${speedMs}ms ease-in-out` : 'none',
        }}
      >
        {slides.map((slide, idx) => {
          const isCurrent = idx === activeIndex;
          const desktopSrc = slide.desktopImageUrl || slide.imageUrl || '';
          const hasTextOverlay = Boolean(
            slide.mainHeading?.trim() ||
              slide.highlightedText?.trim() ||
              slide.description?.trim() ||
              slide.primaryBtnText?.trim() ||
              slide.secondaryBtnText?.trim(),
          );
          return (
            <div
              key={slide.id}
              className="relative w-full shrink-0 min-h-[300px] sm:min-h-[340px] flex items-center"
              aria-hidden={!isCurrent}
            >
              {/* Desktop image */}
              {desktopSrc && !failedImages[desktopSrc] && (
                <img
                  src={desktopSrc}
                  alt={slide.altText || slide.mainHeading || `${websiteName} banner ${idx + 1}`}
                  loading={idx <= 1 ? 'eager' : 'lazy'}
                  decoding={idx === 0 ? 'sync' : 'async'}
                  onError={() => setFailedImages((prev) => ({ ...prev, [desktopSrc]: true }))}
                  className={`absolute inset-0 w-full h-full object-cover ${
                    hasTextOverlay ? 'object-right opacity-90 dark:opacity-55' : 'object-center opacity-100'
                  } ${slide.mobileImageUrl && !failedImages[slide.mobileImageUrl] ? 'hidden sm:block' : 'block'}`}
                />
              )}
              {/* Mobile image (optional override) */}
              {slide.mobileImageUrl && !failedImages[slide.mobileImageUrl] && (
                <img
                  src={slide.mobileImageUrl}
                  alt={slide.altText || slide.mainHeading || `ABBASIHUB banner ${idx + 1}`}
                  loading={idx <= 1 ? 'eager' : 'lazy'}
                  decoding={idx === 0 ? 'sync' : 'async'}
                  onError={() =>
                    setFailedImages((prev) => ({ ...prev, [slide.mobileImageUrl as string]: true }))
                  }
                  className={`sm:hidden absolute inset-0 w-full h-full object-cover object-center ${
                    hasTextOverlay ? 'opacity-90 dark:opacity-55' : 'opacity-100'
                  }`}
                />
              )}

              {hasTextOverlay && (
                <>
                  <div
                    aria-hidden="true"
                    className={`absolute inset-0 pointer-events-none ${
                      bannerSettings.hero.gradientEnabled ? 'md:w-[70%]' : ''
                    }`}
                    style={{ background: heroOverlayBg }}
                  />

                  {/* Text overlay */}
                  <div
                    dir="auto"
                    className="relative z-10 p-6 sm:p-10 max-w-xl"
                  >
                    {(slide.mainHeading || slide.highlightedText) && (
                      <h1
                        className="font-display font-extrabold text-slate-900 leading-[1.08] tracking-tight mb-3"
                        style={{ fontSize: 'clamp(1.65rem, 3.6vw, 2.75rem)', textWrap: 'balance' }}
                      >
                        {slide.mainHeading}{' '}
                        {slide.highlightedText && (
                          <span style={{ color: config.theme.mainColor }}>{slide.highlightedText}</span>
                        )}
                      </h1>
                    )}
                    {slide.description && (
                      <p className="text-sm sm:text-base text-slate-700 mb-6 max-w-md leading-relaxed">
                        {slide.description}
                      </p>
                    )}
                    {(slide.primaryBtnText || slide.secondaryBtnText) && (
                      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                        {slide.primaryBtnText && (
                          <button
                            type="button"
                            tabIndex={isCurrent ? 0 : -1}
                            onClick={() =>
                              handleBannerLink(slide.primaryBtnLink, navigate, () =>
                                navigate('category', { categoryId: 'all' }),
                              )
                            }
                            className="h-11 px-5 sm:px-6 rounded-lg text-white text-sm font-semibold flex items-center gap-2 shadow-sm transition-opacity hover:opacity-95 cursor-pointer"
                            style={{ backgroundColor: config.theme.buttonColor }}
                          >
                            {slide.primaryBtnText}
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        )}
                        {slide.secondaryBtnText && (
                          <button
                            type="button"
                            tabIndex={isCurrent ? 0 : -1}
                            onClick={() =>
                              handleBannerLink(slide.secondaryBtnLink, navigate, () =>
                                navigate('category', { categoryId: 'deals' }),
                              )
                            }
                            className="h-11 px-5 rounded-lg bg-white hover:bg-blue-50 border text-sm font-semibold transition-colors cursor-pointer"
                            style={{ color: config.theme.mainColor, borderColor: `${config.theme.mainColor}4d` }}
                          >
                            {slide.secondaryBtnText}
                          </button>
                        )}
                        {idx === 0 && !slide.secondaryBtnText && (
                          <button
                            type="button"
                            tabIndex={isCurrent ? 0 : -1}
                            onClick={() => navigate(mySellerStore ? 'seller-dashboard' : 'seller-onboarding')}
                            className="h-11 px-3 rounded-lg text-slate-700 hover:text-[#0B5ED7] text-sm font-semibold underline-offset-4 hover:underline cursor-pointer"
                          >
                            {t.becomeSeller}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop Left/Right Arrows & Bottom Dots (hidden when only 1 enabled slide) */}
      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous hero banner"
            className="hidden sm:flex absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-slate-800 border border-slate-200/80 shadow-sm items-center justify-center cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next hero banner"
            className="hidden sm:flex absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-slate-800 border border-slate-200/80 shadow-sm items-center justify-center cursor-pointer transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-slate-900/40 backdrop-blur-xs px-3 py-1.5 rounded-full">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Go to slide ${idx + 1}`}
                aria-current={idx === activeIndex ? 'true' : undefined}
                onClick={() => {
                  if (idx > activeIndex) setDirection(1);
                  else if (idx < activeIndex) setDirection(-1);
                  setActiveIndex(idx);
                }}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === activeIndex ? 'w-5 bg-white' : 'w-2 bg-white/55 hover:bg-white/85'
                }`}
              />
            ))}
            <button
              type="button"
              onClick={() => setManualPaused((v) => !v)}
              aria-label={manualPaused ? 'Resume slideshow' : 'Pause slideshow'}
              className="ml-1 text-white/90 hover:text-white cursor-pointer"
            >
              {manualPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            </button>
          </div>
        </>
      )}
    </div>
  );
};
