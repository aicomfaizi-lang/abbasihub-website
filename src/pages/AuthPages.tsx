import React, { useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  ShoppingBag,
  Store,
  User as UserIcon,
} from 'lucide-react';
import { auth, db, isSuperAdminEmail } from '../lib/firebase';
import { notifyAdminNewSellerRequest } from '../lib/sellerNotifications';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import {
  resolvePrimaryRole,
  resolveSellerVisibility,
  saveActiveModePreference,
} from '../lib/roleRouting';
import {
  PK_PHONE_RE,
  validateAccountOrCheckoutPhone,
} from '../lib/phoneValidation';
import { PhoneNumberInput } from '../components/PhoneNumberInput';
import { UserProfile } from '../types/marketplace';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const GoogleLogo: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

function formatAuthError(err: unknown, mode: 'login' | 'signup' | 'forgot'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  if (mode === 'signup') {
    if (code === 'auth/email-already-in-use') {
      return 'This Email is already registered, Please Login';
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.';
    }
    if (code === 'auth/weak-password') {
      return 'Password must be at least 6 characters.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password sign-up is not enabled yet in Firebase Console. Please enable it under Authentication > Sign-in method.';
    }
  }

  if (mode === 'login') {
    if (code === 'auth/user-not-found') {
      return 'No account found, Please Sign Up';
    }
    if (
      code === 'auth/wrong-password' ||
      code === 'auth/invalid-credential' ||
      code === 'auth/invalid-login-credentials'
    ) {
      return 'Incorrect Email or Password';
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many failed attempts. Please wait a few minutes or reset your password.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password login is not enabled yet in Firebase Console. Please enable it under Authentication > Sign-in method.';
    }
  }

  if (mode === 'forgot') {
    if (code === 'auth/user-not-found') {
      return 'No account found, Please Sign Up';
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.';
    }
  }

  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Something went wrong. Please try again.';
}

const AuthCardShell: React.FC<{
  title: string;
  subtitle: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, icon, children }) => {
  const { config } = useSiteConfig();
  return (
    <div className="max-w-md mx-auto px-4 py-8 sm:py-12">
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 sm:p-8 space-y-5">
        <div className="text-center space-y-2">
          <div
            className="w-12 h-12 rounded-xl text-white flex items-center justify-center mx-auto shadow-xs"
            style={{ backgroundColor: config.theme.mainColor || '#0B5ED7' }}
          >
            {icon || <ShoppingBag className="w-6 h-6" />}
          </div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900">
            {title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">{subtitle}</p>
        </div>
        {children}
      </div>
      <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
        <ShieldCheck className="w-3.5 h-3.5 text-[#0B5ED7]" />
        <span>Protected by ABBASIHUB Secure Account Verification</span>
      </div>
    </div>
  );
};

const OptionalGoogleSection: React.FC<{
  disabled?: boolean;
  portalRole: 'buyer' | 'seller';
  intent: 'login' | 'signup';
}> = ({ disabled, portalRole, intent }) => {
  const { loginWithGoogle } = useMarketplace();
  const [googleBusy, setGoogleBusy] = useState(false);

  const handleGoogle = async () => {
    setGoogleBusy(true);
    try {
      await loginWithGoogle(portalRole, intent);
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="relative flex items-center">
        <div className="flex-grow border-t border-slate-200" />
        <span className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          OR
        </span>
        <div className="flex-grow border-t border-slate-200" />
      </div>
      <button
        type="button"
        disabled={disabled || googleBusy}
        onClick={() => void handleGoogle()}
        className="w-full h-11 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
      >
        {googleBusy ? <Loader2 className="w-4 h-4 animate-spin text-slate-500" /> : <GoogleLogo />}
        <span>
          {intent === 'signup'
            ? `Continue with Google (${portalRole === 'seller' ? 'Seller' : 'Buyer'})`
            : `Continue with Google as ${portalRole === 'seller' ? 'Seller' : 'Buyer'}`}
        </span>
      </button>
    </div>
  );
};

// ============================================================================
// A) SIGN UP PAGE (/signup) — One Account, Unified Buyer + Optional Seller Profile
// ============================================================================
export const SignUpPage: React.FC = () => {
  const {
    navigate,
    showToast,
    authPortalRole,
    setAuthPortalRole,
    authErrorBanner,
    setAuthErrorBanner,
    consumePostLoginRedirect,
  } = useMarketplace();
  const { config } = useSiteConfig();

  const [selectedRole, setSelectedRole] = useState<'buyer' | 'seller'>(authPortalRole || 'buyer');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleRoleSelect = (role: 'buyer' | 'seller') => {
    setSelectedRole(role);
    setAuthPortalRole(role);
    setError('');
    setAuthErrorBanner(null);
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setAuthErrorBanner(null);

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const phoneCheck = validateAccountOrCheckoutPhone(phone, null, { required: false });

    if (cleanName.length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (phone.trim() && !phoneCheck.valid) {
      setError(phoneCheck.error || 'Please enter a valid phone number.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (!agreedTerms) {
      setError('Please agree to the Terms & Privacy Policy to continue.');
      return;
    }

    setSubmitting(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      const user = cred.user;
      await updateProfile(user, { displayName: cleanName }).catch(() => {});

      const now = new Date().toISOString();
      const profileDoc: UserProfile = {
        uid: user.uid,
        displayName: cleanName.slice(0, 120),
        email: cleanEmail,
        phone: phoneCheck.normalized.slice(0, 32),
        // Unified One Account model: every user gets buyer access by default;
        // Seller capability is unlocked only after Admin approves the seller application.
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
      };
      await setDoc(doc(db, 'users', user.uid), profileDoc, { merge: true });

      if (selectedRole === 'seller') {
        void notifyAdminNewSellerRequest({
          uid: user.uid,
          sellerName: cleanName,
          sellerEmail: cleanEmail,
          source: 'signup',
        });
        showToast('Account created! Complete your Seller application below.', 'success');
        navigate('seller-onboarding');
      } else {
        const redirectTarget = consumePostLoginRedirect();
        showToast('Welcome to AbbasiHub!', 'success');
        navigate(redirectTarget === 'checkout' ? 'checkout' : 'home');
      }
    } catch (err) {
      setError(formatAuthError(err, 'signup'));
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = error || authErrorBanner;

  return (
    <AuthCardShell
      title={selectedRole === 'seller' ? 'Create Seller Account' : 'Create Buyer Account'}
      subtitle={
        selectedRole === 'seller'
          ? 'Open your store on AbbasiHub. Dedicated Seller Center & Seller Wallet.'
          : 'Shop trusted products, track orders, and manage your Buyer Wallet.'
      }
      icon={selectedRole === 'seller' ? <Store className="w-6 h-6" /> : <ShoppingBag className="w-6 h-6" />}
    >
      {/* Unified One Account Selector */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleRoleSelect('buyer')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              selectedRole === 'buyer'
                ? 'border-[#0B5ED7] bg-[#EBF3FF] ring-2 ring-[#0B5ED7]/20'
                : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-slate-900">
              <ShoppingBag className={`w-4 h-4 ${selectedRole === 'buyer' ? 'text-[#0B5ED7]' : 'text-slate-500'}`} />
              <span>Join as Buyer</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">Shop, cart, orders &amp; Buyer Wallet</p>
          </button>

          <button
            type="button"
            onClick={() => handleRoleSelect('seller')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              selectedRole === 'seller'
                ? 'border-[#0B5ED7] bg-[#EBF3FF] ring-2 ring-[#0B5ED7]/20'
                : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-slate-900">
              <Store className={`w-4 h-4 ${selectedRole === 'seller' ? 'text-[#0B5ED7]' : 'text-slate-500'}`} />
              <span>Join as Seller</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">Add a store profile &amp; Seller Wallet</p>
          </button>
        </div>
        <p className="text-[11px] text-slate-500 text-center font-medium">
          One ABBASIHUB Account: every account has Buyer access by default and can add a Seller profile.
        </p>
      </div>

      {displayError && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{displayError}</span>
        </div>
      )}

      <form onSubmit={handleSignUp} className="space-y-3.5">
        <div>
          <label htmlFor="signup-name" className="block text-xs font-semibold text-slate-700 mb-1">
            Full Name *
          </label>
          <div className="relative">
            <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="signup-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Alex Morgan / Ali Hassan"
              className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 outline-none focus:border-[#0B5ED7] transition-colors"
            />
          </div>
        </div>

        <div>
          <label htmlFor="signup-email" className="block text-xs font-semibold text-slate-700 mb-1">
            Email *
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="signup-email"
              type="email"
              required
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 outline-none focus:border-[#0B5ED7] transition-colors"
            />
          </div>
        </div>

        <PhoneNumberInput
          id="signup-phone"
          label="Phone Number (Optional)"
          value={phone}
          onChange={setPhone}
          required={false}
        />

        <div>
          <label htmlFor="signup-password" className="block text-xs font-semibold text-slate-700 mb-1">
            Password (Min 6 Characters) *
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="signup-password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 outline-none focus:border-[#0B5ED7] transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="signup-confirm-password"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Confirm Password *
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="signup-confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 outline-none focus:border-[#0B5ED7] transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((v) => !v)}
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={agreedTerms}
            onChange={(e) => setAgreedTerms(e.target.checked)}
            className="mt-0.5 accent-[#0B5ED7] shrink-0"
          />
          <span>
            I agree to{' '}
            <button
              type="button"
              onClick={() => navigate('support')}
              className="text-[#0B5ED7] font-semibold hover:underline cursor-pointer"
            >
              Terms &amp; Privacy Policy
            </button>
          </span>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-11 rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-60"
          style={{ backgroundColor: config.theme.buttonColor || '#0B5ED7' }}
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>
            {submitting
              ? 'Creating Account...'
              : selectedRole === 'seller'
                ? 'Create Seller Account'
                : 'Create Buyer Account'}
          </span>
        </button>
      </form>

      <OptionalGoogleSection disabled={submitting} portalRole={selectedRole} intent="signup" />

      <div className="text-center text-xs text-slate-600 pt-1">
        Already have an account?{' '}
        <button
          type="button"
          onClick={() => navigate('login', { authRole: selectedRole })}
          className="font-bold text-[#0B5ED7] hover:underline cursor-pointer"
        >
          Login as {selectedRole === 'seller' ? 'Seller' : 'Buyer'}
        </button>
      </div>
    </AuthCardShell>
  );
};

// ============================================================================
// B) LOGIN PAGE (/login) — Buyer Login vs Seller Login
// ============================================================================
export const LoginPage: React.FC = () => {
  const {
    navigate,
    showToast,
    authPortalRole,
    setAuthPortalRole,
    authErrorBanner,
    setAuthErrorBanner,
    consumePostLoginRedirect,
  } = useMarketplace();
  const { config } = useSiteConfig();

  const [portal, setPortal] = useState<'buyer' | 'seller'>(authPortalRole || 'buyer');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    setPortal(authPortalRole || 'buyer');
  }, [authPortalRole]);

  const switchPortal = (nextPortal: 'buyer' | 'seller') => {
    setPortal(nextPortal);
    setAuthPortalRole(nextPortal);
    setError('');
    setAuthErrorBanner(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setAuthErrorBanner(null);

    const cleanId = identifier.trim();
    if (!cleanId) {
      setError('Please enter your email address.');
      return;
    }
    if (!EMAIL_RE.test(cleanId)) {
      if (PK_PHONE_RE.test(cleanId.replace(/\s+/g, ''))) {
        setError('Please enter your registered email address to sign in (or reset your password below).');
      } else {
        setError('Please enter a valid email address.');
      }
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence,
      ).catch(() => {});

      const cred = await signInWithEmailAndPassword(auth, cleanId.toLowerCase(), password);
      const user = cred.user;

      // Verify exact account role from Firestore & custom claims
      let isAdminDoc = false;
      let hasSuperAdminClaim = false;
      let hasAdminClaim = false;
      let prof: UserProfile | null = null;
      const [tokenResult, uSnap, aSnap] = await Promise.all([
        user.getIdTokenResult().catch(() => null),
        getDoc(doc(db, 'users', user.uid)).catch(() => null),
        getDoc(doc(db, 'admins', user.uid)).catch(() => null),
      ]);
      const aData = aSnap && aSnap.exists() ? (aSnap.data() as { role?: string; active?: boolean }) : null;
      const isDeactivatedAdmin = Boolean(aData && aData.active === false);
      if (!isDeactivatedAdmin && tokenResult?.claims) {
        hasSuperAdminClaim = tokenResult.claims.super_admin === true;
        hasAdminClaim = tokenResult.claims.admin === true;
      }
      if (aData && aData.active !== false) {
        const validAdminRoles = new Set([
          'super_admin',
          'admin',
          'operations_admin',
          'product_manager',
          'order_manager',
          'finance_manager',
          'support_manager',
        ]);
        isAdminDoc = validAdminRoles.has(aData.role || '');
      }
      if (uSnap && uSnap.exists()) {
        prof = uSnap.data() as UserProfile;
      }

      const sellerVis = resolveSellerVisibility({
        isSeller: prof?.isSeller,
        sellerStatus: prof?.sellerStatus,
        pendingSeller: prof?.pendingSeller,
        profileRole: prof?.role || null,
        profileRoles: prof?.roles || null,
      });
      const isApprovedSeller = sellerVis.isSellerApproved;
      const resolvedPrimary = resolvePrimaryRole({
        hasSuperAdminClaim,
        hasAdminClaim,
        isAdminDoc,
        isKnownSuperAdminEmail: isSuperAdminEmail(user.email),
        profileRole: prof?.role || null,
        profileRoles: prof?.roles || null,
        isSeller: prof?.isSeller,
        sellerStatus: prof?.sellerStatus,
        pendingSeller: prof?.pendingSeller,
      });

      const pendingRedirect = consumePostLoginRedirect();
      if (resolvedPrimary === 'super_admin') {
        showToast('Login Successful!', 'success');
        navigate('admin-dashboard');
      } else if (portal === 'buyer') {
        saveActiveModePreference('buyer', user.uid);
        showToast('Login Successful!', 'success');
        navigate(pendingRedirect === 'checkout' ? 'checkout' : 'home');
      } else if (portal === 'seller') {
        if (isApprovedSeller) {
          saveActiveModePreference('seller', user.uid);
          showToast('Welcome back to Seller Center!', 'success');
          navigate('seller-dashboard');
        } else {
          // Existing buyer signing into Seller Portal proceeds seamlessly to Seller application/status without error or logout
          saveActiveModePreference('buyer', user.uid);
          if (sellerVis.sellerStatus === 'pending') {
            showToast('Your seller application is pending Admin approval.', 'info');
          } else if (sellerVis.sellerStatus === 'rejected') {
            showToast('Your previous seller application was rejected. Review feedback or re-apply.', 'info');
          } else {
            showToast('Signed in! Complete your Seller application below.', 'success');
          }
          navigate('seller-onboarding');
        }
      } else {
        saveActiveModePreference('buyer', user.uid);
        showToast('Login Successful!', 'success');
        navigate(pendingRedirect === 'checkout' ? 'checkout' : 'home');
      }
    } catch (err) {
      setError(formatAuthError(err, 'login'));
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = error || authErrorBanner;

  return (
    <AuthCardShell
      title={portal === 'seller' ? 'Seller Center Login' : 'Buyer Account Login'}
      subtitle={
        portal === 'seller'
          ? 'Sign in with your Seller email to manage products, orders, and Seller Wallet.'
          : 'Sign in with your Buyer email to shop, track orders, and access Buyer Wallet.'
      }
      icon={portal === 'seller' ? <Store className="w-6 h-6" /> : <ShoppingBag className="w-6 h-6" />}
    >
      {/* Buyer Login | Seller Login Portal Switcher */}
      <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
        <button
          type="button"
          onClick={() => switchPortal('buyer')}
          className={`h-10 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            portal === 'buyer' ? 'bg-white text-[#0B5ED7] shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>Login as Buyer</span>
        </button>
        <button
          type="button"
          onClick={() => switchPortal('seller')}
          className={`h-10 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            portal === 'seller' ? 'bg-white text-[#0B5ED7] shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Store className="w-4 h-4" />
          <span>Login as Seller</span>
        </button>
      </div>

      {displayError && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{displayError}</span>
        </div>
      )}

      <form onSubmit={handleLogin} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 mb-1">
            {portal === 'seller' ? 'Seller Email *' : 'Buyer Email *'}
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-email"
              type="text"
              required
              dir="ltr"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={portal === 'seller' ? 'seller@example.com' : 'buyer@example.com'}
              className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 outline-none focus:border-[#0B5ED7] transition-colors"
            />
          </div>
        </div>

        <div>
          <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 mb-1">
            Password *
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 outline-none focus:border-[#0B5ED7] transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="accent-[#0B5ED7]"
            />
            <span>Remember Me</span>
          </label>
          <button
            type="button"
            onClick={() => navigate('forgot-password')}
            className="font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
          >
            Forgot Password?
          </button>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-11 rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-60"
          style={{ backgroundColor: config.theme.buttonColor || '#0B5ED7' }}
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>
            {submitting
              ? 'Signing In...'
              : portal === 'seller'
                ? 'Login as Seller'
                : 'Login as Buyer'}
          </span>
        </button>
      </form>

      <OptionalGoogleSection disabled={submitting} portalRole={portal} intent="login" />

      <div className="text-center text-xs text-slate-600 pt-1">
        Don&apos;t have a {portal === 'seller' ? 'Seller' : 'Buyer'} account?{' '}
        <button
          type="button"
          onClick={() => navigate('signup', { authRole: portal })}
          className="font-bold text-[#0B5ED7] hover:underline cursor-pointer"
        >
          Join as {portal === 'seller' ? 'Seller' : 'Buyer'}
        </button>
      </div>
    </AuthCardShell>
  );
};

// ============================================================================
// C) FORGOT PASSWORD PAGE (/forgot-password)
// ============================================================================
export const ForgotPasswordPage: React.FC = () => {
  const { navigate } = useMarketplace();
  const { config } = useSiteConfig();

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setSent(true);
    } catch (err) {
      setError(formatAuthError(err, 'forgot'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCardShell
      title="Forgot Password?"
      subtitle="Enter your Email, we will send you a reset link"
    >
      {sent ? (
        <div className="space-y-4 text-center">
          <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-900">
            Reset Link sent to your Email, Please check Inbox / Spam
          </div>
          <button
            type="button"
            onClick={() => navigate('login')}
            className="w-full h-11 rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            style={{ backgroundColor: config.theme.buttonColor || '#0B5ED7' }}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Login</span>
          </button>
        </div>
      ) : (
        <>
          {error && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="forgot-email" className="block text-xs font-semibold text-slate-700 mb-1">
                Email *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="forgot-email"
                  type="email"
                  required
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 outline-none focus:border-[#0B5ED7] transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: config.theme.buttonColor || '#0B5ED7' }}
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{submitting ? 'Sending...' : 'Send Reset Link'}</span>
            </button>
          </form>

          <div className="text-center pt-1">
            <button
              type="button"
              onClick={() => navigate('login')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B5ED7] hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Login</span>
            </button>
          </div>
        </>
      )}
    </AuthCardShell>
  );
};
