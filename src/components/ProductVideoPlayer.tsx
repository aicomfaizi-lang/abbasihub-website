import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import {
  getProductVideoSource,
  VIDEO_PLATFORM_LABELS,
} from '../lib/productVideos';
import { getProductImages } from '../lib/productImages';
import { Product } from '../types/marketplace';

interface ProductVideoPlayerProps {
  product: Product;
  isActive: boolean;
  className?: string;
}

function sendYouTubeCommand(iframe: HTMLIFrameElement | null, func: string) {
  if (!iframe?.contentWindow) return;
  iframe.contentWindow.postMessage(
    JSON.stringify({ event: 'command', func, args: [] }),
    'https://www.youtube.com',
  );
}

export const ProductVideoPlayer: React.FC<ProductVideoPlayerProps> = ({
  product,
  isActive,
  className = '',
}) => {
  const source = getProductVideoSource(product);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const [isMuted, setIsMuted] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [embedFailed, setEmbedFailed] = useState(false);
  const [indicator, setIndicator] = useState<'mute' | 'unmute' | 'play' | 'pause' | null>(null);
  const indicatorTimerRef = useRef<number | null>(null);

  const fallbackImage = getProductImages(product)[0] || product.imageUrl || '';

  const flashIndicator = (kind: 'mute' | 'unmute' | 'play' | 'pause') => {
    setIndicator(kind);
    if (indicatorTimerRef.current) {
      window.clearTimeout(indicatorTimerRef.current);
    }
    indicatorTimerRef.current = window.setTimeout(() => setIndicator(null), 900);
  };

  useEffect(() => {
    return () => {
      if (indicatorTimerRef.current) {
        window.clearTimeout(indicatorTimerRef.current);
      }
    };
  }, []);

  // Reset per-video state when slide becomes inactive
  useEffect(() => {
    if (!isActive) {
      setIsPaused(false);
      setIsMuted(true);
    }
  }, [isActive]);

  // Control native MP4 <video> element based on active/paused/muted state
  useEffect(() => {
    const el = videoRef.current;
    if (!el || source?.kind !== 'uploaded') return;
    el.muted = isMuted;
    if (isActive && !isPaused) {
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Autoplay might be blocked until user interaction
        });
      }
    } else {
      el.pause();
    }
  }, [isActive, isMuted, isPaused, source?.kind]);

  // Tap to unmute, tap again to pause/play (shared UX for uploaded MP4 & YouTube)
  const handleTapToggle = () => {
    if (source?.kind === 'uploaded') {
      const el = videoRef.current;
      if (isMuted) {
        setIsMuted(false);
        if (el) {
          el.muted = false;
          if (el.paused) {
            void el.play().catch(() => {});
          }
        }
        setIsPaused(false);
        flashIndicator('unmute');
      } else if (isPaused) {
        setIsPaused(false);
        void el?.play().catch(() => {});
        flashIndicator('play');
      } else {
        setIsPaused(true);
        el?.pause();
        flashIndicator('pause');
      }
      return;
    }

    if (source?.kind === 'link' && source.platform === 'youtube') {
      if (isMuted) {
        setIsMuted(false);
        setIsPaused(false);
        sendYouTubeCommand(iframeRef.current, 'unMute');
        sendYouTubeCommand(iframeRef.current, 'playVideo');
        flashIndicator('unmute');
      } else if (isPaused) {
        setIsPaused(false);
        sendYouTubeCommand(iframeRef.current, 'playVideo');
        flashIndicator('play');
      } else {
        setIsPaused(true);
        sendYouTubeCommand(iframeRef.current, 'pauseVideo');
        flashIndicator('pause');
      }
    }
  };

  if (!source) {
    return (
      <div className={`relative w-full h-full bg-[#0B1F3A] flex items-center justify-center ${className}`}>
        {fallbackImage && (
          <img
            src={fallbackImage}
            alt={product.title}
            className="w-full h-full object-cover opacity-60"
          />
        )}
      </div>
    );
  }

  // Case 1: Direct Cloudinary MP4 video (highest priority)
  if (source.kind === 'uploaded') {
    return (
      <div className={`relative w-full h-full bg-black overflow-hidden ${className}`}>
        <video
          ref={videoRef}
          src={source.url}
          poster={fallbackImage || undefined}
          playsInline
          loop
          muted={isMuted}
          preload={isActive ? 'auto' : 'metadata'}
          className="w-full h-full object-cover"
        />

        <button
          type="button"
          onClick={handleTapToggle}
          aria-label={isMuted ? 'Tap to unmute video' : isPaused ? 'Play video' : 'Pause video'}
          className="absolute inset-0 w-full h-full bg-transparent cursor-pointer focus:outline-none"
        />

        {/* Sound state pill in top-right */}
        <div className="pointer-events-none absolute top-4 right-4 z-10 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
          {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          <span>{isMuted ? 'Tap for sound' : isPaused ? 'Paused' : 'Sound on'}</span>
        </div>

        {/* Center tap feedback */}
        {(indicator || isPaused) && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
            <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-xs flex items-center justify-center text-white shadow-lg">
              {indicator === 'unmute' ? (
                <Volume2 className="w-8 h-8" />
              ) : indicator === 'mute' ? (
                <VolumeX className="w-8 h-8" />
              ) : isPaused || indicator === 'pause' ? (
                <Play className="w-8 h-8 fill-white ml-0.5" />
              ) : (
                <Pause className="w-8 h-8 fill-white" />
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Case 2: External social video fallback (when embed is unsupported or failed)
  const embedInfo = source.embedInfo;
  const platformLabel = source.platform ? VIDEO_PLATFORM_LABELS[source.platform] : 'Video';
  if (!embedInfo?.canEmbed || !embedInfo.embedUrl || embedFailed) {
    return (
      <div className={`relative w-full h-full bg-[#0B1F3A] overflow-hidden ${className}`}>
        {fallbackImage && (
          <img
            src={fallbackImage}
            alt={product.title}
            className="w-full h-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-black/30 flex items-center justify-center">
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col items-center gap-3 text-white focus:outline-none"
            aria-label={`Open ${platformLabel} video in a new tab`}
          >
            <span className="w-20 h-20 rounded-full bg-[#0B5ED7] group-hover:bg-[#094BB0] flex items-center justify-center shadow-2xl border-2 border-white/80 transition-transform group-hover:scale-105">
              <Play className="w-9 h-9 fill-white text-white ml-1" />
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/65 px-3.5 py-1.5 text-xs font-bold backdrop-blur-xs border border-white/20">
              Watch on {platformLabel}
              <ExternalLink className="w-3.5 h-3.5" />
            </span>
          </a>
        </div>
      </div>
    );
  }

  // Case 3: YouTube embed with autoplay, muted, loop, no controls, tap-to-unmute & tap-to-pause/play
  if (source.platform === 'youtube') {
    return (
      <div className={`relative w-full h-full bg-black overflow-hidden ${className}`}>
        {isActive ? (
          <iframe
            ref={iframeRef}
            src={embedInfo.embedUrl}
            title={product.title}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            onError={() => setEmbedFailed(true)}
            className="w-full h-full border-0 pointer-events-none"
          />
        ) : (
          fallbackImage && (
            <img
              src={fallbackImage}
              alt={product.title}
              className="w-full h-full object-cover"
            />
          )
        )}

        <button
          type="button"
          onClick={handleTapToggle}
          aria-label={isMuted ? 'Tap to unmute video' : isPaused ? 'Play video' : 'Pause video'}
          className="absolute inset-0 w-full h-full bg-transparent cursor-pointer focus:outline-none"
        />

        <div className="pointer-events-none absolute top-4 right-4 z-10 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
          {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          <span>{isMuted ? 'Tap for sound' : isPaused ? 'Paused' : 'Sound on'}</span>
        </div>

        {(indicator || isPaused) && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
            <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-xs flex items-center justify-center text-white shadow-lg">
              {indicator === 'unmute' ? (
                <Volume2 className="w-8 h-8" />
              ) : isPaused || indicator === 'pause' ? (
                <Play className="w-8 h-8 fill-white ml-0.5" />
              ) : (
                <Pause className="w-8 h-8 fill-white" />
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Case 4: TikTok / Facebook / Instagram official embed iframe with external fallback action
  return (
    <div className={`relative w-full h-full bg-black overflow-hidden ${className}`}>
      {isActive ? (
        <iframe
          src={embedInfo.embedUrl}
          title={product.title}
          allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
          allowFullScreen
          onError={() => setEmbedFailed(true)}
          className="w-full h-full border-0 bg-black"
        />
      ) : (
        fallbackImage && (
          <img
            src={fallbackImage}
            alt={product.title}
            className="w-full h-full object-cover"
          />
        )
      )}

      <a
        href={source.url}
        target="_blank"
        rel="noopener noreferrer"
        className="absolute top-4 right-4 z-20 inline-flex items-center gap-1 rounded-full bg-black/65 hover:bg-black/80 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur-xs border border-white/20"
      >
        Open on {platformLabel}
        <ExternalLink className="w-3 h-3" />
      </a>
    </div>
  );
};
