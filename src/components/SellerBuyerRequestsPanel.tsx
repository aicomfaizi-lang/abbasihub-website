import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  Filter,
  Loader2,
  MapPin,
  Megaphone,
  Package,
  Pencil,
  Send,
  ShieldAlert,
  Tag,
  X,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { SellerBadgePill } from './SellerBadgePill';
import {
  BUYER_REQUESTS_COLLECTION,
  REQUEST_OFFERS_COLLECTION,
  formatRequestTimeAgo,
  getBuyerRequestStatusMeta,
  isBuyerRequestExpired,
  upsertSellerOffer,
} from '../lib/buyerRequests';
import {
  BuyerRequest,
  Product,
  RequestOffer,
  SellerStore,
} from '../types/marketplace';
import { safeArray } from '../lib/safeArrays';

interface SellerBuyerRequestsPanelProps {
  seller: SellerStore | null;
  myProducts: Product[];
}

export const SellerBuyerRequestsPanel: React.FC<SellerBuyerRequestsPanelProps> = ({
  seller,
  myProducts,
}) => {
  const { categories, getSellerBadgeInfo, showToast } = useMarketplace();
  const [requests, setRequests] = useState<BuyerRequest[]>([]);
  const [myOffers, setMyOffers] = useState<RequestOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('');

  const [activeRequest, setActiveRequest] = useState<BuyerRequest | null>(null);
  const [offerPrice, setOfferPrice] = useState('');
  const [offerMessage, setOfferMessage] = useState('');
  const [offerProductId, setOfferProductId] = useState('');
  const [savingOffer, setSavingOffer] = useState(false);

  const isApprovedSeller = Boolean(seller && seller.status === 'approved' && !seller.isBlocked);
  const myBadgeInfo = useMemo(
    () => (seller ? getSellerBadgeInfo(seller.sellerId) : null),
    [getSellerBadgeInfo, seller],
  );

  useEffect(() => {
    const q = query(collection(db, BUYER_REQUESTS_COLLECTION), limit(150));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as BuyerRequest)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setRequests(docs);
        setLoading(false);
      },
      (err) => {
        console.warn('Could not load buyer requests:', err);
        setLoading(false);
      },
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!seller?.ownerId) {
      setMyOffers([]);
      return;
    }
    const q = query(
      collection(db, REQUEST_OFFERS_COLLECTION),
      where('sellerOwnerId', '==', seller.ownerId),
      limit(150),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMyOffers(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as RequestOffer));
      },
      () => {
        setMyOffers([]);
      },
    );
    return () => unsub();
  }, [seller?.ownerId]);

  const myOfferByRequestId = useMemo(() => {
    const map = new Map<string, RequestOffer>();
    for (const off of safeArray(myOffers)) {
      map.set(off.requestId, off);
    }
    return map;
  }, [myOffers]);

  const openRequests = useMemo(() => {
    const now = Date.now();
    const cityNeedle = cityFilter.trim().toLowerCase();
    return safeArray(requests).filter((req) => {
      if (req.status === 'closed') return false;
      if (isBuyerRequestExpired(req, now)) return false;
      if (categoryFilter !== 'all' && req.categoryId !== categoryFilter) return false;
      if (cityNeedle && !(req.city || '').toLowerCase().includes(cityNeedle)) return false;
      return true;
    });
  }, [categoryFilter, cityFilter, requests]);

  const openOfferModal = (req: BuyerRequest) => {
    if (!isApprovedSeller) {
      showToast('Only approved sellers can send offers.', 'error');
      return;
    }
    const existing = myOfferByRequestId.get(req.id);
    setActiveRequest(req);
    setOfferPrice(existing ? String(existing.price) : String(req.budget || ''));
    setOfferMessage(existing?.message || '');
    setOfferProductId(existing?.productId || '');
  };

  const handleOfferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seller || !activeRequest) return;
    if (!isApprovedSeller) {
      showToast('Only approved sellers can send offers.', 'error');
      return;
    }

    const numericPrice = Number(offerPrice);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      showToast('Please enter a valid offer price in Rs.', 'error');
      return;
    }
    const cleanMsg = offerMessage.trim();
    if (cleanMsg.length < 3) {
      showToast('Please write a short message for the buyer.', 'error');
      return;
    }

    const existing = myOfferByRequestId.get(activeRequest.id);
    const chosenProduct = offerProductId
      ? myProducts.find((p) => p.id === offerProductId)
      : undefined;

    setSavingOffer(true);
    try {
      await upsertSellerOffer({
        request: activeRequest,
        seller,
        sellerBadgeLevel: myBadgeInfo?.level || 1,
        price: numericPrice,
        message: cleanMsg,
        productId: chosenProduct?.id,
        productTitle: chosenProduct?.title,
        isEdit: Boolean(existing),
      });
      showToast(existing ? 'Offer updated successfully.' : 'Offer sent to buyer!', 'success');
      setActiveRequest(null);
    } catch (err) {
      console.error('Offer submit failed:', err);
      showToast('Could not send offer. Please check your permissions and try again.', 'error');
    } finally {
      setSavingOffer(false);
    }
  };

  const availableCities = useMemo(() => {
    const set = new Set<string>();
    for (const r of safeArray(requests)) {
      if (r.city) set.add(r.city);
    }
    return Array.from(set).sort();
  }, [requests]);

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-lg sm:text-xl text-slate-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-[#0B5ED7]" />
            Buyer Requests
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Open &ldquo;I Want This&rdquo; requests from buyers. Send your best price offer directly.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {myBadgeInfo && (
            <SellerBadgePill level={myBadgeInfo.level} config={myBadgeInfo.levelConfig} size="sm" />
          )}
          <span className="px-2.5 py-1 rounded-full bg-blue-50 text-[#0B5ED7] border border-blue-200 text-xs font-bold tabular-nums">
            {openRequests.length} open
          </span>
        </div>
      </div>

      {!isApprovedSeller && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-2.5 text-xs sm:text-sm text-amber-900 font-medium">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Only approved sellers can send offers on Buyer Requests. New Seller level is allowed once your store is approved.
          </span>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-600 shrink-0">
          <Filter className="w-4 h-4 text-[#0B5ED7]" />
          Filter:
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 outline-none cursor-pointer sm:w-56"
        >
          <option value="all">All Categories</option>
          {safeArray(categories)
            .filter((c) => c.active !== false)
            .map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
        </select>
        <input
          type="text"
          list="seller-br-cities"
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          placeholder="Filter by city..."
          className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 outline-none sm:w-56"
        />
        <datalist id="seller-br-cities">
          {safeArray(availableCities).map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {(categoryFilter !== 'all' || cityFilter.trim()) && (
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('all');
              setCityFilter('');
            }}
            className="text-xs font-semibold text-[#0B5ED7] hover:underline cursor-pointer sm:ms-auto"
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Request List */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 flex flex-col items-center justify-center gap-2 text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-[#0B5ED7]" />
          <span className="text-xs font-medium">Loading buyer requests...</span>
        </div>
      ) : openRequests.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-12 text-center space-y-2">
          <Megaphone className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="font-display font-bold text-slate-800">No open buyer requests</div>
          <p className="text-xs text-slate-500">
            New requests posted by buyers will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {openRequests.map((req) => {
            const myOffer = myOfferByRequestId.get(req.id);
            const meta = getBuyerRequestStatusMeta(req);
            return (
              <div
                key={req.id}
                className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 flex flex-col gap-3 shadow-2xs"
              >
                <div className="flex items-start gap-3">
                  {req.photoUrl ? (
                    <img
                      src={req.photoUrl}
                      alt={req.title}
                      className="w-20 h-20 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-blue-50 text-[#0B5ED7] flex items-center justify-center shrink-0">
                      <Package className="w-6 h-6" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 leading-snug">
                        {req.title}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${meta.className}`}
                      >
                        {meta.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span className="font-extrabold text-[#0B5ED7] tabular-nums">
                        Budget: Rs {Number(req.budget || 0).toLocaleString()}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400" />
                        {req.city}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Tag className="w-3 h-3 text-slate-400" />
                        {req.categoryName}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatRequestTimeAgo(req.createdAt)}
                      </span>
                      <span>{req.offersCount || 0} offers received</span>
                    </div>
                  </div>
                </div>

                {req.details && (
                  <p className="text-xs sm:text-sm text-slate-600 bg-slate-50 rounded-xl p-3 border border-slate-100 whitespace-pre-line">
                    {req.details}
                  </p>
                )}

                {myOffer && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-900 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Your Offer: Rs {Number(myOffer.price || 0).toLocaleString()}
                      </span>
                      <span className="uppercase text-[10px] font-bold text-emerald-700">
                        {myOffer.status}
                      </span>
                    </div>
                    <p className="text-emerald-800">{myOffer.message}</p>
                    {myOffer.productTitle && (
                      <div className="text-[11px] text-emerald-700 font-medium">
                        Linked product: {myOffer.productTitle}
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-auto pt-1 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">
                    Buyer contact hidden for privacy
                  </span>
                  <button
                    type="button"
                    disabled={!isApprovedSeller || myOffer?.status === 'accepted'}
                    onClick={() => openOfferModal(req)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                      myOffer
                        ? 'bg-slate-900 hover:bg-slate-800 text-white'
                        : 'bg-[#0B5ED7] hover:bg-[#094BB0] text-white'
                    }`}
                  >
                    {myOffer ? <Pencil className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                    {myOffer ? 'Edit Offer' : 'Send Offer'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Offer Modal */}
      {activeRequest && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base text-slate-900">
                  {myOfferByRequestId.has(activeRequest.id) ? 'Edit Offer' : 'Send Offer'}
                </h3>
                <p className="text-xs text-slate-500 truncate">{activeRequest.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveRequest(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleOfferSubmit} className="p-5 space-y-4">
              <div className="rounded-xl bg-blue-50/70 border border-blue-100 px-3 py-2 text-xs text-slate-700 flex items-center justify-between">
                <span>Buyer&apos;s Max Budget</span>
                <span className="font-bold text-[#0B5ED7] tabular-nums">
                  Rs {Number(activeRequest.budget || 0).toLocaleString()}
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Your Offer Price (Rs) <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step={1}
                  value={offerPrice}
                  onChange={(e) => setOfferPrice(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0B5ED7] text-sm outline-none tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Short Message <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={600}
                  value={offerMessage}
                  onChange={(e) => setOfferMessage(e.target.value)}
                  placeholder="Availability, delivery time, color/size match..."
                  className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0B5ED7] text-sm outline-none resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Link Product from Your Store (Optional)
                </label>
                <select
                  value={offerProductId}
                  onChange={(e) => setOfferProductId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm outline-none cursor-pointer"
                >
                  <option value="">No product linked</option>
                  {safeArray(myProducts).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} (Rs {Number(p.price || 0).toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveRequest(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingOffer}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {savingOffer && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {myOfferByRequestId.has(activeRequest.id) ? 'Save Changes' : 'Send Offer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
