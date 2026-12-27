import { Product, ProductVideoPlatform } from '../types/marketplace';

export const VIDEO_LINK_ERROR =
  'Please paste a YouTube, TikTok, Facebook or Instagram video link.';
export const VIDEO_LINK_HELPER = 'For best results, use a YouTube Shorts link.';
export const VIDEO_UPLOAD_DISABLED_NOTE = 'Video upload is not enabled by admin.';
export const MAX_VIDEO_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_VIDEO_DURATION_SECONDS = 30;
export const MAX_VIDEO_LINK_LENGTH = 500;
export const MAX_UPLOADED_VIDEO_URL_LENGTH = 1000;

export interface CloudinaryVideoSettings {
  cloudName: string;
  uploadPreset: string;
}

export interface VideoEmbedInfo {
  platform: ProductVideoPlatform;
  originalUrl: string;
  embedUrl: string | null;
  canEmbed: boolean;
  videoId?: string;
}

export interface ResolvedProductVideo {
  kind: 'uploaded' | 'link';
  url: string;
  platform?: ProductVideoPlatform;
  embedInfo?: VideoEmbedInfo;
}

export const VIDEO_PLATFORM_LABELS: Record<ProductVideoPlatform, string> = {
  youtube: 'YouTube',
  tiktok: 'TikTok',
  facebook: 'Facebook',
  instagram: 'Instagram',
};

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

const TIKTOK_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
]);

const FACEBOOK_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'web.facebook.com',
  'fb.watch',
  'www.fb.watch',
]);

const INSTAGRAM_HOSTS = new Set([
  'instagram.com',
  'www.instagram.com',
  'm.instagram.com',
]);

function parseHttpUrl(raw: string): URL | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isValidUploadedVideoUrl(url?: string | null): boolean {
  const parsed = parseHttpUrl(url || '');
  return Boolean(parsed && parsed.protocol === 'https:' && (url || '').trim().length <= MAX_UPLOADED_VIDEO_URL_LENGTH);
}

export function detectVideoPlatform(url?: string | null): ProductVideoPlatform | null {
  const parsed = parseHttpUrl(url || '');
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (YOUTUBE_HOSTS.has(host)) return 'youtube';
  if (TIKTOK_HOSTS.has(host)) return 'tiktok';
  if (FACEBOOK_HOSTS.has(host)) return 'facebook';
  if (INSTAGRAM_HOSTS.has(host)) return 'instagram';
  return null;
}

export function validateProductVideoLink(
  url: string,
  required = false,
): { valid: boolean; platform?: ProductVideoPlatform; normalizedUrl: string; error?: string } {
  const trimmed = (url || '').trim();
  if (!trimmed) {
    if (required) {
      return { valid: false, normalizedUrl: '', error: VIDEO_LINK_ERROR };
    }
    return { valid: true, normalizedUrl: '' };
  }
  if (trimmed.length > MAX_VIDEO_LINK_LENGTH) {
    return { valid: false, normalizedUrl: trimmed, error: 'Video link is too long.' };
  }
  const parsed = parseHttpUrl(trimmed);
  if (!parsed) {
    return { valid: false, normalizedUrl: trimmed, error: VIDEO_LINK_ERROR };
  }
  const platform = detectVideoPlatform(trimmed);
  if (!platform) {
    return { valid: false, normalizedUrl: trimmed, error: VIDEO_LINK_ERROR };
  }
  return {
    valid: true,
    platform,
    normalizedUrl: parsed.toString(),
  };
}

export function extractYouTubeVideoId(url: string): string | null {
  const parsed = parseHttpUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  let candidate: string | null = null;
  if (host === 'youtu.be') {
    candidate = parsed.pathname.split('/').filter(Boolean)[0] || null;
  } else {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live' || parts[0] === 'v') {
      candidate = parts[1] || null;
    } else if (parsed.searchParams.has('v')) {
      candidate = parsed.searchParams.get('v');
    }
  }

  if (candidate && /^[a-zA-Z0-9_-]{6,20}$/.test(candidate)) {
    return candidate;
  }
  return null;
}

export function extractTikTokVideoId(url: string): string | null {
  const parsed = parseHttpUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (!TIKTOK_HOSTS.has(host)) return null;
  const match = parsed.pathname.match(/\/video\/(\d+)/);
  return match ? match[1] : null;
}

export function extractInstagramShortcode(url: string): string | null {
  const parsed = parseHttpUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (!INSTAGRAM_HOSTS.has(host)) return null;
  const match = parsed.pathname.match(/\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/);
  return match ? match[1] : null;
}

export function getVideoEmbedInfo(
  url: string,
  platformOverride?: ProductVideoPlatform | null,
): VideoEmbedInfo | null {
  const parsed = parseHttpUrl(url);
  if (!parsed) return null;
  const platform = platformOverride || detectVideoPlatform(url);
  if (!platform) return null;

  const originalUrl = parsed.toString();

  if (platform === 'youtube') {
    const videoId = extractYouTubeVideoId(originalUrl);
    if (!videoId) {
      return { platform, originalUrl, embedUrl: null, canEmbed: false };
    }
    const params = new URLSearchParams({
      autoplay: '1',
      mute: '1',
      loop: '1',
      playlist: videoId,
      controls: '0',
      playsinline: '1',
      rel: '0',
      modestbranding: '1',
      enablejsapi: '1',
    });
    return {
      platform,
      originalUrl,
      videoId,
      embedUrl: `https://www.youtube.com/embed/${videoId}?${params.toString()}`,
      canEmbed: true,
    };
  }

  if (platform === 'tiktok') {
    const videoId = extractTikTokVideoId(originalUrl);
    if (!videoId) {
      return { platform, originalUrl, embedUrl: null, canEmbed: false };
    }
    return {
      platform,
      originalUrl,
      videoId,
      embedUrl: `https://www.tiktok.com/embed/v2/${videoId}`,
      canEmbed: true,
    };
  }

  if (platform === 'facebook') {
    const host = parsed.hostname.toLowerCase();
    // fb.watch short links do not always resolve cleanly inside the video plugin iframe
    if (host === 'fb.watch' || host === 'www.fb.watch') {
      return { platform, originalUrl, embedUrl: null, canEmbed: false };
    }
    return {
      platform,
      originalUrl,
      embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(originalUrl)}&show_text=false&autoplay=true&mute=1`,
      canEmbed: true,
    };
  }

  if (platform === 'instagram') {
    const shortcode = extractInstagramShortcode(originalUrl);
    if (!shortcode) {
      return { platform, originalUrl, embedUrl: null, canEmbed: false };
    }
    return {
      platform,
      originalUrl,
      videoId: shortcode,
      embedUrl: `https://www.instagram.com/reel/${shortcode}/embed/`,
      canEmbed: true,
    };
  }

  return null;
}

export function hasProductVideo(product: Pick<Product, 'uploadedVideoUrl' | 'videoLink'> | null | undefined): boolean {
  if (!product) return false;
  if (isValidUploadedVideoUrl(product.uploadedVideoUrl)) return true;
  const link = (product.videoLink || '').trim();
  return Boolean(link && detectVideoPlatform(link));
}

export function getProductVideoSource(
  product: Pick<Product, 'uploadedVideoUrl' | 'videoLink' | 'videoPlatform'> | null | undefined,
): ResolvedProductVideo | null {
  if (!product) return null;

  // Priority 1: Direct uploaded MP4 video
  if (isValidUploadedVideoUrl(product.uploadedVideoUrl)) {
    return {
      kind: 'uploaded',
      url: (product.uploadedVideoUrl || '').trim(),
    };
  }

  // Priority 2: External video link (YouTube, TikTok, Facebook, Instagram)
  const link = (product.videoLink || '').trim();
  if (!link) return null;
  const detected = detectVideoPlatform(link);
  if (!detected) return null;
  const embedInfo = getVideoEmbedInfo(link, detected);
  return {
    kind: 'link',
    url: link,
    platform: detected,
    embedInfo: embedInfo || undefined,
  };
}

export function isCloudinaryVideoEnabled(settings?: CloudinaryVideoSettings | null): boolean {
  return Boolean(settings?.cloudName?.trim() && settings?.uploadPreset?.trim());
}

export async function checkVideoFileConstraints(
  file: File,
): Promise<{ valid: boolean; duration?: number; error?: string }> {
  const isMp4Type = file.type.toLowerCase() === 'video/mp4';
  const isMp4Ext = file.name.toLowerCase().endsWith('.mp4');
  if (!isMp4Type && !isMp4Ext) {
    return { valid: false, error: 'Only MP4 video files are supported.' };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'The selected video file is empty.' };
  }
  if (file.size > MAX_VIDEO_SIZE_BYTES) {
    return { valid: false, error: 'Video must be 20 MB or smaller.' };
  }

  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return { valid: true };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const videoEl = document.createElement('video');
    videoEl.preload = 'metadata';
    let settled = false;

    const finish = (result: { valid: boolean; duration?: number; error?: string }) => {
      if (settled) return;
      settled = true;
      videoEl.removeAttribute('src');
      videoEl.load();
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish({ valid: false, error: 'Could not read video duration. Please try another MP4 file.' });
    }, 8000);

    videoEl.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const duration = videoEl.duration;
      if (!Number.isFinite(duration) || duration <= 0) {
        finish({ valid: false, error: 'Could not verify video duration. Please try another MP4 file.' });
        return;
      }
      if (duration > MAX_VIDEO_DURATION_SECONDS + 0.5) {
        finish({
          valid: false,
          duration,
          error: `Video must be ${MAX_VIDEO_DURATION_SECONDS} seconds or shorter (selected: ${Math.round(duration)}s).`,
        });
        return;
      }
      finish({ valid: true, duration });
    };

    videoEl.onerror = () => {
      window.clearTimeout(timer);
      finish({ valid: false, error: 'Could not decode this MP4 video file.' });
    };

    videoEl.src = objectUrl;
  });
}

export function uploadVideoToCloudinary(params: {
  file: File;
  cloudName: string;
  uploadPreset: string;
  folder?: string;
  onProgress?: (percent: number) => void;
}): Promise<string> {
  const { file, cloudName, uploadPreset, folder = 'abbasihub/product-videos', onProgress } = params;
  const safeCloudName = cloudName.trim();
  const safePreset = uploadPreset.trim();
  if (!safeCloudName || !safePreset) {
    return Promise.reject(new Error(VIDEO_UPLOAD_DISABLED_NOTE));
  }

  return new Promise((resolve, reject) => {
    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(safeCloudName)}/video/upload`;
    const form = new FormData();
    form.append('file', file);
    form.append('upload_preset', safePreset);
    form.append('folder', folder);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(99, Math.max(0, Math.round((event.loaded / event.total) * 100)));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      let data: { secure_url?: string; error?: { message?: string } } = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        // ignore parse failure
      }
      if (xhr.status >= 200 && xhr.status < 300 && typeof data.secure_url === 'string' && data.secure_url.startsWith('https://')) {
        onProgress?.(100);
        resolve(data.secure_url);
        return;
      }
      reject(
        new Error(
          data?.error?.message ||
            'Cloudinary video upload failed. Verify your Cloud Name and Unsigned Upload Preset.',
        ),
      );
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading video to Cloudinary.'));
    };

    xhr.onabort = () => {
      reject(new Error('Video upload was cancelled.'));
    };

    xhr.send(form);
  });
}
