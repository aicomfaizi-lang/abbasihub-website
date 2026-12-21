import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  History,
  Image as ImageIcon,
  Megaphone,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { createAppNotification, formatPkr } from '../lib/adminPermissions';
import { getMainProductImage } from '../lib/productImages';
import {
  DEFAULT_SPONSORED_SETTINGS,
  SPONSORED_DURATIONS,
  SPONSORED_PAYMENT_METHOD_LABELS,
  SPONSORED_STATUS_META,
  buildTxLockId,
  getFeeForDuration,
  isValidTransactionIdFormat,
  loadSponsoredSettings,
  normalizeTransactionId,
  uploadSponsoredPaymentProof,
} from '../lib/sponsored';
import {
  Product,
  SponsoredAuditLog,
  SponsoredCampaign,
  SponsoredDurationDays,
  SponsoredPaymentMethod,
  SponsoredSettingsConfig,
} from '../types/marketplace';

interface SellerSponsoredPanelProps {
  sellerId: string;
  sellerOwnerId: string;
  sellerName: string;
  sellerEmail?: string;
  ownProducts: Product[];
  showToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

export const SellerSponsoredPanel: React.FC<SellerSponsoredPanelProps> = ({
  sellerId,
  sellerOwnerId,
  sellerName,
  sellerEmail,
  ownProducts,
  showToast,
}) => {
  const [settings, setSettings] = useState<SponsoredSettingsConfig>(DEFAULT_SPONSORED_SETTINGS);
  const [campaigns, setCampaigns] = useState<SponsoredCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create campaign state
  const eligibleProducts = useMemo(
    () => ownProducts.filter((p) => p.status === 'active'),
    [ownProducts],
  );
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [durationDays, setDurationDays] = useState<SponsoredDurationDays>(7);
  const [paymentMethod, setPaymentMethod] = useState<SponsoredPaymentMethod>('easypaisa');
  const [transactionId, setTransactionId] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Complete payment modal for existing pending_payment campaigns
  const [payingCampaign, setPayingCampaign] = useState<SponsoredCampaign | null>(null);
  const [modalMethod, setModalMethod] = useState<SponsoredPaymentMethod>('easypaisa');
  const [modalTxId, setModalTxId] = useState('');
  const [modalFile, setModalFile] = useState<File | null>(null);
  const [modalPreview, setModalPreview] = useState('');
  const [modalSubmitting, setModalSubmitting] = useState(false);

  // Cancel confirmation (no window.confirm)
  const [cancelTarget, setCancelTarget] = useState<SponsoredCampaign | null>(null);

  // Audit history modal
  const [historyCampaign, setHistoryCampaign] = useState<SponsoredCampaign | null>(null);
  const [historyLogs, setHistoryLogs] = useState<SponsoredAuditLog[]>([]);
  const [historyProofUrl, setHistoryProofUrl] = useState<string>('');
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if (!selectedProductId && eligibleProducts.length > 0) {
      setSelectedProductId(eligibleProducts[0].id);
    }
  }, [eligibleProducts, selectedProductId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [cfg, snap] = await Promise.all([
        loadSponsoredSettings(),
        getDocs(
          query(
            collection(db, 'sponsoredCampaigns'),
            where('sellerOwnerId', '==', sellerOwnerId),
          ),
        ),
      ]);
      setSettings(cfg);
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SponsoredCampaign, 'id'>) }))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setCampaigns(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not load sponsored campaigns.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [sellerOwnerId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedProduct = eligibleProducts.find((p) => p.id === selectedProductId) || null;
  const currentFee = getFeeForDuration(settings, durationDays);

  const handleFileChange = (
    file: File | null,
    setF: (f: File | null) => void,
    setP: (url: string) => void,
  ) => {
    if (!file) {
      setF(null);
      setP('');
      return;
    }
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type.toLowerCase())) {
      showToast('Please select a JPG, PNG, or WEBP image screenshot.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Screenshot must be 5MB or smaller.', 'error');
      return;
    }
    setF(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setP(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const copyText = (label: string, val?: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).then(
      () => showToast(`${label} copied`, 'success'),
      () => showToast(`Could not copy ${label}`, 'error'),
    );
  };

  const requestServerPreparedSubmission = async (params: {
    productId: string;
    durationDays: SponsoredDurationDays;
    paymentMethod: SponsoredPaymentMethod;
    transactionId: string;
    proofStorageType: 'firebase_storage' | 'private_subcollection';
  }) => {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) {
      throw new Error('Please sign in again to submit your verification request.');
    }
    const resp = await fetch('/api/sponsored/prepare-submission', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(params),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok) {
      throw new Error(data.message || 'Server validation failed for sponsorship payment.');
    }
    return data as {
      normalizedTxId: string;
      txLockId: string;
      submittedAt: string;
      serverReceipt: string;
    };
  };

  const handleSavePendingDraft = async () => {
    if (!selectedProduct) {
      showToast('Select an eligible active product first.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const now = new Date().toISOString();
      const campaignId = `CMP-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const campaign: SponsoredCampaign = {
        id: campaignId,
        sellerId,
        sellerOwnerId,
        sellerName,
        ...(sellerEmail ? { sellerEmail } : {}),
        productId: selectedProduct.id,
        productTitle: selectedProduct.title.slice(0, 160),
        productImageUrl: getMainProductImage(selectedProduct) || '',
        productPrice: selectedProduct.price,
        durationDays,
        feePKR: currentFee,
        status: 'pending_payment',
        paymentMethod,
        createdAt: now,
        updatedAt: now,
      };
      await setDoc(doc(db, 'sponsoredCampaigns', campaignId), campaign);
      const logId = `SAL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'sponsoredAuditLogs', logId), {
        id: logId,
        campaignId,
        sellerId,
        sellerOwnerId,
        productId: selectedProduct.id,
        action: 'created',
        fromStatus: '',
        toStatus: 'pending_payment',
        actorId: sellerOwnerId,
        actorEmail: sellerEmail || sellerName,
        actorRole: 'seller',
        note: `Created ${durationDays}-day campaign draft (${formatPkr(currentFee)}).`,
        timestamp: now,
      });
      showToast('Campaign created as Pending Payment. Upload proof once paid.', 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create campaign.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateAndSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) {
      showToast('Please select an eligible active product.', 'error');
      return;
    }
    if (!settings.accounts[paymentMethod].enabled) {
      showToast(`${SPONSORED_PAYMENT_METHOD_LABELS[paymentMethod]} is currently disabled by Admin.`, 'error');
      return;
    }
    if (!proofFile) {
      showToast('Please upload your payment screenshot.', 'error');
      return;
    }
    if (!isValidTransactionIdFormat(transactionId)) {
      showToast('Enter a valid Transaction ID (4–64 letters/digits).', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const normalized = normalizeTransactionId(transactionId);
      const preCheckLockId = buildTxLockId(paymentMethod, normalized);
      const lockSnap = await getDoc(doc(db, 'sponsoredTxLocks', preCheckLockId));
      if (lockSnap.exists()) {
        showToast(
          `Duplicate Transaction ID detected (${normalized}). This transaction has already been submitted.`,
          'error',
        );
        return;
      }

      const campaignId = `CMP-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const uploadResult = await uploadSponsoredPaymentProof(proofFile, sellerOwnerId, campaignId);

      const prepared = await requestServerPreparedSubmission({
        productId: selectedProduct.id,
        durationDays,
        paymentMethod,
        transactionId: normalized,
        proofStorageType: uploadResult.storageType,
      });

      const batch = writeBatch(db);
      const campaignData: SponsoredCampaign = {
        id: campaignId,
        sellerId,
        sellerOwnerId,
        sellerName,
        ...(sellerEmail ? { sellerEmail } : {}),
        productId: selectedProduct.id,
        productTitle: selectedProduct.title.slice(0, 160),
        productImageUrl: getMainProductImage(selectedProduct) || '',
        productPrice: selectedProduct.price,
        durationDays,
        feePKR: currentFee,
        status: 'payment_submitted',
        paymentMethod,
        transactionId: transactionId.trim().slice(0, 80),
        normalizedTxId: prepared.normalizedTxId,
        txLockId: prepared.txLockId,
        proofUrl:
          uploadResult.storageType === 'firebase_storage'
            ? uploadResult.proofUrl
            : 'private_subcollection://main',
        proofStoragePath: uploadResult.storagePath,
        proofStorageType: uploadResult.storageType,
        paymentSubmittedAt: prepared.submittedAt,
        serverReceipt: prepared.serverReceipt,
        createdAt: prepared.submittedAt,
        updatedAt: prepared.submittedAt,
      };

      batch.set(doc(db, 'sponsoredCampaigns', campaignId), campaignData);
      batch.set(doc(db, 'sponsoredTxLocks', prepared.txLockId), {
        txLockId: prepared.txLockId,
        campaignId,
        sellerOwnerId,
        paymentMethod,
        normalizedTxId: prepared.normalizedTxId,
        createdAt: prepared.submittedAt,
      });
      await batch.commit();

      if (uploadResult.storageType === 'private_subcollection') {
        await setDoc(doc(db, 'sponsoredCampaigns', campaignId, 'proofs', 'main'), {
          uploadedBy: sellerOwnerId,
          dataUrl: uploadResult.proofUrl,
          createdAt: prepared.submittedAt,
        });
      }

      const logId = `SAL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'sponsoredAuditLogs', logId), {
        id: logId,
        campaignId,
        sellerId,
        sellerOwnerId,
        productId: selectedProduct.id,
        action: 'payment_submitted',
        fromStatus: 'pending_payment',
        toStatus: 'payment_submitted',
        actorId: sellerOwnerId,
        actorEmail: sellerEmail || sellerName,
        actorRole: 'seller',
        note: `Submitted ${SPONSORED_PAYMENT_METHOD_LABELS[paymentMethod]} payment (${formatPkr(currentFee)}, TID: ${prepared.normalizedTxId}).`,
        timestamp: prepared.submittedAt,
      });

      void createAppNotification({
        audience: 'admin',
        type: 'system',
        title: 'New Sponsored Payment Verification',
        message: `${sellerName} submitted ${formatPkr(currentFee)} via ${SPONSORED_PAYMENT_METHOD_LABELS[paymentMethod]} (TID: ${prepared.normalizedTxId}) for "${selectedProduct.title}".`,
      });

      setTransactionId('');
      setProofFile(null);
      setProofPreview('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      showToast('Payment submitted for Admin verification. Campaign activates only after approval.', 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit payment verification.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitModalPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingCampaign) return;
    if (!modalFile) {
      showToast('Please upload your payment screenshot.', 'error');
      return;
    }
    if (!isValidTransactionIdFormat(modalTxId)) {
      showToast('Enter a valid Transaction ID (4–64 letters/digits).', 'error');
      return;
    }
    setModalSubmitting(true);
    try {
      const normalized = normalizeTransactionId(modalTxId);
      const preCheckLockId = buildTxLockId(modalMethod, normalized);
      const lockSnap = await getDoc(doc(db, 'sponsoredTxLocks', preCheckLockId));
      if (lockSnap.exists()) {
        showToast(`Duplicate Transaction ID detected (${normalized}).`, 'error');
        return;
      }

      const uploadResult = await uploadSponsoredPaymentProof(modalFile, sellerOwnerId, payingCampaign.id);
      const prepared = await requestServerPreparedSubmission({
        productId: payingCampaign.productId,
        durationDays: payingCampaign.durationDays,
        paymentMethod: modalMethod,
        transactionId: normalized,
        proofStorageType: uploadResult.storageType,
      });

      const batch = writeBatch(db);
      batch.set(doc(db, 'sponsoredTxLocks', prepared.txLockId), {
        txLockId: prepared.txLockId,
        campaignId: payingCampaign.id,
        sellerOwnerId,
        paymentMethod: modalMethod,
        normalizedTxId: prepared.normalizedTxId,
        createdAt: prepared.submittedAt,
      });
      batch.update(doc(db, 'sponsoredCampaigns', payingCampaign.id), {
        status: 'payment_submitted',
        paymentMethod: modalMethod,
        transactionId: modalTxId.trim().slice(0, 80),
        normalizedTxId: prepared.normalizedTxId,
        txLockId: prepared.txLockId,
        proofUrl:
          uploadResult.storageType === 'firebase_storage'
            ? uploadResult.proofUrl
            : 'private_subcollection://main',
        proofStoragePath: uploadResult.storagePath,
        proofStorageType: uploadResult.storageType,
        paymentSubmittedAt: prepared.submittedAt,
        serverReceipt: prepared.serverReceipt,
        updatedAt: prepared.submittedAt,
      });
      await batch.commit();

      if (uploadResult.storageType === 'private_subcollection') {
        await setDoc(doc(db, 'sponsoredCampaigns', payingCampaign.id, 'proofs', 'main'), {
          uploadedBy: sellerOwnerId,
          dataUrl: uploadResult.proofUrl,
          createdAt: prepared.submittedAt,
        });
      }

      const logId = `SAL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'sponsoredAuditLogs', logId), {
        id: logId,
        campaignId: payingCampaign.id,
        sellerId,
        sellerOwnerId,
        productId: payingCampaign.productId,
        action: 'payment_submitted',
        fromStatus: 'pending_payment',
        toStatus: 'payment_submitted',
        actorId: sellerOwnerId,
        actorEmail: sellerEmail || sellerName,
        actorRole: 'seller',
        note: `Submitted ${SPONSORED_PAYMENT_METHOD_LABELS[modalMethod]} proof (TID: ${prepared.normalizedTxId}).`,
        timestamp: prepared.submittedAt,
      });

      showToast('Payment proof submitted for Admin verification.', 'success');
      setPayingCampaign(null);
      setModalFile(null);
      setModalPreview('');
      setModalTxId('');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit payment proof.', 'error');
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    try {
      const now = new Date().toISOString();
      await updateDoc(doc(db, 'sponsoredCampaigns', cancelTarget.id), {
        status: 'cancelled',
        updatedAt: now,
      });
      const logId = `SAL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'sponsoredAuditLogs', logId), {
        id: logId,
        campaignId: cancelTarget.id,
        sellerId,
        sellerOwnerId,
        productId: cancelTarget.productId,
        action: 'cancelled',
        fromStatus: cancelTarget.status,
        toStatus: 'cancelled',
        actorId: sellerOwnerId,
        actorEmail: sellerEmail || sellerName,
        actorRole: 'seller',
        note: 'Cancelled by seller before verification.',
        timestamp: now,
      });
      showToast('Campaign cancelled.', 'info');
      setCancelTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel campaign.', 'error');
    }
  };

  const openHistoryModal = async (campaign: SponsoredCampaign) => {
    setHistoryCampaign(campaign);
    setHistoryLogs([]);
    setHistoryProofUrl('');
    setHistoryLoading(true);
    try {
      const logsSnap = await getDocs(
        query(
          collection(db, 'sponsoredAuditLogs'),
          where('sellerOwnerId', '==', sellerOwnerId),
        ),
      );
      const filtered = logsSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SponsoredAuditLog, 'id'>) }))
        .filter((l) => l.campaignId === campaign.id)
        .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
      setHistoryLogs(filtered);

      if (campaign.proofStorageType === 'private_subcollection') {
        const pSnap = await getDoc(doc(db, 'sponsoredCampaigns', campaign.id, 'proofs', 'main'));
        if (pSnap.exists() && typeof pSnap.data().dataUrl === 'string') {
          setHistoryProofUrl(pSnap.data().dataUrl);
        }
      } else if (campaign.proofUrl && campaign.proofUrl.startsWith('http')) {
        setHistoryProofUrl(campaign.proofUrl);
      }
    } catch {
      // ignore gracefully
    } finally {
      setHistoryLoading(false);
    }
  };

  const renderAccountDetails = (method: SponsoredPaymentMethod) => {
    const acct = settings.accounts[method];
    const hasDetails = Boolean(acct.accountNumber || acct.iban);
    if (!acct.enabled) {
      return (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          {SPONSORED_PAYMENT_METHOD_LABELS[method]} is currently disabled by Admin. Please choose another method.
        </div>
      );
    }
    if (!hasDetails) {
      return (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Official {SPONSORED_PAYMENT_METHOD_LABELS[method]} account details have not been configured yet by Admin. You can save a Pending Payment draft or contact support.
        </div>
      );
    }
    return (
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-2 text-xs text-slate-800">
        <div className="font-semibold text-[#0B5ED7] flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4" />
          Official {SPONSORED_PAYMENT_METHOD_LABELS[method]} Account (Sponsored Ads Only)
        </div>
        {method === 'bank' && acct.bankName && (
          <div>Bank: <strong>{acct.bankName}</strong></div>
        )}
        {acct.accountTitle && (
          <div>Account Title: <strong>{acct.accountTitle}</strong></div>
        )}
        {acct.accountNumber && (
          <div className="flex items-center justify-between gap-2 bg-white rounded-lg px-3 py-2 border border-blue-100">
            <span>
              Account Number: <strong className="font-mono">{acct.accountNumber}</strong>
            </span>
            <button
              type="button"
              onClick={() => copyText('Account Number', acct.accountNumber)}
              className="inline-flex items-center gap-1 text-[#0B5ED7] font-semibold hover:underline cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Copy
            </button>
          </div>
        )}
        {method === 'bank' && acct.iban && (
          <div className="flex items-center justify-between gap-2 bg-white rounded-lg px-3 py-2 border border-blue-100">
            <span className="truncate">
              IBAN: <strong className="font-mono">{acct.iban}</strong>
            </span>
            <button
              type="button"
              onClick={() => copyText('IBAN', acct.iban)}
              className="inline-flex items-center gap-1 text-[#0B5ED7] font-semibold hover:underline cursor-pointer shrink-0"
            >
              <Copy className="w-3.5 h-3.5" /> Copy
            </button>
          </div>
        )}
        {acct.instructions && (
          <p className="text-[11px] text-slate-600 leading-relaxed pt-1">{acct.instructions}</p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2 truncate">
              <Megaphone className="w-5 h-5 text-[#0B5ED7] shrink-0" />
              Sponsored Products
            </h1>
            <p className="text-xs text-slate-500">
              Promote active products via manual Easypaisa, JazzCash, or Bank Transfer. Separate from customer order payments.
            </p>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Campaign Creation & Manual Payment Submission Form */}
      <form
        onSubmit={handleCreateAndSubmitPayment}
        className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-5"
      >
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            Launch a Sponsored Campaign
          </h2>
          <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md">
            Manual Admin Verification Required
          </span>
        </div>

        {/* Step 1: Eligible Product */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700">
            1. Select Eligible Product (Active Listings Only)
          </label>
          {eligibleProducts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
              You have no active products yet. Publish an active product first to sponsor it.
            </div>
          ) : (
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white outline-none focus:border-[#0B5ED7]"
            >
              {eligibleProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} — {formatPkr(p.price)}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Step 2 & 3: Duration & Sponsorship Fee */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-slate-700">
            2. Choose Campaign Duration &amp; Sponsorship Fee
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {SPONSORED_DURATIONS.map((days) => {
              const fee = getFeeForDuration(settings, days);
              const active = durationDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => setDurationDays(days)}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-[#0B5ED7] bg-blue-50 ring-1 ring-[#0B5ED7]'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-600">{days} Days</div>
                  <div className="font-display font-extrabold text-lg text-slate-900 mt-0.5">
                    {formatPkr(fee)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 4: Payment Method & Official Instructions */}
        <div className="space-y-3">
          <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <CreditCard className="w-4 h-4 text-[#0B5ED7]" />
            3. Choose Payment Method &amp; View Official Instructions
          </label>
          <div className="flex flex-wrap gap-2">
            {(['easypaisa', 'jazzcash', 'bank'] as SponsoredPaymentMethod[]).map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => setPaymentMethod(method)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  paymentMethod === method
                    ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {SPONSORED_PAYMENT_METHOD_LABELS[method]}
              </button>
            ))}
          </div>
          {renderAccountDetails(paymentMethod)}
        </div>

        {/* Step 5 & 6: Upload Proof + Transaction ID */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">
              4. Transaction ID (TID / Reference Number)
            </label>
            <input
              type="text"
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
              placeholder="e.g. EP1234567890"
              maxLength={64}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono outline-none focus:border-[#0B5ED7]"
            />
            <p className="text-[11px] text-slate-500">
              Duplicate Transaction IDs are automatically blocked to prevent reuse.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">
              5. Upload Payment Screenshot (JPG / PNG / WEBP, max 5MB)
            </label>
            <label className="flex items-center justify-center gap-2 h-10 px-3 rounded-lg border border-dashed border-slate-300 hover:border-[#0B5ED7] bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              <Upload className="w-4 h-4 text-[#0B5ED7]" />
              <span className="truncate">{proofFile ? proofFile.name : 'Choose Screenshot Image'}</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0] || null, setProofFile, setProofPreview)}
              />
            </label>
          </div>
        </div>

        {proofPreview && (
          <div className="relative inline-block rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
            <img src={proofPreview} alt="Payment proof preview" className="max-h-40 object-contain" />
            <button
              type="button"
              onClick={() => {
                setProofFile(null);
                setProofPreview('');
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
              aria-label="Remove screenshot"
              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/80 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="text-xs text-slate-600">
            Total Sponsorship Fee: <strong className="text-slate-900 text-sm">{formatPkr(currentFee)}</strong> for {durationDays} days
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting || !selectedProduct}
              onClick={handleSavePendingDraft}
              className="h-10 px-4 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Save Pending Draft
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedProduct}
              className="h-10 px-5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Submitting...' : 'Submit Payment Verification'}
            </button>
          </div>
        </div>
      </form>

      {/* Seller Campaigns Tracker */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-display font-bold text-base text-slate-900">
            My Sponsored Campaigns ({campaigns.length})
          </h2>
          <button
            type="button"
            onClick={() => void loadData()}
            className="text-xs font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading your campaigns...</div>
        ) : campaigns.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No sponsored campaigns yet. Select a product above to get started.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {campaigns.map((c) => {
              const meta = SPONSORED_STATUS_META[c.status] || SPONSORED_STATUS_META.pending_payment;
              return (
                <div key={c.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 truncate">{c.productTitle}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>{c.durationDays} Days</span>
                      <span>·</span>
                      <strong>{formatPkr(c.feePKR)}</strong>
                      {c.paymentMethod && (
                        <>
                          <span>·</span>
                          <span>{SPONSORED_PAYMENT_METHOD_LABELS[c.paymentMethod]}</span>
                        </>
                      )}
                      {c.normalizedTxId && (
                        <>
                          <span>·</span>
                          <span className="font-mono">TID: {c.normalizedTxId}</span>
                        </>
                      )}
                    </div>
                    {(c.startDate || c.expiresAt) && (
                      <div className="text-[11px] text-slate-500 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {c.startDate ? new Date(c.startDate).toLocaleDateString() : '—'} →{' '}
                          {c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : '—'}
                        </span>
                      </div>
                    )}
                    {c.status === 'rejected' && c.rejectionReason && (
                      <div className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-2.5 py-1.5 mt-1">
                        <strong>Rejection Reason:</strong> {c.rejectionReason}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {c.status === 'pending_payment' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayingCampaign(c);
                          setModalMethod(c.paymentMethod || 'easypaisa');
                          setModalTxId('');
                          setModalFile(null);
                          setModalPreview('');
                        }}
                        className="h-8 px-3 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold cursor-pointer"
                      >
                        Submit Payment
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void openHistoryModal(c)}
                      className="h-8 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" /> History
                    </button>
                    {(c.status === 'pending_payment' || c.status === 'payment_submitted') && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(c)}
                        className="h-8 px-3 rounded-lg border border-red-200 hover:bg-red-50 text-red-700 text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Submit Payment Modal for Pending Draft */}
      {payingCampaign && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitModalPayment}
            className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-slate-900">
                Submit Payment Proof
              </h3>
              <button
                type="button"
                onClick={() => setPayingCampaign(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-600 bg-slate-50 rounded-lg p-3">
              <strong>{payingCampaign.productTitle}</strong> · {payingCampaign.durationDays} Days ·{' '}
              <strong>{formatPkr(payingCampaign.feePKR)}</strong>
            </div>

            <div className="flex flex-wrap gap-2">
              {(['easypaisa', 'jazzcash', 'bank'] as SponsoredPaymentMethod[]).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setModalMethod(method)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    modalMethod === method
                      ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {SPONSORED_PAYMENT_METHOD_LABELS[method]}
                </button>
              ))}
            </div>
            {renderAccountDetails(modalMethod)}

            <div>
              <label className="text-xs font-semibold text-slate-700">Transaction ID</label>
              <input
                type="text"
                value={modalTxId}
                onChange={(e) => setModalTxId(e.target.value)}
                placeholder="Enter TID / Reference Number"
                className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono outline-none focus:border-[#0B5ED7]"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Payment Screenshot</label>
              <label className="mt-1 flex items-center justify-center gap-2 h-10 px-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs font-semibold cursor-pointer">
                <ImageIcon className="w-4 h-4 text-[#0B5ED7]" />
                <span className="truncate">{modalFile ? modalFile.name : 'Upload Screenshot'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handleFileChange(e.target.files?.[0] || null, setModalFile, setModalPreview)}
                />
              </label>
              {modalPreview && (
                <img src={modalPreview} alt="Preview" className="mt-2 max-h-36 rounded-lg border border-slate-200 object-contain" />
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayingCampaign(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={modalSubmitting}
                className="h-9 px-5 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {modalSubmitting ? 'Submitting...' : 'Submit for Verification'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <h3 className="font-display font-bold text-base text-slate-900">Cancel Campaign?</h3>
            <p className="text-xs text-slate-600">
              Are you sure you want to cancel sponsorship for <strong>{cancelTarget.productTitle}</strong>?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer"
              >
                Keep
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCancel()}
                className="h-9 px-4 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* History & Proof Modal */}
      {historyCampaign && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-slate-900">Campaign Audit History</h3>
              <button
                type="button"
                onClick={() => setHistoryCampaign(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-600">
              <strong>{historyCampaign.productTitle}</strong> ({historyCampaign.id})
            </div>

            {historyLoading ? (
              <div className="text-xs text-slate-500 py-4 text-center">Loading history...</div>
            ) : (
              <>
                {historyProofUrl && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-700">Submitted Payment Screenshot</div>
                    <img
                      src={historyProofUrl}
                      alt="Submitted payment screenshot"
                      className="max-h-56 w-full object-contain rounded-xl border border-slate-200 bg-slate-50"
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700">Status Timeline</div>
                  {historyLogs.length === 0 ? (
                    <div className="text-xs text-slate-500">No audit entries found yet.</div>
                  ) : (
                    historyLogs.map((log) => (
                      <div key={log.id} className="rounded-lg border border-slate-200 p-3 text-xs space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 capitalize">
                            {log.action.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(log.timestamp).toLocaleString()}
                          </span>
                        </div>
                        {log.note && <div className="text-slate-600">{log.note}</div>}
                        <div className="text-[11px] text-slate-400">By: {log.actorRole}</div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
