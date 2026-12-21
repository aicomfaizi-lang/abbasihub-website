import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  Image as ImageIcon,
  Megaphone,
  Save,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { auth, db } from '../../lib/firebase';
import { createAppNotification, formatPkr } from '../../lib/adminPermissions';
import {
  DEFAULT_SPONSORED_SETTINGS,
  SPONSORED_PAYMENT_METHOD_LABELS,
  SPONSORED_STATUS_META,
  loadSponsoredSettings,
  saveSponsoredSettings,
} from '../../lib/sponsored';
import {
  SponsoredAuditLog,
  SponsoredCampaign,
  SponsoredCampaignStatus,
  SponsoredPaymentMethod,
  SponsoredSettingsConfig,
} from '../../types/marketplace';

interface SponsoredCampaignsPanelProps {
  adminEmail: string;
  adminUid: string;
  adminRole: string;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

type PanelSubTab = 'queue' | 'settings' | 'audit';

export const SponsoredCampaignsPanel: React.FC<SponsoredCampaignsPanelProps> = ({
  adminEmail,
  adminUid,
  adminRole,
  onLog,
  showToast,
}) => {
  const [subTab, setSubTab] = useState<PanelSubTab>('queue');
  const [campaigns, setCampaigns] = useState<SponsoredCampaign[]>([]);
  const [auditLogs, setAuditLogs] = useState<SponsoredAuditLog[]>([]);
  const [settingsDraft, setSettingsDraft] = useState<SponsoredSettingsConfig>(DEFAULT_SPONSORED_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | SponsoredCampaignStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Review modal state
  const [reviewTarget, setReviewTarget] = useState<SponsoredCampaign | null>(null);
  const [reviewProofUrl, setReviewProofUrl] = useState<string>('');
  const [reviewProofLoading, setReviewProofLoading] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [startDateInput, setStartDateInput] = useState('');
  const [expiryDateInput, setExpiryDateInput] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [cfg, campSnap, logSnap] = await Promise.all([
        loadSponsoredSettings(),
        getDocs(query(collection(db, 'sponsoredCampaigns'), limit(300))).catch((err) => {
          throw err;
        }),
        getDocs(query(collection(db, 'sponsoredAuditLogs'), limit(300))).catch(() => null),
      ]);
      setSettingsDraft(cfg);
      const list = campSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SponsoredCampaign, 'id'>) }))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setCampaigns(list);
      if (logSnap) {
        const logs = logSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SponsoredAuditLog, 'id'>) }))
          .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
        setAuditLogs(logs);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Missing permissions to load sponsored campaigns. Ensure updated firestore.rules are published.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const kpis = useMemo(() => {
    const pendingReview = campaigns.filter(
      (c) => c.status === 'payment_submitted' || c.status === 'under_review',
    ).length;
    const activeCount = campaigns.filter((c) => c.status === 'active').length;
    const verifiedRevenue = campaigns
      .filter((c) => c.status === 'active' || c.status === 'approved' || c.status === 'expired')
      .reduce((sum, c) => sum + (Number(c.feePKR) || 0), 0);
    const rejectedCount = campaigns.filter((c) => c.status === 'rejected').length;
    return { pendingReview, activeCount, verifiedRevenue, rejectedCount };
  }, [campaigns]);

  const filteredCampaigns = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.id.toLowerCase().includes(q) ||
        c.sellerName.toLowerCase().includes(q) ||
        c.productTitle.toLowerCase().includes(q) ||
        (c.normalizedTxId || '').toLowerCase().includes(q)
      );
    });
  }, [campaigns, searchTerm, statusFilter]);

  const toLocalDateInput = (iso?: string, fallback?: Date) => {
    const d = iso ? new Date(iso) : fallback || new Date();
    if (Number.isNaN(d.getTime())) return '';
    return d.toISOString().slice(0, 10);
  };

  const openReviewModal = async (campaign: SponsoredCampaign) => {
    setReviewTarget(campaign);
    setRejectReason(campaign.rejectionReason || '');
    const defaultStart = campaign.startDate ? new Date(campaign.startDate) : new Date();
    const defaultEnd = campaign.expiresAt
      ? new Date(campaign.expiresAt)
      : new Date(defaultStart.getTime() + campaign.durationDays * 24 * 60 * 60 * 1000);
    setStartDateInput(toLocalDateInput(undefined, defaultStart));
    setExpiryDateInput(toLocalDateInput(undefined, defaultEnd));
    setReviewProofUrl('');
    setReviewProofLoading(true);
    try {
      if (campaign.proofStorageType === 'private_subcollection') {
        const pSnap = await getDoc(doc(db, 'sponsoredCampaigns', campaign.id, 'proofs', 'main'));
        if (pSnap.exists() && typeof pSnap.data().dataUrl === 'string') {
          setReviewProofUrl(pSnap.data().dataUrl);
        }
      } else if (campaign.proofUrl && campaign.proofUrl.startsWith('http')) {
        setReviewProofUrl(campaign.proofUrl);
      }
    } catch {
      // show fallback message cleanly
    } finally {
      setReviewProofLoading(false);
    }
  };

  const runAuthorizedAction = async (
    action: 'under_review' | 'approve' | 'reject' | 'cancel' | 'mark_expired' | 'update_dates',
  ) => {
    if (!reviewTarget) return;
    if (action === 'reject' && rejectReason.trim().length < 5) {
      showToast('Please enter a rejection reason (at least 5 characters).', 'error');
      return;
    }

    setActionBusy(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Admin session expired. Please sign in again.');

      const hasProof = Boolean(reviewProofUrl || reviewTarget.proofUrl);
      const hasTxId = Boolean(reviewTarget.normalizedTxId || reviewTarget.transactionId);

      const resp = await fetch('/api/sponsored/authorize-review', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          campaignId: reviewTarget.id,
          currentStatus: reviewTarget.status,
          action,
          durationDays: reviewTarget.durationDays,
          rejectionReason: rejectReason.trim(),
          startDate: startDateInput ? new Date(`${startDateInput}T00:00:00.000Z`).toISOString() : undefined,
          expiresAt: expiryDateInput ? new Date(`${expiryDateInput}T23:59:59.000Z`).toISOString() : undefined,
          hasProof,
          hasTxId,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        throw new Error(data.message || 'Server rejected this campaign action.');
      }

      const updatePayload: Record<string, unknown> = {
        status: data.nextStatus,
        reviewedAt: data.reviewedAt,
        reviewedById: data.reviewedById,
        reviewedByEmail: data.reviewedByEmail,
        serverReceipt: data.serverReceipt,
        updatedAt: data.reviewedAt,
      };
      if (data.startDate) updatePayload.startDate = data.startDate;
      if (data.expiresAt) updatePayload.expiresAt = data.expiresAt;
      if (action === 'reject' && data.rejectionReason) {
        updatePayload.rejectionReason = data.rejectionReason;
      }

      await updateDoc(doc(db, 'sponsoredCampaigns', reviewTarget.id), updatePayload);

      // Update product sponsored flag ONLY via authorized Admin write
      if (action === 'approve' || action === 'update_dates') {
        await updateDoc(doc(db, 'products', reviewTarget.productId), {
          isSponsored: Boolean(data.productSponsoredActive),
          sponsoredCampaignId: data.productSponsoredActive ? reviewTarget.id : '',
          sponsoredUntil: data.productSponsoredActive ? data.expiresAt || '' : '',
          updatedAt: data.reviewedAt,
        }).catch(() => null);
      } else if (action === 'reject' || action === 'cancel' || action === 'mark_expired') {
        await updateDoc(doc(db, 'products', reviewTarget.productId), {
          isSponsored: false,
          sponsoredCampaignId: '',
          sponsoredUntil: '',
          updatedAt: data.reviewedAt,
        }).catch(() => null);
      }

      // Immutable Sponsored Audit Log
      const logActionMap: Record<typeof action, SponsoredAuditLog['action']> = {
        under_review: 'under_review',
        approve: data.nextStatus === 'active' ? 'activated' : 'approved',
        reject: 'rejected',
        cancel: 'cancelled',
        mark_expired: 'expired',
        update_dates: 'dates_updated',
      };
      const logId = `SAL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'sponsoredAuditLogs', logId), {
        id: logId,
        campaignId: reviewTarget.id,
        sellerId: reviewTarget.sellerId,
        sellerOwnerId: reviewTarget.sellerOwnerId,
        productId: reviewTarget.productId,
        action: logActionMap[action],
        fromStatus: reviewTarget.status,
        toStatus: data.nextStatus,
        actorId: adminUid,
        actorEmail: adminEmail,
        actorRole: adminRole === 'super_admin' ? 'super_admin' : 'admin',
        note:
          action === 'reject'
            ? `Rejected: ${data.rejectionReason}`
            : action === 'approve'
              ? `Verified TID ${reviewTarget.normalizedTxId || ''}. Active until ${data.expiresAt ? new Date(data.expiresAt).toLocaleDateString() : ''}.`
              : action === 'update_dates'
                ? `Updated dates: ${startDateInput} → ${expiryDateInput}.`
                : `Status changed to ${data.nextStatus}.`,
        timestamp: data.reviewedAt,
      });

      await onLog(
        `sponsored_${action}`,
        'sponsoredCampaign',
        reviewTarget.id,
        `${reviewTarget.sellerName} / ${reviewTarget.productTitle} → ${data.nextStatus}`,
      );

      void createAppNotification({
        audience: 'seller',
        recipientId: reviewTarget.sellerOwnerId,
        recipientEmail: reviewTarget.sellerEmail,
        type: 'system',
        title: `Sponsored Campaign ${SPONSORED_STATUS_META[data.nextStatus as SponsoredCampaignStatus]?.label || data.nextStatus}`,
        message:
          action === 'reject'
            ? `Payment for "${reviewTarget.productTitle}" was rejected: ${data.rejectionReason}`
            : `Your sponsored campaign for "${reviewTarget.productTitle}" is now ${SPONSORED_STATUS_META[data.nextStatus as SponsoredCampaignStatus]?.label || data.nextStatus}.`,
      });

      showToast(
        `Campaign updated to ${SPONSORED_STATUS_META[data.nextStatus as SponsoredCampaignStatus]?.label || data.nextStatus}.`,
        'success',
      );
      setReviewTarget(null);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const saved = await saveSponsoredSettings(settingsDraft, adminEmail);
      setSettingsDraft(saved);
      await onLog(
        'sponsored_settings_updated',
        'config',
        'sponsoredSettings',
        `Updated Sponsored Campaigns fees (${saved.fees.days7}/${saved.fees.days15}/${saved.fees.days30} PKR) & payment accounts.`,
      );
      showToast('Sponsored campaign accounts and fees saved successfully.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const updateAccountField = (
    method: SponsoredPaymentMethod,
    field: 'enabled' | 'accountTitle' | 'accountNumber' | 'bankName' | 'iban' | 'instructions',
    value: string | boolean,
  ) => {
    setSettingsDraft((prev) => ({
      ...prev,
      accounts: {
        ...prev.accounts,
        [method]: {
          ...prev.accounts[method],
          [field]: value,
        },
      },
    }));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-[#0B5ED7]" />
            Sponsored Campaigns
          </h2>
          <p className="text-xs text-slate-500">
            Manually verify Easypaisa, JazzCash, and Bank Transfer payments for seller sponsored products. Separate from customer order payments.
          </p>
        </div>
        <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 self-start">
          {(
            [
              { id: 'queue', label: 'Verification Queue', icon: ShieldCheck },
              { id: 'settings', label: 'Accounts & Fees', icon: CreditCard },
              { id: 'audit', label: 'Audit History', icon: History },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  subTab === t.id ? 'bg-[#0B5ED7] text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="text-xs text-slate-500">Pending Verification</div>
          <div className="font-display font-extrabold text-2xl text-amber-600 mt-1">{kpis.pendingReview}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="text-xs text-slate-500">Active Campaigns</div>
          <div className="font-display font-extrabold text-2xl text-emerald-600 mt-1">{kpis.activeCount}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="text-xs text-slate-500">Verified Ad Revenue</div>
          <div className="font-display font-extrabold text-2xl text-[#0B5ED7] mt-1">{formatPkr(kpis.verifiedRevenue)}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="text-xs text-slate-500">Rejected Requests</div>
          <div className="font-display font-extrabold text-2xl text-red-600 mt-1">{kpis.rejectedCount}</div>
        </div>
      </div>

      {/* ==================== TAB 1: QUEUE & CAMPAIGNS ==================== */}
      {subTab === 'queue' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  'all',
                  'payment_submitted',
                  'under_review',
                  'pending_payment',
                  'active',
                  'approved',
                  'rejected',
                  'expired',
                  'cancelled',
                ] as const
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {st === 'all' ? 'All' : SPONSORED_STATUS_META[st].label}
                </button>
              ))}
            </div>
            <div className="relative w-full md:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search seller, product, TID..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
              />
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading campaigns...</div>
          ) : filteredCampaigns.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No sponsored campaigns match your filter.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Product &amp; Seller</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Payment / TID</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Dates</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCampaigns.map((c) => {
                    const meta = SPONSORED_STATUS_META[c.status] || SPONSORED_STATUS_META.pending_payment;
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{c.productTitle}</div>
                          <div className="text-[11px] text-slate-500">{c.sellerName} · {c.id}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{formatPkr(c.feePKR)}</div>
                          <div className="text-[11px] text-slate-500">{c.durationDays} days</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div>{c.paymentMethod ? SPONSORED_PAYMENT_METHOD_LABELS[c.paymentMethod] : '—'}</div>
                          <div className="font-mono text-[11px] text-slate-500">{c.normalizedTxId || 'No TID'}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-[11px] text-slate-500">
                          {c.startDate ? new Date(c.startDate).toLocaleDateString() : '—'} →{' '}
                          {c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void openReviewModal(c)}
                            className="h-8 px-3 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold cursor-pointer"
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: ACCOUNTS & FEES ==================== */}
      {subTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="space-y-5">
          {/* Fees */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <h3 className="font-display font-bold text-base text-slate-900">
              Sponsorship Package Fees (PKR)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {([
                ['days7', '7 Days Fee (PKR)'],
                ['days15', '15 Days Fee (PKR)'],
                ['days30', '30 Days Fee (PKR)'],
              ] as const).map(([key, label]) => (
                <div key={key}>
                  <label className="text-xs font-semibold text-slate-700">{label}</label>
                  <input
                    type="number"
                    min={0}
                    value={settingsDraft.fees[key]}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        fees: { ...prev.fees, [key]: Number(e.target.value) || 0 },
                      }))
                    }
                    className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Accounts */}
          {(['easypaisa', 'jazzcash', 'bank'] as SponsoredPaymentMethod[]).map((method) => {
            const acct = settingsDraft.accounts[method];
            return (
              <div key={method} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-base text-slate-900">
                    {SPONSORED_PAYMENT_METHOD_LABELS[method]} Account (Sponsored Campaigns Only)
                  </h3>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={acct.enabled}
                      onChange={(e) => updateAccountField(method, 'enabled', e.target.checked)}
                    />
                    Enabled
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {method === 'bank' && (
                    <div>
                      <label className="text-xs font-semibold text-slate-700">Bank Name</label>
                      <input
                        type="text"
                        value={acct.bankName || ''}
                        onChange={(e) => updateAccountField(method, 'bankName', e.target.value)}
                        placeholder="e.g. Meezan Bank"
                        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                      />
                    </div>
                  )}
                  <div>
                    <label className="text-xs font-semibold text-slate-700">Account Title</label>
                    <input
                      type="text"
                      value={acct.accountTitle}
                      onChange={(e) => updateAccountField(method, 'accountTitle', e.target.value)}
                      placeholder="Official account holder name"
                      className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700">Account Number</label>
                    <input
                      type="text"
                      value={acct.accountNumber}
                      onChange={(e) => updateAccountField(method, 'accountNumber', e.target.value)}
                      placeholder="e.g. 03XX-XXXXXXX"
                      className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono outline-none focus:border-[#0B5ED7]"
                    />
                  </div>
                  {method === 'bank' && (
                    <div>
                      <label className="text-xs font-semibold text-slate-700">IBAN</label>
                      <input
                        type="text"
                        value={acct.iban || ''}
                        onChange={(e) => updateAccountField(method, 'iban', e.target.value)}
                        placeholder="PK00XXXX..."
                        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono outline-none focus:border-[#0B5ED7]"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700">Transfer Instructions</label>
                  <textarea
                    rows={2}
                    value={acct.instructions || ''}
                    onChange={(e) => updateAccountField(method, 'instructions', e.target.value)}
                    className="mt-1 w-full p-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                  />
                </div>
              </div>
            );
          })}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="h-10 px-6 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingSettings ? 'Saving...' : 'Save Sponsored Payment Settings'}
            </button>
          </div>
        </form>
      )}

      {/* ==================== TAB 3: AUDIT HISTORY ==================== */}
      {subTab === 'audit' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="font-display font-bold text-base text-slate-900">
              Immutable Audit History ({auditLogs.length})
            </h3>
          </div>
          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No audit records yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <div key={log.id} className="p-4 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900">
                      {log.action.replace(/_/g, ' ').toUpperCase()} · <span className="font-mono text-[11px] font-normal text-slate-500">{log.campaignId}</span>
                    </div>
                    {log.note && <div className="text-slate-600">{log.note}</div>}
                    <div className="text-[11px] text-slate-400">
                      Actor: {log.actorEmail} ({log.actorRole}) · {log.fromStatus || 'new'} → {log.toStatus}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-400 whitespace-nowrap">
                    {new Date(log.timestamp).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== REVIEW MODAL ==================== */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-5 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Review Sponsored Campaign
                </h3>
                <p className="text-xs text-slate-500 font-mono">{reviewTarget.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 rounded-xl p-4 border border-slate-100">
              <div><strong>Product:</strong> {reviewTarget.productTitle}</div>
              <div><strong>Seller:</strong> {reviewTarget.sellerName}</div>
              <div><strong>Duration:</strong> {reviewTarget.durationDays} days</div>
              <div><strong>Fee:</strong> {formatPkr(reviewTarget.feePKR)}</div>
              <div><strong>Method:</strong> {reviewTarget.paymentMethod ? SPONSORED_PAYMENT_METHOD_LABELS[reviewTarget.paymentMethod] : 'Not submitted'}</div>
              <div><strong>Transaction ID:</strong> <span className="font-mono">{reviewTarget.normalizedTxId || '—'}</span></div>
              <div><strong>Status:</strong> {SPONSORED_STATUS_META[reviewTarget.status]?.label}</div>
              <div><strong>Submitted:</strong> {reviewTarget.paymentSubmittedAt ? new Date(reviewTarget.paymentSubmittedAt).toLocaleString() : '—'}</div>
            </div>

            {/* Proof Screenshot Viewer */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-[#0B5ED7]" />
                Uploaded Payment Proof Screenshot
              </div>
              {reviewProofLoading ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl">
                  Loading screenshot...
                </div>
              ) : reviewProofUrl ? (
                <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-900/5 p-2">
                  <img
                    src={reviewProofUrl}
                    alt="Seller payment proof screenshot"
                    className="max-h-72 mx-auto object-contain rounded-lg"
                  />
                </div>
              ) : (
                <div className="p-4 text-center text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl">
                  No payment screenshot uploaded yet. Campaigns cannot be approved without verified payment proof.
                </div>
              )}
            </div>

            {/* Start / Expiry Dates */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-[#0B5ED7]" /> Start Date
                </label>
                <input
                  type="date"
                  value={startDateInput}
                  onChange={(e) => setStartDateInput(e.target.value)}
                  className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-[#0B5ED7]" /> Expiry Date
                </label>
                <input
                  type="date"
                  value={expiryDateInput}
                  onChange={(e) => setExpiryDateInput(e.target.value)}
                  className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
                />
              </div>
            </div>

            {/* Rejection Reason */}
            <div>
              <label className="text-xs font-semibold text-slate-700">
                Rejection Reason (required if rejecting)
              </label>
              <textarea
                rows={2}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Transaction ID not found in our Easypaisa statement."
                className="mt-1 w-full p-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-red-400"
              />
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
              {reviewTarget.status === 'payment_submitted' && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void runAuthorizedAction('under_review')}
                  className="h-9 px-3.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Mark Under Review
                </button>
              )}
              {['payment_submitted', 'under_review', 'approved'].includes(reviewTarget.status) && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void runAuthorizedAction('approve')}
                  className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" /> Approve &amp; Activate
                </button>
              )}
              {['approved', 'active', 'expired'].includes(reviewTarget.status) && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void runAuthorizedAction('update_dates')}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Update Dates
                </button>
              )}
              {['active', 'approved'].includes(reviewTarget.status) && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void runAuthorizedAction('mark_expired')}
                  className="h-9 px-3.5 rounded-lg border border-slate-300 bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Mark Expired
                </button>
              )}
              {['pending_payment', 'payment_submitted', 'under_review', 'approved'].includes(reviewTarget.status) && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void runAuthorizedAction('reject')}
                  className="h-9 px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="w-4 h-4" /> Reject
                </button>
              )}
              {['pending_payment', 'payment_submitted', 'under_review', 'approved', 'active'].includes(reviewTarget.status) && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void runAuthorizedAction('cancel')}
                  className="h-9 px-3.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Cancel Campaign
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
