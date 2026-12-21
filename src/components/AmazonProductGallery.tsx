import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, Maximize2, Search, X } from 'lucide-react';
import { ProductVisual } from './VisualAssets';

interface AmazonProductGalleryProps {
  images: string[];
  title: string;
  visualKey?: string;
  discountPct?: number;
}

export const AmazonProductGallery: React.FC<AmazonProductGalleryProps> = ({
  images,
  title,
  visualKey,
  discountPct = 0,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  // Desktop hover zoom (2x)
  const [hoverZoom, setHoverZoom] = useState<{ active: boolean; xPct: number; yPct: number }>({
    active: false,
    xPct: 50,
    yPct: 50,
  });

  // Mobile inline swipe
  const touchStartXRef = useRef<number | null>(null);
  const touchDeltaXRef = useRef<number>(0);

  // Fullscreen pinch-zoom & swipe
  const [modalScale, setModalScale] = useState(1);
  const [modalOffset, setModalOffset] = useState({ x: 0, y: 0 });
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(1);
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const modalSwipeStartXRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);

  const count = images.length;
  const safeIndex = count > 0 ? Math.min(activeIndex, count - 1) : 0;
  const currentUrl = count > 0 ? images[safeIndex] : '';
  const hasMultiple = count > 1;
  const isCurrentBroken = Boolean(currentUrl && brokenUrls[currentUrl]);

  useEffect(() => {
    setActiveIndex(0);
    setBrokenUrls({});
    setFullscreenOpen(false);
    setHoverZoom({ active: false, xPct: 50, yPct: 50 });
  }, [title, count]);

  const preloadUrl = useCallback((url?: string) => {
    if (!url || typeof window === 'undefined') return;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.src = url;
  }, []);

  useEffect(() => {
    if (count > 1) {
      preloadUrl(images[(safeIndex + 1) % count]);
      preloadUrl(images[(safeIndex - 1 + count) % count]);
    }
  }, [count, images, preloadUrl, safeIndex]);

  useEffect(() => {
    if (!fullscreenOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFullscreenOpen(false);
      } else if (e.key === 'ArrowRight' && count > 1) {
        setActiveIndex((prev) => (prev + 1) % count);
        setModalScale(1);
        setModalOffset({ x: 0, y: 0 });
      } else if (e.key === 'ArrowLeft' && count > 1) {
        setActiveIndex((prev) => (prev - 1 + count) % count);
        setModalScale(1);
        setModalOffset({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count, fullscreenOpen]);

  const goPrev = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (count <= 1) return;
      setActiveIndex((prev) => (prev - 1 + count) % count);
      setModalScale(1);
      setModalOffset({ x: 0, y: 0 });
    },
    [count],
  );

  const goNext = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (count <= 1) return;
      setActiveIndex((prev) => (prev + 1) % count);
      setModalScale(1);
      setModalOffset({ x: 0, y: 0 });
    },
    [count],
  );

  const openFullscreen = () => {
    if (!currentUrl || isCurrentBroken) return;
    setModalScale(1);
    setModalOffset({ x: 0, y: 0 });
    setFullscreenOpen(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!currentUrl || isCurrentBroken) return;
    if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setHoverZoom({ active: true, xPct, yPct });
  };

  const handleMainTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || !hasMultiple) return;
    touchStartXRef.current = e.touches[0].clientX;
    touchDeltaXRef.current = 0;
  };

  const handleMainTouchMove = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || e.touches.length !== 1) return;
    touchDeltaXRef.current = e.touches[0].clientX - touchStartXRef.current;
  };

  const handleMainTouchEnd = () => {
    if (touchStartXRef.current === null) return;
    const delta = touchDeltaXRef.current;
    touchStartXRef.current = null;
    touchDeltaXRef.current = 0;
    if (Math.abs(delta) > 42) {
      if (delta < 0) {
        setActiveIndex((prev) => (prev + 1) % count);
      } else {
        setActiveIndex((prev) => (prev - 1 + count) % count);
      }
    }
  };

  const getTouchDist = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const handleModalTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchStartDistRef.current = getTouchDist(e.touches[0], e.touches[1]);
      pinchStartScaleRef.current = modalScale;
      panStartRef.current = null;
      modalSwipeStartXRef.current = null;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        setModalScale((prev) => {
          const next = prev > 1.2 ? 1 : 2.2;
          if (next === 1) setModalOffset({ x: 0, y: 0 });
          return next;
        });
        lastTapRef.current = 0;
        return;
      }
      lastTapRef.current = now;

      if (modalScale > 1.05) {
        panStartRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          origX: modalOffset.x,
          origY: modalOffset.y,
        };
      } else {
        modalSwipeStartXRef.current = e.touches[0].clientX;
      }
    }
  };

  const handleModalTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      const ratio = dist / pinchStartDistRef.current;
      const nextScale = Math.max(1, Math.min(3.5, pinchStartScaleRef.current * ratio));
      setModalScale(nextScale);
      if (nextScale <= 1.02) setModalOffset({ x: 0, y: 0 });
    } else if (e.touches.length === 1 && panStartRef.current && modalScale > 1.05) {
      const dx = e.touches[0].clientX - panStartRef.current.x;
      const dy = e.touches[0].clientY - panStartRef.current.y;
      setModalOffset({
        x: Math.max(-220, Math.min(220, panStartRef.current.origX + dx)),
        y: Math.max(-220, Math.min(220, panStartRef.current.origY + dy)),
      });
    }
  };

  const handleModalTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) {
      pinchStartDistRef.current = null;
    }
    if (e.touches.length === 0) {
      panStartRef.current = null;
      if (modalSwipeStartXRef.current !== null && modalScale <= 1.05 && hasMultiple) {
        const endX = e.changedTouches[0]?.clientX ?? modalSwipeStartXRef.current;
        const delta = endX - modalSwipeStartXRef.current;
        if (Math.abs(delta) > 45) {
          if (delta < 0) goNext();
          else goPrev();
        }
      }
      modalSwipeStartXRef.current = null;
    }
  };

  return (
    <div className="space-y-3">
      {/* Main Large Image Container (White BG, Rounded 12px, Centered Product) */}
      <div
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverZoom({ active: false, xPct: 50, yPct: 50 })}
        onTouchStart={handleMainTouchStart}
        onTouchMove={handleMainTouchMove}
        onTouchEnd={handleMainTouchEnd}
        onClick={openFullscreen}
        className="group relative w-full bg-white rounded-xl border border-slate-200/90 shadow-xs aspect-square max-h-[440px] flex items-center justify-center overflow-hidden p-4 sm:p-6 select-none cursor-zoom-in"
      >
        {/* Top-Left Discount Badge matching Reference (-22%) */}
        {discountPct > 0 && (
          <span className="absolute top-3 left-3 z-20 px-2 py-0.5 rounded bg-white/95 border border-red-200 text-[#CC0C39] text-xs font-bold tabular-nums shadow-2xs">
            -{discountPct}%
          </span>
        )}

        {/* Top-Right Counter when multiple images */}
        {hasMultiple && (
          <span className="absolute top-3 right-3 z-20 px-2 py-0.5 rounded bg-slate-900/75 text-white text-[11px] font-semibold tabular-nums">
            {safeIndex + 1} / {count}
          </span>
        )}

        {/* Main Image / Placeholder */}
        {count === 0 ? (
          visualKey ? (
            <ProductVisual
              visualKey={visualKey}
              title={title}
              className="w-full h-full max-h-[380px] object-contain"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 text-slate-400">
              <ImageOff className="w-10 h-10" />
              <span className="text-xs font-semibold">No Image</span>
            </div>
          )
        ) : isCurrentBroken ? (
          <div className="flex flex-col items-center justify-center gap-2 text-slate-400">
            <ImageOff className="w-10 h-10" />
            <span className="text-xs font-semibold">No Image</span>
          </div>
        ) : (
          <img
            src={currentUrl}
            alt={`${title} - view ${safeIndex + 1}`}
            referrerPolicy="no-referrer"
            onError={() => setBrokenUrls((prev) => ({ ...prev, [currentUrl]: true }))}
            style={
              hoverZoom.active
                ? {
                    transform: 'scale(2)',
                    transformOrigin: `${hoverZoom.xPct}% ${hoverZoom.yPct}%`,
                  }
                : undefined
            }
            className="w-full h-full max-h-[390px] object-contain transition-transform duration-150 ease-out"
          />
        )}

        {/* Desktop Hover Prev/Next Arrows (hidden if only 1 image) */}
        {hasMultiple && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous product image"
              className="hidden md:flex absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-white/95 border border-slate-200 shadow-md items-center justify-center text-slate-700 hover:text-[#0B5ED7] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next product image"
              className="hidden md:flex absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-white/95 border border-slate-200 shadow-md items-center justify-center text-slate-700 hover:text-[#0B5ED7] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}

        {/* Mobile tap to expand hint */}
        {currentUrl && !isCurrentBroken && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openFullscreen();
            }}
            aria-label="Open fullscreen image gallery"
            className="md:hidden absolute bottom-2.5 right-2.5 z-20 h-7 px-2 rounded-md bg-slate-900/65 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Tap to zoom</span>
          </button>
        )}
      </div>

      {/* Mobile Dots Indicator (hidden when <= 1 image) */}
      {hasMultiple && (
        <div className="flex md:hidden items-center justify-center gap-1.5" aria-label="Slide indicators">
          {images.map((_, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={`dot-${idx}`}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`Go to image ${idx + 1}`}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  active ? 'w-5 bg-[#0B5ED7]' : 'w-2 bg-slate-300'
                }`}
              />
            );
          })}
        </div>
      )}

      {/* Horizontal Row of 60x60 Thumbnails BELOW Main Image (Desktop & Mobile — hidden if <= 1 image) */}
      {hasMultiple && (
        <div
          className="flex items-center justify-center sm:justify-start gap-2 overflow-x-auto pb-0.5"
          aria-label="Product image thumbnails"
        >
          {images.map((url, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={`thumb-${idx}-${url.slice(0, 24)}`}
                type="button"
                onMouseEnter={() => {
                  preloadUrl(url);
                  setActiveIndex(idx);
                }}
                onClick={() => setActiveIndex(idx)}
                aria-label={`Select image ${idx + 1} of ${count}`}
                aria-current={active ? 'true' : undefined}
                className={`w-[60px] h-[60px] rounded-lg bg-white p-1 border-2 shrink-0 overflow-hidden transition-all cursor-pointer ${
                  active
                    ? 'border-[#0B5ED7] ring-2 ring-[#0B5ED7]/20 shadow-xs'
                    : 'border-slate-300 hover:border-slate-400'
                }`}
              >
                {brokenUrls[url] ? (
                  <div className="w-full h-full flex items-center justify-center bg-slate-50 text-slate-400">
                    <ImageOff className="w-4 h-4" />
                  </div>
                ) : (
                  <img
                    src={url}
                    alt={`${title} thumbnail ${idx + 1}`}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenUrls((prev) => ({ ...prev, [url]: true }))}
                    className="w-full h-full object-contain"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Exact Amazon Caption Below Thumbnails */}
      {currentUrl && !isCurrentBroken && (
        <div className="hidden md:flex items-center justify-center gap-1.5 text-xs text-slate-500 pt-0.5">
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <span>Roll over image to zoom in</span>
        </div>
      )}

      {/* Fullscreen Zoom & Swipe Lightbox Modal */}
      {fullscreenOpen && currentUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex flex-col justify-between"
          role="dialog"
          aria-modal="true"
          aria-label={`${title} image gallery`}
        >
          <div className="flex items-center justify-between px-4 py-3 text-white">
            <div className="text-xs sm:text-sm font-semibold tabular-nums">
              {hasMultiple ? `${safeIndex + 1} / ${count}` : title}
            </div>
            <div className="flex items-center gap-2">
              {modalScale > 1.05 && (
                <button
                  type="button"
                  onClick={() => {
                    setModalScale(1);
                    setModalOffset({ x: 0, y: 0 });
                  }}
                  className="h-9 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                >
                  Reset Zoom
                </button>
              )}
              <button
                type="button"
                onClick={() => setFullscreenOpen(false)}
                aria-label="Close fullscreen gallery"
                className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div
            onTouchStart={handleModalTouchStart}
            onTouchMove={handleModalTouchMove}
            onTouchEnd={handleModalTouchEnd}
            className="relative flex-1 flex items-center justify-center overflow-hidden px-4 touch-none"
          >
            <img
              src={currentUrl}
              alt={`${title} enlarged view ${safeIndex + 1}`}
              referrerPolicy="no-referrer"
              style={{
                transform: `translate(${modalOffset.x}px, ${modalOffset.y}px) scale(${modalScale})`,
              }}
              className="max-h-[76vh] max-w-full object-contain bg-white rounded-xl p-2 transition-transform duration-100 select-none"
            />

            {hasMultiple && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Previous image"
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Next image"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </>
            )}
          </div>

          <div className="px-4 py-3 space-y-2 text-center">
            <div className="text-[11px] text-white/70">
              Pinch or double-tap to zoom · Swipe to switch photos
            </div>
            {hasMultiple && (
              <div className="flex items-center justify-center gap-2 overflow-x-auto pb-1">
                {images.map((url, idx) => (
                  <button
                    key={`fs-thumb-${idx}`}
                    type="button"
                    onClick={() => {
                      setActiveIndex(idx);
                      setModalScale(1);
                      setModalOffset({ x: 0, y: 0 });
                    }}
                    className={`w-12 h-12 rounded-lg bg-white p-0.5 border-2 shrink-0 overflow-hidden cursor-pointer ${
                      idx === safeIndex ? 'border-[#0B5ED7] scale-105' : 'border-white/30 opacity-70'
                    }`}
                  >
                    <img
                      src={url}
                      alt={`Thumbnail ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
