import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { ArrowRight, ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import { db } from '../lib/firebase';
import { sanitizeDealsSliderConfig } from '../lib/externalImageUpload';
import { buildBannerOverlayBackground } from '../lib/bannerSettings';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { replaceBrandDisplayName } from '../lib/websiteBranding';
import { DealBannerSlide, DealsSliderConfig } from '../types/marketplace';

function formatCountdown(endIso: string, nowMs: number): string | null {
  if (!endIso) return null;
  const endMs = Date.parse(endIso);
  if (!Number.isFinite(endMs)) return null;
  const diff = endMs - nowMs;
  if (diff <= 0) return null;

  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(days)}d : ${pad(hours)}h : ${pad(mins)}m : ${pad(secs)}s`;
}

function openDealLink(
  rawLink: string | undefined,
  navigate: ReturnType<typeof useMarketplace>['navigate'],
) {
  const link = (rawLink || '').trim();
  if (link.startsWith('https://') || link.startsWith('http://')) {
    const a = document.createElement('a');
    a.href = link;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
    return;
  }
  if (link.startsWith('/category/')) {
    const catId = link.replace('/category/', '').split('/')[0] || 'deals';
    navigate('category', { categoryId: catId });
    return;
  }
  navigate('category', { categoryId: 'deals' });
}

export const DynamicDealsSlider: React.FC = () => {
  const { navigate, t } = useMarketplace();
  const { config, websiteName, bannerSettings } = useSiteConfig();
  const flashStyle = bannerSettings.flashDeal;
  const flashOverlayBg = useMemo(
    () => buildBannerOverlayBackground(flashStyle, 'to-bottom'),
    [flashStyle],
  );

  const DEALS_CACHE_KEY = 'abbasihub_deals_slider_cache_v1';
  const [dealsConfig, setDealsConfig] = useState<DealsSliderConfig | null>(() => {
    try {
      const raw = localStorage.getItem(DEALS_CACHE_KEY);
      return raw ? (JSON.parse(raw) as DealsSliderConfig) : null;
    } catch {
      return null;
    }
  });
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [isPaused, setIsPaused] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Tick every second so each deal's countdown stays live and expired deals deactivate automatically
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Single Firestore listener for deals config
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'config', 'dealsSlider'),
      (snap) => {
        if (snap.exists()) {
          const parsed = sanitizeDealsSliderConfig(snap.data());
          setDealsConfig(parsed);
          try {
            localStorage.setItem(DEALS_CACHE_KEY, JSON.stringify(parsed));
          } catch {
            // ignore storage quota errors
          }
        } else {
          setDealsConfig(null);
        }
      },
      () => {
        // Keep fallback offerBanner if offline or permissions pending
      },
    );
    return () => unsub();
  }, []);

  const activeDeals: DealBannerSlide[] = useMemo(() => {
    const remoteDeals = dealsConfig?.deals;
    if (remoteDeals && remoteDeals.length > 0) {
      return remoteDeals.filter((d) => {
        if (!d.enabled) return false;
        if (d.startDateTime) {
          const s = Date.parse(d.startDateTime);
          if (Number.isFinite(s) && s > nowMs) return false; // future deal not started yet
        }
        if (d.endDateTime) {
          const e = Date.parse(d.endDateTime);
          if (Number.isFinite(e) && e <= nowMs) return false; // expired deal auto-hidden
        }
        return true;
      });
    }

    // Fallback to existing SiteConfig offerBanner only when Admin hasn't configured dynamic deals yet
    return [
      {
        id: 'fallback-deal',
        imageUrl: config.offerBanner.backgroundImage || '',
        title: config.offerBanner.discount || t.dealsHeadline,
        subtitle: replaceBrandDisplayName(config.offerBanner.title || t.dealsSubtitle, websiteName),
        discountPercent: '',
        startDateTime: '',
        endDateTime: '',
        showCountdown: Boolean(config.offerBanner.timerText),
        buttonText: config.offerBanner.buttonText || t.shopDeals,
        buttonLink: '',
        enabled: true,
        order: 0,
      },
    ];
  }, [config.offerBanner, dealsConfig, nowMs, t.dealsHeadline, t.dealsSubtitle, t.shopDeals, websiteName]);

  const intervalMs = dealsConfig?.autoSlideIntervalMs || 5000;
  const speedMs = prefersReducedMotion ? 0 : dealsConfig?.transitionSpeedMs || 650;

  useEffect(() => {
    if (activeIndex >= activeDeals.length) {
      setActiveIndex(0);
      setDirection(1);
    }
  }, [activeDeals.length, activeIndex]);

  // Ping-pong autoplay: right-to-left -> reverse left-to-right -> repeat
  useEffect(() => {
    if (activeDeals.length <= 1 || isPaused || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => {
        if (direction === 1) {
          if (prev >= activeDeals.length - 1) {
            setDirection(-1);
            return Math.max(0, prev - 1);
          }
          return prev + 1;
        } else {
          if (prev <= 0) {
            setDirection(1);
            return Math.min(activeDeals.length - 1, prev + 1);
          }
          return prev - 1;
        }
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [activeDeals.length, direction, intervalMs, isPaused, prefersReducedMotion]);

  if (activeDeals.length === 0) {
    return null;
  }

  const goPrev = () => {
    setDirection(-1);
    setActiveIndex((prev) => (prev <= 0 ? activeDeals.length - 1 : prev - 1));
  };

  const goNext = () => {
    setDirection(1);
    setActiveIndex((prev) => (prev >= activeDeals.length - 1 ? 0 : prev + 1));
  };

  return (
    <section
      className="deal-banner-card relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#FBBF24] via-[#F59E0B] to-[#EA580C] text-slate-900"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
        setIsPaused(true);
      }}
      onTouchEnd={(e) => {
        const s = touchStartX.current;
        const end = e.changedTouches[0]?.clientX ?? null;
        touchStartX.current = null;
        if (s !== null && end !== null) {
          if (end - s > 40) goPrev();
          else if (end - s < -40) goNext();
        }
        setIsPaused(false);
      }}
      role="region"
      aria-roledescription="carousel"
      aria-label="Today's Deals"
    >
      <div
        dir="ltr"
        className="flex w-full will-change-transform"
        style={{
          transform: `translate3d(-${activeIndex * 100}%, 0, 0)`,
          transition: speedMs > 0 ? `transform ${speedMs}ms cubic-bezier(0.22, 1, 0.36, 1)` : 'none',
        }}
      >
        {activeDeals.map((deal, idx) => {
          const isCurrent = idx === activeIndex;
          const liveTimer =
            deal.id === 'fallback-deal'
              ? config.offerBanner.timerText || null
              : deal.showCountdown
                ? formatCountdown(deal.endDateTime, nowMs)
                : null;
          return (
            <div
              key={deal.id}
              className="relative w-full shrink-0 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
              aria-hidden={!isCurrent}
            >
              {deal.imageUrl && !failedImages[deal.imageUrl] ? (
                <>
                  <img
                    src={deal.imageUrl}
                    alt={deal.title}
                    loading={idx === 0 ? 'eager' : 'lazy'}
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [deal.imageUrl as string]: true }))
                    }
                    className="absolute inset-0 w-full h-full object-cover opacity-100 pointer-events-none"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none"
                    style={{ background: flashOverlayBg }}
                  />
                </>
              ) : (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none"
                  style={{ background: flashOverlayBg }}
                />
              )}

              <div
                key={`${deal.id}-${isCurrent ? 'active' : 'idle'}-${activeIndex}`}
                dir="auto"
                className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 pr-6 md:pr-0"
                style={{
                  opacity: isCurrent ? 1 : 0,
                  transition: speedMs > 0 ? `opacity ${Math.round(speedMs * 0.55)}ms ease` : 'none',
                }}
              >
                <div>
                  <div
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/90 text-[#0B5ED7] text-xs font-bold mb-2 ${
                      isCurrent ? 'home-deal-badge-in' : ''
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5 text-orange-500" />
                    {deal.discountPercent ? `${deal.discountPercent} OFF` : config.offerBanner.badge || t.todaysDeals}
                  </div>
                  <h2
                    className={`font-display font-extrabold text-2xl sm:text-3xl leading-tight mb-1 ${
                      isCurrent ? 'home-deal-heading-in' : ''
                    }`}
                    style={{
                      color: flashStyle.textColor,
                      textShadow: deal.imageUrl ? '0 1px 6px rgba(0, 0, 0, 0.45)' : undefined,
                    }}
                  >
                    {deal.title}
                  </h2>
                  {deal.subtitle && (
                    <p
                      className={`text-xs sm:text-sm leading-relaxed ${
                        isCurrent ? 'home-deal-sub-in' : ''
                      }`}
                      style={{
                        color: flashStyle.textColor,
                        opacity: 0.94,
                        textShadow: deal.imageUrl ? '0 1px 4px rgba(0, 0, 0, 0.4)' : undefined,
                      }}
                    >
                      {deal.subtitle}
                    </p>
                  )}
                </div>
                {liveTimer && (
                  <div
                    className={`inline-block self-start sm:self-center px-3 py-1.5 rounded-lg bg-slate-900/90 text-white text-xs font-bold tabular-nums shrink-0 ${
                      isCurrent ? 'home-deal-timer-in' : ''
                    }`}
                  >
                    {liveTimer}
                  </div>
                )}
              </div>

              <button
                key={`${deal.id}-btn-${activeIndex}`}
                type="button"
                tabIndex={isCurrent ? 0 : -1}
                onClick={() => openDealLink(deal.buttonLink, navigate)}
                className={`relative z-10 w-full md:w-auto px-6 h-10 rounded-lg text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-95 shrink-0 shadow-sm ${
                  isCurrent ? 'home-hero-cta-in' : ''
                }`}
                style={{ backgroundColor: flashStyle.buttonColor || config.theme.buttonColor }}
              >
                {deal.buttonText || t.shopDeals} <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {activeDeals.length > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous deal"
            className="hidden sm:flex absolute left-1.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full bg-white/80 hover:bg-white text-slate-900 items-center justify-center cursor-pointer shadow-xs"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next deal"
            className="hidden sm:flex absolute right-1.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full bg-white/80 hover:bg-white text-slate-900 items-center justify-center cursor-pointer shadow-xs"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="relative z-20 pb-2.5 flex items-center justify-center gap-1.5">
            {activeDeals.map((d, idx) => (
              <button
                key={d.id}
                type="button"
                aria-label={`View deal ${idx + 1}`}
                onClick={() => {
                  setDirection(idx >= activeIndex ? 1 : -1);
                  setActiveIndex(idx);
                }}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === activeIndex ? 'w-5 bg-slate-900' : 'w-1.5 bg-slate-900/35 hover:bg-slate-900/60'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
};
