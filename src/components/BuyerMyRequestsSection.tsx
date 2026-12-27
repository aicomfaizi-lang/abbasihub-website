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
  Loader2,
  MapPin,
  Megaphone,
  MessageCircle,
  Plus,
  ShoppingBag,
  Star,
  Tag,
  Trash2,
  XCircle,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { SellerBadgePill } from './SellerBadgePill';
import { buildSellerWhatsAppUrl } from '../lib/sellerBadges';
import {
  BUYER_REQUESTS_COLLECTION,
  REQUEST_OFFERS_COLLECTION,
  acceptOfferOnRequest,
  closeBuyerRequest,
  deleteBuyerRequestAndOffers,
  formatRequestTimeAgo,
  getBuyerRequestStatusMeta,
  rejectSingleOffer,
} from '../lib/buyerRequests';
import { BuyerRequest, RequestOffer } from '../types/marketplace';
import { safeArray } from '../lib/safeArrays';

export const BuyerMyRequestsSection: React.FC = () => {
  const {
    firebaseUser,
    sellers,
    navigate,
    getSellerBadgeInfo,
    showToast,
  } = useMarketplace();
  const { websiteName } = useSiteConfig();

  const [requests, setRequests] = useState<BuyerRequest[]>([]);
  const [offers, setOffers] = useState<RequestOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseUser) {
      setRequests([]);
      setOffers([]);
      setLoading(false);
      return;
    }

    const unsubReq = onSnapshot(
      query(
        collection(db, BUYER_REQUESTS_COLLECTION),
        where('buyerId', '==', firebaseUser.uid),
        limit(100),
      ),
      (snap) => {
        const docs = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as BuyerRequest)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setRequests(docs);
        setLoading(false);
      },
      () => setLoading(false),
    );

    const unsubOff = onSnapshot(
      query(
        collection(db, REQUEST_OFFERS_COLLECTION),
        where('buyerId', '==', firebaseUser.uid),
        limit(200),
      ),
      (snap) => {
        const docs = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as RequestOffer)
          .sort((a, b) => (a.price || 0) - (b.price || 0));
        setOffers(docs);
      },
      () => {},
    );

    return () => {
      unsubReq();
      unsubOff();
    };
  }, [firebaseUser]);

  const offersByRequest = useMemo(() => {
    const map = new Map<string, RequestOffer[]>();
    for (const off of safeArray(offers)) {
      const arr = map.get(off.requestId) || [];
      arr.push(off);
      map.set(off.requestId, arr);
    }
    return map;
  }, [offers]);

  const handleClose = async (requestId: string) => {
    setBusyKey(`close-${requestId}`);
    try {
      await closeBuyerRequest(requestId);
      showToast('Request marked as Closed.', 'info');
    } catch {
      showToast('Could not close request.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (requestId: string) => {
    setBusyKey(`del-${requestId}`);
    try {
      await deleteBuyerRequestAndOffers(requestId);
      showToast('Request deleted.', 'success');
    } catch {
      showToast('Could not delete request.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAcceptOffer = async (req: BuyerRequest, offer: RequestOffer) => {
    setBusyKey(`accept-${offer.id}`);
    try {
      const allForReq = offersByRequest.get(req.id) || [offer];
      await acceptOfferOnRequest({
        request: req,
        acceptedOffer: offer,
        allOffersForRequest: allForReq,
      });
      showToast('Offer accepted! Your request is now closed.', 'success');
    } catch (err) {
      console.error('Accept offer failed:', err);
      showToast('Could not accept offer. Please try again.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRejectOffer = async (offer: RequestOffer) => {
    setBusyKey(`reject-${offer.id}`);
    try {
      await rejectSingleOffer(offer.id);
      showToast('Offer rejected.', 'info');
    } catch {
      showToast('Could not reject offer.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-[#0B5ED7]" />
            My Requests
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track your posted &ldquo;I Want This&rdquo; requests and compare seller offers.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('buyer-requests')}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Request
        </button>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#0B5ED7] mx-auto" />
        </div>
      ) : safeArray(requests).length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center space-y-3">
          <Megaphone className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="space-y-1">
            <div className="font-display font-bold text-slate-800">No Requests Yet</div>
            <p className="text-xs text-slate-500">
              Need something specific? Post a request and let approved sellers send you offers.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('buyer-requests')}
            className="px-5 py-2.5 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold cursor-pointer"
          >
            Post &ldquo;I Want This&rdquo;
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {safeArray(requests).map((req) => {
            const meta = getBuyerRequestStatusMeta(req);
            const reqOffers = safeArray(offersByRequest.get(req.id));
            const acceptedOffer = reqOffers.find(
              (o) => o.id === req.acceptedOfferId || o.status === 'accepted',
            );

            return (
              <div
                key={req.id}
                className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-4 shadow-2xs"
              >
                {/* Request Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {req.photoUrl && (
                      <img
                        src={req.photoUrl}
                        alt={req.title}
                        className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display font-bold text-base text-slate-900">
                          {req.title}
                        </h3>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.className}`}
                        >
                          {meta.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span className="font-bold text-[#0B5ED7] tabular-nums">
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
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <Clock className="w-3 h-3" />
                          {formatRequestTimeAgo(req.createdAt)}
                        </span>
                      </div>

                      {req.details && (
                        <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">
                          {req.details}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {req.status !== 'closed' && (
                      <button
                        type="button"
                        disabled={busyKey === `close-${req.id}`}
                        onClick={() => void handleClose(req.id)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
                      >
                        Close
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyKey === `del-${req.id}`}
                      onClick={() => void handleDelete(req.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>

                {/* Accepted Deal Actions */}
                {acceptedOffer && (() => {
                  const badgeInfo = getSellerBadgeInfo(acceptedOffer.sellerId);
                  const sellerObj = sellers.find((s) => s.sellerId === acceptedOffer.sellerId);
                  const whatsappUrl = badgeInfo.canShowWhatsApp
                    ? buildSellerWhatsAppUrl({
                        phone: sellerObj?.whatsappNumber,
                        productTitle: req.title,
                        formattedPrice: `Rs ${Number(acceptedOffer.price || 0).toLocaleString()}`,
                        websiteName,
                      })
                    : '';

                  return (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 sm:p-4 space-y-3">
                      <div className="flex flex-wrap items-center gap-2 text-emerald-900 font-bold text-sm">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>Accepted Offer: {acceptedOffer.sellerName}</span>
                        <SellerBadgePill
                          level={badgeInfo.level}
                          config={badgeInfo.levelConfig}
                          size="xs"
                        />
                        <span className="ms-auto font-extrabold tabular-nums">
                          Rs {Number(acceptedOffer.price || 0).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-xs text-emerald-800">{acceptedOffer.message}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (acceptedOffer.productId) {
                              navigate('product', { productId: acceptedOffer.productId });
                            } else {
                              navigate('seller-store', { sellerId: acceptedOffer.sellerId });
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          Order on Website
                        </button>
                        {whatsappUrl && (
                          <a
                            href={whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            Chat on WhatsApp
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* All Offers */}
                <div className="border-t border-slate-100 pt-3 space-y-2.5">
                  <div className="text-xs font-bold text-slate-700">
                    Seller Offers ({reqOffers.length})
                  </div>
                  {reqOffers.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No offers yet. Approved sellers have been notified.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {safeArray(reqOffers).map((offer) => {
                        const badgeInfo = getSellerBadgeInfo(offer.sellerId);
                        const isAccepted = offer.status === 'accepted';
                        const isRejected = offer.status === 'rejected';
                        const sellerObj = safeArray(sellers).find((s) => s.sellerId === offer.sellerId);
                        const rating = sellerObj?.reviewCount
                          ? Number(sellerObj.rating || 0).toFixed(1)
                          : offer.sellerReviewCount > 0
                            ? Number(offer.sellerRating || 0).toFixed(1)
                            : 'New';

                        return (
                          <div
                            key={offer.id}
                            className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                              isAccepted
                                ? 'border-emerald-300 bg-emerald-50/40'
                                : isRejected
                                  ? 'border-slate-200 bg-slate-50/70 opacity-70'
                                  : 'border-slate-200 bg-white'
                            }`}
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate('seller-store', { sellerId: offer.sellerId })
                                  }
                                  className="font-bold text-sm text-slate-900 hover:text-[#0B5ED7] cursor-pointer"
                                >
                                  {offer.sellerName}
                                </button>
                                <SellerBadgePill
                                  level={badgeInfo.level}
                                  config={badgeInfo.levelConfig}
                                  size="xs"
                                />
                                <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-slate-600 tabular-nums">
                                  <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                                  {rating}
                                </span>
                                {isAccepted && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                    Accepted
                                  </span>
                                )}
                                {isRejected && (
                                  <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 text-[10px] font-bold">
                                    Rejected
                                  </span>
                                )}
                              </div>
                              <div className="text-sm font-extrabold text-[#0B5ED7] tabular-nums">
                                Rs {Number(offer.price || 0).toLocaleString()}
                              </div>
                              <p className="text-xs text-slate-600">{offer.message}</p>
                              {offer.productId && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate('product', { productId: offer.productId! })
                                  }
                                  className="text-[11px] font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
                                >
                                  View linked product: {offer.productTitle || 'Product'} →
                                </button>
                              )}
                            </div>

                            {req.status !== 'closed' && offer.status === 'pending' && (
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={busyKey === `accept-${offer.id}`}
                                  onClick={() => void handleAcceptOffer(req, offer)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Accept
                                </button>
                                <button
                                  type="button"
                                  disabled={busyKey === `reject-${offer.id}`}
                                  onClick={() => void handleRejectOffer(offer)}
                                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-slate-600 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Reject
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
