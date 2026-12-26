import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CloudUpload,
  GripVertical,
  Link2,
  Loader2,
  Plus,
  Star,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_IMAGE_HOST_SETTINGS,
  getDataUrlByteSize,
  isValidBase64ImageDataUrl,
  isValidFirestoreImageUrl,
  loadImageHostSettings,
  saveImageHostSettings,
  uploadBannerToExternalHost,
} from '../lib/externalImageUpload';
import {
  compressProductImageDirect,
  MAX_PRODUCT_IMAGES,
  PRODUCT_DOC_SAFE_MAX_BYTES,
  PRODUCT_SIZE_WARNING_MESSAGE,
} from '../lib/productImages';
import { ExternalImageHostProvider, ImageHostSettings } from '../types/marketplace';
import { useSiteConfig } from '../context/SiteConfigContext';

const LOCAL_PROVIDER_KEY = 'abbasihub_product_image_provider_v1';

interface ProductMultiImageUploaderProps {
  images: string[];
  onChange: (nextImages: string[]) => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
  isAdmin?: boolean;
}

export const ProductMultiImageUploader: React.FC<ProductMultiImageUploaderProps> = ({
  images,
  onChange,
  showToast,
  isAdmin = false,
}) => {
  const { websiteName } = useSiteConfig();
  const [hostSettings, setHostSettings] = useState<ImageHostSettings>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_PROVIDER_KEY) as ExternalImageHostProvider | null;
      if (
        saved === 'abbasihub_direct' ||
        saved === 'cloudinary' ||
        saved === 'imgbb' ||
        saved === 'custom_url'
      ) {
        return { ...DEFAULT_IMAGE_HOST_SETTINGS, provider: saved };
      }
    } catch {
      // ignore storage errors
    }
    return { ...DEFAULT_IMAGE_HOST_SETTINGS, provider: 'abbasihub_direct' };
  });
  const [uploading, setUploading] = useState(false);
  const [dragZoneActive, setDragZoneActive] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  useEffect(() => {
    let mounted = true;
    void loadImageHostSettings().then((loaded) => {
      if (!mounted) return;
      setHostSettings((prev) => {
        let localChoice: ExternalImageHostProvider | null = null;
        try {
          localChoice = localStorage.getItem(LOCAL_PROVIDER_KEY) as ExternalImageHostProvider | null;
        } catch {
          localChoice = null;
        }
        return {
          ...loaded,
          provider:
            localChoice === 'abbasihub_direct' ||
            localChoice === 'cloudinary' ||
            localChoice === 'imgbb' ||
            localChoice === 'custom_url'
              ? localChoice
              : loaded.provider || prev.provider,
        };
      });
    });
    return () => {
      mounted = false;
    };
  }, []);

  const totalBytesUsed =
    images.reduce((s, item) => s + item.length, 0) + (images[0]?.length || 0);
  const usagePct = Math.min(100, Math.round((totalBytesUsed / PRODUCT_DOC_SAFE_MAX_BYTES) * 100));

  const handleProviderChange = async (nextProvider: ExternalImageHostProvider) => {
    const nextSettings: ImageHostSettings = {
      ...hostSettings,
      provider: nextProvider,
      heroBannerHostProvider: nextProvider,
    };
    setHostSettings(nextSettings);
    try {
      localStorage.setItem(LOCAL_PROVIDER_KEY, nextProvider);
    } catch {
      // ignore storage error
    }
    if (isAdmin) {
      try {
        await saveImageHostSettings(nextSettings);
      } catch {
        // non-blocking
      }
    }
    if (nextProvider === 'abbasihub_direct') {
      showToast(`Provider: ${websiteName} Direct Upload selected`, 'success');
    }
  };

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const remainingSlots = MAX_PRODUCT_IMAGES - images.length;
    if (remainingSlots <= 0) {
      showToast(`Maximum ${MAX_PRODUCT_IMAGES} images allowed per product.`, 'error');
      return;
    }

    const batch = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      showToast(
        `Only ${remainingSlots} more image${remainingSlots === 1 ? '' : 's'} can be added (max ${MAX_PRODUCT_IMAGES}).`,
        'info',
      );
    }

    setUploading(true);
    try {
      const nextImages = [...images];
      let addedCount = 0;

      for (const file of batch) {
        let uploadedUrl = '';
        if (hostSettings.provider === 'abbasihub_direct') {
          uploadedUrl = await compressProductImageDirect(file);
        } else if (hostSettings.provider === 'custom_url') {
          showToast(`Direct URL mode active — paste an https:// image URL below or switch to ${websiteName} Direct Upload.`, 'info');
          break;
        } else {
          const res = await uploadBannerToExternalHost({
            file,
            hostSettings,
            folder: 'abbasihub/products',
            maxWidth: 1200,
          });
          uploadedUrl = res.url;
        }

        if (!uploadedUrl) continue;
        if (nextImages.includes(uploadedUrl)) continue;

        const projectedList = [...nextImages, uploadedUrl];
        const projectedBytes =
          projectedList.reduce((sum, img) => sum + img.length, 0) +
          (projectedList[0]?.length || 0) +
          4096;

        if (projectedBytes > PRODUCT_DOC_SAFE_MAX_BYTES) {
          showToast(PRODUCT_SIZE_WARNING_MESSAGE, 'error');
          break;
        }

        nextImages.push(uploadedUrl);
        addedCount += 1;
      }

      if (addedCount > 0) {
        onChange(nextImages);
        showToast(
          `${addedCount} image${addedCount === 1 ? '' : 's'} added (${nextImages.length}/${MAX_PRODUCT_IMAGES}).`,
          'success',
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to upload product image.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleAddUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      showToast('Paste an image URL first.', 'error');
      return;
    }
    if (images.length >= MAX_PRODUCT_IMAGES) {
      showToast(`Maximum ${MAX_PRODUCT_IMAGES} images allowed per product.`, 'error');
      return;
    }
    if (images.includes(trimmed)) {
      showToast('This image is already added.', 'info');
      return;
    }
    const isBase64 = isValidBase64ImageDataUrl(trimmed);
    if (isBase64) {
      if (getDataUrlByteSize(trimmed) > 800 * 1024) {
        showToast(PRODUCT_SIZE_WARNING_MESSAGE, 'error');
        return;
      }
    } else if (!isValidFirestoreImageUrl(trimmed, true)) {
      showToast('Enter a valid permanent https:// image URL.', 'error');
      return;
    }

    const projected = [...images, trimmed];
    const projectedBytes =
      projected.reduce((sum, img) => sum + img.length, 0) + (projected[0]?.length || 0) + 4096;
    if (projectedBytes > PRODUCT_DOC_SAFE_MAX_BYTES) {
      showToast(PRODUCT_SIZE_WARNING_MESSAGE, 'error');
      return;
    }

    onChange(projected);
    setUrlInput('');
  };

  const setAsMain = (idx: number) => {
    if (idx <= 0 || idx >= images.length) return;
    const copy = [...images];
    const [picked] = copy.splice(idx, 1);
    copy.unshift(picked);
    onChange(copy);
    showToast('Main product image updated.', 'success');
  };

  const removeAt = (idx: number) => {
    const copy = images.filter((_, i) => i !== idx);
    onChange(copy);
  };

  const moveImage = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= images.length ||
      toIdx >= images.length
    ) {
      return;
    }
    const copy = [...images];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    onChange(copy);
  };

  const isDirectMode = hostSettings.provider === 'abbasihub_direct';
  const hasBase64 = images.some((img) => isValidBase64ImageDataUrl(img));

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <CloudUpload className="w-4 h-4 text-[#0B5ED7]" />
            Product Images * ({images.length} / {MAX_PRODUCT_IMAGES})
          </label>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Upload 1 to 6 photos. First image is Main Cover. Drag or tap the star icon to set Main.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Image Hosting Provider"
            value={hostSettings.provider}
            onChange={(e) => void handleProviderChange(e.target.value as ExternalImageHostProvider)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 outline-none focus:border-[#0B5ED7]"
          >
            <option value="abbasihub_direct">{websiteName} Direct Upload (Built-in)</option>
            <option value="cloudinary">Cloudinary</option>
            <option value="imgbb">ImgBB</option>
            <option value="custom_url">Direct HTTPS URL</option>
          </select>
        </div>
      </div>

      {hostSettings.provider === 'cloudinary' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <input
            type="text"
            value={hostSettings.cloudinaryCloudName}
            onChange={(e) =>
              setHostSettings((prev) => ({ ...prev, cloudinaryCloudName: e.target.value }))
            }
            placeholder="Cloudinary Cloud Name"
            className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
          />
          <input
            type="text"
            value={hostSettings.cloudinaryUploadPreset}
            onChange={(e) =>
              setHostSettings((prev) => ({ ...prev, cloudinaryUploadPreset: e.target.value }))
            }
            placeholder="Unsigned Upload Preset"
            className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
          />
        </div>
      )}

      {/* Upload Dropzone & File Picker */}
      {hostSettings.provider !== 'custom_url' && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragZoneActive(true);
          }}
          onDragLeave={() => setDragZoneActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragZoneActive(false);
            if (e.dataTransfer.files?.length) {
              void processFiles(e.dataTransfer.files);
            }
          }}
          className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
            dragZoneActive
              ? 'border-[#0B5ED7] bg-blue-50'
              : 'border-slate-300 bg-white hover:border-[#0B5ED7]'
          }`}
        >
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <label
              className={`h-10 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer shrink-0 ${
                uploading || images.length >= MAX_PRODUCT_IMAGES ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {uploading
                ? 'Processing...'
                : images.length >= MAX_PRODUCT_IMAGES
                  ? 'Max 6 Images Reached'
                  : 'Upload Product Photos'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                disabled={uploading || images.length >= MAX_PRODUCT_IMAGES}
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void processFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
            </label>
            <div className="text-[11px] text-slate-600 text-center sm:text-left">
              {isDirectMode ? (
                <span>
                  Drag &amp; drop or choose 1–6 images from gallery. Auto-compressed under 800KB directly inside {websiteName}.
                </span>
              ) : (
                <span>
                  Drag &amp; drop or choose 1–6 images to upload via{' '}
                  <strong className="uppercase">{hostSettings.provider}</strong>.
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add URL row (always available for Direct URL or adding extra CDN links) */}
      <div className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddUrl();
              }
            }}
            disabled={images.length >= MAX_PRODUCT_IMAGES}
            placeholder={
              hostSettings.provider === 'custom_url'
                ? 'Paste https:// image URL and click Add'
                : 'Or paste external https:// image URL (optional)'
            }
            className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs outline-none focus:border-[#0B5ED7] disabled:bg-slate-100"
          />
        </div>
        <button
          type="button"
          onClick={handleAddUrl}
          disabled={images.length >= MAX_PRODUCT_IMAGES || !urlInput.trim()}
          className="h-9 px-3 rounded-lg border border-[#0B5ED7] text-[#0B5ED7] hover:bg-blue-50 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> Add URL
        </button>
      </div>

      {/* Document Size Budget Bar (when using Direct Base64) */}
      {hasBase64 && (
        <div className="flex items-center justify-between gap-3 text-[11px] text-slate-500">
          <span>
            Storage usage: <strong className="tabular-nums">{Math.round(totalBytesUsed / 1024)}KB</strong> /{' '}
            {Math.round(PRODUCT_DOC_SAFE_MAX_BYTES / 1024)}KB
          </span>
          <div className="flex-1 max-w-[180px] h-1.5 rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full transition-all ${
                usagePct >= 90 ? 'bg-red-600' : usagePct >= 70 ? 'bg-amber-500' : 'bg-[#0B5ED7]'
              }`}
              style={{ width: `${usagePct}%` }}
            />
          </div>
        </div>
      )}

      {/* Preview Grid with Set as Main, Delete, Drag Reorder */}
      {images.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5 pt-1">
          {images.map((src, idx) => {
            const isMain = idx === 0;
            const isDragOver = hoverIndex === idx && dragIndex !== null && dragIndex !== idx;
            return (
              <div
                key={`${idx}-${src.slice(0, 32)}`}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setHoverIndex(idx);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setHoverIndex(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex !== null && dragIndex !== idx) {
                    moveImage(dragIndex, idx);
                  }
                  setDragIndex(null);
                  setHoverIndex(null);
                }}
                className={`group relative rounded-xl bg-white border-2 p-1.5 flex flex-col gap-1.5 cursor-grab active:cursor-grabbing transition-all ${
                  isMain
                    ? 'border-[#0B5ED7] ring-2 ring-[#0B5ED7]/15'
                    : isDragOver
                      ? 'border-blue-400 scale-[1.03]'
                      : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="relative aspect-square rounded-lg bg-white overflow-hidden flex items-center justify-center border border-slate-100">
                  <img
                    src={src}
                    alt={`Product preview ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                  {/* Order / Main Pill */}
                  <span
                    className={`absolute top-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                      isMain ? 'bg-[#0B5ED7] text-white' : 'bg-slate-900/75 text-white'
                    }`}
                  >
                    {isMain ? 'MAIN' : `#${idx + 1}`}
                  </span>
                  {/* Delete (X) */}
                  <button
                    type="button"
                    aria-label={`Remove image ${idx + 1}`}
                    onClick={() => removeAt(idx)}
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-xs cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Action Row: Drag handle + Set Main Star + Move Arrows */}
                <div className="flex items-center justify-between gap-1">
                  <span className="text-slate-400" title="Drag to reorder">
                    <GripVertical className="w-3.5 h-3.5" />
                  </span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveImage(idx, idx - 1)}
                      aria-label="Move image left"
                      className="w-6 h-6 rounded hover:bg-slate-100 text-slate-500 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === images.length - 1}
                      onClick={() => moveImage(idx, idx + 1)}
                      aria-label="Move image right"
                      className="w-6 h-6 rounded hover:bg-slate-100 text-slate-500 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAsMain(idx)}
                    disabled={isMain}
                    title={isMain ? 'Main image' : 'Set as Main image'}
                    aria-label={isMain ? 'Main image' : `Set image ${idx + 1} as main`}
                    className={`w-6 h-6 rounded flex items-center justify-center cursor-pointer transition-colors ${
                      isMain
                        ? 'text-amber-500 bg-amber-50 cursor-default'
                        : 'text-slate-400 hover:text-amber-500 hover:bg-amber-50'
                    }`}
                  >
                    <Star className="w-3.5 h-3.5" fill={isMain ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
