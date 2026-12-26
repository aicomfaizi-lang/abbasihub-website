import React, { useState } from 'react';
import { CreditCard, Loader2, Lock, RotateCcw, Unlock, Upload } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import {
  PAYMENT_METHOD_REGISTRY,
  PaymentControlKey,
  isPaymentMethodLocked,
} from '../../lib/paymentMethodRegistry';
import { uploadPaymentMethodLogo } from '../../lib/logoUpload';
import { PaymentMethodLogo } from '../../components/PaymentMethodLogo';

interface PaymentMethodsControlPanelProps {
  onLog?: (action: string, targetType: string, targetId: string, details: string) => void;
}

export const PaymentMethodsControlPanel: React.FC<PaymentMethodsControlPanelProps> = ({
  onLog,
}) => {
  const {
    isAdmin,
    paymentMethodLocks,
    paymentMethodLogos,
    setPaymentMethodLocked,
    setPaymentMethodLogo,
    showToast,
  } = useMarketplace();

  const [togglingKey, setTogglingKey] = useState<PaymentControlKey | null>(null);
  const [uploadingKey, setUploadingKey] = useState<PaymentControlKey | null>(null);

  const unlockedCount = PAYMENT_METHOD_REGISTRY.filter(
    (m) => !isPaymentMethodLocked(m.key, paymentMethodLocks),
  ).length;
  const lockedCount = PAYMENT_METHOD_REGISTRY.length - unlockedCount;

  const handleToggleLock = async (key: PaymentControlKey, name: string, currentlyLocked: boolean) => {
    if (!isAdmin) {
      showToast('Only Admin can change payment method lock state.', 'error');
      return;
    }
    const nextLocked = !currentlyLocked;
    setTogglingKey(key);
    try {
      await setPaymentMethodLocked(key, nextLocked);
      onLog?.(
        nextLocked ? 'payment_method_locked' : 'payment_method_unlocked',
        'settings',
        'websiteSettings',
        `${name} ${nextLocked ? 'LOCKED (Soon)' : 'UNLOCKED'}`,
      );
    } catch {
      // Toast already displayed in context
    } finally {
      setTogglingKey(null);
    }
  };

  const handleUploadLogo = async (key: PaymentControlKey, name: string, file: File) => {
    if (!isAdmin) {
      showToast('Only Admin can upload payment method logos.', 'error');
      return;
    }
    setUploadingKey(key);
    try {
      const { url } = await uploadPaymentMethodLogo(key, file);
      await setPaymentMethodLogo(key, url);
      onLog?.(
        'payment_method_logo_updated',
        'settings',
        'websiteSettings',
        `Updated custom logo for ${name}`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Failed to upload ${name} logo.`, 'error');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleResetLogo = async (key: PaymentControlKey, name: string) => {
    if (!isAdmin) {
      showToast('Only Admin can reset payment method logos.', 'error');
      return;
    }
    setUploadingKey(key);
    try {
      await setPaymentMethodLogo(key, '');
      onLog?.(
        'payment_method_logo_reset',
        'settings',
        'websiteSettings',
        `Reset logo for ${name} to default`,
      );
    } catch {
      // Toast already displayed in context
    } finally {
      setUploadingKey(null);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#0B5ED7]" />
            Payment Methods (Lock Control &amp; Brand Logos)
          </div>
          <p className="text-[11px] text-slate-500">
            Lock or unlock any payment method in real time across the Footer, Checkout, and Wallet. Upload custom logos anytime (PNG, JPG, or WEBP).
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 text-[11px] font-bold">
          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
            <Unlock className="w-3 h-3" /> {unlockedCount} Unlocked
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center gap-1">
            <Lock className="w-3 h-3" /> {lockedCount} Locked
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {PAYMENT_METHOD_REGISTRY.map((method) => {
          const locked = isPaymentMethodLocked(method.key, paymentMethodLocks);
          const hasCustomLogo = Boolean(paymentMethodLogos[method.key]);
          const isToggling = togglingKey === method.key;
          const isUploading = uploadingKey === method.key;

          return (
            <div
              key={method.key}
              className={`rounded-xl border p-3.5 flex flex-col gap-3 transition-colors ${
                locked
                  ? 'bg-slate-50/90 border-slate-200'
                  : 'bg-white border-slate-200 hover:border-blue-200'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <PaymentMethodLogo
                    method={method.key}
                    customLogos={paymentMethodLogos}
                    locked={locked}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-sm font-bold truncate ${
                          locked ? 'text-slate-600' : 'text-slate-900'
                        }`}
                      >
                        {method.name}
                      </span>
                      {locked ? (
                        <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold inline-flex items-center gap-1">
                          <Lock className="w-2.5 h-2.5" /> Soon
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                      {method.description}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <label
                    className={`h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isUploading || !isAdmin ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    {isUploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0B5ED7]" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 text-[#0B5ED7]" />
                    )}
                    {isUploading ? 'Uploading...' : 'Upload Logo'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={isUploading || !isAdmin}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void handleUploadLogo(method.key, method.name, file);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>

                  {hasCustomLogo && (
                    <button
                      type="button"
                      disabled={isUploading || !isAdmin}
                      onClick={() => void handleResetLogo(method.key, method.name)}
                      title="Reset to default logo"
                      className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isToggling || !isAdmin}
                  onClick={() => void handleToggleLock(method.key, method.name, locked)}
                  className={`h-8 px-3 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 shrink-0 ${
                    locked
                      ? 'bg-[#0B5ED7] hover:bg-[#094BB0] text-white'
                      : 'bg-slate-800 hover:bg-slate-900 text-white'
                  }`}
                >
                  {isToggling ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : locked ? (
                    <Unlock className="w-3.5 h-3.5" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  {locked ? 'Unlock' : 'Lock'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
