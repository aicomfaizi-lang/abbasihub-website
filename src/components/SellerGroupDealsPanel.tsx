import React, { useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  Users,
  XCircle,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  GROUP_DEALS_COLLECTION,
  cancelGroupDealBySeller,
  formatGroupDealTimeLeft,
} from '../lib/groupDeals';
import { GroupDeal, SellerStore } from '../types/marketplace';
import { safeArray } from '../lib/safeArrays';

interface SellerGroupDealsPanelProps {
  seller: SellerStore | null;
}

export const SellerGroupDealsPanel: React.FC<SellerGroupDealsPanelProps> = ({ seller }) => {
  const { showToast } = useMarketplace();
  const [deals, setDeals] = useState<GroupDeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!seller?.ownerId) {
      setDeals([]);
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, GROUP_DEALS_COLLECTION),
      where('sellerOwnerId', '==', seller.ownerId),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as GroupDeal)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setDeals(list);
        setLoading(false);
      },
      () => setLoading(false),
    );
    return () => unsub();
  }, [seller?.ownerId]);

  const handleCancel = async (deal: GroupDeal) => {
    setBusyId(deal.id);
    try {
      await cancelGroupDealBySeller(deal);
      showToast('Group deal cancelled and members notified.', 'info');
    } catch {
      showToast('Could not cancel group deal.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const safeDeals = safeArray(deals);

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-lg sm:text-xl text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-[#0B5ED7]" />
            Group Deals
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track running Group Deals from your products. Buyer phone numbers and emails are always hidden.
          </p>
        </div>
        <span className="px-3 py-1 rounded-full bg-blue-50 text-[#0B5ED7] border border-blue-200 text-xs font-bold tabular-nums">
          {safeDeals.filter((d) => d.status === 'active').length} running
        </span>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#0B5ED7] mx-auto" />
        </div>
      ) : safeDeals.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="font-display font-bold text-slate-800">No Group Deals yet</div>
          <p className="text-xs text-slate-500">
            Turn on &ldquo;Allow Group Deal&rdquo; inside Add/Edit Product to start a Group Deal.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {safeDeals.map((deal) => {
            const pct = Math.min(
              100,
              Math.round(((deal.joinedCount || 0) / Math.max(1, deal.requiredPeople)) * 100),
            );
            return (
              <div
                key={deal.id}
                className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <h3 className="font-display font-bold text-base text-slate-900 truncate">
                      {deal.productTitle}
                    </h3>
                    <div className="flex items-baseline gap-2 text-xs">
                      <span className="font-extrabold text-[#0B5ED7] tabular-nums">
                        Group: Rs {Number(deal.groupPrice || 0).toLocaleString()}
                      </span>
                      <span className="text-slate-400 line-through tabular-nums">
                        Rs {Number(deal.normalPrice || 0).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 shrink-0 ${
                      deal.status === 'active'
                        ? 'bg-blue-50 text-[#0B5ED7] border border-blue-200'
                        : deal.status === 'succeeded'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {deal.status === 'succeeded' && <CheckCircle2 className="w-3 h-3" />}
                    {deal.status === 'failed' && <XCircle className="w-3 h-3" />}
                    {String(deal.status || 'active').toUpperCase()}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                    <span className="tabular-nums">
                      {deal.joinedCount || 0}/{deal.requiredPeople} joined
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-500 font-medium tabular-nums">
                      <Clock className="w-3 h-3" />
                      {deal.status === 'active' ? formatGroupDealTimeLeft(deal.endsAt) : deal.status}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        deal.status === 'succeeded' ? 'bg-emerald-500' : 'bg-[#0B5ED7]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {deal.status === 'active' && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={busyId === deal.id}
                      onClick={() => void handleCancel(deal)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {busyId === deal.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Ban className="w-3.5 h-3.5" />
                      )}
                      Cancel Deal
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
