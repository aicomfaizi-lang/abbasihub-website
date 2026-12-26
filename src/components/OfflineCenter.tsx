import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudOff,
  Download,
  HardDrive,
  RefreshCw,
  Smartphone,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getMainProductImage } from '../lib/productImages';
import {
  clearAllOfflineDownloads,
  estimateOfflineStorage,
  getDownloadPacks,
  getSyncQueue,
  OfflineDownloadPack,
  removeDownloadPack,
  saveDownloadPackWithImages,
  SyncQueueItem,
} from '../lib/offlineDb';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const PWAInstallButton: React.FC<{ compact?: boolean; customLink?: string }> = ({
  compact = false,
  customLink = '',
}) => {
  const { websiteName } = useSiteConfig();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const safeCustomUrl = (() => {
    const trimmed = (customLink || '').trim();
    if (!trimmed) return '';
    return trimmed.startsWith('https://') || trimmed.startsWith('http://') ? trimmed : '';
  })();

  const btnCls = compact
    ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold transition-colors cursor-pointer'
    : 'inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs';

  if (safeCustomUrl) {
    return (
      <a
        href={safeCustomUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={btnCls}
      >
        <Smartphone className="w-3.5 h-3.5" />
        Install App
      </a>
    );
  }

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={btnCls}
      >
        <Smartphone className="w-3.5 h-3.5" />
        Install App
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl text-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">
                {isIOS ? 'Install on iPhone / iPad' : `Install ${websiteName} App`}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-xs text-slate-600 leading-relaxed">
                1. Tap the <strong>Share</strong> button in your Safari toolbar.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.<br />
                3. Launch <strong>{websiteName}</strong> full-screen anytime.
              </p>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">
                1. Open your browser menu (<strong>⋮</strong> or <strong>Install icon</strong> in the address bar).<br />
                2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.<br />
                3. Enjoy the fast, full-screen <strong>{websiteName}</strong> app on your device.
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full h-9 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OnlineStatusDot: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { networkStatus, openOfflineCenter } = useMarketplace();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const isOffline = networkStatus === 'offline';
  const isSyncing = networkStatus === 'syncing';

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} data-no-translate="true" className={`relative inline-flex items-center shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={isOffline ? 'Offline — Tap for status' : isSyncing ? 'Syncing' : 'Online — Tap for status'}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={isOffline ? 'Offline' : isSyncing ? 'Syncing...' : 'Online'}
        className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-slate-100/80 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5ED7]/40"
      >
        <span
          className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 transition-colors ${
            isOffline ? 'bg-red-500' : 'bg-emerald-500'
          } ${isSyncing ? 'animate-pulse' : ''}`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Connection status"
          className="absolute end-0 top-full mt-1.5 w-52 rounded-xl bg-white border border-slate-200 shadow-lg p-3 z-50 text-slate-900 space-y-2.5"
        >
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                isOffline ? 'bg-red-500' : 'bg-emerald-500'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold leading-tight text-slate-900">
                {isOffline ? 'Offline' : isSyncing ? 'Syncing...' : 'Online'}
              </div>
              <div className="text-[11px] leading-tight text-slate-500 mt-0.5">
                {isOffline ? 'No internet connection' : 'Connected to internet'}
              </div>
            </div>
          </div>

          {isOffline && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                openOfflineCenter();
              }}
              className="w-full h-8 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <CloudOff className="w-3.5 h-3.5 shrink-0" />
              <span>Offline Center</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export const OfflineStatusBanner: React.FC = () => null;

export const OfflineDownloadModal: React.FC = () => {
  const {
    offlineCenterOpen,
    closeOfflineCenter,
    networkStatus,
    products,
    categories,
    recentlyViewedIds,
    lastSyncedAt,
    triggerManualSync,
    showToast,
  } = useMarketplace();
  const { websiteName } = useSiteConfig();

  const [packs, setPacks] = useState<OfflineDownloadPack[]>([]);
  const [queue, setQueue] = useState<SyncQueueItem[]>([]);
  const [storage, setStorage] = useState({ usageBytes: 0, quotaBytes: 0 });
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);

  const refreshStats = useCallback(async () => {
    const [loadedPacks, loadedQueue, est] = await Promise.all([
      getDownloadPacks(),
      getSyncQueue(),
      estimateOfflineStorage(),
    ]);
    setPacks(loadedPacks);
    setQueue(loadedQueue);
    setStorage(est);
  }, []);

  useEffect(() => {
    if (offlineCenterOpen) {
      void refreshStats();
    }
  }, [offlineCenterOpen, refreshStats]);

  if (!offlineCenterOpen) return null;

  const collectImageUrls = (list: typeof products): string[] => {
    const urls: string[] = ['/icon.svg', '/pwa-192x192.png'];
    for (const p of list) {
      const mainImg = getMainProductImage(p);
      if (mainImg) urls.push(mainImg);
    }
    return urls;
  };

  const handleDownloadHomepage = async () => {
    setDownloadingId('homepage');
    setProgress(0);
    try {
      const homeProducts = products.slice(0, 16);
      await saveDownloadPackWithImages(
        {
          id: 'homepage',
          label: 'Homepage & Trending Products',
          kind: 'homepage',
          productIds: homeProducts.map((p) => p.id),
          imageUrls: collectImageUrls(homeProducts),
        },
        homeProducts,
        setProgress,
      );
      await refreshStats();
      showToast('Homepage saved for offline browsing!', 'success');
    } catch {
      showToast('Could not complete offline download.', 'error');
    } finally {
      setDownloadingId(null);
      setProgress(0);
    }
  };

  const handleDownloadCategory = async (catId: string, catName: string) => {
    setDownloadingId(`cat:${catId}`);
    setProgress(0);
    try {
      const list = products.filter((p) => p.categoryId === catId).slice(0, 40);
      await saveDownloadPackWithImages(
        {
          id: `cat:${catId}`,
          label: `Category: ${catName}`,
          kind: 'category',
          productIds: list.map((p) => p.id),
          imageUrls: collectImageUrls(list),
        },
        list,
        setProgress,
      );
      await refreshStats();
      showToast(`${catName} saved offline.`, 'success');
    } catch {
      showToast('Could not download category.', 'error');
    } finally {
      setDownloadingId(null);
      setProgress(0);
    }
  };

  const handleDownloadRecent = async () => {
    const list = products.filter((p) => recentlyViewedIds.includes(p.id));
    if (list.length === 0) {
      showToast('View some products first to save them.', 'info');
      return;
    }
    setDownloadingId('recent');
    setProgress(0);
    try {
      await saveDownloadPackWithImages(
        {
          id: 'recent',
          label: 'Recently Viewed Products',
          kind: 'product',
          productIds: list.map((p) => p.id),
          imageUrls: collectImageUrls(list),
        },
        list,
        setProgress,
      );
      await refreshStats();
      showToast('Recently viewed items saved offline.', 'success');
    } finally {
      setDownloadingId(null);
      setProgress(0);
    }
  };

  const handleRemovePack = async (packId: string) => {
    await removeDownloadPack(packId);
    await refreshStats();
    showToast('Removed downloaded content.', 'info');
  };

  const handleClearAll = async () => {
    await clearAllOfflineDownloads();
    await refreshStats();
    showToast('Cleared all downloaded offline packs.', 'info');
  };

  const failedItems = queue.filter((i) => i.status === 'failed');
  const pendingItems = queue.filter((i) => i.status === 'pending' || i.status === 'syncing');

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden text-slate-900">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0B5ED7] text-white flex items-center justify-center shrink-0">
              <Download className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base text-slate-900 truncate">
                Offline Center &amp; App Install
              </h2>
              <p className="text-[11px] text-slate-500">
                Save {websiteName} content on your device for reliable offline browsing.
              </p>
            </div>
          </div>
          <button
            onClick={closeOfflineCenter}
            aria-label="Close Offline Center"
            className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Status + Install Card */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {networkStatus === 'offline' ? (
                  <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center">
                    <CloudOff className="w-4 h-4" />
                  </div>
                ) : (
                  <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                    <Wifi className="w-4 h-4" />
                  </div>
                )}
                <div>
                  <div className="text-xs font-bold text-slate-900 capitalize">
                    {networkStatus === 'offline' ? 'Offline' : networkStatus === 'syncing' ? 'Syncing...' : 'Online'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {lastSyncedAt
                      ? `Synced ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                      : 'Local cache active'}
                  </div>
                </div>
              </div>
              <button
                onClick={() => void triggerManualSync()}
                disabled={networkStatus === 'offline'}
                className="h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${networkStatus === 'syncing' ? 'animate-spin' : ''}`} />
                Sync
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-blue-100 text-[#0B5ED7] flex items-center justify-center">
                  <HardDrive className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900">Storage Used</div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {formatBytes(storage.usageBytes)}
                    {storage.quotaBytes > 0 ? ` / ${formatBytes(storage.quotaBytes)}` : ''}
                  </div>
                </div>
              </div>
              <PWAInstallButton compact />
            </div>
          </div>

          {/* Progress Bar */}
          {downloadingId && (
            <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#0B5ED7]">
                <span>Downloading content &amp; images for offline use...</span>
                <span className="tabular-nums">{progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-blue-100 overflow-hidden">
                <div
                  className="h-full bg-[#0B5ED7] transition-all duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Quick Offline Downloads */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Download for Offline Use
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void handleDownloadHomepage()}
                disabled={!!downloadingId}
                className="h-9 px-3.5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Save Homepage
              </button>
              <button
                onClick={() => void handleDownloadRecent()}
                disabled={!!downloadingId}
                className="h-9 px-3.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#0B5ED7]" />
                Save Recently Viewed ({recentlyViewedIds.length})
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
              {categories.slice(0, 6).map((cat) => {
                const saved = packs.some((p) => p.id === `cat:${cat.id}`);
                return (
                  <button
                    key={cat.id}
                    onClick={() => void handleDownloadCategory(cat.id, cat.name)}
                    disabled={!!downloadingId}
                    className={`h-9 px-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors disabled:opacity-60 ${
                      saved
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{cat.name}</span>
                    {saved ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Download className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Downloaded Packs */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Downloaded Packs ({packs.length})
              </h3>
              {packs.length > 0 && (
                <button
                  onClick={() => void handleClearAll()}
                  className="text-[11px] font-semibold text-red-600 hover:underline cursor-pointer"
                >
                  Remove All
                </button>
              )}
            </div>
            {packs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                No offline packs saved yet. Click &quot;Save Homepage&quot; above to cache featured products and images.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                {packs.map((p) => (
                  <div key={p.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{p.label}</div>
                      <div className="text-[11px] text-slate-500">
                        {p.productIds.length} products · {p.imageUrls.length} images · ~{formatBytes(p.approxBytes)}
                      </div>
                    </div>
                    <button
                      onClick={() => void handleRemovePack(p.id)}
                      aria-label={`Remove ${p.label}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sync Queue Status */}
          {(pendingItems.length > 0 || failedItems.length > 0) && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Sync Queue
              </h3>
              <div className="rounded-xl border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
                <div>Pending updates: <strong>{pendingItems.length}</strong></div>
                {failedItems.length > 0 && (
                  <div className="text-red-600">
                    Failed sync items: <strong>{failedItems.length}</strong> (will retry when online)
                  </div>
                )}
              </div>
            </div>
          )}

          <p className="text-[11px] text-slate-500 leading-relaxed">
            For security, passwords, payment details, and financial transactions are never stored offline. Orders and payments always require an active internet connection.
          </p>
        </div>
      </div>
    </div>
  );
};
