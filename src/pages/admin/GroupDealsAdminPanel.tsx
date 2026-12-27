import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  Clock,
  Loader2,
  Save,
  Trash2,
  Users,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useMarketplace } from '../../context/MarketplaceContext';
import {
  DEFAULT_GROUP_DEAL_SETTINGS,
  GROUP_DEAL_SETTINGS_DOC,
  GROUP_DEALS_COLLECTION,
  deleteGroupDealAndMembers,
  formatGroupDealTimeLeft,
  normalizeGroupDealSettings,
} from '../../lib/groupDeals';
import { GroupDeal, GroupDealSettings } from '../../types/marketplace';
import { safeArray } from '../../lib/safeArrays';

interface GroupDealsAdminPanelProps {
  adminEmail?: string;
}

export const GroupDealsAdminPanel: React.FC<GroupDealsAdminPanelProps> = ({ adminEmail }) => {
  const { showToast } = useMarketplace();
  const [deals, setDeals] = useState<GroupDeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(DEFAULT_GROUP_DEAL_SETTINGS.enabled);
  const [defaultRequiredPeople, setDefaultRequiredPeople] = useState(
    DEFAULT_GROUP_DEAL_SETTINGS.defaultRequiredPeople,
  );
  const [defaultDurationDays, setDefaultDurationDays] = useState(
    DEFAULT_GROUP_DEAL_SETTINGS.defaultDurationDays,
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const unsubSettings = onSnapshot(
      doc(db, 'config', GROUP_DEAL_SETTINGS_DOC),
      (snap) => {
        if (snap.exists()) {
          const norm = normalizeGroupDealSettings(snap.data() as Partial<GroupDealSettings>);
          setEnabled(norm.enabled);
          setDefaultRequiredPeople(norm.defaultRequiredPeople);
          setDefaultDurationDays(norm.defaultDurationDays);
        }
      },
      () => {},
    );

    const unsubDeals = onSnapshot(
      query(collection(db, GROUP_DEALS_COLLECTION), limit(200)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as GroupDeal)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setDeals(list);
        setLoading(false);
      },
      () => setLoading(false),
    );

    return () => {
      unsubSettings();
      unsubDeals();
    };
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const payload = normalizeGroupDealSettings({
        enabled,
        defaultRequiredPeople,
        defaultDurationDays,
        updatedAt: new Date().toISOString(),
        updatedBy: adminEmail || 'admin',
      });
      await setDoc(doc(db, 'config', GROUP_DEAL_SETTINGS_DOC), payload, { merge: true });
      setEnabled(payload.enabled);
      setDefaultRequiredPeople(payload.defaultRequiredPeople);
      setDefaultDurationDays(payload.defaultDurationDays);
      showToast('Group Deal settings saved!', 'success');
    } catch {
      showToast('Failed to save Group Deal settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDelete = async (dealId: string) => {
    setBusyId(dealId);
    try {
      await deleteGroupDealAndMembers(dealId);
      showToast('Group Deal deleted.', 'success');
    } catch {
      showToast('Could not delete Group Deal.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-xl text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-[#0B5ED7]" />
            Group Deals
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            View or remove any Group Deal, set website-wide defaults, or disable Group Deals completely.
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-xl bg-blue-50 text-[#0B5ED7] text-xs font-bold tabular-nums">
          {safeArray(deals).length} Deals
        </span>
      </div>

      <form
        onSubmit={(e) => void handleSaveSettings(e)}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <div className="font-display font-bold text-base text-slate-900">
              Website-Wide Group Deal Settings
            </div>
            <p className="text-xs text-slate-500">
              Turn Group Deal OFF here to hide it across the entire marketplace immediately.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            onClick={() => setEnabled((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-colors ${
              enabled
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-red-100 text-red-700'
            }`}
          >
            {enabled ? 'Group Deal: ON' : 'Group Deal: OFF'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Default People Needed
            </label>
            <input
              type="number"
              min={2}
              max={100}
              value={defaultRequiredPeople}
              onChange={(e) => setDefaultRequiredPeople(Number(e.target.value) || 5)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm outline-none tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Default Deal Days
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={defaultDurationDays}
              onChange={(e) => setDefaultDurationDays(Number(e.target.value) || 3)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm outline-none tabular-nums"
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={savingSettings}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {savingSettings ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              Save Settings
            </button>
          </div>
        </div>
      </form>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#0B5ED7] mx-auto" />
        </div>
      ) : safeArray(deals).length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500">
          No items yet
        </div>
      ) : (
        <div className="space-y-3">
          {safeArray(deals).map((deal) => (
            <div
              key={deal.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display font-bold text-sm text-slate-900">
                    {deal.productTitle}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold uppercase">
                    {deal.status}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span>Seller: <strong>{deal.sellerName}</strong></span>
                  <span className="font-bold text-[#0B5ED7] tabular-nums">
                    Rs {Number(deal.groupPrice || 0).toLocaleString()} (was Rs {Number(deal.normalPrice || 0).toLocaleString()})
                  </span>
                  <span className="tabular-nums">
                    {deal.joinedCount || 0}/{deal.requiredPeople} joined
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Clock className="w-3 h-3" />
                    {deal.status === 'active' ? formatGroupDealTimeLeft(deal.endsAt) : deal.status}
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={busyId === deal.id}
                onClick={() => void handleDelete(deal.id)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
              >
                {busyId === deal.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                Delete Deal
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
