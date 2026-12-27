import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  CloudUpload,
  Eye,
  Flame,
  GripVertical,
  Image as ImageIcon,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useSiteConfig } from '../../context/SiteConfigContext';
import {
  DEFAULT_DEALS_SLIDER_CONFIG,
  DEFAULT_HERO_SLIDER_CONFIG,
  DEFAULT_IMAGE_HOST_SETTINGS,
  fetchMediaHostStatus,
  getDataUrlByteSize,
  hydrateHeroSliderConfig,
  isValidBase64ImageDataUrl,
  isValidSlideImageInput,
  loadImageHostSettings,
  sanitizeDealsSliderConfig,
  saveDealsSliderConfig,
  saveHeroSliderConfig,
  saveImageHostSettings,
  uploadBannerToExternalHost,
} from '../../lib/externalImageUpload';
import {
  DealBannerSlide,
  DealsSliderConfig,
  ExternalImageHostProvider,
  HeroBannerSlide,
  HeroSliderConfig,
  ImageHostSettings,
} from '../../types/marketplace';
import { safeArray } from '../../lib/safeArrays';

interface SharedManagerProps {
  adminEmail: string;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

const ImageHostConfigBar: React.FC<{
  settings: ImageHostSettings;
  onChange: (next: ImageHostSettings) => void;
  showToast: SharedManagerProps['showToast'];
  onQuickDirectUpload?: (file: File) => Promise<void> | void;
  quickUploading?: boolean;
}> = ({ settings, onChange, showToast, onQuickDirectUpload, quickUploading }) => {
  const { websiteName } = useSiteConfig();
  const [status, setStatus] = useState({ cloudinaryServerReady: false, imgbbServerReady: false });
  const [saving, setSaving] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const isDirectMode = settings.provider === 'abbasihub_direct';

  useEffect(() => {
    void fetchMediaHostStatus().then(setStatus);
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveImageHostSettings(settings);
      showToast('External image hosting preferences saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save image host preferences.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleProviderSelect = async (nextProvider: ExternalImageHostProvider) => {
    const nextSettings: ImageHostSettings = {
      ...settings,
      provider: nextProvider,
      heroBannerHostProvider: nextProvider,
    };
    onChange(nextSettings);
    if (nextProvider === 'abbasihub_direct') {
      try {
        await saveImageHostSettings(nextSettings);
        showToast(`Provider Changed to ${websiteName} Direct Upload - Saved`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not save provider selection.', 'error');
      }
    }
  };

  return (
    <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-[#0B5ED7] flex items-center gap-1.5">
            <CloudUpload className="w-4 h-4" />
            {isDirectMode
              ? `${websiteName} Built-in Banner Storage (Zero External Service / Zero Blaze Billing)`
              : 'Free-Plan Image Hosting Provider (Zero Firebase Storage / Zero Blaze Billing)'}
          </div>
          <p className="text-[11px] text-slate-600 mt-0.5">
            {isDirectMode
              ? `Image will be saved directly inside ${websiteName} - No external account needed. Image will be compressed to under 800KB automatically.`
              : 'Uploaded banners are optimized and stored externally. Only permanent HTTPS URLs are saved in Firestore (never base64).'}
          </p>
        </div>
        {!isDirectMode && (
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="h-8 px-3 rounded-lg bg-[#0B5ED7] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Host Config'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className={isDirectMode ? 'sm:col-span-3' : ''}>
          <label className="text-[11px] font-semibold text-slate-700 block mb-1">Provider</label>
          <select
            value={settings.provider}
            onChange={(e) => void handleProviderSelect(e.target.value as ExternalImageHostProvider)}
            className="w-full h-9 px-2.5 rounded-lg border border-blue-200 bg-white text-xs font-medium"
          >
            <option value="imgbb">ImgBB (Free API — Server Secret)</option>
            <option value="cloudinary">Cloudinary (Free Tier / Unsigned Preset)</option>
            <option value="custom_url">Direct Permanent HTTPS URL Only</option>
            <option value="abbasihub_direct">
              {websiteName} Direct Upload (Built-in, No Cloudinary / No ImgBB / No Link Needed)
            </option>
          </select>
        </div>

        {settings.provider === 'cloudinary' && (
          <>
            <div>
              <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                Cloud Name (Public)
              </label>
              <input
                type="text"
                value={settings.cloudinaryCloudName}
                onChange={(e) => onChange({ ...settings, cloudinaryCloudName: e.target.value })}
                placeholder="e.g. my-cloud-name"
                className="w-full h-9 px-2.5 rounded-lg border border-blue-200 bg-white text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                Unsigned Upload Preset (Optional)
              </label>
              <input
                type="text"
                value={settings.cloudinaryUploadPreset}
                onChange={(e) => onChange({ ...settings, cloudinaryUploadPreset: e.target.value })}
                placeholder="e.g. abbasihub_banners"
                className="w-full h-9 px-2.5 rounded-lg border border-blue-200 bg-white text-xs"
              />
            </div>
          </>
        )}

        {(settings.provider === 'imgbb' || settings.provider === 'custom_url') && (
          <div className="sm:col-span-2 flex items-end">
            <div className="text-[11px] text-slate-600 bg-white/80 rounded-lg border border-blue-100 px-3 py-2 w-full">
              {settings.provider === 'imgbb' ? (
                <span>
                  Server Secret <code>IMGBB_API_KEY</code>:{' '}
                  <strong className={status.imgbbServerReady ? 'text-emerald-700' : 'text-amber-700'}>
                    {status.imgbbServerReady ? 'Configured' : 'Not set yet (add in Secrets or paste HTTPS URL below)'}
                  </strong>
                </span>
              ) : (
                <span>Paste any permanent <code>https://</code> banner URL from Cloudinary, ImgBB, or your CDN directly inside each slide.</span>
              )}
            </div>
          </div>
        )}
      </div>

      {isDirectMode && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file && onQuickDirectUpload) {
              void onQuickDirectUpload(file);
            }
          }}
          className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
            dragActive
              ? 'border-[#0B5ED7] bg-blue-100/70'
              : 'border-blue-300 bg-white/90 hover:border-[#0B5ED7]'
          }`}
        >
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <label className="h-10 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer shrink-0 shadow-xs">
              <Upload className="w-4 h-4" />
              {quickUploading ? 'Compressing & Preparing...' : 'Upload Banner Image'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file && onQuickDirectUpload) {
                    void onQuickDirectUpload(file);
                  }
                }}
              />
            </label>
            <div className="text-[11px] text-slate-600 text-left sm:text-center">
              <span className="font-semibold text-slate-800 block sm:inline">
                Drag &amp; drop an image here or select from gallery.
              </span>{' '}
              Image will be saved directly inside {websiteName} - No external account needed. Image will be compressed to under 800KB automatically.
            </div>
          </div>
        </div>
      )}

      {settings.provider === 'cloudinary' && !settings.cloudinaryUploadPreset && (
        <div className="text-[11px] text-slate-600">
          Server Cloudinary credentials:{' '}
          <strong className={status.cloudinaryServerReady ? 'text-emerald-700' : 'text-amber-700'}>
            {status.cloudinaryServerReady
              ? 'Configured on server'
              : 'Optional — paste any https:// Banner Image URL below & click Save Changes without Cloudinary setup'}
          </strong>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// HERO SECTION MANAGEMENT
// =========================================================================
export const HeroSectionManager: React.FC<SharedManagerProps> = ({ adminEmail, onLog, showToast }) => {
  const { websiteName } = useSiteConfig();
  const [config, setConfig] = useState<HeroSliderConfig>(DEFAULT_HERO_SLIDER_CONFIG);
  const [hostSettings, setHostSettings] = useState<ImageHostSettings>(DEFAULT_IMAGE_HOST_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const reloadHeroConfig = async () => {
    const [snap, hostCfg] = await Promise.all([
      getDoc(doc(db, 'config', 'heroSlider')),
      loadImageHostSettings(),
    ]);
    setHostSettings(hostCfg);
    if (snap.exists()) {
      setConfig(await hydrateHeroSliderConfig(snap.data()));
    }
  };

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        await reloadHeroConfig();
      } catch {
        // start empty cleanly
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const safeSlides = safeArray(config?.slides);

  const addSlide = () => {
    if (safeSlides.length >= 6) {
      showToast('Maximum 6 hero banners allowed.', 'error');
      return;
    }
    const next: HeroBannerSlide = {
      id: `hero-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      desktopImageUrl: '',
      mobileImageUrl: '',
      mainHeading: '',
      highlightedText: '',
      description: '',
      primaryBtnText: '',
      primaryBtnLink: '#shop',
      secondaryBtnText: '',
      secondaryBtnLink: '',
      altText: '',
      enabled: true,
      order: safeSlides.length,
    };
    setConfig((prev) => ({ ...prev, slides: [...safeArray(prev?.slides), next] }));
  };

  const updateSlide = (id: string, patch: Partial<HeroBannerSlide>) => {
    setConfig((prev) => ({
      ...prev,
      slides: safeArray(prev?.slides).map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const removeSlide = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      slides: safeArray(prev?.slides)
        .filter((s) => s.id !== id)
        .map((s, idx) => ({ ...s, order: idx })),
    }));
  };

  const moveSlide = (from: number, to: number) => {
    if (to < 0 || to >= safeSlides.length || from === to) return;
    setConfig((prev) => {
      const copy = [...safeArray(prev?.slides)];
      const [item] = copy.splice(from, 1);
      copy.splice(to, 0, item);
      return { ...prev, slides: copy.map((s, idx) => ({ ...s, order: idx })) };
    });
  };

  const handleUpload = async (
    slideId: string,
    target: 'desktopImageUrl' | 'mobileImageUrl',
    file: File | null,
  ) => {
    if (!file) return;
    const key = `${slideId}-${target}`;
    setUploadingKey(key);
    try {
      const res = await uploadBannerToExternalHost({
        file,
        hostSettings,
        folder: 'abbasihub/hero',
        maxWidth: target === 'mobileImageUrl' ? 900 : 1600,
      });
      if (res.provider === 'abbasihub_direct') {
        updateSlide(slideId, {
          [target]: res.url,
          ...(target === 'desktopImageUrl' ? { imageUrl: res.url } : {}),
          provider: 'abbasihub_direct',
          storageType: 'base64_firestore',
        });
        const kb = Math.round(getDataUrlByteSize(res.url) / 1024);
        showToast(
          `Image compressed (${kb}KB) & ready for preview! Click Save Changes to publish.`,
          'success',
        );
      } else {
        updateSlide(slideId, {
          [target]: res.url,
          ...(target === 'desktopImageUrl' ? { imageUrl: res.url } : {}),
          provider: res.provider,
          storageType: 'external_url',
        });
        showToast(`Image uploaded to ${res.provider} and linked via HTTPS.`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleQuickDirectUpload = async (file: File) => {
    let targetSlide = safeSlides.find((s) => !s.desktopImageUrl.trim()) || safeSlides[0];
    if (!targetSlide) {
      const created: HeroBannerSlide = {
        id: `hero-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        desktopImageUrl: '',
        mobileImageUrl: '',
        mainHeading: '',
        highlightedText: '',
        description: '',
        primaryBtnText: '',
        primaryBtnLink: '#shop',
        secondaryBtnText: '',
        secondaryBtnLink: '',
        altText: '',
        enabled: true,
        order: 0,
        provider: 'abbasihub_direct',
        storageType: 'base64_firestore',
      };
      setConfig((prev) => ({ ...prev, slides: [created] }));
      targetSlide = created;
    }
    await handleUpload(targetSlide.id, 'desktopImageUrl', file);
  };

  const handleSave = async () => {
    if (safeSlides.length === 0) {
      showToast('Add at least one hero banner before saving.', 'error');
      return;
    }
    if (safeSlides.length > 6) {
      showToast('Maximum 6 hero banners allowed.', 'error');
      return;
    }
    const missingIdx = safeSlides.findIndex((s) => !s.desktopImageUrl.trim());
    if (missingIdx !== -1) {
      const baseMsg =
        hostSettings.provider === 'abbasihub_direct'
          ? 'Please upload a Banner Image first'
          : 'Please paste Banner Image URL first';
      showToast(safeSlides.length > 1 ? `Slide #${missingIdx + 1}: ${baseMsg}` : baseMsg, 'error');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveHeroSliderConfig({ ...config, slides: safeSlides }, adminEmail, hostSettings.provider);
      setConfig(saved);
      await reloadHeroConfig().catch(() => undefined);
      await onLog(
        'hero_slider_saved',
        'config',
        'heroSlider',
        `Saved ${saved.slides.length} hero banners (${hostSettings.provider}, interval ${saved.autoSlideIntervalMs}ms).`,
      );
      showToast('Banner Saved Successfully', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save hero banners.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-xs text-slate-500">Loading Hero Section Management...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-extrabold text-lg text-slate-900">
            Hero Section Management ({safeSlides.length} Banners)
          </h2>
          <p className="text-xs text-slate-500">
            Upload 1–6 hero banners with drag-and-drop ordering. Homepage animates smoothly right-to-left then reverses left-to-right.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={addSlide}
            className={`h-9 px-3.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              safeSlides.length >= 6
                ? 'border-slate-200 bg-slate-100 text-slate-500'
                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
            }`}
          >
            <Plus className="w-4 h-4 text-[#0B5ED7]" /> Add Banner ({safeSlides.length}/6)
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="h-9 px-5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      <ImageHostConfigBar
        settings={hostSettings}
        onChange={setHostSettings}
        showToast={showToast}
        onQuickDirectUpload={handleQuickDirectUpload}
        quickUploading={Boolean(uploadingKey)}
      />

      {/* Slider Timing Config */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="text-[11px] font-bold text-slate-600 block mb-1">
            Auto-Slide Interval (ms) — e.g. 5000 = 5 seconds
          </label>
          <input
            type="number"
            min={2000}
            max={20000}
            step={500}
            value={config.autoSlideIntervalMs}
            onChange={(e) =>
              setConfig((p) => ({ ...p, autoSlideIntervalMs: Number(e.target.value) || 5000 }))
            }
            className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-slate-600 block mb-1">
            Transition Speed (ms) — e.g. 650 = smooth slide
          </label>
          <input
            type="number"
            min={200}
            max={2500}
            step={50}
            value={config.transitionSpeedMs}
            onChange={(e) =>
              setConfig((p) => ({ ...p, transitionSpeedMs: Number(e.target.value) || 650 }))
            }
            className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
          />
        </div>
      </div>

      {safeSlides.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-2">
          <ImageIcon className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">No items yet</p>
          <p className="text-xs text-slate-500">Click &ldquo;Add Banner&rdquo; to build a 1–6 slide homepage carousel saved permanently in Firestore.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {safeSlides.map((slide, idx) => {
            const isDirectMode = hostSettings.provider === 'abbasihub_direct';
            const allowSlideBase64 =
              isDirectMode ||
              slide.provider === 'abbasihub_direct' ||
              slide.storageType === 'base64_firestore';
            const desktopValid =
              !slide.desktopImageUrl ||
              isValidSlideImageInput(slide.desktopImageUrl, allowSlideBase64, true);
            const showPreview = previewId === slide.id;
            const isBase64Preview = isValidBase64ImageDataUrl(slide.desktopImageUrl);
            return (
              <div
                key={slide.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null && dragIdx !== idx) moveSlide(dragIdx, idx);
                  setDragIdx(null);
                }}
                className={`bg-white rounded-xl border p-4 space-y-4 transition-shadow ${
                  dragIdx === idx ? 'border-[#0B5ED7] shadow-md opacity-80' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <GripVertical className="w-4 h-4 text-slate-400 cursor-grab" />
                    <span className="text-xs font-extrabold text-slate-900">Slide #{idx + 1}</span>
                    {idx === 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#0B5ED7] border border-blue-200 text-[10px] font-bold">
                        First on Home Page
                      </span>
                    )}
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 ml-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={slide.enabled}
                        onChange={(e) => updateSlide(slide.id, { enabled: e.target.checked })}
                      />
                      Enabled
                    </label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewId(showPreview ? null : slide.id)}
                      className="h-7 px-2.5 rounded border border-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3 h-3" /> {showPreview ? 'Hide Preview' : 'Preview'}
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSlide(idx, idx - 1)}
                      disabled={idx === 0}
                      aria-label="Move up"
                      className="p-1.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSlide(idx, idx + 1)}
                      disabled={idx === safeSlides.length - 1}
                      aria-label="Move down"
                      className="p-1.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSlide(slide.id)}
                      aria-label="Delete slide"
                      className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Live Preview */}
                {showPreview && (
                  <div className="relative rounded-xl overflow-hidden bg-gradient-to-r from-[#DBEAFE] to-[#F8FAFC] border border-blue-100 min-h-[200px] flex items-center">
                    {slide.desktopImageUrl && (
                      <img
                        src={slide.desktopImageUrl}
                        alt={slide.altText || slide.mainHeading}
                        className="absolute inset-0 w-full h-full object-cover object-right opacity-90"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-r from-[#E0EEFF]/95 via-[#E8F2FF]/80 to-transparent w-[72%]" />
                    <div className="relative z-10 p-5 max-w-md space-y-2">
                      <div className="font-display font-extrabold text-xl text-slate-900 leading-tight">
                        {slide.mainHeading}{' '}
                        {slide.highlightedText && (
                          <span className="text-[#0B5ED7]">{slide.highlightedText}</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-700">{slide.description}</p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {slide.primaryBtnText && (
                          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B5ED7] text-white text-[11px] font-semibold">
                            {slide.primaryBtnText} <ArrowRight className="w-3 h-3" />
                          </span>
                        )}
                        {slide.secondaryBtnText && (
                          <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-white border border-blue-200 text-[#0B5ED7] text-[11px] font-semibold">
                            {slide.secondaryBtnText}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Images Row */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700">
                      {isDirectMode
                        ? `Desktop Banner Image (${websiteName} Direct Upload) *`
                        : 'Desktop Banner Image URL (HTTPS Required) *'}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={slide.desktopImageUrl}
                        readOnly={isDirectMode}
                        disabled={isDirectMode}
                        onChange={(e) => updateSlide(slide.id, { desktopImageUrl: e.target.value })}
                        placeholder={isDirectMode ? 'Auto-filled after Direct Upload' : 'https://...'}
                        className={`flex-1 h-9 px-3 rounded-lg border text-xs ${
                          isDirectMode
                            ? 'border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed'
                            : desktopValid
                              ? 'border-slate-200'
                              : 'border-red-400 bg-red-50'
                        }`}
                      />
                      <label className="h-9 px-3 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingKey === `${slide.id}-desktopImageUrl` ? '...' : 'Upload'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0] || null;
                            e.target.value = '';
                            void handleUpload(slide.id, 'desktopImageUrl', file);
                          }}
                        />
                      </label>
                    </div>
                    {slide.desktopImageUrl && (
                      <div className="flex items-center gap-2.5 pt-1">
                        <img
                          src={slide.desktopImageUrl}
                          alt="Desktop Banner Preview"
                          className="w-24 h-12 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-50"
                        />
                        <div className="text-[11px] text-slate-600">
                          {isBase64Preview
                            ? `Built-in ${websiteName} Base64 Preview (${Math.round(getDataUrlByteSize(slide.desktopImageUrl) / 1024)} KB)`
                            : 'External Banner Preview'}
                        </div>
                      </div>
                    )}
                    {!desktopValid && (
                      <p className="text-[10px] text-red-600">
                        {allowSlideBase64
                          ? 'Image too large, please select smaller image under 2MB'
                          : 'Must be a permanent HTTPS URL (base64 disallowed).'}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700">
                      Mobile Banner Image {isDirectMode ? '(Optional Direct Upload)' : 'URL (Optional)'}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={slide.mobileImageUrl || ''}
                        readOnly={isDirectMode}
                        disabled={isDirectMode}
                        onChange={(e) => updateSlide(slide.id, { mobileImageUrl: e.target.value })}
                        placeholder={
                          isDirectMode
                            ? 'Auto-filled after Direct Upload (optional)'
                            : 'https://... (optional mobile crop)'
                        }
                        className={`flex-1 h-9 px-3 rounded-lg border border-slate-200 text-xs ${
                          isDirectMode ? 'bg-slate-100 text-slate-600 cursor-not-allowed' : ''
                        }`}
                      />
                      <label className="h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingKey === `${slide.id}-mobileImageUrl` ? '...' : 'Upload'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0] || null;
                            e.target.value = '';
                            void handleUpload(slide.id, 'mobileImageUrl', file);
                          }}
                        />
                      </label>
                    </div>
                    {slide.mobileImageUrl && (
                      <div className="flex items-center gap-2.5 pt-1">
                        <img
                          src={slide.mobileImageUrl}
                          alt="Mobile Banner Preview"
                          className="w-16 h-12 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-50"
                        />
                        <div className="text-[11px] text-slate-600">
                          {isValidBase64ImageDataUrl(slide.mobileImageUrl)
                            ? `Mobile Base64 Preview (${Math.round(getDataUrlByteSize(slide.mobileImageUrl) / 1024)} KB)`
                            : 'Mobile External Preview'}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Text & Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Main Heading (Optional)</label>
                    <input
                      value={slide.mainHeading}
                      onChange={(e) => updateSlide(slide.id, { mainHeading: e.target.value })}
                      placeholder="e.g. Mega Summer Sale"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Highlighted Text (Blue)</label>
                    <input
                      value={slide.highlightedText || ''}
                      onChange={(e) => updateSlide(slide.id, { highlightedText: e.target.value })}
                      placeholder={`e.g. ${websiteName}`}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Image Alt Text</label>
                    <input
                      value={slide.altText}
                      onChange={(e) => updateSlide(slide.id, { altText: e.target.value })}
                      placeholder="e.g. Seasonal fashion banner"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Description</label>
                    <input
                      value={slide.description}
                      onChange={(e) => updateSlide(slide.id, { description: e.target.value })}
                      placeholder="Short promotional subtitle (leave empty for full-bleed image banner)"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Primary Button Text</label>
                    <input
                      value={slide.primaryBtnText}
                      onChange={(e) => updateSlide(slide.id, { primaryBtnText: e.target.value })}
                      placeholder="e.g. Shop Now"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Primary Button Link</label>
                    <input
                      value={slide.primaryBtnLink}
                      onChange={(e) => updateSlide(slide.id, { primaryBtnLink: e.target.value })}
                      placeholder="#shop or https://..."
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block mb-1">2nd Button Text</label>
                      <input
                        value={slide.secondaryBtnText || ''}
                        onChange={(e) => updateSlide(slide.id, { secondaryBtnText: e.target.value })}
                        placeholder="e.g. Deals"
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block mb-1">2nd Button Link</label>
                      <input
                        value={slide.secondaryBtnLink || ''}
                        onChange={(e) => updateSlide(slide.id, { secondaryBtnLink: e.target.value })}
                        placeholder="#deals"
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// =========================================================================
// TODAY'S DEAL MANAGEMENT
// =========================================================================
export const TodaysDealsManager: React.FC<SharedManagerProps> = ({ adminEmail, onLog, showToast }) => {
  const { websiteName } = useSiteConfig();
  const [config, setConfig] = useState<DealsSliderConfig>(DEFAULT_DEALS_SLIDER_CONFIG);
  const [hostSettings, setHostSettings] = useState<ImageHostSettings>(DEFAULT_IMAGE_HOST_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const [snap, hostCfg] = await Promise.all([
          getDoc(doc(db, 'config', 'dealsSlider')),
          loadImageHostSettings(),
        ]);
        setHostSettings(hostCfg);
        if (snap.exists()) {
          setConfig(sanitizeDealsSliderConfig(snap.data()));
        }
      } catch {
        // start empty cleanly
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const toLocalDateTimeInput = (iso: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const safeDeals = safeArray(config?.deals);

  const addDeal = () => {
    const start = new Date();
    const end = new Date(start.getTime() + 3 * 24 * 60 * 60 * 1000);
    const next: DealBannerSlide = {
      id: `deal-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      imageUrl: '',
      title: 'Flash Deal Offer',
      subtitle: 'Limited-time marketplace savings on top-rated categories.',
      discountPercent: '50%',
      startDateTime: start.toISOString(),
      endDateTime: end.toISOString(),
      showCountdown: true,
      buttonText: 'Shop Deals',
      buttonLink: '/category/deals',
      enabled: true,
      order: safeDeals.length,
    };
    setConfig((prev) => ({ ...prev, deals: [...safeArray(prev?.deals), next] }));
  };

  const updateDeal = (id: string, patch: Partial<DealBannerSlide>) => {
    setConfig((prev) => ({
      ...prev,
      deals: safeArray(prev?.deals).map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
  };

  const removeDeal = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      deals: safeArray(prev?.deals)
        .filter((d) => d.id !== id)
        .map((d, idx) => ({ ...d, order: idx })),
    }));
  };

  const moveDeal = (from: number, to: number) => {
    if (to < 0 || to >= safeDeals.length || from === to) return;
    setConfig((prev) => {
      const copy = [...safeArray(prev?.deals)];
      const [item] = copy.splice(from, 1);
      copy.splice(to, 0, item);
      return { ...prev, deals: copy.map((d, idx) => ({ ...d, order: idx })) };
    });
  };

  const handleUpload = async (dealId: string, file: File | null) => {
    if (!file) return;
    setUploadingId(dealId);
    try {
      const res = await uploadBannerToExternalHost({
        file,
        hostSettings,
        folder: 'abbasihub/deals',
        maxWidth: 1400,
      });
      if (res.provider === 'abbasihub_direct') {
        updateDeal(dealId, {
          imageUrl: res.url,
          provider: 'abbasihub_direct',
          storageType: 'base64_firestore',
        });
        showToast('Deal banner compressed & ready! Click Save Changes to publish.', 'success');
      } else {
        updateDeal(dealId, {
          imageUrl: res.url,
          provider: res.provider,
          storageType: 'external_url',
        });
        showToast(`Deal banner uploaded to ${res.provider}.`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploadingId(null);
    }
  };

  const handleQuickDirectDealUpload = async (file: File) => {
    const targetDeal = safeDeals.find((d) => !d.imageUrl.trim()) || safeDeals[0];
    if (!targetDeal) {
      showToast('Click "Add Deal" first, then upload the deal banner image.', 'info');
      return;
    }
    await handleUpload(targetDeal.id, file);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveDealsSliderConfig({ ...config, deals: safeDeals }, adminEmail, hostSettings.provider);
      setConfig(saved);
      await onLog(
        'deals_slider_saved',
        'config',
        'dealsSlider',
        `Saved ${saved.deals.length} Today's Deals (interval ${saved.autoSlideIntervalMs}ms).`,
      );
      showToast("Today's Deals saved! Active deals updated on homepage.", 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save deals.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const getDealState = (deal: DealBannerSlide) => {
    if (!deal.enabled) return { label: 'Disabled', cls: 'bg-slate-100 text-slate-600' };
    const now = Date.now();
    if (deal.startDateTime && Date.parse(deal.startDateTime) > now) {
      return { label: 'Scheduled', cls: 'bg-blue-50 text-blue-700' };
    }
    if (deal.endDateTime && Date.parse(deal.endDateTime) <= now) {
      return { label: 'Expired', cls: 'bg-red-50 text-red-700' };
    }
    return { label: 'Live Now', cls: 'bg-emerald-50 text-emerald-700' };
  };

  if (loading) {
    return <div className="p-8 text-center text-xs text-slate-500">Loading Today&apos;s Deal Management...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-extrabold text-lg text-slate-900 flex items-center gap-2">
            <Flame className="w-5 h-5 text-orange-500" />
            Today&apos;s Deal Management ({safeDeals.length} Deals)
          </h2>
          <p className="text-xs text-slate-500">
            Schedule multiple deals with live countdowns. Future deals stay hidden until start time; expired deals deactivate automatically.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={addDeal}
            className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-orange-500" /> Add Deal
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="h-9 px-5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      <ImageHostConfigBar
        settings={hostSettings}
        onChange={setHostSettings}
        showToast={showToast}
        onQuickDirectUpload={handleQuickDirectDealUpload}
        quickUploading={Boolean(uploadingId)}
      />

      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="text-[11px] font-bold text-slate-600 block mb-1">Auto-Slide Interval (ms)</label>
          <input
            type="number"
            min={2000}
            max={20000}
            step={500}
            value={config.autoSlideIntervalMs}
            onChange={(e) =>
              setConfig((p) => ({ ...p, autoSlideIntervalMs: Number(e.target.value) || 5000 }))
            }
            className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-slate-600 block mb-1">Transition Speed (ms)</label>
          <input
            type="number"
            min={200}
            max={2500}
            step={50}
            value={config.transitionSpeedMs}
            onChange={(e) =>
              setConfig((p) => ({ ...p, transitionSpeedMs: Number(e.target.value) || 650 }))
            }
            className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
          />
        </div>
      </div>

      {safeDeals.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-2">
          <Flame className="w-8 h-8 text-amber-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">No items yet</p>
          <p className="text-xs text-slate-500">Add one or more timed deals to activate the animated Today&apos;s Deal slider.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {safeDeals.map((deal, idx) => {
            const st = getDealState(deal);
            return (
              <div
                key={deal.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null && dragIdx !== idx) moveDeal(dragIdx, idx);
                  setDragIdx(null);
                }}
                className={`bg-white rounded-xl border p-4 space-y-4 ${
                  dragIdx === idx ? 'border-orange-500 shadow-md opacity-80' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <GripVertical className="w-4 h-4 text-slate-400 cursor-grab" />
                    <span className="text-xs font-extrabold text-slate-900">Deal #{idx + 1}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold ml-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={deal.enabled}
                        onChange={(e) => updateDeal(deal.id, { enabled: e.target.checked })}
                      />
                      Enabled
                    </label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => moveDeal(idx, idx - 1)}
                      disabled={idx === 0}
                      className="p-1.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveDeal(idx, idx + 1)}
                      disabled={idx === safeDeals.length - 1}
                      className="p-1.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeDeal(deal.id)}
                      className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Live Mini Preview */}
                <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#FBBF24] via-[#F59E0B] to-[#EA580C] p-4 flex flex-wrap items-center justify-between gap-3">
                  {deal.imageUrl && (
                    <>
                      <img src={deal.imageUrl} alt={deal.title} className="absolute inset-0 w-full h-full object-cover opacity-100" />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          background:
                            'linear-gradient(to bottom, rgba(11, 31, 58, 0.42) 0%, rgba(11, 31, 58, 0.16) 52%, rgba(11, 31, 58, 0) 100%)',
                        }}
                      />
                    </>
                  )}
                  <div className="relative z-10">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/90 text-[#0B5ED7] text-[10px] font-bold">
                      <Flame className="w-3 h-3 text-orange-500" />
                      {deal.discountPercent ? `${deal.discountPercent} OFF` : "Today's Deal"}
                    </span>
                    <div
                      className="font-display font-extrabold text-lg leading-tight mt-1"
                      style={{
                        color: deal.imageUrl ? '#FFFFFF' : '#0F172A',
                        textShadow: deal.imageUrl ? '0 1px 4px rgba(0,0,0,0.4)' : undefined,
                      }}
                    >
                      {deal.title}
                    </div>
                    <div
                      className="text-xs opacity-90"
                      style={{
                        color: deal.imageUrl ? '#FFFFFF' : '#0F172A',
                        textShadow: deal.imageUrl ? '0 1px 3px rgba(0,0,0,0.35)' : undefined,
                      }}
                    >
                      {deal.subtitle}
                    </div>
                  </div>
                  <span className="relative z-10 px-4 py-1.5 rounded-lg bg-[#0B5ED7] text-white text-[11px] font-semibold">
                    {deal.buttonText || 'Shop Deals'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Deal Title *</label>
                    <input
                      value={deal.title}
                      onChange={(e) => updateDeal(deal.id, { title: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Discount (e.g. 50%)</label>
                    <input
                      value={deal.discountPercent}
                      onChange={(e) => updateDeal(deal.id, { discountPercent: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Button Text</label>
                    <input
                      value={deal.buttonText}
                      onChange={(e) => updateDeal(deal.id, { buttonText: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Subtitle / Description</label>
                    <input
                      value={deal.subtitle}
                      onChange={(e) => updateDeal(deal.id, { subtitle: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Destination Link</label>
                    <input
                      value={deal.buttonLink}
                      onChange={(e) => updateDeal(deal.id, { buttonLink: e.target.value })}
                      placeholder="/category/deals or https://..."
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Start Date &amp; Time</label>
                    <input
                      type="datetime-local"
                      value={toLocalDateTimeInput(deal.startDateTime)}
                      onChange={(e) =>
                        updateDeal(deal.id, {
                          startDateTime: e.target.value ? new Date(e.target.value).toISOString() : '',
                        })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">End Date &amp; Time</label>
                    <input
                      type="datetime-local"
                      value={toLocalDateTimeInput(deal.endDateTime)}
                      onChange={(e) =>
                        updateDeal(deal.id, {
                          endDateTime: e.target.value ? new Date(e.target.value).toISOString() : '',
                        })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={deal.showCountdown}
                        onChange={(e) => updateDeal(deal.id, { showCountdown: e.target.checked })}
                      />
                      Show Live Countdown Timer
                    </label>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3 space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 block">
                      {hostSettings.provider === 'abbasihub_direct'
                        ? `Deal Banner Image (${websiteName} Direct Upload — Optional)`
                        : 'Deal Banner Image URL (Optional, HTTPS Only)'}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={deal.imageUrl}
                        readOnly={hostSettings.provider === 'abbasihub_direct'}
                        disabled={hostSettings.provider === 'abbasihub_direct'}
                        onChange={(e) => updateDeal(deal.id, { imageUrl: e.target.value })}
                        placeholder={
                          hostSettings.provider === 'abbasihub_direct'
                            ? 'Auto-filled after Direct Upload'
                            : 'https://...'
                        }
                        className={`flex-1 h-9 px-3 rounded-lg border border-slate-200 text-xs ${
                          hostSettings.provider === 'abbasihub_direct'
                            ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                            : ''
                        }`}
                      />
                      <label className="h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingId === deal.id ? '...' : 'Upload'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0] || null;
                            e.target.value = '';
                            void handleUpload(deal.id, file);
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {config.updatedAt && (
        <div className="text-[11px] text-slate-400 flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          Last saved {new Date(config.updatedAt).toLocaleString()} {config.updatedBy ? `by ${config.updatedBy}` : ''}
        </div>
      )}
    </div>
  );
};
