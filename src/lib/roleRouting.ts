import { AccountRole, AppMode, AppView, SellerStatus, UserRole } from '../types/marketplace';

/**
 * Dual-role model with strict Seller visibility:
 *   - Super Admin: roles = ['super_admin'] ONLY -> /admin ONLY (cannot be buyer or seller)
 *   - Buyer:       isSeller = false, sellerStatus = 'none' -> Buyer Mode ONLY (NO Seller Mode/Wallet)
 *   - Pending:     isSeller = false, sellerStatus = 'pending' -> Buyer Mode + Pending Banner ONLY
 *   - Dual Role:   isSeller = true AND sellerStatus = 'approved' -> roles = ['buyer', 'seller']
 *                  Default mode after login = 'buyer'. Can toggle [ Buyer Mode | Seller Mode ].
 */
export type PrimaryRole = 'super_admin' | 'seller' | 'buyer';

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
  ['/wishlist', 'wishlist'],
  ['/compare', 'compare'],
  ['/track-order', 'track-order'],
  ['/support', 'support'],
  ['/settings', 'settings'],
  ['/login', 'login'],
  ['/signup', 'signup'],
  ['/forgot-password', 'forgot-password'],
];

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

  const hasExplicitFlag = typeof isSeller === 'boolean' || typeof sellerStatus === 'string';
  if (hasExplicitFlag) {
    if (isSeller === true && sellerStatus === 'approved') {
      return { isSellerApproved: true, sellerStatus: 'approved' };
    }
    if (sellerStatus === 'pending' || pendingSeller || profileRole === 'pending_seller') {
      return { isSellerApproved: false, sellerStatus: 'pending' };
    }
    return { isSellerApproved: false, sellerStatus: 'none' };
  }

  // Legacy fallback only for old user docs that do not yet store isSeller/sellerStatus
  if (
    ownsApprovedSellerStore ||
    profileRole === 'approved_seller' ||
    profileRole === 'seller' ||
    (Array.isArray(profileRoles) && profileRoles.includes('seller'))
  ) {
    return { isSellerApproved: true, sellerStatus: 'approved' };
  }

  if (pendingSeller || profileRole === 'pending_seller') {
    return { isSellerApproved: false, sellerStatus: 'pending' };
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
  // Default landing/primary role for dual-role users is 'buyer' (Buyer Mode).
  return 'buyer';
}

export function getDefaultViewForRole(role: PrimaryRole, mode: AppMode = 'buyer'): AppView {
  if (role === 'super_admin') return 'admin-dashboard';
  if (mode === 'seller') return 'seller-dashboard';
  return 'home';
}

/**
 * Returns a forced redirect target + user-facing message when a signed-in user
 * tries to access a view that their role array does not permit.
 */
export function getRoleGuardRedirect(
  targetView: AppView,
  roles: AccountRole[] | PrimaryRole,
  isSignedIn: boolean,
): { redirectTo: AppView; message: string } | null {
  if (!isSignedIn) return null;

  const roleList: AccountRole[] = Array.isArray(roles)
    ? roles
    : roles === 'super_admin'
      ? ['super_admin']
      : roles === 'seller'
        ? ['buyer', 'seller']
        : ['buyer'];

  const isSuperAdmin = roleList.includes('super_admin');
  const isSeller = roleList.includes('seller');

  if (isSuperAdmin) {
    if (targetView !== 'admin-dashboard') {
      return {
        redirectTo: 'admin-dashboard',
        message: 'Admins cannot access Buyer Wallet',
      };
    }
    return null;
  }

  // Non-admins can NEVER open /admin
  if (targetView === 'admin-dashboard') {
    return {
      redirectTo: 'home',
      message: 'Only Super Admin can access the Admin Panel.',
    };
  }

  // Only approved sellers can open /seller
  if (targetView === 'seller-dashboard' && !isSeller) {
    return {
      redirectTo: 'seller-onboarding',
      message: 'Apply to become a seller and wait for Admin approval to unlock Seller Mode.',
    };
  }

  return null;
}
