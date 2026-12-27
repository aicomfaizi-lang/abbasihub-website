import { AccountRole, AppMode, AppView, SellerStatus, UserRole } from '../types/marketplace';

/**
 * Account Role & Workspace Mode Routing:
 *   - Super Admin: role = 'super_admin' -> /admin ONLY
 *   - Authorized Seller: has approved seller store -> can access Seller Mode (/seller) AND switch to Buyer Mode without logout
 *   - Pending Seller: role = 'seller' / pending -> can view /become-seller status & Buyer Mode; blocked from Seller Dashboard operational features
 *   - Buyer: role = 'buyer' -> Buyer Mode ONLY (blocked from /seller; can register via /become-seller)
 */
export type PrimaryRole = 'super_admin' | 'seller' | 'buyer';

const ACTIVE_MODE_STORAGE_KEY = 'abbasihub_active_mode_v1';

export function getSavedActiveMode(uid?: string | null): AppMode | null {
  if (typeof window === 'undefined') return null;
  try {
    if (uid) {
      const perUser = localStorage.getItem(`${ACTIVE_MODE_STORAGE_KEY}_${uid}`);
      if (perUser === 'buyer' || perUser === 'seller') return perUser;
    }
    const fallback = localStorage.getItem(ACTIVE_MODE_STORAGE_KEY);
    if (fallback === 'buyer' || fallback === 'seller') return fallback;
  } catch {
    // ignore storage access issues
  }
  return null;
}

export function saveActiveModePreference(mode: AppMode, uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_MODE_STORAGE_KEY, mode);
    if (uid) {
      localStorage.setItem(`${ACTIVE_MODE_STORAGE_KEY}_${uid}`, mode);
    }
  } catch {
    // ignore storage access issues
  }
}

export function clearSavedActiveMode(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(ACTIVE_MODE_STORAGE_KEY);
  } catch {
    // ignore storage access issues
  }
}

const VIEW_TO_PATH: Record<AppView, string> = {
  home: '/',
  category: '/categories',
  product: '/product',
  'seller-store': '/store',
  cart: '/cart',
  checkout: '/checkout',
  'seller-onboarding': '/become-seller',
  'seller-dashboard': '/seller',
  'admin-dashboard': '/admin',
  account: '/wallet',
  videos: '/videos',
  'buyer-requests': '/mujhe-ye-chahiye',
  wishlist: '/wishlist',
  compare: '/compare',
  'track-order': '/track-order',
  support: '/support',
  settings: '/settings',
  login: '/login',
  signup: '/signup',
  'forgot-password': '/forgot-password',
};

const PATH_TO_VIEW: Array<[string, AppView]> = [
  ['/admin', 'admin-dashboard'],
  ['/seller', 'seller-dashboard'],
  ['/wallet', 'account'],
  ['/account', 'account'],
  ['/cart', 'cart'],
  ['/checkout', 'checkout'],
  ['/become-seller', 'seller-onboarding'],
  ['/seller-onboarding', 'seller-onboarding'],
  ['/categories', 'category'],
  ['/category', 'category'],
  ['/product', 'product'],
  ['/store', 'seller-store'],
  ['/videos', 'videos'],
  ['/mujhe-ye-chahiye', 'buyer-requests'],
  ['/buyer-requests', 'buyer-requests'],
  ['/wishlist', 'wishlist'],
  ['/compare', 'compare'],
  ['/track-order', 'track-order'],
  ['/support', 'support'],
  ['/settings', 'settings'],
  ['/login', 'login'],
  ['/signup', 'signup'],
  ['/forgot-password', 'forgot-password'],
];

export const BUYER_MODE_VIEWS = new Set<AppView>([
  'home',
  'category',
  'product',
  'seller-store',
  'cart',
  'checkout',
  'account',
  'videos',
  'buyer-requests',
  'wishlist',
  'compare',
  'track-order',
]);

export function pathToView(pathname: string): AppView {
  const clean = (pathname || '/').trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/') return 'home';
  for (const [prefix, view] of PATH_TO_VIEW) {
    if (clean === prefix || clean.startsWith(`${prefix}/`)) {
      return view;
    }
  }
  return 'home';
}

export function viewToPath(view: AppView): string {
  return VIEW_TO_PATH[view] || '/';
}

export function getInitialViewFromLocation(): AppView {
  if (typeof window === 'undefined') return 'home';
  return pathToView(window.location.pathname);
}

export function syncBrowserUrl(view: AppView, replace = false): void {
  if (typeof window === 'undefined') return;
  const target = viewToPath(view);
  if (window.location.pathname === target) return;
  try {
    if (replace) {
      window.history.replaceState({ view }, '', target);
    } else {
      window.history.pushState({ view }, '', target);
    }
  } catch {
    // Ignore history API restrictions in sandboxed environments
  }
}

export function resolveSellerVisibility(params: {
  isSeller?: boolean | null;
  sellerStatus?: SellerStatus | null;
  pendingSeller?: boolean | null;
  profileRole?: UserRole | null;
  profileRoles?: AccountRole[] | null;
  ownsApprovedSellerStore?: boolean;
}): { isSellerApproved: boolean; sellerStatus: SellerStatus } {
  const {
    isSeller,
    sellerStatus,
    pendingSeller,
    profileRole,
    profileRoles,
    ownsApprovedSellerStore,
  } = params;

  if (ownsApprovedSellerStore || (isSeller === true && sellerStatus === 'approved')) {
    return { isSellerApproved: true, sellerStatus: 'approved' };
  }

  if (sellerStatus === 'rejected') {
    return { isSellerApproved: false, sellerStatus: 'rejected' };
  }

  if (sellerStatus === 'pending' || pendingSeller || profileRole === 'pending_seller') {
    return { isSellerApproved: false, sellerStatus: 'pending' };
  }

  const hasExplicitFlag = typeof isSeller === 'boolean' || typeof sellerStatus === 'string';
  if (hasExplicitFlag) {
    return { isSellerApproved: false, sellerStatus: 'none' };
  }

  if (
    profileRole === 'approved_seller' ||
    (Array.isArray(profileRoles) && profileRoles.includes('seller'))
  ) {
    return { isSellerApproved: true, sellerStatus: 'approved' };
  }

  return { isSellerApproved: false, sellerStatus: 'none' };
}

export function resolveUserRoles(params: {
  hasSuperAdminClaim?: boolean;
  hasAdminClaim?: boolean;
  isAdminDoc?: boolean;
  isVerifiedSuperAdminEmail?: boolean;
  isKnownSuperAdminEmail?: boolean;
  profileRole?: UserRole | null;
  profileRoles?: AccountRole[] | null;
  isSeller?: boolean | null;
  sellerStatus?: SellerStatus | null;
  pendingSeller?: boolean | null;
  ownsApprovedSellerStore?: boolean;
}): AccountRole[] {
  const {
    hasSuperAdminClaim,
    hasAdminClaim,
    isAdminDoc,
    isVerifiedSuperAdminEmail,
    isKnownSuperAdminEmail,
    profileRole,
    profileRoles,
    isSeller,
    sellerStatus,
    pendingSeller,
    ownsApprovedSellerStore,
  } = params;

  // Super Admin is strictly SEPARATE — never buyer or seller.
  if (
    hasSuperAdminClaim ||
    hasAdminClaim ||
    isAdminDoc ||
    isVerifiedSuperAdminEmail ||
    isKnownSuperAdminEmail ||
    profileRole === 'super_admin' ||
    profileRole === 'admin' ||
    (Array.isArray(profileRoles) && profileRoles.includes('super_admin'))
  ) {
    return ['super_admin'];
  }

  // Unified Account Model: every non-admin account retains buyer capability by default.
  // Only approved sellers unlock the additional 'seller' role.
  const visibility = resolveSellerVisibility({
    isSeller,
    sellerStatus,
    pendingSeller,
    profileRole,
    profileRoles,
    ownsApprovedSellerStore,
  });

  if (visibility.isSellerApproved) {
    return ['buyer', 'seller'];
  }

  return ['buyer'];
}

export function resolvePrimaryRole(params: {
  hasSuperAdminClaim?: boolean;
  hasAdminClaim?: boolean;
  isAdminDoc?: boolean;
  isVerifiedSuperAdminEmail?: boolean;
  isKnownSuperAdminEmail?: boolean;
  profileRole?: UserRole | null;
  profileRoles?: AccountRole[] | null;
  isSeller?: boolean | null;
  sellerStatus?: SellerStatus | null;
  pendingSeller?: boolean | null;
  ownsSellerStore?: boolean;
  ownsApprovedSellerStore?: boolean;
}): PrimaryRole {
  const roles = resolveUserRoles({
    hasSuperAdminClaim: params.hasSuperAdminClaim,
    hasAdminClaim: params.hasAdminClaim,
    isAdminDoc: params.isAdminDoc,
    isVerifiedSuperAdminEmail: params.isVerifiedSuperAdminEmail,
    isKnownSuperAdminEmail: params.isKnownSuperAdminEmail,
    profileRole: params.profileRole,
    profileRoles: params.profileRoles,
    isSeller: params.isSeller,
    sellerStatus: params.sellerStatus,
    pendingSeller: params.pendingSeller,
    ownsApprovedSellerStore: params.ownsApprovedSellerStore ?? params.ownsSellerStore,
  });
  if (roles.includes('super_admin')) return 'super_admin';
  if (roles.includes('seller')) return 'seller';
  return 'buyer';
}

export function getDefaultViewForRole(role: PrimaryRole, mode?: AppMode): AppView {
  if (role === 'super_admin') return 'admin-dashboard';
  if (role === 'seller') {
    return mode === 'buyer' ? 'home' : 'seller-dashboard';
  }
  return 'home';
}

/**
 * Protects Admin & Seller routes while enabling authorized Sellers to seamlessly
 * switch between Buyer Mode and Seller Mode without logging out.
 */
export function getRoleGuardRedirect(
  targetView: AppView,
  roles: AccountRole[] | PrimaryRole,
  isSignedIn: boolean,
  sellerApproved?: boolean,
  sellerStatus?: SellerStatus | null,
): { redirectTo: AppView; message: string } | null {
  if (!isSignedIn) {
    if (targetView === 'seller-dashboard') {
      return {
        redirectTo: 'login',
        message: 'Please sign in with an authorized Seller account to access the Seller Dashboard.',
      };
    }
    return null;
  }

  const roleList: AccountRole[] = Array.isArray(roles)
    ? roles
    : roles === 'super_admin'
      ? ['super_admin']
      : roles === 'seller'
        ? ['buyer', 'seller']
        : ['buyer'];

  const isSuperAdmin = roleList.includes('super_admin');
  const isSeller = roleList.includes('seller');

  // Allow /admin ('admin-dashboard') to render Admin Login or Access Denied screen
  if (targetView === 'admin-dashboard') {
    return null;
  }

  if (isSuperAdmin) {
    return {
      redirectTo: 'admin-dashboard',
      message: 'Admins cannot access Buyer Wallet',
    };
  }

  // Protect Seller Dashboard route from unauthorized, pending, or rejected users
  if (targetView === 'seller-dashboard') {
    if (sellerStatus === 'pending' || (isSeller && sellerApproved === false)) {
      return {
        redirectTo: 'seller-onboarding',
        message: 'Your seller application is pending Admin approval before accessing Seller Mode.',
      };
    }
    if (sellerStatus === 'rejected') {
      return {
        redirectTo: 'seller-onboarding',
        message: 'Your seller application was rejected. Review feedback or re-apply.',
      };
    }
    if (!isSeller || sellerApproved === false) {
      return {
        redirectTo: 'home',
        message: 'Seller authorization required. Register as a seller to access the Seller Dashboard.',
      };
    }
    return null;
  }

  if (targetView === 'seller-onboarding' && isSeller && sellerApproved === true) {
    return {
      redirectTo: 'seller-dashboard',
      message: 'Your seller store is already approved.',
    };
  }

  if (targetView === 'login' || targetView === 'signup' || targetView === 'forgot-password') {
    if (isSeller && sellerApproved !== false) {
      return {
        redirectTo: 'seller-dashboard',
        message: 'You are already signed in to your account.',
      };
    }
    return {
      redirectTo: 'home',
      message: 'You are already signed in to your account.',
    };
  }

  // Signed-in authorized Sellers (switching to Buyer Mode) and Buyers are allowed on all Buyer views.
  return null;
}

export type BottomNavRole = 'buyer' | 'seller' | 'none';

export const BUYER_BOTTOM_NAV_IDS = [
  'home',
  'categories',
  'videos',
  'cart',
  'account',
] as const;

export const SELLER_BOTTOM_NAV_IDS = [
  'dashboard',
  'products',
  'add-product',
  'orders',
  'account',
] as const;

export function resolveBottomNavRole(params: {
  isAdmin: boolean;
  view: AppView;
  activeMode: AppMode;
  hasSellerRole: boolean;
}): BottomNavRole {
  const { isAdmin, view, activeMode, hasSellerRole } = params;
  if (isAdmin || view === 'admin-dashboard' || view === 'seller-onboarding') {
    return 'none';
  }
  if (view === 'seller-dashboard' || (activeMode === 'seller' && hasSellerRole)) {
    return 'seller';
  }
  return 'buyer';
}
