import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  ImagePlus,
  Loader2,
  Lock,
  Megaphone,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { compressImageToDataUrl } from '../lib/imageCompress';
import {
  BUYER_REQUEST_SETTINGS_DOC,
  BUYER_REQUESTS_COLLECTION,
  DEFAULT_BUYER_REQUEST_SETTINGS,
  countBuyerRequestsToday,
  createBuyerRequest,
  detectContactInfoInText,
  normalizeBuyerRequestSettings,
} from '../lib/buyerRequests';
import { consumeBuyerRequestPrefill } from '../lib/videoYehiChahiye';
import { BuyerRequest, BuyerRequestSettings } from '../types/marketplace';
import { safeArray } from '../lib/safeArrays';

const SUGGESTED_CITIES = [
  'Karachi',
  'Lahore',
  'Islamabad',
  'Dubai',
  'London',
  'New York',
  'Toronto',
  'Riyadh',
  'Rawalpindi',
  'Faisalabad',
  'Multan',
  'Peshawar',
];

export const MujheYeChahiyePage: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    categories,
    products,
    sellers,
    navigate,
    setPostLoginRedirect,
    showToast,
  } = useMarketplace();

  const safeProducts = useMemo(() => safeArray(products), [products]);
  const safeSellers = useMemo(() => safeArray(sellers), [sellers]);
  const activeCategories = useMemo(
    () => safeArray(categories).filter((c) => c.active !== false),
    [categories],
  );

  const [settings, setSettings] = useState<BuyerRequestSettings>(DEFAULT_BUYER_REQUEST_SETTINGS);
  const [myRecentRequests, setMyRecentRequests] = useState<BuyerRequest[]>([]);

  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [budget, setBudget] = useState('');
  const [city, setCity] = useState('');
  const [details, setDetails] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [prefillSellerName, setPrefillSellerName] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const prefill = consumeBuyerRequestPrefill();
    if (prefill) {
      setTitle(prefill.title);
      setDetails(prefill.details);
      setPrefillSellerName(prefill.sellerName);
    }
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'config', BUYER_REQUEST_SETTINGS_DOC),
      (snap) => {
        if (snap.exists()) {
          setSettings(normalizeBuyerRequestSettings(snap.data() as Partial<BuyerRequestSettings>));
        } else {
          setSettings(DEFAULT_BUYER_REQUEST_SETTINGS);
        }
      },
      () => {
        setSettings(DEFAULT_BUYER_REQUEST_SETTINGS);
      },
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      setMyRecentRequests([]);
      return;
    }
    const q = query(
      collection(db, BUYER_REQUESTS_COLLECTION),
      where('buyerId', '==', firebaseUser.uid),
      limit(50),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMyRecentRequests(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as BuyerRequest));
      },
      () => {
        setMyRecentRequests([]);
      },
    );
    return () => unsub();
  }, [firebaseUser]);

  useEffect(() => {
    if (!categoryId && activeCategories.length > 0) {
      setCategoryId(activeCategories[0].id);
    }
  }, [activeCategories, categoryId]);

  const contactDetection = useMemo(
    () => detectContactInfoInText(`${title} ${details}`),
    [title, details],
  );

  const requestsToday = useMemo(
    () => (firebaseUser ? countBuyerRequestsToday(myRecentRequests, firebaseUser.uid) : 0),
    [firebaseUser, myRecentRequests],
  );

  const limitReached = requestsToday >= settings.maxRequestsPerDay;

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file.', 'error');
      return;
    }
    setPhotoBusy(true);
    setErrorMessage('');
    try {
      const compressed = await compressImageToDataUrl(file, 145 * 1024);
      setPhotoUrl(compressed);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not process image.', 'error');
    } finally {
      setPhotoBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLoginClick = () => {
    setPostLoginRedirect('buyer-requests');
    navigate('login', { authRole: 'buyer' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!firebaseUser) {
      handleLoginClick();
      return;
    }

    const cleanTitle = title.trim();
    const numericBudget = Number(budget);
    const cleanCity = city.trim();
    const cleanDetails = details.trim();

    if (cleanTitle.length < 3) {
      setErrorMessage('Please enter what product you need (at least 3 characters).');
      return;
    }
    if (!categoryId) {
      setErrorMessage('Please select a category.');
      return;
    }
    if (!Number.isFinite(numericBudget) || numericBudget <= 0) {
      setErrorMessage('Please enter a valid max budget in Rs.');
      return;
    }
    if (cleanCity.length < 2) {
      setErrorMessage('Please enter your city.');
      return;
    }
    if (contactDetection.hasAny) {
      setErrorMessage(contactDetection.warning);
      return;
    }
    if (limitReached) {
      setErrorMessage(
        `You have reached your daily limit of ${settings.maxRequestsPerDay} requests today. Please try again tomorrow.`,
      );
      return;
    }

    const selectedCategory = activeCategories.find((c) => c.id === categoryId);
    const buyerName =
      userProfile?.displayName?.trim() ||
      firebaseUser.displayName?.trim() ||
      'Buyer';

    setSubmitting(true);
    try {
      await createBuyerRequest({
        buyerId: firebaseUser.uid,
        buyerName,
        title: cleanTitle,
        categoryId,
        categoryName: selectedCategory?.name || 'General',
        budget: numericBudget,
        city: cleanCity,
        details: cleanDetails,
        photoUrl: photoUrl || undefined,
        settings,
        allProducts: safeProducts,
        allSellers: safeSellers,
      });

      const msg = 'Your request has been sent to sellers';
      setSuccessMessage(msg);
      showToast(msg, 'success');
      setTitle('');
      setBudget('');
      setDetails('');
      setPhotoUrl('');
    } catch (err) {
      console.error('Failed to create buyer request:', err);
      setErrorMessage('Could not post your request right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[920px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0B1F3A] via-[#0B3B78] to-[#0B5ED7] text-white p-5 sm:p-7 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-blue-100 text-[11px] font-bold tracking-wide">
              <Megaphone className="w-3.5 h-3.5" />
              Buyer Request Board
            </div>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl leading-tight">
              I Want This
            </h1>
            <p className="text-sm text-blue-100 leading-relaxed">
              Can&apos;t find the item you need? Post your requirement and approved sellers will send you their best offers directly.
            </p>
          </div>
          {firebaseUser && (
            <button
              type="button"
              onClick={() => navigate('account', { accountSection: 'my-requests' })}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#0B1F3A] hover:bg-blue-50 font-bold text-sm shrink-0 cursor-pointer transition-colors"
            >
              <ClipboardList className="w-4 h-4 text-[#0B5ED7]" />
              My Requests
              {myRecentRequests.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#0B5ED7] text-white text-[11px] font-bold tabular-nums">
                  {myRecentRequests.length}
                </span>
              )}
            </button>
          )}
        </div>

        <div className="mt-4 pt-4 border-t border-white/15 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-blue-100">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
            Your phone &amp; email stay hidden from sellers
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-300" />
            Auto-expires after {settings.expiryDays} days
          </span>
          {firebaseUser && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              Today: {requestsToday}/{settings.maxRequestsPerDay} requests used
            </span>
          )}
        </div>
      </div>

      {/* Success Banner */}
      {successMessage && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-display font-bold text-emerald-900 text-sm sm:text-base">
                {successMessage}
              </div>
              <p className="text-xs text-emerald-700 mt-0.5">
                You will get a notification when a seller sends an offer.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('account', { accountSection: 'my-requests' })}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
          >
            View My Requests
          </button>
        </div>
      )}

      {/* Login Gate Notice */}
      {!firebaseUser ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#0B5ED7] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display font-bold text-lg text-slate-900">
              Login to Post a Request
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Please sign in with your buyer account to post &ldquo;I Want This&rdquo; requests and receive offers from approved sellers.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleLoginClick}
              className="px-6 py-2.5 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-bold cursor-pointer transition-colors"
            >
              Login Now
            </button>
            <button
              type="button"
              onClick={() => {
                setPostLoginRedirect('buyer-requests');
                navigate('signup', { authRole: 'buyer' });
              }}
              className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold cursor-pointer transition-colors"
            >
              Create Account
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-7 space-y-5"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="font-display font-bold text-lg text-slate-900">
                Tell Sellers What You Need
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Fill in the details below. No phone number or email allowed in the form.
              </p>
            </div>
            {limitReached && (
              <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold shrink-0">
                Daily Limit Reached
              </span>
            )}
          </div>

          {prefillSellerName && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs sm:text-sm font-medium text-[#0B1F3A]">
              Pre-filled from video by <strong>{prefillSellerName}</strong>. Just add your max budget and city!
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm font-medium text-red-800 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {contactDetection.hasAny && !errorMessage && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm font-medium text-amber-900 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>{contactDetection.warning}</span>
            </div>
          )}

          <div className="space-y-4">
            {/* Title */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                What do you want? <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Men's black leather jacket size L, or iPhone 13 original charger"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-[#0B5ED7] focus:ring-2 focus:ring-blue-100 text-sm text-slate-900 outline-none"
              />
            </div>

            {/* Category + Budget + City */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Category <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-[#0B5ED7] focus:ring-2 focus:ring-blue-100 text-sm text-slate-900 outline-none cursor-pointer"
                >
                  {activeCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Max Budget (Rs) <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step={1}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="e.g. 5000"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-[#0B5ED7] focus:ring-2 focus:ring-blue-100 text-sm text-slate-900 outline-none tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  City <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  list="buyer-request-cities"
                  maxLength={80}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Lahore, Dubai, London"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-[#0B5ED7] focus:ring-2 focus:ring-blue-100 text-sm text-slate-900 outline-none"
                />
                <datalist id="buyer-request-cities">
                  {SUGGESTED_CITIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Details */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Details (size, color, brand, condition, etc.)
              </label>
              <textarea
                rows={4}
                maxLength={1200}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Write any details that help sellers give you the right offer. Do not include your phone number or email."
                className="w-full p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-[#0B5ED7] focus:ring-2 focus:ring-blue-100 text-sm text-slate-900 outline-none resize-y"
              />
              <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1">
                <span>Sellers cannot see your phone number or email.</span>
                <span className="tabular-nums">{details.length}/1200</span>
              </div>
            </div>

            {/* Optional Photo */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Photo (Optional)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handlePhotoSelect(e)}
                className="hidden"
              />
              {photoUrl ? (
                <div className="relative inline-block">
                  <img
                    src={photoUrl}
                    alt="Request reference"
                    className="w-36 h-36 object-cover rounded-xl border border-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotoUrl('')}
                    aria-label="Remove photo"
                    className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-red-600 text-white flex items-center justify-center shadow cursor-pointer hover:bg-red-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full sm:w-auto px-4 py-3 rounded-xl border border-dashed border-slate-300 hover:border-[#0B5ED7] hover:bg-blue-50/40 text-xs font-semibold text-slate-700 flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                >
                  {photoBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#0B5ED7]" />
                  ) : (
                    <ImagePlus className="w-4 h-4 text-[#0B5ED7]" />
                  )}
                  <span>{photoBusy ? 'Compressing image...' : 'Upload Reference Photo'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => navigate('account', { accountSection: 'my-requests' })}
              className="text-xs font-semibold text-[#0B5ED7] hover:underline cursor-pointer text-start"
            >
              View my existing requests (My Requests) →
            </button>
            <button
              type="submit"
              disabled={submitting || limitReached || contactDetection.hasAny}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] disabled:bg-slate-300 text-white text-sm font-bold cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {submitting ? 'Sending Request...' : 'Post Request'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
