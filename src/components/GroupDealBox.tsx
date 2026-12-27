import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  MessageCircle,
  ShoppingBag,
  Users,
  XCircle,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { formatPrice } from '../data/catalog';
import {
  DEFAULT_GROUP_DEAL_SETTINGS,
  GROUP_DEAL_MEMBERS_COLLECTION,
  GROUP_DEAL_SETTINGS_DOC,
  GROUP_DEALS_COLLECTION,
  buildGroupDealWhatsAppShareUrl,
  failExpiredGroupDeal,
  formatGroupDealTimeLeft,
  isGroupDealExpired,
  isOrderWindowOpenForMember,
  joinGroupDeal,
  leaveGroupDeal,
  normalizeGroupDealSettings,
} from '../lib/groupDeals';
import {
  GroupDeal,
  GroupDealMember,
  GroupDealSettings,
  Product,
} from '../types/marketplace';

interface GroupDealBoxProps {
  product: Product;
  selectedVariant?: string;
}

export const GroupDealBox: React.FC<GroupDealBoxProps> = ({ product, selectedVariant }) => {
  const {
    firebaseUser,
    userProfile,
    currency,
    addToCart,
    navigate,
    setPostLoginRedirect,
    showToast,
  } = useMarketplace();

  const [globalSettings, setGlobalSettings] = useState<GroupDealSettings>(DEFAULT_GROUP_DEAL_SETTINGS);
  const [deals, setDeals] = useState<GroupDeal[]>([]);
  const [members, setMembers] = useState<GroupDealMember[]>([]);
  const [busy, setBusy] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'config', GROUP_DEAL_SETTINGS_DOC),
      (snap) => {
        if (snap.exists()) {
          setGlobalSettings(normalizeGroupDealSettings(snap.data() as Partial<GroupDealSettings>));
        } else {
          setGlobalSettings(DEFAULT_GROUP_DEAL_SETTINGS);
        }
      },
      () => {},
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(
      collection(db, GROUP_DEALS_COLLECTION),
      where('productId', '==', product.id),
      limit(10),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as GroupDeal)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setDeals(list);
      },
      () => setDeals([]),
    );
    return () => unsub();
  }, [product.id]);

  const activeDeal = useMemo(() => {
    const preferred = deals.find((d) => d.status === 'active' || d.status === 'succeeded');
    return preferred || deals[0] || null;
  }, [deals]);

  useEffect(() => {
    if (!activeDeal?.id || !firebaseUser?.uid) {
      setMembers([]);
      return;
    }
    const q = query(
      collection(db, GROUP_DEAL_MEMBERS_COLLECTION),
      where('dealId', '==', activeDeal.id),
      limit(120),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMembers(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as GroupDealMember));
      },
      () => setMembers([]),
    );
    return () => unsub();
  }, [activeDeal?.id, firebaseUser?.uid]);

  // Refresh countdown every 30s
  useEffect(() => {
    if (!activeDeal) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [activeDeal]);

  // Auto-fail expired active deal client-side when first viewed after expiry
  useEffect(() => {
    if (!activeDeal || activeDeal.status !== 'active') return;
    if (isGroupDealExpired(activeDeal, nowTick)) {
      if (firebaseUser) {
        void failExpiredGroupDeal({ deal: activeDeal, members }).catch(() => {});
      }
    }
  }, [activeDeal, firebaseUser, members, nowTick]);

  if (!globalSettings.enabled || !activeDeal || activeDeal.status === 'cancelled') {
    return null;
  }

  const joinedCount = Math.max(activeDeal.joinedCount || 0, members.length);
  const pct = Math.min(100, Math.round((joinedCount / Math.max(1, activeDeal.requiredPeople)) * 100));
  const isMember = Boolean(firebaseUser && members.some((m) => m.buyerId === firebaseUser.uid));
  const expired = isGroupDealExpired(activeDeal, nowTick);
  const canOrderAtGroupPrice = isOrderWindowOpenForMember(activeDeal, isMember, nowTick);
  const whatsAppShareUrl = buildGroupDealWhatsAppShareUrl({
    productTitle: activeDeal.productTitle || product.title,
    groupPrice: activeDeal.groupPrice,
    productId: product.id,
  });

  const handleJoin = async () => {
    if (!firebaseUser) {
      setPostLoginRedirect('product');
      showToast('Please login first to join this Group Deal.', 'info');
      navigate('login', { authRole: 'buyer' });
      return;
    }
    if (isMember) return;
    setBusy(true);
    try {
      const buyerName =
        userProfile?.displayName?.trim() || firebaseUser.displayName?.trim() || 'Buyer';
      const result = await joinGroupDeal({
        deal: activeDeal,
        buyerId: firebaseUser.uid,
        buyerName,
        currentMembers: members,
      });
      if (result.succeeded) {
        showToast('Group Deal succeeded! Order at the group price within 24 hours.', 'success');
      } else {
        showToast('You joined the Group Deal! Invite friends on WhatsApp.', 'success');
      }
    } catch (err) {
      console.error('Failed to join group deal:', err);
      showToast('Could not join group deal right now.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    if (!firebaseUser || !isMember || activeDeal.status !== 'active') return;
    setBusy(true);
    try {
      await leaveGroupDeal({ deal: activeDeal, buyerId: firebaseUser.uid });
      showToast('You left the group deal.', 'info');
    } catch {
      showToast('Could not leave group deal.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleOrderGroupPrice = () => {
    if (!canOrderAtGroupPrice) return;
    addToCart(
      {
        ...product,
        price: activeDeal.groupPrice,
        previousPrice: Math.max(product.price, activeDeal.normalPrice),
      },
      1,
      selectedVariant,
    );
    navigate('checkout');
  };

  return (
    <div className="rounded-2xl border-2 border-[#0B5ED7]/25 bg-gradient-to-br from-blue-50/90 via-white to-indigo-50/50 p-4 sm:p-5 space-y-3.5 shadow-2xs">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#0B5ED7] text-white text-[11px] font-bold">
            <Users className="w-3.5 h-3.5" />
            Group Deal
          </div>
          <div className="flex items-baseline gap-2.5 pt-1 flex-wrap">
            <span className="text-xl sm:text-2xl font-extrabold text-[#0B5ED7] tabular-nums">
              {formatPrice(activeDeal.groupPrice, currency)}
            </span>
            <span className="text-sm text-slate-400 line-through tabular-nums">
              {formatPrice(activeDeal.normalPrice, currency)}
            </span>
          </div>
        </div>

        <div className="text-end shrink-0">
          {activeDeal.status === 'succeeded' ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Deal Succeeded
            </span>
          ) : expired || activeDeal.status === 'failed' ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200 text-[11px] font-bold">
              <XCircle className="w-3.5 h-3.5" />
              Group not filled
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold tabular-nums">
              <Clock className="w-3.5 h-3.5" />
              {formatGroupDealTimeLeft(activeDeal.endsAt, nowTick)}
            </span>
          )}
        </div>
      </div>

      {/* Progress */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold text-slate-800">
          <span className="tabular-nums">
            {joinedCount}/{activeDeal.requiredPeople} joined
          </span>
          <span className="text-[#0B5ED7] tabular-nums">{pct}%</span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              activeDeal.status === 'succeeded' ? 'bg-emerald-500' : 'bg-[#0B5ED7]'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-[11px] text-slate-500">
          No payment required to join. Pay only after the group reaches {activeDeal.requiredPeople} people.
        </p>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {canOrderAtGroupPrice ? (
          <div className="w-full space-y-2">
            <button
              type="button"
              onClick={handleOrderGroupPrice}
              className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              Order at Group Price
            </button>
            <div className="text-[11px] text-emerald-700 font-semibold text-center tabular-nums">
              Valid for: {formatGroupDealTimeLeft(activeDeal.orderValidUntil, nowTick)}
            </div>
          </div>
        ) : activeDeal.status === 'active' && !expired ? (
          <>
            {!isMember ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleJoin()}
                className="flex-1 min-w-[170px] h-10 px-4 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Users className="w-4 h-4" />}
                Join Group Deal
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLeave()}
                className="flex-1 min-w-[150px] h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-slate-700 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
                Leave Group
              </button>
            )}

            <a
              href={whatsAppShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <MessageCircle className="w-4 h-4" />
              Share on WhatsApp
            </a>
          </>
        ) : null}
      </div>
    </div>
  );
};
