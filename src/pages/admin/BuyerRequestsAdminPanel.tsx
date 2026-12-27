import React, { useEffect, useMemo, useState } from 'react';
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
  MapPin,
  Megaphone,
  Save,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useMarketplace } from '../../context/MarketplaceContext';
import {
  BUYER_REQUEST_SETTINGS_DOC,
  BUYER_REQUESTS_COLLECTION,
  DEFAULT_BUYER_REQUEST_SETTINGS,
  REQUEST_OFFERS_COLLECTION,
  deleteBuyerRequestAndOffers,
  deleteSingleOffer,
  formatRequestTimeAgo,
  getBuyerRequestStatusMeta,
  normalizeBuyerRequestSettings,
} from '../../lib/buyerRequests';
import {
  BuyerRequest,
  BuyerRequestSettings,
  RequestOffer,
} from '../../types/marketplace';
import { safeArray } from '../../lib/safeArrays';

interface BuyerRequestsAdminPanelProps {
  adminEmail?: string;
}

export const BuyerRequestsAdminPanel: React.FC<BuyerRequestsAdminPanelProps> = ({
  adminEmail,
}) => {
  const { showToast } = useMarketplace();
  const [requests, setRequests] = useState<BuyerRequest[]>([]);
  const [offers, setOffers] = useState<RequestOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'offer_received' | 'closed' | 'expired'>('all');

  const [expiryDays, setExpiryDays] = useState(DEFAULT_BUYER_REQUEST_SETTINGS.expiryDays);
  const [maxRequestsPerDay, setMaxRequestsPerDay] = useState(DEFAULT_BUYER_REQUEST_SETTINGS.maxRequestsPerDay);
  const [savingSettings, setSavingSettings] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const unsubSettings = onSnapshot(
      doc(db, 'config', BUYER_REQUEST_SETTINGS_DOC),
      (snap) => {
        if (snap.exists()) {
          const normalized = normalizeBuyerRequestSettings(snap.data() as Partial<BuyerRequestSettings>);
          setExpiryDays(normalized.expiryDays);
          setMaxRequestsPerDay(normalized.maxRequestsPerDay);
        }
      },
      () => {},
    );

    const unsubReq = onSnapshot(
      query(collection(db, BUYER_REQUESTS_COLLECTION), limit(250)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as BuyerRequest)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setRequests(list);
        setLoading(false);
      },
      () => setLoading(false),
    );

    const unsubOff = onSnapshot(
      query(collection(db, REQUEST_OFFERS_COLLECTION), limit(400)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as RequestOffer)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setOffers(list);
      },
      () => {},
    );

    return () => {
      unsubSettings();
      unsubReq();
      unsubOff();
    };
  }, []);

  const offersByRequest = useMemo(() => {
    const map = new Map<string, RequestOffer[]>();
    for (const o of safeArray(offers)) {
      const arr = map.get(o.requestId) || [];
      arr.push(o);
      map.set(o.requestId, arr);
    }
    return map;
  }, [offers]);

  const filteredRequests = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase();
    return safeArray(requests).filter((req) => {
      const meta = getBuyerRequestStatusMeta(req);
      if (statusFilter !== 'all' && meta.code !== statusFilter) return false;
      if (!needle) return true;
      return (
        (req.title || '').toLowerCase().includes(needle) ||
        (req.city || '').toLowerCase().includes(needle) ||
        (req.categoryName || '').toLowerCase().includes(needle) ||
        (req.buyerName || '').toLowerCase().includes(needle)
      );
    });
  }, [requests, searchTerm, statusFilter]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const payload = normalizeBuyerRequestSettings({
        expiryDays,
        maxRequestsPerDay,
        updatedAt: new Date().toISOString(),
        updatedBy: adminEmail || 'admin',
      });
      await setDoc(doc(db, 'config', BUYER_REQUEST_SETTINGS_DOC), payload, { merge: true });
      setExpiryDays(payload.expiryDays);
      setMaxRequestsPerDay(payload.maxRequestsPerDay);
      showToast('Buyer request settings saved!', 'success');
    } catch (err) {
      console.error('Failed to save buyer request settings:', err);
      showToast('Failed to save settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDeleteRequest = async (req: BuyerRequest) => {
    setBusyId(req.id);
    try {
      await deleteBuyerRequestAndOffers(req.id);
      showToast('Request and its offers deleted.', 'success');
    } catch {
      showToast('Could not delete request.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOffer = async (offer: RequestOffer) => {
    setBusyId(offer.id);
    try {
      await deleteSingleOffer(offer);
      showToast('Offer deleted.', 'success');
    } catch {
      showToast('Could not delete offer.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-xl text-slate-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-[#0B5ED7]" />
            Buyer Requests
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage all &ldquo;I Want This&rdquo; buyer requests, seller offers, expiry days, and daily posting limits.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-bold">
          <span className="px-3 py-1.5 rounded-xl bg-blue-50 text-[#0B5ED7] tabular-nums">
            {requests.length} Requests
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 tabular-nums">
            {offers.length} Offers
          </span>
        </div>
      </div>

      {/* Settings */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
      >
        <div className="font-display font-bold text-base text-slate-900">
          Request Settings
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Request Expiry Days (default 7)
            </label>
            <input
              type="number"
              min={1}
              max={90}
              value={expiryDays}
              onChange={(e) => setExpiryDays(Number(e.target.value) || 7)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm outline-none tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Max Requests per Buyer / Day (default 3)
            </label>
            <input
              type="number"
              min={1}
              max={50}
              value={maxRequestsPerDay}
              onChange={(e) => setMaxRequestsPerDay(Number(e.target.value) || 3)}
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

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by title, city, category, or buyer..."
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-sm outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm outline-none cursor-pointer sm:w-48"
        >
          <option value="all">All Statuses</option>
          <option value="open">Open</option>
          <option value="offer_received">Offer Received</option>
          <option value="closed">Closed</option>
          <option value="expired">Expired</option>
        </select>
      </div>

      {/* List */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-[#0B5ED7] mx-auto" />
        </div>
      ) : safeArray(filteredRequests).length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500">
          {safeArray(requests).length === 0 ? 'No items yet' : 'No buyer requests match this view.'}
        </div>
      ) : (
        <div className="space-y-4">
          {safeArray(filteredRequests).map((req) => {
            const reqOffers = safeArray(offersByRequest.get(req.id));
            const meta = getBuyerRequestStatusMeta(req);
            return (
              <div
                key={req.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3"
              >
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
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${meta.className}`}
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
                      <div className="text-[11px] text-slate-500">
                        Buyer: <span className="font-semibold text-slate-700">{req.buyerName}</span> · ID: {req.id}
                      </div>
                      {req.details && (
                        <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5 border border-slate-100 mt-1">
                          {req.details}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleDeleteRequest(req)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {busyId === req.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    Delete Request
                  </button>
                </div>

                {/* Offers under this request */}
                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <div className="text-xs font-bold text-slate-700">
                    Offers ({reqOffers.length})
                  </div>
                  {reqOffers.length === 0 ? (
                    <div className="text-xs text-slate-400">No offers yet.</div>
                  ) : (
                    <div className="space-y-2">
                      {reqOffers.map((offer) => (
                        <div
                          key={offer.id}
                          className="rounded-xl bg-slate-50 border border-slate-100 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0 space-y-0.5 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-900">{offer.sellerName}</span>
                              <span className="font-extrabold text-[#0B5ED7] tabular-nums">
                                Rs {Number(offer.price || 0).toLocaleString()}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                                {offer.status}
                              </span>
                            </div>
                            <p className="text-slate-600">{offer.message}</p>
                          </div>
                          <button
                            type="button"
                            disabled={busyId === offer.id}
                            onClick={() => void handleDeleteOffer(offer)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-red-50 border border-slate-200 hover:border-red-200 text-red-600 text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete Offer
                          </button>
                        </div>
                      ))}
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
