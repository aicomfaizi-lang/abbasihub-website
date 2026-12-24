import { doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';

export interface FlashDealBannerStyle {
  overlayColor: string;
  overlayOpacity: number; // 0 to 100
  gradientEnabled: boolean;
  textColor: string;
  buttonColor: string;
}

export interface HeroBannerStyle {
  overlayColor: string;
  overlayOpacity: number; // 0 to 100
  gradientEnabled: boolean;
}

export interface BannerSettingsConfig {
  flashDeal: FlashDealBannerStyle;
  hero: HeroBannerStyle;
  updatedAt?: string;
  updatedBy?: string;
}

export const BANNER_SETTINGS_STORAGE_KEY = 'abbasihub_banner_settings_v1';

export const DEFAULT_BANNER_SETTINGS: BannerSettingsConfig = {
  flashDeal: {
    overlayColor: '#0B1F3A',
    overlayOpacity: 30,
    gradientEnabled: true,
    textColor: '#FFFFFF',
    buttonColor: '#0B5ED7',
  },
  hero: {
    overlayColor: '#E0EEFF',
    overlayOpacity: 85,
    gradientEnabled: true,
  },
};

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function sanitizeHexColor(raw: unknown, fallback: string): string {
  const val = String(raw || '').trim();
  if (!HEX_COLOR_RE.test(val)) return fallback;
  if (val.length === 4) {
    const [, r, g, b] = val;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return val.toUpperCase();
}

export function clampOpacityPercent(raw: unknown, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(100, Math.max(0, Math.round(num)));
}

export function hexToRgba(hex: string, alpha: number): string {
  const safe = sanitizeHexColor(hex, '#0B1F3A');
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  const a = Math.min(1, Math.max(0, Math.round(alpha * 1000) / 1000));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function normalizeBannerSettings(
  raw?: Partial<BannerSettingsConfig> | null,
): BannerSettingsConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawFlash: Partial<FlashDealBannerStyle> =
    src.flashDeal && typeof src.flashDeal === 'object' ? src.flashDeal : {};
  const rawHero: Partial<HeroBannerStyle> =
    src.hero && typeof src.hero === 'object' ? src.hero : {};

  return {
    flashDeal: {
      overlayColor: sanitizeHexColor(
        rawFlash.overlayColor,
        DEFAULT_BANNER_SETTINGS.flashDeal.overlayColor,
      ),
      overlayOpacity: clampOpacityPercent(
        rawFlash.overlayOpacity,
        DEFAULT_BANNER_SETTINGS.flashDeal.overlayOpacity,
      ),
      gradientEnabled:
        typeof rawFlash.gradientEnabled === 'boolean'
          ? rawFlash.gradientEnabled
          : DEFAULT_BANNER_SETTINGS.flashDeal.gradientEnabled,
      textColor: sanitizeHexColor(
        rawFlash.textColor,
        DEFAULT_BANNER_SETTINGS.flashDeal.textColor,
      ),
      buttonColor: sanitizeHexColor(
        rawFlash.buttonColor,
        DEFAULT_BANNER_SETTINGS.flashDeal.buttonColor,
      ),
    },
    hero: {
      overlayColor: sanitizeHexColor(
        rawHero.overlayColor,
        DEFAULT_BANNER_SETTINGS.hero.overlayColor,
      ),
      overlayOpacity: clampOpacityPercent(
        rawHero.overlayOpacity,
        DEFAULT_BANNER_SETTINGS.hero.overlayOpacity,
      ),
      gradientEnabled:
        typeof rawHero.gradientEnabled === 'boolean'
          ? rawHero.gradientEnabled
          : DEFAULT_BANNER_SETTINGS.hero.gradientEnabled,
    },
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : undefined,
    updatedBy: typeof src.updatedBy === 'string' ? src.updatedBy : undefined,
  };
}

/**
 * Generates the CSS background string for either a solid or gradient banner overlay.
 * For Flash Deal banners, gradient runs from top (slightly darker for text readability)
 * to bottom (transparent so the product image shows clearly).
 */
export function buildBannerOverlayBackground(
  style: { overlayColor: string; overlayOpacity: number; gradientEnabled: boolean },
  direction: 'to-bottom' | 'to-right' = 'to-bottom',
): string {
  const color = sanitizeHexColor(style.overlayColor, '#0B1F3A');
  const alpha = clampOpacityPercent(style.overlayOpacity, 30) / 100;

  if (!style.gradientEnabled || alpha === 0) {
    return hexToRgba(color, alpha);
  }

  if (direction === 'to-right') {
    const midAlpha = Math.round(alpha * 0.72 * 1000) / 1000;
    return `linear-gradient(to right, ${hexToRgba(color, alpha)} 0%, ${hexToRgba(color, midAlpha)} 55%, ${hexToRgba(color, 0)} 100%)`;
  }

  // Top slightly stronger for text contrast, bottom completely transparent for clear product photo
  const topAlpha = Math.min(1, Math.round((alpha + 0.12) * 1000) / 1000);
  const midAlpha = Math.round(alpha * 0.55 * 1000) / 1000;
  return `linear-gradient(to bottom, ${hexToRgba(color, topAlpha)} 0%, ${hexToRgba(color, midAlpha)} 52%, ${hexToRgba(color, 0)} 100%)`;
}

export async function saveBannerSettingsToFirestore(
  settings: BannerSettingsConfig,
  adminEmail: string,
): Promise<BannerSettingsConfig> {
  const payload: BannerSettingsConfig = {
    ...normalizeBannerSettings(settings),
    updatedAt: new Date().toISOString(),
    updatedBy: adminEmail || 'admin',
  };
  await setDoc(doc(db, 'config', 'bannerSettings'), payload, { merge: true });
  try {
    localStorage.setItem(BANNER_SETTINGS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
  return payload;
}
