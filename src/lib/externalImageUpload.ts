import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  DealBannerSlide,
  DealsSliderConfig,
  ExternalImageHostProvider,
  HeroBannerSlide,
  HeroSliderConfig,
  ImageHostSettings,
} from '../types/marketplace';

export const DEFAULT_IMAGE_HOST_SETTINGS: ImageHostSettings = {
  provider: 'imgbb',
  cloudinaryCloudName: '',
  cloudinaryUploadPreset: '',
};

export const DEFAULT_HERO_SLIDER_CONFIG: HeroSliderConfig = {
  slides: [],
  autoSlideIntervalMs: 5000,
  transitionSpeedMs: 650,
};

export const DEFAULT_DEALS_SLIDER_CONFIG: DealsSliderConfig = {
  deals: [],
  autoSlideIntervalMs: 5000,
  transitionSpeedMs: 650,
};

export const DIRECT_TARGET_BYTES = 800 * 1024;
export const DIRECT_MAX_BYTES = 900 * 1024;

export function isValidBase64ImageDataUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  return /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
}

export function getDataUrlByteSize(dataUrl: string): number {
  return (dataUrl || '').trim().length;
}

/** Validates a URL so base64 data: URLs and unsafe schemes are never saved to Firestore for external providers. */
export function isValidFirestoreImageUrl(url: string, allowRelative = false): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  if (trimmed.toLowerCase().startsWith('data:')) return false;
  if (trimmed.toLowerCase().startsWith('javascript:')) return false;
  if (allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidSlideImageInput(
  url: string,
  allowBase64: boolean,
  allowRelative = true,
): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  if (allowBase64 && isValidBase64ImageDataUrl(trimmed)) {
    return getDataUrlByteSize(trimmed) <= DIRECT_MAX_BYTES;
  }
  return isValidFirestoreImageUrl(trimmed, allowRelative);
}

export function isValidDestinationLink(link: string): boolean {
  const trimmed = (link || '').trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function optimizeBannerImageToDataUrl(
  file: File,
  maxWidth = 1600,
  quality = 0.82,
  forceJpeg = false,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type.toLowerCase())) {
      reject(new Error('Only JPG, PNG, WEBP, or GIF images are supported.'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Image file must be 10MB or smaller before optimization.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Invalid image file contents.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode image for optimization.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (width > maxWidth) {
          const ratio = maxWidth / width;
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        canvas.width = width;
        canvas.height = height;
        if (forceJpeg) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outputMime = forceJpeg
          ? 'image/jpeg'
          : file.type === 'image/png'
            ? 'image/webp'
            : 'image/jpeg';
        const dataUrl = canvas.toDataURL(outputMime, quality);
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses an image in-browser for AbbasiHub Direct Upload:
 * Pass 1: max width 1600px, JPEG quality 0.75 (target < 800KB).
 * Pass 2 (if > 800KB): max width 1200px, JPEG quality 0.65.
 * Rejects if still > 900KB.
 */
export async function compressImageForAbbasiHubDirect(file: File): Promise<string> {
  let dataUrl = await optimizeBannerImageToDataUrl(file, 1600, 0.75, true);
  if (getDataUrlByteSize(dataUrl) > DIRECT_TARGET_BYTES) {
    dataUrl = await optimizeBannerImageToDataUrl(file, 1200, 0.65, true);
  }
  if (getDataUrlByteSize(dataUrl) > DIRECT_MAX_BYTES) {
    throw new Error('Image too large, please select smaller image under 2MB');
  }
  return dataUrl;
}

export async function fetchMediaHostStatus(): Promise<{
  cloudinaryServerReady: boolean;
  imgbbServerReady: boolean;
}> {
  try {
    const resp = await fetch('/api/media/status');
    if (!resp.ok) return { cloudinaryServerReady: false, imgbbServerReady: false };
    const data = await resp.json();
    return {
      cloudinaryServerReady: Boolean(data?.cloudinaryServerReady),
      imgbbServerReady: Boolean(data?.imgbbServerReady),
    };
  } catch {
    return { cloudinaryServerReady: false, imgbbServerReady: false };
  }
}

/**
 * Uploads an optimized banner image to a free-tier external image host (Cloudinary or ImgBB).
 * Never uses Firebase Storage (keeps project on Firebase Free / Spark plan).
 * Never returns base64 data URLs for Firestore storage.
 */
export async function uploadBannerToExternalHost(params: {
  file: File;
  hostSettings: ImageHostSettings;
  folder?: string;
  maxWidth?: number;
}): Promise<{ url: string; provider: ExternalImageHostProvider }> {
  const { file, hostSettings, folder = 'abbasihub/banners', maxWidth = 1600 } = params;

  // Mode 0: AbbasiHub Direct Upload (Built-in compressed Base64 saved in Firestore, zero external service)
  if (hostSettings.provider === 'abbasihub_direct') {
    const dataUrl = await compressImageForAbbasiHubDirect(file);
    return { url: dataUrl, provider: 'abbasihub_direct' };
  }

  const optimizedDataUrl = await optimizeBannerImageToDataUrl(file, maxWidth, 0.82);

  // Mode 1: Direct unsigned Cloudinary upload (works with zero server secrets!)
  if (
    hostSettings.provider === 'cloudinary' &&
    hostSettings.cloudinaryCloudName.trim() &&
    hostSettings.cloudinaryUploadPreset.trim()
  ) {
    const cloudName = encodeURIComponent(hostSettings.cloudinaryCloudName.trim());
    const form = new FormData();
    form.append('file', optimizedDataUrl);
    form.append('upload_preset', hostSettings.cloudinaryUploadPreset.trim());
    form.append('folder', folder);

    const resp = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      body: form,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || typeof data.secure_url !== 'string') {
      throw new Error(
        data?.error?.message ||
          'Cloudinary unsigned upload failed. Verify your Cloud Name and Unsigned Upload Preset.',
      );
    }
    return { url: data.secure_url, provider: 'cloudinary' };
  }

  // Mode 2: Direct URL only mode
  if (hostSettings.provider === 'custom_url') {
    throw new Error(
      'Image hosting provider is set to Direct HTTPS URL. Paste a permanent https:// image URL or switch provider to ImgBB / Cloudinary.',
    );
  }

  // Mode 3: Server-side proxy upload (API keys stay securely on the server in .env / Secrets)
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) {
    throw new Error('Admin sign-in session required to upload images.');
  }
  const resp = await fetch('/api/media/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      imageDataUrl: optimizedDataUrl,
      filename: file.name,
      provider: hostSettings.provider,
      folder,
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.ok || typeof data.url !== 'string') {
    throw new Error(
      data?.message ||
        'External image upload failed. Configure provider secrets or paste a permanent HTTPS image URL.',
    );
  }
  return { url: data.url, provider: hostSettings.provider };
}

export async function loadImageHostSettings(): Promise<ImageHostSettings> {
  try {
    const snap = await getDoc(doc(db, 'config', 'imageHostSettings'));
    if (snap.exists()) {
      const d = snap.data() as Partial<ImageHostSettings>;
      const rawProvider = d.heroBannerHostProvider || d.provider;
      const resolvedProvider: ExternalImageHostProvider =
        rawProvider === 'abbasihub_direct' ||
        rawProvider === 'cloudinary' ||
        rawProvider === 'custom_url' ||
        rawProvider === 'imgbb'
          ? rawProvider
          : 'imgbb';
      return {
        provider: resolvedProvider,
        heroBannerHostProvider: resolvedProvider,
        cloudinaryCloudName: String(d.cloudinaryCloudName || ''),
        cloudinaryUploadPreset: String(d.cloudinaryUploadPreset || ''),
        updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : undefined,
      };
    }
  } catch {
    // Fall through to server status detection
  }
  const status = await fetchMediaHostStatus();
  if (status.cloudinaryServerReady && !status.imgbbServerReady) {
    return { ...DEFAULT_IMAGE_HOST_SETTINGS, provider: 'cloudinary' };
  }
  return DEFAULT_IMAGE_HOST_SETTINGS;
}

export async function saveImageHostSettings(next: ImageHostSettings): Promise<void> {
  await setDoc(
    doc(db, 'config', 'imageHostSettings'),
    {
      provider: next.provider,
      heroBannerHostProvider: next.provider,
      cloudinaryCloudName: next.cloudinaryCloudName.trim().slice(0, 120),
      cloudinaryUploadPreset: next.cloudinaryUploadPreset.trim().slice(0, 120),
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  );
}

export function sanitizeHeroSliderConfig(raw: unknown): HeroSliderConfig {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<HeroSliderConfig>;
  const rawSlides = Array.isArray(data.slides) ? data.slides : [];
  const slides: HeroBannerSlide[] = rawSlides
    .map((s, idx) => {
      const rawSlide = (s && typeof s === 'object' ? s : {}) as Partial<HeroBannerSlide> & {
        heading?: unknown;
        buttonText?: unknown;
        buttonLink?: unknown;
      };
      const desktopImageUrl = String(rawSlide.desktopImageUrl || rawSlide.imageUrl || '').trim();
      const isBase64 = isValidBase64ImageDataUrl(desktopImageUrl);
      const slideProvider: ExternalImageHostProvider | undefined =
        rawSlide.provider === 'abbasihub_direct' ||
        rawSlide.provider === 'cloudinary' ||
        rawSlide.provider === 'imgbb' ||
        rawSlide.provider === 'custom_url'
          ? rawSlide.provider
          : isBase64
            ? 'abbasihub_direct'
            : undefined;
      return {
        id: String(rawSlide.id || `hero-${idx + 1}`).slice(0, 80),
        desktopImageUrl,
        imageUrl: desktopImageUrl,
        mobileImageUrl: String(rawSlide.mobileImageUrl || '').trim(),
        mainHeading: String(rawSlide.mainHeading ?? rawSlide.heading ?? '').trim().slice(0, 140),
        highlightedText: String(rawSlide.highlightedText || '').trim().slice(0, 80),
        description: String(rawSlide.description || '').trim().slice(0, 320),
        primaryBtnText: String(rawSlide.primaryBtnText ?? rawSlide.buttonText ?? '').trim().slice(0, 60),
        primaryBtnLink: String(rawSlide.primaryBtnLink ?? rawSlide.buttonLink ?? '').trim().slice(0, 300),
        secondaryBtnText: String(rawSlide.secondaryBtnText || '').trim().slice(0, 60),
        secondaryBtnLink: String(rawSlide.secondaryBtnLink || '').trim().slice(0, 300),
        altText: String(rawSlide.altText || '').trim().slice(0, 180),
        enabled: rawSlide.enabled !== false,
        order: typeof s?.order === 'number' && Number.isFinite(s.order) ? s.order : idx,
        ...(typeof s?.desktopImageDocId === 'string' && s.desktopImageDocId.trim()
          ? { desktopImageDocId: s.desktopImageDocId.trim().slice(0, 120) }
          : {}),
        ...(typeof s?.mobileImageDocId === 'string' && s.mobileImageDocId.trim()
          ? { mobileImageDocId: s.mobileImageDocId.trim().slice(0, 120) }
          : {}),
        ...(slideProvider ? { provider: slideProvider } : {}),
        ...(s?.storageType === 'base64_firestore' || isBase64 || s?.desktopImageDocId
          ? { storageType: 'base64_firestore' as const }
          : s?.storageType === 'external_url'
            ? { storageType: 'external_url' as const }
            : {}),
      };
    })
    .sort((a, b) => a.order - b.order);

  const interval = Number(data.autoSlideIntervalMs);
  const speed = Number(data.transitionSpeedMs);
  return {
    slides,
    autoSlideIntervalMs:
      Number.isFinite(interval) && interval >= 2000 && interval <= 20000 ? Math.round(interval) : 5000,
    transitionSpeedMs:
      Number.isFinite(speed) && speed >= 200 && speed <= 2500 ? Math.round(speed) : 650,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
  };
}

/**
 * Hydrates any hero slides whose Base64 image data is stored in separate Firestore
 * documents (`banners/{desktopImageDocId}`) so 5-6 slides never exceed the 1MB doc limit.
 */
export async function hydrateHeroSliderConfig(raw: unknown): Promise<HeroSliderConfig> {
  const sanitized = sanitizeHeroSliderConfig(raw);
  const docIds = new Set<string>();
  for (const slide of sanitized.slides) {
    if (!slide.desktopImageUrl && slide.desktopImageDocId) {
      docIds.add(slide.desktopImageDocId);
    }
    if (!slide.mobileImageUrl && slide.mobileImageDocId) {
      docIds.add(slide.mobileImageDocId);
    }
  }
  if (docIds.size === 0) return sanitized;

  const docMap = new Map<string, Record<string, unknown>>();
  await Promise.all(
    Array.from(docIds).map(async (docId) => {
      try {
        const snap = await getDoc(doc(db, 'banners', docId));
        if (snap.exists()) {
          docMap.set(docId, snap.data() as Record<string, unknown>);
        }
      } catch {
        // ignore missing/offline single slide doc
      }
    }),
  );

  return {
    ...sanitized,
    slides: sanitized.slides.map((slide) => {
      let desktopUrl = slide.desktopImageUrl;
      let mobileUrl = slide.mobileImageUrl || '';
      if (!desktopUrl && slide.desktopImageDocId) {
        const d = docMap.get(slide.desktopImageDocId);
        const fetched = typeof d?.imageUrl === 'string'
          ? d.imageUrl
          : typeof d?.desktopImageUrl === 'string'
            ? d.desktopImageUrl
            : '';
        if (fetched) desktopUrl = fetched;
      }
      if (!mobileUrl && slide.mobileImageDocId) {
        const m = docMap.get(slide.mobileImageDocId);
        const fetchedMob = typeof m?.imageUrl === 'string'
          ? m.imageUrl
          : typeof m?.mobileImageUrl === 'string'
            ? m.mobileImageUrl
            : '';
        if (fetchedMob) mobileUrl = fetchedMob;
      }
      return {
        ...slide,
        desktopImageUrl: desktopUrl,
        imageUrl: desktopUrl,
        mobileImageUrl: mobileUrl,
      };
    }),
  };
}

function makeHeroSlideDocId(slideId: string, kind: 'desktop' | 'mobile', idx: number): string {
  const clean = (slideId || `slide-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return kind === 'mobile' ? `hero_mob_${clean}` : `hero_${clean}`;
}

export async function saveHeroSliderConfig(
  cfg: HeroSliderConfig,
  adminEmail: string,
  activeProvider?: ExternalImageHostProvider,
): Promise<HeroSliderConfig> {
  if (!cfg.slides || cfg.slides.length < 1) {
    throw new Error('At least 1 hero banner is required.');
  }
  if (cfg.slides.length > 6) {
    throw new Error('Maximum 6 hero banners allowed.');
  }

  const nowIso = new Date().toISOString();
  const keptDocIds = new Set<string>();
  const docWrites: Array<{ docId: string; payload: Record<string, unknown> }> = [];

  const hydratedSlides: HeroBannerSlide[] = [];
  const manifestSlides: HeroBannerSlide[] = [];

  for (let idx = 0; idx < cfg.slides.length; idx++) {
    const slide = cfg.slides[idx];
    const trimmedDesktop = slide.desktopImageUrl.trim();
    if (!trimmedDesktop) {
      throw new Error(
        cfg.slides.length > 1
          ? `Slide #${idx + 1}: Please upload or paste Banner Image URL first`
          : activeProvider === 'abbasihub_direct'
            ? 'Please upload a Banner Image first'
            : 'Please paste Banner Image URL first',
      );
    }

    const isBase64Desktop = isValidBase64ImageDataUrl(trimmedDesktop);
    const allowBase64ForSlide =
      activeProvider === 'abbasihub_direct' ||
      slide.provider === 'abbasihub_direct' ||
      slide.storageType === 'base64_firestore';

    if (isBase64Desktop) {
      if (!allowBase64ForSlide) {
        throw new Error(
          `Slide #${idx + 1} requires a valid permanent HTTPS image URL (or switch Provider to AbbasiHub Direct Upload).`,
        );
      }
      if (getDataUrlByteSize(trimmedDesktop) > DIRECT_MAX_BYTES) {
        throw new Error('Image too large, please select smaller image under 2MB');
      }
    } else if (!isValidFirestoreImageUrl(trimmedDesktop, true)) {
      throw new Error(
        `Slide #${idx + 1} requires a valid permanent HTTPS image URL (base64 data is not allowed in Firestore).`,
      );
    }

    const trimmedMobile = (slide.mobileImageUrl || '').trim();
    const isBase64Mobile = Boolean(trimmedMobile && isValidBase64ImageDataUrl(trimmedMobile));
    if (trimmedMobile) {
      if (isBase64Mobile) {
        if (!allowBase64ForSlide) {
          throw new Error(
            `Slide #${idx + 1} has an invalid mobile image URL. Use HTTPS only.`,
          );
        }
        if (getDataUrlByteSize(trimmedMobile) > DIRECT_MAX_BYTES) {
          throw new Error('Image too large, please select smaller image under 2MB');
        }
      } else if (!isValidFirestoreImageUrl(trimmedMobile, true)) {
        throw new Error(
          `Slide #${idx + 1} has an invalid mobile image URL. Use HTTPS only.`,
        );
      }
    }

    if (!isValidDestinationLink(slide.primaryBtnLink) || !isValidDestinationLink(slide.secondaryBtnLink || '')) {
      throw new Error(`Slide #${idx + 1} contains an unsafe button link.`);
    }

    const slideProvider: ExternalImageHostProvider | undefined = isBase64Desktop
      ? 'abbasihub_direct'
      : slide.provider || activeProvider;
    const storageType = isBase64Desktop ? ('base64_firestore' as const) : ('external_url' as const);

    const desktopDocId = isBase64Desktop ? makeHeroSlideDocId(slide.id, 'desktop', idx) : undefined;
    const mobileDocId = isBase64Mobile ? makeHeroSlideDocId(slide.id, 'mobile', idx) : undefined;

    if (desktopDocId) {
      keptDocIds.add(desktopDocId);
      docWrites.push({
        docId: desktopDocId,
        payload: {
          id: desktopDocId,
          slideId: slide.id,
          kind: 'hero_slide',
          imageUrl: trimmedDesktop,
          desktopImageUrl: trimmedDesktop,
          mobileImageUrl: isBase64Mobile ? '' : trimmedMobile,
          ...(mobileDocId ? { mobileImageDocId: mobileDocId } : {}),
          heading: slide.mainHeading,
          mainHeading: slide.mainHeading,
          highlightedText: slide.highlightedText || '',
          description: slide.description,
          buttonText: slide.primaryBtnText,
          primaryBtnText: slide.primaryBtnText,
          buttonLink: slide.primaryBtnLink,
          primaryBtnLink: slide.primaryBtnLink,
          secondaryBtnText: slide.secondaryBtnText || '',
          secondaryBtnLink: slide.secondaryBtnLink || '',
          altText: slide.altText || slide.mainHeading || `ABBASIHUB Banner ${idx + 1}`,
          title: slide.mainHeading || `Hero Banner ${idx + 1}`,
          subtitle: slide.description || '',
          linkUrl: slide.primaryBtnLink || '#shop',
          placement: 'hero',
          enabled: slide.enabled,
          active: slide.enabled,
          order: idx,
          sortOrder: idx,
          provider: 'abbasihub_direct',
          storageType: 'base64_firestore',
          updatedAt: nowIso,
        },
      });
    }

    if (mobileDocId) {
      keptDocIds.add(mobileDocId);
      docWrites.push({
        docId: mobileDocId,
        payload: {
          id: mobileDocId,
          slideId: slide.id,
          kind: 'hero_slide',
          imageUrl: trimmedMobile,
          title: `${slide.mainHeading || `Hero Banner ${idx + 1}`} (Mobile)`,
          placement: 'hero',
          active: slide.enabled,
          sortOrder: idx,
          provider: 'abbasihub_direct',
          storageType: 'base64_firestore',
          updatedAt: nowIso,
        },
      });
    }

    hydratedSlides.push({
      ...slide,
      desktopImageUrl: trimmedDesktop,
      imageUrl: trimmedDesktop,
      mobileImageUrl: trimmedMobile,
      order: idx,
      ...(desktopDocId ? { desktopImageDocId: desktopDocId } : {}),
      ...(mobileDocId ? { mobileImageDocId: mobileDocId } : {}),
      ...(slideProvider ? { provider: slideProvider } : {}),
      storageType,
    });

    manifestSlides.push({
      ...slide,
      desktopImageUrl: desktopDocId ? '' : trimmedDesktop,
      imageUrl: desktopDocId ? '' : trimmedDesktop,
      mobileImageUrl: mobileDocId ? '' : trimmedMobile,
      order: idx,
      ...(desktopDocId ? { desktopImageDocId: desktopDocId } : {}),
      ...(mobileDocId ? { mobileImageDocId: mobileDocId } : {}),
      ...(slideProvider ? { provider: slideProvider } : {}),
      storageType,
    });
  }

  // Write all per-slide Base64 docs in parallel so 5-6 slides never hit the 1MB doc limit
  await Promise.all(docWrites.map((w) => setDoc(doc(db, 'banners', w.docId), w.payload)));

  const interval = Math.min(20000, Math.max(2000, Math.round(Number(cfg.autoSlideIntervalMs) || 5000)));
  const speed = Math.min(2500, Math.max(200, Math.round(Number(cfg.transitionSpeedMs) || 650)));

  const manifestConfig: HeroSliderConfig = {
    slides: manifestSlides,
    autoSlideIntervalMs: interval,
    transitionSpeedMs: speed,
    updatedAt: nowIso,
    updatedBy: adminEmail.slice(0, 180),
  };

  await setDoc(doc(db, 'config', 'heroSlider'), manifestConfig);

  // Best-effort cleanup of removed hero_slide docs from banners collection
  try {
    const existingHeroSnap = await getDocs(
      query(collection(db, 'banners'), where('kind', '==', 'hero_slide')),
    );
    const staleDeletes = existingHeroSnap.docs
      .filter((d) => !keptDocIds.has(d.id))
      .map((d) => deleteDoc(d.ref));
    if (staleDeletes.length > 0) {
      await Promise.all(staleDeletes);
    }
  } catch {
    // Non-blocking cleanup
  }

  return {
    slides: hydratedSlides,
    autoSlideIntervalMs: interval,
    transitionSpeedMs: speed,
    updatedAt: nowIso,
    updatedBy: adminEmail.slice(0, 180),
  };
}

export function sanitizeDealsSliderConfig(raw: unknown): DealsSliderConfig {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<DealsSliderConfig>;
  const rawDeals = Array.isArray(data.deals) ? data.deals : [];
  const deals: DealBannerSlide[] = rawDeals
    .map((d, idx) => {
      const imageUrl = String(d?.imageUrl || '').trim();
      const isBase64 = isValidBase64ImageDataUrl(imageUrl);
      const dealProvider: ExternalImageHostProvider | undefined =
        d?.provider === 'abbasihub_direct' ||
        d?.provider === 'cloudinary' ||
        d?.provider === 'imgbb' ||
        d?.provider === 'custom_url'
          ? d.provider
          : isBase64
            ? 'abbasihub_direct'
            : undefined;
      return {
        id: String(d?.id || `deal-${idx + 1}`).slice(0, 80),
        imageUrl,
        title: String(d?.title || '').trim().slice(0, 120),
        subtitle: String(d?.subtitle || '').trim().slice(0, 260),
        discountPercent: String(d?.discountPercent || '').trim().slice(0, 40),
        startDateTime: String(d?.startDateTime || '').trim(),
        endDateTime: String(d?.endDateTime || '').trim(),
        showCountdown: d?.showCountdown !== false,
        buttonText: String(d?.buttonText || 'Shop Deals').trim().slice(0, 60),
        buttonLink: String(d?.buttonLink || '').trim().slice(0, 300),
        enabled: d?.enabled !== false,
        order: typeof d?.order === 'number' && Number.isFinite(d.order) ? d.order : idx,
        ...(dealProvider ? { provider: dealProvider } : {}),
        ...(d?.storageType === 'base64_firestore' || isBase64
          ? { storageType: 'base64_firestore' as const }
          : {}),
      };
    })
    .sort((a, b) => a.order - b.order);

  const interval = Number(data.autoSlideIntervalMs);
  const speed = Number(data.transitionSpeedMs);
  return {
    deals,
    autoSlideIntervalMs:
      Number.isFinite(interval) && interval >= 2000 && interval <= 20000 ? Math.round(interval) : 5000,
    transitionSpeedMs:
      Number.isFinite(speed) && speed >= 200 && speed <= 2500 ? Math.round(speed) : 650,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
  };
}

export async function saveDealsSliderConfig(
  cfg: DealsSliderConfig,
  adminEmail: string,
  activeProvider?: ExternalImageHostProvider,
): Promise<DealsSliderConfig> {
  const normalizedDeals: DealBannerSlide[] = cfg.deals.map((deal, idx) => {
    const trimmedImg = deal.imageUrl.trim();
    const isBase64 = isValidBase64ImageDataUrl(trimmedImg);
    const allowBase64ForDeal =
      activeProvider === 'abbasihub_direct' ||
      deal.provider === 'abbasihub_direct' ||
      deal.storageType === 'base64_firestore';

    if (trimmedImg) {
      if (isBase64) {
        if (!allowBase64ForDeal) {
          throw new Error(
            `Deal "${deal.title || deal.id}" requires a valid permanent HTTPS image URL (or switch Provider to AbbasiHub Direct Upload).`,
          );
        }
        if (getDataUrlByteSize(trimmedImg) > DIRECT_MAX_BYTES) {
          throw new Error('Image too large, please select smaller image under 2MB');
        }
      } else if (!isValidFirestoreImageUrl(trimmedImg, true)) {
        throw new Error(
          `Deal "${deal.title || deal.id}" requires a valid permanent HTTPS image URL (base64 data is not allowed in Firestore).`,
        );
      }
    }
    if (!deal.title.trim()) {
      throw new Error('Every deal requires a title.');
    }
    if (deal.startDateTime && deal.endDateTime) {
      const s = Date.parse(deal.startDateTime);
      const e = Date.parse(deal.endDateTime);
      if (Number.isFinite(s) && Number.isFinite(e) && e <= s) {
        throw new Error(`Deal "${deal.title}": End date & time must be after start date & time.`);
      }
    }
    if (!isValidDestinationLink(deal.buttonLink)) {
      throw new Error(`Deal "${deal.title}" contains an unsafe destination link.`);
    }
    return {
      ...deal,
      imageUrl: trimmedImg,
      order: idx,
      ...(isBase64
        ? { provider: 'abbasihub_direct' as const, storageType: 'base64_firestore' as const }
        : deal.provider
          ? { provider: deal.provider, storageType: 'external_url' as const }
          : {}),
    };
  });

  const normalized: DealsSliderConfig = {
    deals: normalizedDeals,
    autoSlideIntervalMs: Math.min(20000, Math.max(2000, Math.round(Number(cfg.autoSlideIntervalMs) || 5000))),
    transitionSpeedMs: Math.min(2500, Math.max(200, Math.round(Number(cfg.transitionSpeedMs) || 650))),
    updatedAt: new Date().toISOString(),
    updatedBy: adminEmail.slice(0, 180),
  };

  if (new Blob([JSON.stringify(normalized)]).size > 980 * 1024) {
    throw new Error('Image too large, please select smaller image under 2MB');
  }

  await setDoc(doc(db, 'config', 'dealsSlider'), normalized);
  return normalized;
}
