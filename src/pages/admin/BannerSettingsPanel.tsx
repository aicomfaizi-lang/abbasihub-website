import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  ArrowRight,
  Flame,
  Image as ImageIcon,
  Loader2,
  Palette,
  RotateCcw,
  Save,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useSiteConfig } from '../../context/SiteConfigContext';
import { HERO_BANNER_IMAGE } from '../../data/catalog';
import { sanitizeDealsSliderConfig } from '../../lib/externalImageUpload';
import { safeArray } from '../../lib/safeArrays';
import {
  BannerSettingsConfig,
  buildBannerOverlayBackground,
  DEFAULT_BANNER_SETTINGS,
  normalizeBannerSettings,
  saveBannerSettingsToFirestore,
} from '../../lib/bannerSettings';

interface BannerSettingsPanelProps {
  adminEmail: string;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

const QUICK_OVERLAY_COLORS = [
  { label: 'Navy Blue', value: '#0B1F3A' },
  { label: 'Brand Blue', value: '#0B5ED7' },
  { label: 'Light Blue', value: '#E0EEFF' },
  { label: 'Black', value: '#000000' },
  { label: 'Red', value: '#DC2626' },
  { label: 'Orange', value: '#EA580C' },
];

const QUICK_TEXT_COLORS = ['#FFFFFF', '#0F172A', '#FEF08A', '#DBEAFE', '#FCA5A5'];

const QUICK_BTN_COLORS = ['#0B5ED7', '#DC2626', '#EA580C', '#059669', '#0F172A'];

export const BannerSettingsPanel: React.FC<BannerSettingsPanelProps> = ({
  adminEmail,
  onLog,
  showToast,
}) => {
  const { config, bannerSettings, setBannerSettingsLocal } = useSiteConfig();
  const [draft, setDraft] = useState<BannerSettingsConfig>(() =>
    normalizeBannerSettings(bannerSettings),
  );
  const [saving, setSaving] = useState(false);
  const [sampleDeal, setSampleDeal] = useState<{
    imageUrl: string;
    title: string;
    subtitle: string;
    buttonText: string;
  }>({
    imageUrl: config?.offerBanner?.backgroundImage || '',
    title: 'Flash Deal Offer',
    subtitle: config?.offerBanner?.title || 'Limited time savings across top marketplace picks.',
    buttonText: config?.offerBanner?.buttonText || 'Shop Deals',
  });
  const [sampleHeroImg, setSampleHeroImg] = useState<string>(
    config?.hero?.bannerImage || HERO_BANNER_IMAGE,
  );

  // Sync draft when remote settings update
  useEffect(() => {
    setDraft(normalizeBannerSettings(bannerSettings));
  }, [bannerSettings]);

  // Fetch actual saved deal/hero images once so live preview matches the real homepage
  useEffect(() => {
    let active = true;
    void Promise.all([
      getDoc(doc(db, 'config', 'dealsSlider')).catch(() => null),
      getDoc(doc(db, 'config', 'heroSlider')).catch(() => null),
    ]).then(([dealSnap, heroSnap]) => {
      if (!active) return;
      if (dealSnap && dealSnap.exists()) {
        const parsed = sanitizeDealsSliderConfig(dealSnap.data());
        const first = safeArray(parsed?.deals).find((d) => d.enabled) || safeArray(parsed?.deals)[0];
        if (first) {
          setSampleDeal({
            imageUrl: first.imageUrl || config?.offerBanner?.backgroundImage || '',
            title: first.title || 'Flash Deal Offer',
            subtitle: first.subtitle || config?.offerBanner?.title || '',
            buttonText: first.buttonText || 'Shop Deals',
          });
        }
      }
      if (heroSnap && heroSnap.exists()) {
        const data = heroSnap.data() as { slides?: Array<{ enabled?: boolean; desktopImageUrl?: string; imageUrl?: string }> };
        const firstHero = safeArray(data?.slides).find(
          (s) => s.enabled && (s.desktopImageUrl || s.imageUrl),
        );
        if (firstHero) {
          setSampleHeroImg(firstHero.desktopImageUrl || firstHero.imageUrl || HERO_BANNER_IMAGE);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [config?.offerBanner?.backgroundImage, config?.offerBanner?.title]);

  const flashPreviewOverlay = useMemo(
    () => buildBannerOverlayBackground(draft.flashDeal, 'to-bottom'),
    [draft.flashDeal],
  );
  const heroPreviewOverlay = useMemo(
    () => buildBannerOverlayBackground(draft.hero, 'to-right'),
    [draft.hero],
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await saveBannerSettingsToFirestore(draft, adminEmail);
      setBannerSettingsLocal(saved);
      setDraft(saved);
      void onLog(
        'banner_settings_updated',
        'config',
        'bannerSettings',
        `Updated banner overlays (flashOpacity=${saved.flashDeal.overlayOpacity}%, flashGradient=${saved.flashDeal.gradientEnabled}, heroOpacity=${saved.hero.overlayOpacity}%).`,
      );
      showToast('Banner Settings saved! Live homepage updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save Banner Settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setDraft({
      flashDeal: { ...DEFAULT_BANNER_SETTINGS.flashDeal },
      hero: { ...DEFAULT_BANNER_SETTINGS.hero },
    });
    showToast('Default 30% Flash Deal gradient loaded. Click Save Banner Settings to publish.', 'info');
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#0B5ED7] mb-0.5">
            Appearance &gt; Banner Settings
          </div>
          <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <Palette className="w-5 h-5 text-[#0B5ED7]" /> Banner Settings
          </h1>
          <p className="text-xs text-slate-500">
            Adjust overlay color, opacity slider (0%–100%), gradient, text color, and button color with live preview. Changes update the homepage immediately after Save.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={saving}
            className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : 'Save Banner Settings'}
          </button>
        </div>
      </div>

      {/* ==================== FLASH DEAL BANNER CARD ==================== */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
              <Flame className="w-4 h-4 text-orange-500" /> Flash Deal Banner
            </h2>
            <p className="text-xs text-slate-500">
              Default overlay is light 30% top-to-bottom gradient so your product image stays clearly visible.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={draft.flashDeal.gradientEnabled}
            aria-label="Flash Deal Gradient Toggle"
            onClick={() =>
              setDraft((p) => ({
                ...p,
                flashDeal: { ...p.flashDeal, gradientEnabled: !p.flashDeal.gradientEnabled },
              }))
            }
            className={`h-8 px-3 rounded-full text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              draft.flashDeal.gradientEnabled
                ? 'bg-[#0B5ED7] text-white'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                draft.flashDeal.gradientEnabled ? 'bg-white' : 'bg-slate-500'
              }`}
            />
            Gradient: {draft.flashDeal.gradientEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Live Flash Deal Preview */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Live Preview
          </div>
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#FBBF24] via-[#F59E0B] to-[#EA580C] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-h-[140px]">
            {sampleDeal.imageUrl && (
              <img
                src={sampleDeal.imageUrl}
                alt="Flash deal preview"
                className="absolute inset-0 w-full h-full object-cover opacity-100 pointer-events-none"
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none transition-all duration-150"
              style={{ background: flashPreviewOverlay }}
            />
            <div className="relative z-10">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/90 text-[#0B5ED7] text-xs font-bold mb-2">
                <Flame className="w-3.5 h-3.5 text-orange-500" />
                {config.offerBanner.badge || "Today's Deal"}
              </div>
              <h3
                className="font-display font-extrabold text-2xl leading-tight mb-1"
                style={{
                  color: draft.flashDeal.textColor,
                  textShadow: sampleDeal.imageUrl ? '0 1px 6px rgba(0,0,0,0.45)' : undefined,
                }}
              >
                {sampleDeal.title}
              </h3>
              <p
                className="text-xs sm:text-sm leading-relaxed"
                style={{
                  color: draft.flashDeal.textColor,
                  opacity: 0.94,
                  textShadow: sampleDeal.imageUrl ? '0 1px 4px rgba(0,0,0,0.4)' : undefined,
                }}
              >
                {sampleDeal.subtitle}
              </p>
            </div>
            <span
              className="relative z-10 px-6 h-10 rounded-lg text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 shadow-sm"
              style={{ backgroundColor: draft.flashDeal.buttonColor }}
            >
              {sampleDeal.buttonText} <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>

        {/* Flash Deal Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* 1. Overlay Color Picker */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <label className="font-bold text-slate-800 block">1. Overlay Color Picker</label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                value={draft.flashDeal.overlayColor}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    flashDeal: { ...p.flashDeal, overlayColor: e.target.value.toUpperCase() },
                  }))
                }
                aria-label="Flash Deal Overlay Color"
                className="w-10 h-9 rounded-lg border border-slate-300 cursor-pointer bg-white p-0.5"
              />
              <span className="font-mono text-xs font-semibold text-slate-700 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                {draft.flashDeal.overlayColor}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_OVERLAY_COLORS.map((swatch) => (
                  <button
                    key={swatch.value}
                    type="button"
                    title={swatch.label}
                    aria-label={`Set Flash Deal overlay to ${swatch.label}`}
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        flashDeal: { ...p.flashDeal, overlayColor: swatch.value },
                      }))
                    }
                    className="w-6 h-6 rounded-full border border-slate-300 cursor-pointer hover:scale-110 transition-transform"
                    style={{ backgroundColor: swatch.value }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* 2. Overlay Opacity Slider */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="flash-opacity-slider" className="font-bold text-slate-800">
                2. Overlay Opacity Slider (0% – 100%)
              </label>
              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-bold text-[#0B5ED7] tabular-nums">
                {draft.flashDeal.overlayOpacity}%
              </span>
            </div>
            <input
              id="flash-opacity-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={draft.flashDeal.overlayOpacity}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  flashDeal: { ...p.flashDeal, overlayOpacity: Number(e.target.value) },
                }))
              }
              className="w-full accent-[#0B5ED7] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>0% (Clear Image)</span>
              <span>30% (Recommended)</span>
              <span>100% (Full Overlay)</span>
            </div>
          </div>

          {/* 3. Text Color Picker */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <label className="font-bold text-slate-800 block">
              3. Text Color Picker (Heading &amp; Description)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                value={draft.flashDeal.textColor}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    flashDeal: { ...p.flashDeal, textColor: e.target.value.toUpperCase() },
                  }))
                }
                aria-label="Flash Deal Text Color"
                className="w-10 h-9 rounded-lg border border-slate-300 cursor-pointer bg-white p-0.5"
              />
              <span className="font-mono text-xs font-semibold text-slate-700 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                {draft.flashDeal.textColor}
              </span>
              <div className="flex items-center gap-1.5">
                {QUICK_TEXT_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Set Flash Deal text color to ${hex}`}
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        flashDeal: { ...p.flashDeal, textColor: hex },
                      }))
                    }
                    className="w-6 h-6 rounded-full border border-slate-300 cursor-pointer hover:scale-110 transition-transform"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* 4. Button Color Picker */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <label className="font-bold text-slate-800 block">
              4. Button Color Picker (&quot;Shop Deals&quot;)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                value={draft.flashDeal.buttonColor}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    flashDeal: { ...p.flashDeal, buttonColor: e.target.value.toUpperCase() },
                  }))
                }
                aria-label="Flash Deal Button Color"
                className="w-10 h-9 rounded-lg border border-slate-300 cursor-pointer bg-white p-0.5"
              />
              <span className="font-mono text-xs font-semibold text-slate-700 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                {draft.flashDeal.buttonColor}
              </span>
              <div className="flex items-center gap-1.5">
                {QUICK_BTN_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Set Flash Deal button color to ${hex}`}
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        flashDeal: { ...p.flashDeal, buttonColor: hex },
                      }))
                    }
                    className="w-6 h-6 rounded-full border border-slate-300 cursor-pointer hover:scale-110 transition-transform"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== HERO BANNER CARD ==================== */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#0B5ED7]" /> Hero Banner Overlay
            </h2>
            <p className="text-xs text-slate-500">
              Control the overlay color, opacity, and left-to-right gradient on your homepage Hero Banner.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={draft.hero.gradientEnabled}
            aria-label="Hero Banner Gradient Toggle"
            onClick={() =>
              setDraft((p) => ({
                ...p,
                hero: { ...p.hero, gradientEnabled: !p.hero.gradientEnabled },
              }))
            }
            className={`h-8 px-3 rounded-full text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              draft.hero.gradientEnabled
                ? 'bg-[#0B5ED7] text-white'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                draft.hero.gradientEnabled ? 'bg-white' : 'bg-slate-500'
              }`}
            />
            Gradient: {draft.hero.gradientEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Live Hero Preview */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Live Preview
          </div>
          <div className="relative overflow-hidden rounded-2xl border border-blue-100 min-h-[170px] flex items-center bg-gradient-to-r from-[#DBEAFE] via-[#EBF4FF] to-[#F8FAFC]">
            <img
              src={sampleHeroImg}
              alt="Hero banner preview"
              className="absolute inset-0 w-full h-full object-cover object-right pointer-events-none"
            />
            <div
              aria-hidden="true"
              className={`absolute inset-0 pointer-events-none transition-all duration-150 ${
                draft.hero.gradientEnabled ? 'md:w-[70%]' : ''
              }`}
              style={{ background: heroPreviewOverlay }}
            />
            <div className="relative z-10 p-6 max-w-md">
              <h3 className="font-display font-extrabold text-xl text-slate-900 leading-tight mb-1.5">
                {config.hero.title || 'Discover Everything You Need'}
              </h3>
              <p className="text-xs text-slate-700 leading-relaxed mb-3">
                {config.hero.subtitle || 'Shop millions of products from trusted sellers.'}
              </p>
              <span
                className="inline-flex items-center gap-1.5 h-8 px-4 rounded-lg text-white text-xs font-semibold"
                style={{ backgroundColor: config.theme.buttonColor }}
              >
                {config.hero.buttonText || 'Start Shopping'} <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        </div>

        {/* Hero Overlay Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <label className="font-bold text-slate-800 block">Hero Overlay Color Picker</label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                value={draft.hero.overlayColor}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    hero: { ...p.hero, overlayColor: e.target.value.toUpperCase() },
                  }))
                }
                aria-label="Hero Banner Overlay Color"
                className="w-10 h-9 rounded-lg border border-slate-300 cursor-pointer bg-white p-0.5"
              />
              <span className="font-mono text-xs font-semibold text-slate-700 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                {draft.hero.overlayColor}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_OVERLAY_COLORS.map((swatch) => (
                  <button
                    key={swatch.value}
                    type="button"
                    title={swatch.label}
                    aria-label={`Set Hero overlay to ${swatch.label}`}
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        hero: { ...p.hero, overlayColor: swatch.value },
                      }))
                    }
                    className="w-6 h-6 rounded-full border border-slate-300 cursor-pointer hover:scale-110 transition-transform"
                    style={{ backgroundColor: swatch.value }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="hero-opacity-slider" className="font-bold text-slate-800">
                Hero Overlay Opacity Slider (0% – 100%)
              </label>
              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-bold text-[#0B5ED7] tabular-nums">
                {draft.hero.overlayOpacity}%
              </span>
            </div>
            <input
              id="hero-opacity-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={draft.hero.overlayOpacity}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  hero: { ...p.hero, overlayOpacity: Number(e.target.value) },
                }))
              }
              className="w-full accent-[#0B5ED7] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>0% (Clear Image)</span>
              <span>50%</span>
              <span>100% (Full Overlay)</span>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Save Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="text-[11px] text-slate-500">
          {bannerSettings.updatedAt
            ? `Last saved: ${new Date(bannerSettings.updatedAt).toLocaleString()}`
            : 'Default 30% light Flash Deal gradient active. Save to publish custom colors to Firestore.'}
        </div>
        <button
          type="submit"
          disabled={saving}
          className="h-10 px-6 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          {saving ? 'Saving...' : 'Save Banner Settings'}
        </button>
      </div>
    </form>
  );
};
