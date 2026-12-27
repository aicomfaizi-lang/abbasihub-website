import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  Store,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { auth, db } from '../lib/firebase';
import { notifyAdminNewSellerRequest } from '../lib/sellerNotifications';
import { resolveSellerVisibility } from '../lib/roleRouting';
import {
  formatPhoneForDisplay,
  shouldConfirmPhoneOverwrite,
  toInternationalPhone,
  validateAccountOrCheckoutPhone,
} from '../lib/phoneValidation';
import { PhoneNumberInput } from '../components/PhoneNumberInput';
import { cleanPlainString, compressImageToDataUrl } from '../lib/imageCompress';
import {
  findCountryDataExact,
  getCountryAddressPlaceholder,
  getCountryIbanPlaceholder,
  getCountryIdMeta,
  getProvincesForCountry,
} from '../data/worldLocations';
import { COUNTRIES } from '../data/localization';
import { InternationalLocationFields } from '../components/InternationalLocationFields';
import { SellerRequest, SellerStore, UserProfile } from '../types/marketplace';
import { safeArray } from '../lib/safeArrays';

type AuthTab = 'signup' | 'signin';

const PhotoUploadField: React.FC<{
  label: string;
  value: string;
  folder: string;
  uid: string;
  onChange: (val: string) => void;
  onError?: (msg: string) => void;
  placeholder?: string;
}> = ({
  label,
  value,
  onChange,
  onError,
  placeholder = 'Paste image URL or upload',
}) => {
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const compressed = await compressImageToDataUrl(file);
      onChange(compressed);
    } catch (err) {
      onError?.(
        err instanceof Error
          ? `Failed to process ${label}: ${err.message}`
          : `Failed to process ${label}. Please try a smaller image.`,
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 mb-1">{label}</label>
      <div className="flex gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
        />
        <label
          className={`h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
            uploading ? 'opacity-60 pointer-events-none' : ''
          }`}
        >
          {uploading ? (
            <Loader2 className="w-3.5 h-3.5 text-[#0B5ED7] animate-spin" />
          ) : (
            <ImageIcon className="w-3.5 h-3.5 text-[#0B5ED7]" />
          )}
          {uploading ? 'Uploading...' : 'Upload'}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            disabled={uploading}
            onChange={(e) => void handleFileChange(e)}
          />
        </label>
      </div>
      {value && (
        <div className="flex items-center gap-2 mt-1.5">
          <img
            src={value}
            alt={label}
            className="w-12 h-10 rounded-md object-cover border border-slate-200 bg-slate-50"
          />
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-[11px] font-semibold text-red-600 hover:underline cursor-pointer"
          >
            Remove
          </button>
        </div>
      )}
    </div>
  );
};

export const SellerOnboardingPage: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    hasSellerRole,
    sellerStatus,
    categories,
    loginWithGoogle,
    logout,
    switchMode,
    country: activeSiteCountry,
    updateSellerLocal,
    navigate,
    showToast,
  } = useMarketplace();
  const { config } = useSiteConfig();
  const defaultCountryName =
    COUNTRIES.find((c) => c.code === activeSiteCountry)?.name || 'United States';

  // ---------------- STEP 1: AUTH STATE ----------------
  const [authTab, setAuthTab] = useState<AuthTab>('signin');
  const [signUpUsername, setSignUpUsername] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPhone, setSignUpPhone] = useState('');
  const [signUpPass, setSignUpPass] = useState('');
  const [signUpConfirm, setSignUpConfirm] = useState('');
  const [showSignUpPass, setShowSignUpPass] = useState(false);
  const [showSignUpConfirm, setShowSignUpConfirm] = useState(false);

  const [signInEmail, setSignInEmail] = useState('');
  const [signInPass, setSignInPass] = useState('');
  const [showSignInPass, setShowSignInPass] = useState(false);

  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [googleWarning, setGoogleWarning] = useState('');

  // Forgot Password modal
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetStatus, setResetStatus] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  // ---------------- STEP 2: DETAILED SELLER FORM ----------------
  const [confirmedAccount, setConfirmedAccount] = useState(false);
  const [checkingRequest, setCheckingRequest] = useState(false);
  const [existingRequest, setExistingRequest] = useState<SellerRequest | null>(null);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [storeName, setStoreName] = useState('');
  const [storeSlug, setStoreSlug] = useState('');
  const safeCategories = safeArray(categories);
  const [storeCategory, setStoreCategory] = useState(safeCategories[0]?.name || 'Electronics');
  const [country, setCountry] = useState(defaultCountryName);
  const [province, setProvince] = useState(() => getProvincesForCountry(defaultCountryName)[0]?.name || '');
  const [city, setCity] = useState(() => getProvincesForCountry(defaultCountryName)[0]?.cities[0] || '');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [cnicNumber, setCnicNumber] = useState('');
  const [cnicFrontUrl, setCnicFrontUrl] = useState('');
  const [cnicBackUrl, setCnicBackUrl] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');

  const [bankName, setBankName] = useState('');
  const [accountTitle, setAccountTitle] = useState('');
  const [ibanOrAccount, setIbanOrAccount] = useState('');
  const [jazzCashEasypaisa, setJazzCashEasypaisa] = useState('');
  const [confirmPhoneUpdate, setConfirmPhoneUpdate] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    if (firebaseUser) {
      setFullName((prev) => prev || userProfile?.displayName || firebaseUser.displayName || '');
      setPhone((prev) => prev || toInternationalPhone(userProfile?.phone) || '');
      setCheckingRequest(true);
      void (async () => {
        try {
          const snap = await getDocs(
            query(
              collection(db, 'seller_requests'),
              where('uid', '==', firebaseUser.uid),
              limit(1),
            ),
          );
          if (!active) return;
          if (!snap.empty) {
            setExistingRequest({
              ...(snap.docs[0].data() as SellerRequest),
              id: snap.docs[0].id,
            });
          } else {
            setExistingRequest(null);
          }
        } catch {
          if (active) setExistingRequest(null);
        } finally {
          if (active) setCheckingRequest(false);
        }
      })();
    } else {
      setExistingRequest(null);
      setConfirmedAccount(false);
      setSubmittedSuccess(false);
      setConfirmPhoneUpdate(false);
      setCheckingRequest(false);
    }
    return () => {
      active = false;
    };
  }, [firebaseUser, userProfile?.displayName, userProfile?.phone]);

  // ---------------- AUTH HANDLERS ----------------
  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    if (!signUpUsername.trim()) {
      setAuthError('Username is required.');
      return;
    }
    const step1PhoneCheck = validateAccountOrCheckoutPhone(signUpPhone, null, { required: false });
    if (signUpPhone.trim() && !step1PhoneCheck.valid) {
      setAuthError(step1PhoneCheck.error || 'Please enter a valid phone number.');
      return;
    }
    if (signUpPass.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }
    if (signUpPass !== signUpConfirm) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, signUpEmail.trim(), signUpPass);
      await updateProfile(cred.user, { displayName: signUpUsername.trim() });
      const now = new Date().toISOString();
      await setDoc(doc(db, 'users', cred.user.uid), {
        uid: cred.user.uid,
        displayName: signUpUsername.trim().slice(0, 120),
        email: signUpEmail.trim().toLowerCase().slice(0, 180),
        phone: step1PhoneCheck.normalized.slice(0, 32),
        role: 'buyer',
        roles: ['buyer'],
        isSeller: false,
        sellerStatus: 'none',
        pendingSeller: false,
        buyerWalletBalance: 0,
        sellerWalletBalance: 0,
        sellerHeldBalance: 0,
        createdAt: now,
        updatedAt: now,
      });
      await notifyAdminNewSellerRequest({
        uid: cred.user.uid,
        sellerName: signUpUsername.trim(),
        sellerEmail: signUpEmail.trim().toLowerCase(),
        source: 'onboarding_signup',
      });
      // Unified One Account flow: keep the new user signed in and advance straight to Step 2
      if (step1PhoneCheck.normalized) {
        setPhone((prev) => prev || step1PhoneCheck.normalized);
      }
      setSignUpPass('');
      setSignUpConfirm('');
      setConfirmedAccount(true);
      showToast('Account created! Complete your Seller application below.', 'success');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/email-already-in-use') {
        setAuthError('This email is already registered. Please sign in to apply with your existing account.');
        setAuthTab('signin');
        setSignInEmail(signUpEmail.trim());
      } else if (code === 'auth/invalid-email') {
        setAuthError('Please enter a valid email address.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Could not create account.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    const identifier = signInEmail.trim();
    if (!identifier || !signInPass) {
      setAuthError('Please enter your email and password.');
      return;
    }
    if (!identifier.includes('@')) {
      setAuthError('Please sign in with the email address linked to your account.');
      return;
    }
    setAuthLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, identifier, signInPass);
      const user = cred.user;
      const uSnap = await getDoc(doc(db, 'users', user.uid)).catch(() => null);
      const prof = uSnap && uSnap.exists() ? (uSnap.data() as UserProfile) : null;
      const visibility = resolveSellerVisibility({
        isSeller: prof?.isSeller,
        sellerStatus: prof?.sellerStatus,
        pendingSeller: prof?.pendingSeller,
        profileRole: prof?.role || null,
        profileRoles: prof?.roles || null,
      });

      if (visibility.isSellerApproved) {
        showToast('Welcome back! Redirecting to your Seller Dashboard.', 'success');
        switchMode('seller');
      } else {
        // Existing buyers proceed directly to Step 2 Seller Application without error or logout
        setConfirmedAccount(true);
        showToast('Signed in! Complete your Seller application below.', 'success');
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setAuthError('Incorrect email or password.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Sign in failed. Please try again.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleOptionalGoogle = async () => {
    setGoogleWarning('');
    try {
      await loginWithGoogle('seller', authTab === 'signup' ? 'signup' : 'login');
    } catch {
      setGoogleWarning('Google sign-in is unavailable right now. Please use Email & Password above.');
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetStatus('');
    if (!resetEmail.trim()) {
      setResetStatus('Please enter your email address.');
      return;
    }
    setResetLoading(true);
    try {
      await sendPasswordResetEmail(auth, resetEmail.trim());
      setResetStatus('Password reset link sent! Check your email inbox.');
    } catch (err) {
      setResetStatus(
        err instanceof Error ? err.message : 'Could not send reset email. Check the address.',
      );
    } finally {
      setResetLoading(false);
    }
  };

  const availableProvinces = getProvincesForCountry(country);
  const idMeta = getCountryIdMeta(country);
  const isPakistanSeller = findCountryDataExact(country)?.code === 'PK';

  // ---------------- SELLER FORM SUBMIT ----------------
  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (hasSellerRole || sellerStatus === 'approved') {
      showToast('Your seller store is already approved.', 'info');
      switchMode('seller');
      return;
    }
    if (
      !storeName.trim() ||
      !fullName.trim() ||
      !phone.trim() ||
      !country.trim() ||
      (availableProvinces.length > 0 && !province.trim()) ||
      !city.trim() ||
      !businessAddress.trim()
    ) {
      showToast('Please fill all required fields marked with *.', 'error');
      return;
    }
    if (storeName.trim().length < 2) {
      showToast('Store name must be at least 2 characters.', 'error');
      return;
    }
    const phoneCheck = validateAccountOrCheckoutPhone(phone, country);
    if (!phoneCheck.valid) {
      showToast(phoneCheck.error || 'Please enter a valid phone number.', 'error');
      return;
    }
    const needsPhoneConfirmation = shouldConfirmPhoneOverwrite(
      userProfile?.phone,
      phoneCheck.normalized,
    );
    if (needsPhoneConfirmation && !confirmPhoneUpdate) {
      showToast('Please confirm updating your existing saved phone number before submitting.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const slug =
        (storeSlug.trim() || storeName.trim())
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '') || `store-${firebaseUser.uid.slice(0, 6)}`;
      const reqId = `REQ-${firebaseUser.uid.slice(0, 10)}-${Date.now().toString().slice(-5)}`;

      // Preserve existing sellerId if this user already owns a seller storefront doc
      const existingStoresSnap = await getDocs(
        query(collection(db, 'sellers'), where('ownerId', '==', firebaseUser.uid), limit(5)),
      ).catch(() => null);
      const existingStores = existingStoresSnap
        ? existingStoresSnap.docs.map((d) => d.data() as SellerStore)
        : [];
      const approvedExisting = existingStores.find((s) => s.status === 'approved');
      if (approvedExisting) {
        showToast('Your existing seller store is already approved.', 'info');
        updateSellerLocal(approvedExisting);
        switchMode('seller');
        return;
      }
      const preservedStore = existingStores[0] || null;
      const sellerId =
        preservedStore?.sellerId ||
        userProfile?.sellerId ||
        `seller-${firebaseUser.uid.slice(0, 12)}`;

      const cleanLogo = cleanPlainString(logoUrl);
      const cleanBanner = cleanPlainString(bannerUrl);
      const cleanCnicFrontUrl = cleanPlainString(cnicFrontUrl);
      const cleanCnicBackUrl = cleanPlainString(cnicBackUrl);

      const requestDoc: SellerRequest = {
        id: cleanPlainString(reqId),
        uid: cleanPlainString(firebaseUser.uid),
        username: cleanPlainString(
          userProfile?.displayName || firebaseUser.displayName || fullName,
        ),
        email: cleanPlainString(firebaseUser.email || ''),
        status: 'pending',
        store: {
          storeName: cleanPlainString(storeName),
          slug: cleanPlainString(slug),
          category: cleanPlainString(storeCategory),
          country: cleanPlainString(country),
          ...(province.trim() ? { province: cleanPlainString(province) } : {}),
          city: cleanPlainString(city),
          tagline: cleanPlainString(tagline) || 'Independent Seller on ABBASIHUB',
          description: cleanPlainString(description) || 'Quality products delivered worldwide.',
          logo: cleanLogo,
          banner: cleanBanner,
        },
        verification: {
          fullName: cleanPlainString(fullName),
          phone: cleanPlainString(phoneCheck.normalized),
          businessName: cleanPlainString(businessName) || cleanPlainString(storeName),
          country: cleanPlainString(country),
          ...(province.trim() ? { province: cleanPlainString(province) } : {}),
          city: cleanPlainString(city),
          businessAddress: cleanPlainString(businessAddress),
          cnicNumber: cleanPlainString(cnicNumber),
          cnicFrontUrl: cleanCnicFrontUrl,
          cnicBackUrl: cleanCnicBackUrl,
        },
        payout: {
          bankName: cleanPlainString(bankName),
          accountTitle: cleanPlainString(accountTitle),
          ibanOrAccount: cleanPlainString(ibanOrAccount),
          jazzCashEasypaisa: cleanPlainString(jazzCashEasypaisa),
        },
        adminNote: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const publicStore: SellerStore = {
        sellerId,
        ownerId: firebaseUser.uid,
        storeName: storeName.trim().slice(0, 120),
        slug,
        tagline: (tagline.trim() || 'Independent Seller on ABBASIHUB').slice(0, 180),
        description: (description.trim() || 'Quality products delivered worldwide.').slice(0, 1000),
        city: cleanPlainString(city).slice(0, 80),
        ...(province.trim() ? { province: cleanPlainString(province).slice(0, 80) } : {}),
        country: (cleanPlainString(country) || defaultCountryName).slice(0, 60),
        logoColor: preservedStore?.logoColor || 'bg-[#0B5ED7]',
        bannerStyle: preservedStore?.bannerStyle || 'from-[#0A3A82] via-[#0B5ED7] to-[#3B82F6]',
        logo: cleanLogo.slice(0, 300000),
        banner: cleanBanner.slice(0, 300000),
        status: 'pending',
        rating: preservedStore?.rating ?? 0,
        reviewCount: preservedStore?.reviewCount ?? 0,
        totalProducts: preservedStore?.totalProducts ?? 0,
        totalSales: preservedStore?.totalSales ?? 0,
        commissionRate: preservedStore?.commissionRate ?? 10,
        followersCount: preservedStore?.followersCount ?? 0,
        policies: preservedStore?.policies || '7-day easy replacement policy.',
        createdAt: preservedStore?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      await setDoc(doc(db, 'seller_requests', reqId), requestDoc);
      // Unified One Account model: retain Buyer role & wallets while Admin reviews seller profile
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        role: 'buyer',
        pendingSeller: true,
        isSeller: false,
        sellerStatus: 'pending',
        updatedAt: nowIso,
      }).catch(() => {});
      if ((!userProfile?.phone || (needsPhoneConfirmation && confirmPhoneUpdate)) && phoneCheck.normalized) {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          phone: phoneCheck.normalized.slice(0, 32),
          updatedAt: nowIso,
        }).catch(() => {});
      }
      // Write pending storefront doc cleanly without creating duplicate stores
      await setDoc(doc(db, 'sellers', sellerId), publicStore, { merge: true }).catch(() => {});

      void notifyAdminNewSellerRequest({
        uid: firebaseUser.uid,
        sellerName: cleanPlainString(fullName) || userProfile?.displayName || firebaseUser.displayName || cleanPlainString(storeName),
        sellerEmail: firebaseUser.email || '',
        storeName: cleanPlainString(storeName),
        source: 'seller_application',
      });

      updateSellerLocal(publicStore);
      setExistingRequest(requestDoc);
      setSubmittedSuccess(true);
      showToast('Your Seller Application Submitted, Admin Will Verify Soon', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit seller application.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // STEP 1: SHOW AUTH ONLY (DO NOT SHOW SELLER FORM BEFORE LOGIN)
  // =========================================================================
  if (!firebaseUser) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-10">
        <div className="bg-gradient-to-r from-[#0A3A82] to-[#0B5ED7] rounded-2xl p-6 text-white mb-6">
          <div className="flex items-center gap-3 mb-2">
            {config.header.logoImage ? (
              <img
                src={config.header.logoImage}
                alt={config.header.logoText || 'ABBASIHUB'}
                className="w-11 h-11 rounded-xl object-cover bg-white border border-white/25 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Store className="w-5 h-5" />
              </div>
            )}
            <h1 className="font-display font-extrabold text-xl sm:text-2xl">Become an {config.header.logoText || 'ABBASIHUB'} Seller</h1>
          </div>
          <p className="text-xs sm:text-sm text-blue-100">
            Step 1 of 2: Create your seller account or sign in to continue to the seller application form.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-5">
          {/* Tabs: Sign Up / Sign In */}
          <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setAuthTab('signup');
                setAuthError('');
                setAuthSuccess('');
              }}
              className={`h-9 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                authTab === 'signup' ? 'bg-white text-[#0B5ED7] shadow-2xs' : 'text-slate-600'
              }`}
            >
              Sign Up
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('signin');
                setAuthError('');
              }}
              className={`h-9 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                authTab === 'signin' ? 'bg-white text-[#0B5ED7] shadow-2xs' : 'text-slate-600'
              }`}
            >
              Sign In
            </button>
          </div>

          {authSuccess && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              {authSuccess}
            </div>
          )}
          {authError && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {authError}
            </div>
          )}

          {authTab === 'signup' ? (
            <form onSubmit={handleSignUp} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Username *</label>
                <input
                  required
                  value={signUpUsername}
                  onChange={(e) => setSignUpUsername(e.target.value)}
                  placeholder="e.g. MargallaTech"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={signUpEmail}
                  onChange={(e) => setSignUpEmail(e.target.value)}
                  placeholder="seller@example.com"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                />
              </div>
              <PhoneNumberInput
                id="seller-signup-phone"
                label="Phone Number (Optional)"
                value={signUpPhone}
                onChange={setSignUpPhone}
                required={false}
                compact
              />
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password *</label>
                <div className="relative">
                  <input
                    type={showSignUpPass ? 'text' : 'password'}
                    required
                    value={signUpPass}
                    onChange={(e) => setSignUpPass(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full h-10 pl-3 pr-10 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignUpPass((v) => !v)}
                    aria-label="Toggle password visibility"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showSignUpPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password *</label>
                <div className="relative">
                  <input
                    type={showSignUpConfirm ? 'text' : 'password'}
                    required
                    value={signUpConfirm}
                    onChange={(e) => setSignUpConfirm(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full h-10 pl-3 pr-10 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignUpConfirm((v) => !v)}
                    aria-label="Toggle confirm password visibility"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showSignUpConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full h-11 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {authLoading ? 'Creating Account...' : 'Create Account'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSignIn} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Username / Email *</label>
                <input
                  required
                  value={signInEmail}
                  onChange={(e) => setSignInEmail(e.target.value)}
                  placeholder="Enter your email"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">Password *</label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(signInEmail.includes('@') ? signInEmail : '');
                      setResetStatus('');
                      setForgotOpen(true);
                    }}
                    className="text-[11px] font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showSignInPass ? 'text' : 'password'}
                    required
                    value={signInPass}
                    onChange={(e) => setSignInPass(e.target.value)}
                    placeholder="Enter password"
                    className="w-full h-10 pl-3 pr-10 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignInPass((v) => !v)}
                    aria-label="Toggle password visibility"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showSignInPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full h-11 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {authLoading ? 'Signing In...' : 'Sign In'}
              </button>

              <div className="flex items-center gap-3 py-1">
                <span className="h-px bg-slate-200 flex-1" />
                <span className="text-[11px] font-semibold text-slate-400">OR</span>
                <span className="h-px bg-slate-200 flex-1" />
              </div>

              <button
                type="button"
                onClick={() => void handleOptionalGoogle()}
                className="w-full h-10 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                Continue with Google (Optional)
              </button>
              {googleWarning && (
                <p className="text-[11px] text-amber-700 text-center">{googleWarning}</p>
              )}
            </form>
          )}
        </div>

        {/* Forgot Password Modal */}
        {forgotOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-base text-slate-900">Reset Password</h2>
                <button
                  type="button"
                  onClick={() => setForgotOpen(false)}
                  className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600">
                Enter your seller email address and we&apos;ll send you a password reset link.
              </p>
              <form onSubmit={handlePasswordReset} className="space-y-3">
                <input
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="seller@example.com"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                />
                {resetStatus && (
                  <p className="text-xs font-medium text-[#0B5ED7]">{resetStatus}</p>
                )}
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="w-full h-10 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {resetLoading ? 'Sending...' : 'Send Reset Link'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // LOADING CHECK FOR EXISTING SELLER REQUEST
  // =========================================================================
  if (checkingRequest) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-sm text-slate-600">
          Checking your seller application status...
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUBMITTED / EXISTING APPLICATION STATUS (OR ALREADY APPROVED)
  // =========================================================================
  const isApprovedSeller = hasSellerRole;

  if (submittedSuccess || existingRequest || isApprovedSeller || sellerStatus === 'rejected') {
    const status = isApprovedSeller
      ? 'approved'
      : existingRequest?.status || (sellerStatus === 'rejected' ? 'rejected' : 'pending');
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto ${
              status === 'approved'
                ? 'bg-emerald-50 text-emerald-600'
                : status === 'rejected'
                  ? 'bg-red-50 text-red-600'
                  : 'bg-amber-50 text-amber-600'
            }`}
          >
            {status === 'approved' ? (
              <CheckCircle2 className="w-8 h-8" />
            ) : status === 'rejected' ? (
              <XCircle className="w-8 h-8" />
            ) : (
              <Clock className="w-8 h-8" />
            )}
          </div>
          <div className="flex justify-center">
            <span
              className={`px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wide ${
                status === 'approved'
                  ? 'bg-emerald-100 text-emerald-700'
                  : status === 'rejected'
                    ? 'bg-red-100 text-red-700'
                    : 'bg-amber-100 text-amber-700'
              }`}
            >
              {status}
            </span>
          </div>
          <h1 className="font-display font-extrabold text-2xl text-slate-900">
            {status === 'approved'
              ? 'Your Seller Account is Approved!'
              : status === 'rejected'
                ? 'Application Rejected'
                : 'Your Application is Under Review'}
          </h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {status === 'approved'
              ? `Congratulations! ${existingRequest?.store?.storeName || 'Your store'} is now active. Open your Seller Dashboard to add products and manage orders.`
              : status === 'rejected'
                ? 'Your seller application was not approved by Admin.'
                : 'Admin will verify your details soon. You will get access after approval.'}
          </p>
          {status === 'rejected' && existingRequest?.adminNote && (
            <div className="max-w-md mx-auto rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-left text-xs text-red-800">
              <div className="font-bold mb-1">Admin Reason:</div>
              <div>{existingRequest.adminNote}</div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {status === 'approved' && (
              <button
                onClick={() => switchMode('seller')}
                className="h-10 px-5 rounded-lg bg-[#0B1F3A] hover:bg-[#102D55] text-white text-sm font-semibold cursor-pointer"
              >
                Open Seller Dashboard
              </button>
            )}
            <button
              onClick={() => switchMode('buyer')}
              className="h-10 px-5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-semibold cursor-pointer"
            >
              Switch to Buyer Mode
            </button>
            {status === 'rejected' && (
              <button
                type="button"
                onClick={async () => {
                  if (existingRequest?.id) {
                    await deleteDoc(doc(db, 'seller_requests', existingRequest.id)).catch(() => {});
                  }
                  setExistingRequest(null);
                  setSubmittedSuccess(false);
                  setStoreName('');
                  setStoreSlug('');
                  setStoreCategory(safeCategories[0]?.name || 'Electronics');
                  setCountry(defaultCountryName);
                  setProvince(getProvincesForCountry(defaultCountryName)[0]?.name || '');
                  setCity(getProvincesForCountry(defaultCountryName)[0]?.cities[0] || '');
                  setTagline('');
                  setDescription('');
                  setLogoUrl('');
                  setBannerUrl('');
                  setFullName('');
                  setPhone('');
                  setBusinessName('');
                  setCnicNumber('');
                  setCnicFrontUrl('');
                  setCnicBackUrl('');
                  setBusinessAddress('');
                  setBankName('');
                  setAccountTitle('');
                  setIbanOrAccount('');
                  setJazzCashEasypaisa('');
                  setConfirmedAccount(true);
                  showToast('Old rejected application cleared. Please submit a fresh application.', 'info');
                }}
                className="h-10 px-6 rounded-lg bg-[#0B1F3A] hover:bg-[#102D55] text-white text-sm font-semibold cursor-pointer"
              >
                Re-Apply as Seller
              </button>
            )}
            <button
              onClick={() => void logout()}
              className="h-10 px-5 rounded-lg border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Logout
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // ACCOUNT CONFIRMATION GATE (IF ALREADY LOGGED IN)
  // =========================================================================
  if (!confirmedAccount) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12">
        <div className="bg-gradient-to-r from-[#0A3A82] to-[#0B5ED7] rounded-2xl p-6 text-white mb-6">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <Store className="w-5 h-5" />
            </div>
            <h1 className="font-display font-extrabold text-xl sm:text-2xl">Become an ABBASIHUB Seller</h1>
          </div>
          <p className="text-xs sm:text-sm text-blue-100">
            Step 1 of 2: Confirm the account you want to register your seller storefront with.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#0B5ED7] flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Currently Signed In
            </p>
            <p className="text-sm font-bold text-slate-900 break-all">
              Signed in as {firebaseUser.email}
            </p>
          </div>
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => setConfirmedAccount(true)}
              className="w-full h-11 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-semibold cursor-pointer"
            >
              Continue as {firebaseUser.email}
            </button>
            <button
              type="button"
              onClick={() => switchMode('buyer')}
              className="w-full h-10 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-[#0B5ED7] text-xs font-semibold cursor-pointer"
            >
              Back to Buyer Mode
            </button>
            <button
              type="button"
              onClick={async () => {
                await signOut(auth);
                setConfirmedAccount(false);
                setAuthTab('signin');
                setAuthError('');
                setAuthSuccess('');
                showToast('Signed out. You can sign in with another account.', 'info');
              }}
              className="w-full h-10 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Switch Account / Logout
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STEP 2: DETAILED SELLER FORM (ONLY AFTER SIGN IN)
  // =========================================================================
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
      <div className="bg-gradient-to-r from-[#0A3A82] to-[#0B5ED7] rounded-2xl p-6 text-white mb-6">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
            <Store className="w-5 h-5" />
          </div>
          <h1 className="font-display font-extrabold text-2xl">Become an ABBASIHUB Seller</h1>
        </div>
        <p className="text-sm text-blue-100">
          Step 2 of 2: Complete your storefront, identity verification, and payout details. Signed in as{' '}
          <strong className="text-white">{firebaseUser.email}</strong>.
        </p>
      </div>

      <form onSubmit={handleSubmitForm} className="bg-white rounded-2xl border border-slate-200/80 p-6 space-y-6">
        {/* 1. Storefront Details */}
        <div>
          <h2 className="font-display font-bold text-base text-slate-900 mb-3">
            1. Storefront Details (Public)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Store Name *</label>
              <input
                required
                value={storeName}
                onChange={(e) => {
                  setStoreName(e.target.value);
                  if (!storeSlug) {
                    setStoreSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
                  }
                }}
                placeholder="e.g. Margalla Electronics"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Store Slug</label>
              <input
                value={storeSlug}
                onChange={(e) => setStoreSlug(e.target.value)}
                placeholder="margalla-electronics"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Category</label>
              <select
                value={storeCategory}
                onChange={(e) => setStoreCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white outline-none focus:border-[#0B5ED7]"
              >
                {safeCategories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Store Tagline</label>
              <input
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Short headline for your storefront"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tell buyers what you sell..."
                className="w-full p-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <PhotoUploadField
              label="Store Logo"
              value={logoUrl}
              folder="logo"
              uid={firebaseUser.uid}
              onChange={setLogoUrl}
              onError={(msg) => showToast(msg, 'error')}
            />
            <PhotoUploadField
              label="Store Banner"
              value={bannerUrl}
              folder="banner"
              uid={firebaseUser.uid}
              onChange={setBannerUrl}
              onError={(msg) => showToast(msg, 'error')}
            />
          </div>
        </div>

        {/* 2. Verification Details */}
        <div className="pt-4 border-t border-slate-100">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck className="w-4 h-4 text-[#0B5ED7]" />
            <h2 className="font-display font-bold text-base text-slate-900">
              2. Verification Details (Private)
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <PhoneNumberInput
                id="seller-onboard-phone"
                label="Phone Number *"
                value={phone}
                onChange={(val) => {
                  setPhone(val);
                  setConfirmPhoneUpdate(false);
                }}
                required
                compact
              />
              {shouldConfirmPhoneOverwrite(userProfile?.phone, phone) && (
                <label className="mt-1.5 flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmPhoneUpdate}
                    onChange={(e) => setConfirmPhoneUpdate(e.target.checked)}
                    className="mt-0.5 accent-[#0B5ED7]"
                  />
                  <span>
                    Confirm updating your saved account phone ({formatPhoneForDisplay(userProfile?.phone)}) to this new number.
                  </span>
                </label>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Registered Business Name</label>
              <input
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{idMeta.fieldLabel}</label>
              <input
                value={cnicNumber}
                onChange={(e) => setCnicNumber(e.target.value)}
                placeholder={idMeta.placeholder}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <InternationalLocationFields
              required
              idPrefix="seller-onboard"
              country={country}
              province={province}
              city={city}
              onChange={(next) => {
                setCountry(next.country);
                setProvince(next.province);
                setCity(next.city);
              }}
            />

            <PhotoUploadField
              label={idMeta.frontLabel}
              value={cnicFrontUrl}
              folder="cnic_front"
              uid={firebaseUser.uid}
              onChange={setCnicFrontUrl}
              onError={(msg) => showToast(msg, 'error')}
            />
            <PhotoUploadField
              label={idMeta.backLabel}
              value={cnicBackUrl}
              folder="cnic_back"
              uid={firebaseUser.uid}
              onChange={setCnicBackUrl}
              onError={(msg) => showToast(msg, 'error')}
            />
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Business Address *</label>
              <input
                required
                value={businessAddress}
                onChange={(e) => setBusinessAddress(e.target.value)}
                placeholder={getCountryAddressPlaceholder(country)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
          </div>
        </div>

        {/* 3. Payout Details */}
        <div className="pt-4 border-t border-slate-100">
          <div className="flex items-center gap-2 mb-3">
            <Wallet className="w-4 h-4 text-[#0B5ED7]" />
            <h2 className="font-display font-bold text-base text-slate-900">
              3. Payout Details (Private)
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bank Name</label>
              <input
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="e.g. HSBC, Chase, Emirates NBD, Meezan Bank"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Account Title</label>
              <input
                value={accountTitle}
                onChange={(e) => setAccountTitle(e.target.value)}
                placeholder="Account holder legal name"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Account Number / IBAN / Routing</label>
              <input
                value={ibanOrAccount}
                onChange={(e) => setIbanOrAccount(e.target.value)}
                dir="ltr"
                placeholder={getCountryIbanPlaceholder(country)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isPakistanSeller
                  ? 'JazzCash / Easypaisa / Mobile Wallet'
                  : 'Mobile Wallet / PayPal / Wise (Optional)'}
              </label>
              <input
                value={jazzCashEasypaisa}
                onChange={(e) => setJazzCashEasypaisa(e.target.value)}
                dir="ltr"
                placeholder={isPakistanSeller ? '+923001234567' : 'email@paypal.com or wallet phone'}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-11 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
        >
          {submitting ? 'Submitting Application...' : 'Submit Seller Application'}
        </button>
      </form>
    </div>
  );
};
