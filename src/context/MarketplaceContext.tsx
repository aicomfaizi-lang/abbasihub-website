import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isSuperAdminEmail,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  callCreateOrder,
  generateIdempotencyKey,
  USE_CLOUD_FUNCTIONS,
} from '../lib/secureBackend';
import { notifyAdminNewSellerRequest } from '../lib/sellerNotifications';
import {
  AccountRole,
  AppMode,
  AppNotification,
  AppView,
  BuyerAccountSection,
  CartItem,
  Category,
  CountryCode,
  CurrencyCode,
  LanguageCode,
  MarketplaceOrder,
  PaymentGatewayPublicConfig,
  PaymentGatewaySecretConfig,
  PaymentMethod,
  PaymentSettingsSection,
  Product,
  ProductReview,
  SellerNavTab,
  SellerOrder,
  SellerStatus,
  SellerStore,
  UserProfile,
} from '../types/marketplace';
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS, INITIAL_SELLERS } from '../data/catalog';
import {
  COUNTRIES,
  isRtlLanguage,
} from '../data/localization';
import {
  DEFAULT_PAYMENT_PUBLIC_CONFIG,
  sanitizePaymentPublicConfig,
} from '../lib/paymentConfig';
import {
  FBA_STORAGE_KEY,
  getFulfillmentWalletPolicy,
  resolveEffectiveFulfillmentMode,
} from '../lib/fulfillment';
import { getStrings, translateCategory, UIStrings } from '../data/translations';
import { AppStrings, getAppStrings } from '../i18n/appTranslations';
import {
  estimateFirestoreDocBytes,
  getMainProductImage,
  getProductImages,
  MAX_PRODUCT_IMAGES,
  PRODUCT_DOC_SAFE_MAX_BYTES,
  PRODUCT_SIZE_WARNING_MESSAGE,
} from '../lib/productImages';
import {
  CurrencyRatesMap,
  DEFAULT_CURRENCY_RATES,
  detectCountryByIP,
  detectLocaleSync,
  convertFromPKR as convertFromPKRUtil,
  convertToPKR as convertToPKRUtil,
  formatMoney,
  sanitizeCurrencyRates,
  setLiveCurrencyRates,
} from '../lib/currency';
import { applyAutoTranslation, stopAutoTranslation } from '../lib/autoTranslate';
import {
  clearUserScopedCache,
  enqueueSyncAction,
  getLastSyncTime,
  getRecentlyViewedIds,
  getSyncQueue,
  loadCachedCatalog,
  loadCartFromIdb,
  recordRecentlyViewed,
  removeSyncQueueItem,
  saveCachedCatalog,
  saveCartToIdb,
  setLastSyncTime,
  updateSyncQueueItem,
} from '../lib/offlineDb';
import { deleteCurrentAccountPermanently } from '../lib/accountDeletion';
import {
  BUYER_MODE_VIEWS,
  clearSavedActiveMode,
  getDefaultViewForRole,
  getInitialViewFromLocation,
  getRoleGuardRedirect,
  getSavedActiveMode,
  pathToView,
  PrimaryRole,
  resolveSellerVisibility,
  resolveUserRoles,
  saveActiveModePreference,
  syncBrowserUrl,
} from '../lib/roleRouting';
import { getBuyerWalletBalance } from '../lib/walletBalances';
import {
  DEMO_ORDERS,
  DEMO_PRODUCTS,
  DEMO_REVIEWS,
  DEMO_SELLER_ORDERS,
  DEMO_SELLERS,
  isDemoProductRecord,
  isDemoSellerRecord,
} from '../data/demoCatalog';
import {
  ensureDemoCollectionsSeeded,
  WEBSITE_SETTINGS_COLLECTION,
  WEBSITE_SETTINGS_DOC_ID,
} from '../lib/demoSync';
import {
  isDemoCartItem,
  isDemoReviewRecord,
  mergeCatalogProducts,
  mergeCatalogSellers,
} from '../lib/demoModeHelpers';

export type NetworkStatus = 'online' | 'offline' | 'syncing' | 'synced';

interface ToastMsg {
  id: string;
  text: string;
  type: 'success' | 'info' | 'error';
}

interface MarketplaceContextValue {
  // Navigation
  view: AppView;
  selectedCategoryId: string;
  selectedProductId: string | null;
  selectedSellerId: string | null;
  searchQuery: string;
  searchCategory: string;
  setSearchQuery: (q: string) => void;
  setSearchCategory: (cat: string) => void;
  buyerAccountSection: BuyerAccountSection;
  setBuyerAccountSection: (sec: BuyerAccountSection) => void;
  sellerActiveTab: SellerNavTab;
  setSellerActiveTab: (tab: SellerNavTab) => void;
  openSellerTab: (tab: SellerNavTab) => void;
  unreadNotificationsCount: number;
  sellerPendingOrdersCount: number;
  navigate: (
    next: AppView,
    opts?: {
      categoryId?: string;
      productId?: string;
      sellerId?: string;
      searchQuery?: string;
      authRole?: 'buyer' | 'seller';
      accountSection?: BuyerAccountSection;
      sellerTab?: SellerNavTab;
    },
  ) => void;
  goBack: () => void;

  // Preferences & Localization (30 Languages / 30 Countries / 30 Currencies)
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  country: CountryCode;
  setCountry: (c: CountryCode) => void;
  language: LanguageCode;
  setLanguage: (l: LanguageCode) => void;
  currencyRates: CurrencyRatesMap;
  saveCurrencyRates: (rates: CurrencyRatesMap) => Promise<void>;
  formatCurrency: (amountPKR: number) => string;
  convertFromPKR: (amountPKR: number) => number;
  convertToPKR: (displayAmount: number) => number;
  autoDetectCurrency: () => Promise<void>;
  t: UIStrings;
  ap: AppStrings;
  translateCat: (catId: string, fallback: string) => string;
  isRtl: boolean;
  detectedLocaleNote: string | null;
  darkMode: boolean;
  setDarkMode: (dark: boolean) => void;
  toggleDarkMode: () => void;
  notificationsEnabled: boolean;
  setNotificationsEnabled: (enabled: boolean) => void;
  toggleNotifications: () => void;

  // Auth
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  authReady: boolean;
  primaryRole: PrimaryRole;
  roles: AccountRole[];
  hasBuyerRole: boolean;
  hasSellerRole: boolean;
  sellerStatus: SellerStatus;
  isDualRole: boolean;
  activeMode: AppMode;
  switchMode: (mode: AppMode) => void;
  isAdmin: boolean;
  isSellerAccount: boolean;
  mySellerStore: SellerStore | null;
  authPortalRole: 'buyer' | 'seller';
  setAuthPortalRole: (role: 'buyer' | 'seller') => void;
  authErrorBanner: string | null;
  setAuthErrorBanner: (msg: string | null) => void;
  loginWithGoogle: (portalRole?: 'buyer' | 'seller', intent?: 'login' | 'signup') => Promise<void>;
  requestRoleRedirectOnNextLogin: () => void;
  updateUserProfile: (
    updates: Partial<Pick<UserProfile, 'displayName' | 'phone' | 'city' | 'address' | 'postalCode' | 'photoURL'>>,
  ) => Promise<void>;
  logout: () => Promise<void>;
  deleteMyAccount: (password?: string) => Promise<void>;

  // Data
  categories: Category[];
  sellers: SellerStore[];
  products: Product[];
  demoSellers: SellerStore[];
  demoProducts: Product[];
  demoReviews: ProductReview[];
  demoOrders: MarketplaceOrder[];
  demoSellerOrders: SellerOrder[];
  demoSessionOrders: MarketplaceOrder[];
  catalogLoading: boolean;
  usingSampleCatalog: boolean;
  demoMode: boolean;
  setDemoMode: (enabled: boolean) => Promise<void>;
  fbaEnabled: boolean;
  setFbaEnabled: (enabled: boolean) => Promise<void>;
  refreshCatalog: () => Promise<void>;
  seedStarterCatalog: () => Promise<void>;

  // Cart, Wishlist, Compare
  cart: CartItem[];
  cartCount: number;
  cartSubtotal: number;
  cartShipping: number;
  wishlist: string[];
  compareList: string[];
  addToCart: (product: Product, quantity?: number, variant?: string) => void;
  updateCartQty: (productId: string, variant: string | undefined, qty: number) => void;
  removeFromCart: (productId: string, variant: string | undefined) => void;
  clearCart: () => void;
  toggleWishlist: (productId: string) => void;
  toggleCompare: (productId: string) => void;
  clearCompare: () => void;

  // Dynamic Payment Settings (Non-hardcoded, country-based)
  paymentConfig: PaymentGatewayPublicConfig;
  savePaymentSettings: (
    publicCfg: PaymentGatewayPublicConfig,
    secretCfg?: PaymentGatewaySecretConfig,
  ) => Promise<void>;
  savePaymentSection: (
    section: PaymentSettingsSection,
    publicCfg: PaymentGatewayPublicConfig,
    secretCfg?: PaymentGatewaySecretConfig,
  ) => Promise<void>;
  loadAdminPaymentSecrets: () => Promise<PaymentGatewaySecretConfig>;

  // Actions
  placeOrder: (payload: {
    buyerName: string;
    buyerPhone: string;
    shippingAddress: string;
    city: string;
    country?: string;
    postalCode?: string;
    paymentMethod: PaymentMethod;
    easyReturn?: boolean;
    tid?: string;
    paymentScreenshotUrl?: string;
  }) => Promise<MarketplaceOrder>;
  quickViewProduct: Product | null;
  setQuickViewProduct: (p: Product | null) => void;
  toast: ToastMsg | null;
  showToast: (text: string, type?: 'success' | 'info' | 'error') => void;
  deleteProductById: (productId: string) => Promise<void>;
  saveProduct: (product: Product) => Promise<void>;
  updateSellerLocal: (store: SellerStore) => void;

  // Offline-First State
  networkStatus: NetworkStatus;
  isOffline: boolean;
  syncPendingCount: number;
  lastSyncedAt: string | null;
  recentlyViewedIds: string[];
  offlineCenterOpen: boolean;
  openOfflineCenter: () => void;
  closeOfflineCenter: () => void;
  triggerManualSync: () => Promise<void>;
}

const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

const CART_STORAGE_KEY = 'abbasihub_cart_v1';
const WISHLIST_STORAGE_KEY = 'abbasihub_wishlist_v1';
const PREFS_STORAGE_KEY = 'abbasihub_locale_v1';
const THEME_STORAGE_KEY = 'abbasihub_theme';
const NOTIFICATIONS_STORAGE_KEY = 'abbasihub_notifications';
const DEMO_MODE_STORAGE_KEY = 'abbasihub_demo_mode';

const SAMPLE_PRODUCT_IDS = new Set(INITIAL_PRODUCTS.map((p) => p.id));
const SAMPLE_SELLER_IDS = new Set(INITIAL_SELLERS.map((s) => s.sellerId));

function isDummyProduct(p: Product): boolean {
  return isDemoProductRecord(p) || SAMPLE_PRODUCT_IDS.has(p.id);
}

function isDummySeller(s: SellerStore): boolean {
  return isDemoSellerRecord(s) || SAMPLE_SELLER_IDS.has(s.sellerId);
}

function formatFriendlyFirestoreError(err: unknown, fallback: string): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  if (code === 'permission-denied') {
    return 'Permission denied. Please sign in with an authorized account and try again.';
  }
  if (code === 'unavailable') {
    return 'Service temporarily unavailable. Please check your internet connection.';
  }
  return err instanceof Error && err.message ? err.message : fallback;
}

export const MarketplaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [view, setView] = useState<AppView>(() => getInitialViewFromLocation());
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedSellerId, setSelectedSellerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchCategory, setSearchCategory] = useState<string>('all');
  const viewRef = useRef<AppView>(view);
  const historyRef = useRef<AppView[]>([]);
  const pendingLoginRedirectRef = useRef<boolean>(false);
  const pendingGoogleAuthRef = useRef<{ portalRole: 'buyer' | 'seller'; intent: 'login' | 'signup' } | null>(null);
  const lastGuardToastRef = useRef<{ msg: string; ts: number }>({ msg: '', ts: 0 });
  const [authPortalRole, setAuthPortalRole] = useState<'buyer' | 'seller'>('buyer');
  const [authErrorBanner, setAuthErrorBanner] = useState<string | null>(null);
  const [buyerAccountSection, setBuyerAccountSection] = useState<BuyerAccountSection>('menu');
  const [sellerActiveTab, setSellerActiveTab] = useState<SellerNavTab>('overview');
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [sellerPendingOrdersCount, setSellerPendingOrdersCount] = useState(0);
  const [activeMode, setActiveMode] = useState<AppMode>(() => {
    if (getInitialViewFromLocation() === 'seller-dashboard') return 'seller';
    return getSavedActiveMode() || 'buyer';
  });

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  const initialLocale = useMemo(() => {
    try {
      const saved = localStorage.getItem(PREFS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          currency?: CurrencyCode;
          country?: CountryCode;
          language?: LanguageCode;
          autoCurrency?: boolean;
        };
        if (parsed.currency && parsed.country && parsed.language) {
          return {
            currency: parsed.currency,
            country: parsed.country,
            language: parsed.language,
            auto: Boolean(parsed.autoCurrency),
            hadSaved: true,
          };
        }
      }
    } catch {
      // ignore storage errors
    }
    // First visit: Default Language = English ('EN'), auto-detect country & currency
    const detected = detectLocaleSync();
    return {
      currency: detected.currency,
      country: detected.country,
      language: 'EN' as LanguageCode,
      auto: true,
      hadSaved: false,
    };
  }, []);

  const [currency, setCurrencyState] = useState<CurrencyCode>(initialLocale.currency);
  const [country, setCountryState] = useState<CountryCode>(initialLocale.country);
  const [language, setLanguageState] = useState<LanguageCode>(initialLocale.language);
  const [currencyRates, setCurrencyRatesState] = useState<CurrencyRatesMap>(() => ({
    ...DEFAULT_CURRENCY_RATES,
  }));
  const [detectedLocaleNote, setDetectedLocaleNote] = useState<string | null>(
    initialLocale.auto ? `${initialLocale.country} · ${initialLocale.currency}` : null,
  );
  const userPickedCurrencyRef = useRef<boolean>(initialLocale.hadSaved);
  const userPickedLanguageRef = useRef<boolean>(initialLocale.hadSaved);
  const firebaseUserRef = useRef<User | null>(null);

  const persistPrefs = useCallback(
    (
      next: { currency: CurrencyCode; country: CountryCode; language: LanguageCode },
      firestorePatch?: Partial<Pick<UserProfile, 'language' | 'currency' | 'country'>>,
    ) => {
      try {
        localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      const uid = firebaseUserRef.current?.uid;
      if (uid && firestorePatch) {
        void updateDoc(doc(db, 'users', uid), {
          ...firestorePatch,
          updatedAt: new Date().toISOString(),
        }).catch(() => {
          // ignore if offline or rules not yet published
        });
      }
    },
    [],
  );

  // Non-blocking background IP auto-detect on very first visit only
  useEffect(() => {
    if (initialLocale.hadSaved) return;
    let active = true;
    void detectCountryByIP().then((found) => {
      if (!active || !found || userPickedCurrencyRef.current) return;
      setCountryState(found.country);
      setCurrencyState(found.currency);
      setDetectedLocaleNote(`${found.countryName || found.country} · ${found.currency}`);
      try {
        localStorage.setItem(
          PREFS_STORAGE_KEY,
          JSON.stringify({
            country: found.country,
            currency: found.currency,
            language: 'EN',
            autoCurrency: true,
          }),
        );
      } catch {
        // ignore
      }
    });
    return () => {
      active = false;
    };
  }, [initialLocale.hadSaved]);

  const autoDetectCurrency = useCallback(async () => {
    const syncDetected = detectLocaleSync();
    userPickedCurrencyRef.current = false;
    setCountryState(syncDetected.country);
    setCurrencyState(syncDetected.currency);
    setDetectedLocaleNote(`${syncDetected.country} · ${syncDetected.currency}`);
    persistPrefs(
      { country: syncDetected.country, currency: syncDetected.currency, language },
      { country: syncDetected.country, currency: syncDetected.currency },
    );
    const ipFound = await detectCountryByIP();
    if (ipFound && !userPickedCurrencyRef.current) {
      setCountryState(ipFound.country);
      setCurrencyState(ipFound.currency);
      setDetectedLocaleNote(`${ipFound.countryName || ipFound.country} · ${ipFound.currency}`);
      persistPrefs(
        { country: ipFound.country, currency: ipFound.currency, language },
        { country: ipFound.country, currency: ipFound.currency },
      );
    }
  }, [language, persistPrefs]);

  const setCurrency = useCallback(
    (c: CurrencyCode) => {
      userPickedCurrencyRef.current = true;
      setCurrencyState(c);
      setDetectedLocaleNote(null);
      persistPrefs({ currency: c, country, language }, { currency: c });
    },
    [country, language, persistPrefs],
  );

  const setCountry = useCallback(
    (c: CountryCode) => {
      userPickedCurrencyRef.current = true;
      setCountryState(c);
      const match = COUNTRIES.find((item) => item.code === c);
      const nextCurrency = match ? match.currency : currency;
      if (match) setCurrencyState(nextCurrency);
      setDetectedLocaleNote(null);
      persistPrefs(
        { currency: nextCurrency, country: c, language },
        { country: c, currency: nextCurrency },
      );
    },
    [currency, language, persistPrefs],
  );

  const setLanguage = useCallback(
    (l: LanguageCode) => {
      userPickedLanguageRef.current = true;
      setLanguageState(l);
      // Independent: changing language MUST NOT reset currency or country
      persistPrefs({ currency, country, language: l }, { language: l });
    },
    [country, currency, persistPrefs],
  );

  const formatCurrency = useCallback(
    (amountPKR: number) => formatMoney(amountPKR, currency, currencyRates),
    [currency, currencyRates],
  );
  const convertFromPKR = useCallback(
    (amountPKR: number) => convertFromPKRUtil(amountPKR, currency, currencyRates),
    [currency, currencyRates],
  );
  const convertToPKR = useCallback(
    (displayAmount: number) => convertToPKRUtil(displayAmount, currency, currencyRates),
    [currency, currencyRates],
  );

  const isRtl = useMemo(() => isRtlLanguage(language), [language]);
  const t = useMemo(() => getStrings(language), [language]);
  const ap = useMemo(() => getAppStrings(language), [language]);
  const translateCat = useCallback(
    (catId: string, fallback: string) => translateCategory(catId, fallback, language),
    [language],
  );

  useEffect(() => {
    document.documentElement.lang = language.toLowerCase();
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    applyAutoTranslation(language);
  }, [isRtl, language]);

  useEffect(() => {
    return () => {
      stopAutoTranslation();
    };
  }, []);

  const [darkMode, setDarkModeState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [notificationsEnabled, setNotificationsEnabledState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(NOTIFICATIONS_STORAGE_KEY) !== 'off';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.content = darkMode ? '#0B1120' : '#0B5ED7';
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const setDarkMode = useCallback((next: boolean) => {
    setDarkModeState(next);
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkModeState((prev) => !prev);
  }, []);

  const setNotificationsEnabled = useCallback((next: boolean) => {
    setNotificationsEnabledState(next);
    try {
      localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, next ? 'on' : 'off');
    } catch {
      // ignore storage errors
    }
  }, []);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAdminDoc, setIsAdminDoc] = useState<boolean>(false);
  const [hasAdminClaim, setHasAdminClaim] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState(false);

  const [demoMode, setDemoModeState] = useState<boolean>(false);
  const [fbaEnabled, setFbaEnabledState] = useState<boolean>(false);
  const [demoSellersState, setDemoSellersState] = useState<SellerStore[]>(DEMO_SELLERS);
  const [demoProductsState, setDemoProductsState] = useState<Product[]>(DEMO_PRODUCTS);
  const [demoReviewsState, setDemoReviewsState] = useState<ProductReview[]>(DEMO_REVIEWS);
  const [demoOrdersState, setDemoOrdersState] = useState<MarketplaceOrder[]>(DEMO_ORDERS);
  const [demoSessionOrders, setDemoSessionOrders] = useState<MarketplaceOrder[]>([]);

  const [categories, setCategories] = useState<Category[]>(INITIAL_CATEGORIES);
  const [rawSellers, setRawSellers] = useState<SellerStore[]>([]);
  const [rawProducts, setRawProducts] = useState<Product[]>([]);
  const [liveReviews, setLiveReviews] = useState<ProductReview[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [mySellerStore, setMySellerStore] = useState<SellerStore | null>(null);
  const [paymentConfig, setPaymentConfig] = useState<PaymentGatewayPublicConfig>(
    DEFAULT_PAYMENT_PUBLIC_CONFIG,
  );

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(WISHLIST_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [compareList, setCompareList] = useState<string[]>([]);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [toast, setToast] = useState<ToastMsg | null>(null);

  // Offline-First State
  const [networkStatus, setNetworkStatus] = useState<NetworkStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online',
  );
  const [syncPendingCount, setSyncPendingCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>([]);
  const [offlineCenterOpen, setOfflineCenterOpen] = useState(false);

  const openOfflineCenter = useCallback(() => setOfflineCenterOpen(true), []);
  const closeOfflineCenter = useCallback(() => setOfflineCenterOpen(false), []);

  const showToast = useCallback((text: string, type: 'success' | 'info' | 'error' = 'success') => {
    const id = String(Date.now());
    setToast({ id, text, type });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3200);
  }, []);

  const toggleNotifications = useCallback(() => {
    setNotificationsEnabledState((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, next ? 'on' : 'off');
      } catch {
        // ignore storage errors
      }
      showToast(next ? 'Notifications enabled' : 'Notifications turned off', 'info');
      return next;
    });
  }, [showToast]);

  const sellerVisibility = useMemo(() => {
    if (!firebaseUser) {
      return { isSellerApproved: false, sellerStatus: 'none' as SellerStatus };
    }
    return resolveSellerVisibility({
      isSeller: userProfile?.isSeller,
      sellerStatus: userProfile?.sellerStatus,
      pendingSeller: userProfile?.pendingSeller,
      profileRole: userProfile?.role || null,
      profileRoles: userProfile?.roles || null,
      ownsApprovedSellerStore: Boolean(mySellerStore && mySellerStore.status === 'approved'),
    });
  }, [
    firebaseUser,
    userProfile?.isSeller,
    userProfile?.sellerStatus,
    userProfile?.pendingSeller,
    userProfile?.role,
    userProfile?.roles,
    mySellerStore,
  ]);

  const roles = useMemo<AccountRole[]>(() => {
    if (!firebaseUser) return ['buyer'];
    return resolveUserRoles({
      hasSuperAdminClaim: hasAdminClaim,
      isAdminDoc,
      isKnownSuperAdminEmail: isSuperAdminEmail(firebaseUser.email),
      profileRole: userProfile?.role || null,
      profileRoles: userProfile?.roles || null,
      isSeller: userProfile?.isSeller,
      sellerStatus: userProfile?.sellerStatus,
      pendingSeller: userProfile?.pendingSeller,
      ownsApprovedSellerStore: Boolean(mySellerStore && mySellerStore.status === 'approved'),
    });
  }, [
    firebaseUser,
    hasAdminClaim,
    isAdminDoc,
    userProfile?.role,
    userProfile?.roles,
    userProfile?.isSeller,
    userProfile?.sellerStatus,
    userProfile?.pendingSeller,
    mySellerStore,
  ]);

  const isAdmin = useMemo(() => Boolean(firebaseUser) && roles.includes('super_admin'), [firebaseUser, roles]);
  const isSellerAccount = useMemo(
    () => Boolean(firebaseUser) && !isAdmin && roles.includes('seller'),
    [firebaseUser, isAdmin, roles],
  );
  const hasBuyerRole = useMemo(
    () => !firebaseUser || (!isAdmin && roles.includes('buyer')),
    [firebaseUser, isAdmin, roles],
  );
  const hasSellerRole = useMemo(
    () => Boolean(firebaseUser) && !isAdmin && sellerVisibility.isSellerApproved,
    [firebaseUser, isAdmin, sellerVisibility.isSellerApproved],
  );
  const sellerStatus: SellerStatus = isAdmin ? 'none' : sellerVisibility.sellerStatus;
  const isDualRole = false;

  const primaryRole = useMemo<PrimaryRole>(() => {
    if (isAdmin) return 'super_admin';
    if (isSellerAccount) return 'seller';
    return 'buyer';
  }, [isAdmin, isSellerAccount]);

  const showGuardToastOnce = useCallback(
    (msg: string) => {
      const now = Date.now();
      if (lastGuardToastRef.current.msg === msg && now - lastGuardToastRef.current.ts < 1500) {
        return;
      }
      lastGuardToastRef.current = { msg, ts: now };
      showToast(msg, 'error');
    },
    [showToast],
  );

  const navigate = useCallback(
    (
      next: AppView,
      opts?: {
        categoryId?: string;
        productId?: string;
        sellerId?: string;
        searchQuery?: string;
        authRole?: 'buyer' | 'seller';
        accountSection?: BuyerAccountSection;
        sellerTab?: SellerNavTab;
      },
    ) => {
      if (opts?.authRole) {
        setAuthPortalRole(opts.authRole);
        setAuthErrorBanner(null);
      }
      // Enforce strict single-role guards on every navigation attempt
      const guard = getRoleGuardRedirect(next, roles, Boolean(firebaseUser), sellerVisibility.isSellerApproved);
      if (guard) {
        showGuardToastOnce(guard.message);
        setView(guard.redirectTo);
        syncBrowserUrl(guard.redirectTo, true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (next === 'account') {
        setBuyerAccountSection(opts?.accountSection ?? 'menu');
      }
      if (next === 'seller-dashboard') {
        setSellerActiveTab(opts?.sellerTab ?? 'overview');
      }
      if (next === 'seller-dashboard' && sellerVisibility.isSellerApproved) {
        setActiveMode('seller');
        saveActiveModePreference('seller', firebaseUser?.uid);
      } else if (BUYER_MODE_VIEWS.has(next)) {
        setActiveMode('buyer');
        saveActiveModePreference('buyer', firebaseUser?.uid);
      }
      if (opts?.categoryId !== undefined) setSelectedCategoryId(opts.categoryId);
      if (opts?.productId !== undefined) {
        setSelectedProductId(opts.productId);
        void recordRecentlyViewed(opts.productId).then(() => {
          setRecentlyViewedIds((prev) => [opts.productId!, ...prev.filter((id) => id !== opts.productId)].slice(0, 40));
        });
      }
      if (opts?.sellerId !== undefined) setSelectedSellerId(opts.sellerId);
      if (opts?.searchQuery !== undefined) setSearchQuery(opts.searchQuery);
      const prev = viewRef.current;
      if (next !== prev) {
        historyRef.current = [...historyRef.current, prev].slice(-20);
      }
      setView(next);
      syncBrowserUrl(next, false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [firebaseUser, roles, sellerVisibility.isSellerApproved, showGuardToastOnce],
  );

  const openSellerTab = useCallback(
    (nextTab: SellerNavTab) => {
      if (!firebaseUser) {
        navigate('login', { authRole: 'seller' });
        return;
      }
      if (!sellerVisibility.isSellerApproved) {
        navigate('seller-onboarding');
        return;
      }
      setSellerActiveTab(nextTab);
      setActiveMode('seller');
      saveActiveModePreference('seller', firebaseUser.uid);
      if (viewRef.current !== 'seller-dashboard') {
        historyRef.current = [...historyRef.current, viewRef.current].slice(-20);
        setView('seller-dashboard');
        syncBrowserUrl('seller-dashboard', false);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [firebaseUser, navigate, sellerVisibility.isSellerApproved],
  );

  const switchMode = useCallback(
    (mode: AppMode) => {
      if (isAdmin) {
        showGuardToastOnce('Admins cannot access Buyer Wallet');
        setView('admin-dashboard');
        syncBrowserUrl('admin-dashboard', true);
        return;
      }
      if (mode === 'buyer') {
        setActiveMode('buyer');
        saveActiveModePreference('buyer', firebaseUser?.uid);
        setBuyerAccountSection('menu');
        setView('home');
        syncBrowserUrl('home', false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        showToast('Switched to Buyer Mode', 'info');
        return;
      }
      if (!firebaseUser) {
        navigate('login', { authRole: 'seller' });
        return;
      }
      if (sellerVisibility.isSellerApproved) {
        setActiveMode('seller');
        setSellerActiveTab('overview');
        saveActiveModePreference('seller', firebaseUser.uid);
        setView('seller-dashboard');
        syncBrowserUrl('seller-dashboard', false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        showToast('Switched to Seller Mode', 'info');
        return;
      }
      // Buyer not yet approved as seller: route to Seller Onboarding / Application status without logging out
      setActiveMode('buyer');
      saveActiveModePreference('buyer', firebaseUser.uid);
      setView('seller-onboarding');
      syncBrowserUrl('seller-onboarding', false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (sellerVisibility.sellerStatus === 'pending') {
        showToast('Your seller application is pending Admin approval.', 'info');
      }
    },
    [firebaseUser, isAdmin, navigate, sellerVisibility.isSellerApproved, sellerVisibility.sellerStatus, showGuardToastOnce, showToast],
  );

  const goBack = useCallback(() => {
    const stack = historyRef.current;
    let target: AppView = getDefaultViewForRole(firebaseUser ? primaryRole : 'buyer', activeMode);
    if (stack.length > 0) {
      const prev = stack[stack.length - 1];
      historyRef.current = stack.slice(0, -1);
      const guard = getRoleGuardRedirect(prev, roles, Boolean(firebaseUser), sellerVisibility.isSellerApproved);
      target = guard ? guard.redirectTo : prev;
    }
    if (target === 'seller-dashboard' && sellerVisibility.isSellerApproved) {
      setActiveMode('seller');
      saveActiveModePreference('seller', firebaseUser?.uid);
    } else if (BUYER_MODE_VIEWS.has(target)) {
      setActiveMode('buyer');
      saveActiveModePreference('buyer', firebaseUser?.uid);
    }
    setView(target);
    syncBrowserUrl(target, false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeMode, firebaseUser, primaryRole, roles, sellerVisibility.isSellerApproved]);

  // Listen to browser Back/Forward buttons and enforce role guard
  useEffect(() => {
    const onPopState = () => {
      const next = pathToView(window.location.pathname);
      const guard = getRoleGuardRedirect(next, roles, Boolean(firebaseUser), sellerVisibility.isSellerApproved);
      if (guard) {
        showGuardToastOnce(guard.message);
        setView(guard.redirectTo);
        syncBrowserUrl(guard.redirectTo, true);
        return;
      }
      setView(next);
      if (next === 'seller-dashboard' && sellerVisibility.isSellerApproved) {
        setActiveMode('seller');
        saveActiveModePreference('seller', firebaseUser?.uid);
      } else if (BUYER_MODE_VIEWS.has(next)) {
        setActiveMode('buyer');
        saveActiveModePreference('buyer', firebaseUser?.uid);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [firebaseUser, roles, sellerVisibility.isSellerApproved, showGuardToastOnce]);

  // Global reactive route guard once auth & role have loaded
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const guard = getRoleGuardRedirect(view, roles, true, sellerVisibility.isSellerApproved);
    if (guard) {
      showGuardToastOnce(guard.message);
      setView(guard.redirectTo);
      syncBrowserUrl(guard.redirectTo, true);
      if (guard.redirectTo === 'home' || BUYER_MODE_VIEWS.has(guard.redirectTo)) {
        setActiveMode('buyer');
        saveActiveModePreference('buyer', firebaseUser.uid);
      }
    }
  }, [authReady, firebaseUser, roles, sellerVisibility.isSellerApproved, view, showGuardToastOnce]);

  // Keep buyer cart/wishlist/compare empty strictly for Super Admin (sellers can switch to Buyer Mode and shop)
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    if (isAdmin) {
      setCart([]);
      setWishlist([]);
      setCompareList([]);
      setQuickViewProduct(null);
    }
  }, [authReady, firebaseUser, isAdmin]);

  // Live notification & seller pending orders badges for role-based bottom navigation
  useEffect(() => {
    if (!firebaseUser || isAdmin) {
      setUnreadNotificationsCount(0);
      setSellerPendingOrdersCount(0);
      return;
    }

    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('recipientId', '==', firebaseUser.uid), limit(30)),
      (snap) => {
        const unread = snap.docs.filter((d) => (d.data() as AppNotification).read !== true).length;
        setUnreadNotificationsCount(unread);
      },
      () => setUnreadNotificationsCount(0),
    );

    let unsubSellerOrders: (() => void) | undefined;
    if (sellerVisibility.isSellerApproved) {
      unsubSellerOrders = onSnapshot(
        query(collection(db, 'sellerOrders'), where('sellerOwnerId', '==', firebaseUser.uid), limit(80)),
        (snap) => {
          const pending = snap.docs.filter((d) => {
            const st = (d.data() as SellerOrder).fulfillmentStatus;
            return st === 'pending' || st === 'placed';
          }).length;
          setSellerPendingOrdersCount(pending);
        },
        () => setSellerPendingOrdersCount(0),
      );
    } else {
      setSellerPendingOrdersCount(0);
    }

    return () => {
      unsubNotifs();
      if (unsubSellerOrders) unsubSellerOrders();
    };
  }, [firebaseUser, isAdmin, sellerVisibility.isSellerApproved]);

  // Hydrate cached catalog, cart, recently viewed, and sync metadata from IndexedDB immediately
  useEffect(() => {
    let active = true;
    void (async () => {
      const [cached, idbCart, recentIds, lastSync, queue] = await Promise.all([
        loadCachedCatalog(),
        loadCartFromIdb(),
        getRecentlyViewedIds(),
        getLastSyncTime(),
        getSyncQueue(),
      ]);
      if (!active) return;
      if (cached.categories.length > 0) setCategories(cached.categories);
      if (cached.sellers.length > 0) setRawSellers(cached.sellers);
      if (cached.products.length > 0) setRawProducts(cached.products);
      if (idbCart.length > 0) {
        setCart((prev) => (prev.length > 0 ? prev : idbCart));
      }
      if (recentIds.length > 0) setRecentlyViewedIds(recentIds);
      if (lastSync) setLastSyncedAt(lastSync);
      setSyncPendingCount(queue.filter((q) => q.status === 'pending').length);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Live-sync global Demo Mode & FBA Lock toggle from Firestore settings/websiteSettings
  useEffect(() => {
    const unsubSettings = onSnapshot(
      doc(db, WEBSITE_SETTINGS_COLLECTION, WEBSITE_SETTINGS_DOC_ID),
      (snap) => {
        const data = snap.exists()
          ? (snap.data() as { demoMode?: boolean; fbaEnabled?: boolean })
          : {};
        const nextDemo = Boolean(data.demoMode);
        const nextFba = Boolean(data.fbaEnabled);
        setDemoModeState(nextDemo);
        setFbaEnabledState(nextFba);
        try {
          localStorage.setItem(DEMO_MODE_STORAGE_KEY, nextDemo ? 'on' : 'off');
          localStorage.setItem(FBA_STORAGE_KEY, nextFba ? 'on' : 'off');
        } catch {
          // ignore storage errors
        }
      },
      () => {
        try {
          const cached = localStorage.getItem(DEMO_MODE_STORAGE_KEY);
          setDemoModeState(cached === 'on');
          setFbaEnabledState(localStorage.getItem(FBA_STORAGE_KEY) === 'on');
        } catch {
          setDemoModeState(false);
          setFbaEnabledState(false);
        }
      },
    );
    return () => unsubSettings();
  }, []);

  // Load dedicated demo collections ONLY when Demo Mode is ON (fallback to static demoCatalog if rules/seeding pending)
  useEffect(() => {
    if (!demoMode) {
      setDemoSessionOrders([]);
      return;
    }

    const unsubDemoSellers = onSnapshot(
      query(collection(db, 'demoSellers'), limit(20)),
      (snap) => {
        if (!snap.empty) {
          setDemoSellersState(snap.docs.map((d) => ({ ...(d.data() as SellerStore), isSample: true })));
        } else {
          setDemoSellersState(DEMO_SELLERS);
        }
      },
      () => setDemoSellersState(DEMO_SELLERS),
    );

    const unsubDemoProducts = onSnapshot(
      query(collection(db, 'demoProducts'), limit(60)),
      (snap) => {
        if (!snap.empty) {
          setDemoProductsState(snap.docs.map((d) => ({ ...(d.data() as Product), isSample: true })));
        } else {
          setDemoProductsState(DEMO_PRODUCTS);
        }
      },
      () => setDemoProductsState(DEMO_PRODUCTS),
    );

    const unsubDemoReviews = onSnapshot(
      query(collection(db, 'demoReviews'), limit(200)),
      (snap) => {
        if (!snap.empty) {
          setDemoReviewsState(snap.docs.map((d) => ({ ...(d.data() as ProductReview), isDemo: true })));
        } else {
          setDemoReviewsState(DEMO_REVIEWS);
        }
      },
      () => setDemoReviewsState(DEMO_REVIEWS),
    );

    const unsubDemoOrders = onSnapshot(
      query(collection(db, 'demoOrders'), limit(50)),
      (snap) => {
        if (!snap.empty) {
          setDemoOrdersState(snap.docs.map((d) => ({ ...(d.data() as MarketplaceOrder), isDemo: true })));
        } else {
          setDemoOrdersState(DEMO_ORDERS);
        }
      },
      () => setDemoOrdersState(DEMO_ORDERS),
    );

    return () => {
      unsubDemoSellers();
      unsubDemoProducts();
      unsubDemoReviews();
      unsubDemoOrders();
    };
  }, [demoMode]);

  // Live-sync dynamic Payment Settings from Firestore paymentSettings/public & config/payments
  useEffect(() => {
    let publicDocData: Partial<PaymentGatewayPublicConfig> | null = null;
    let legacyDocData: Partial<PaymentGatewayPublicConfig> | null = null;

    const applyLatest = () => {
      if (!publicDocData && !legacyDocData) {
        setPaymentConfig(DEFAULT_PAYMENT_PUBLIC_CONFIG);
        return;
      }
      if (publicDocData && legacyDocData) {
        const pubTs = String(publicDocData.updatedAt || '');
        const legTs = String(legacyDocData.updatedAt || '');
        const primary = pubTs >= legTs ? publicDocData : legacyDocData;
        const secondary = pubTs >= legTs ? legacyDocData : publicDocData;
        setPaymentConfig(
          sanitizePaymentPublicConfig({
            ...secondary,
            ...primary,
            countryMethods: {
              ...(secondary.countryMethods || {}),
              ...(primary.countryMethods || {}),
            },
            jazzcash: { ...(secondary.jazzcash || {}), ...(primary.jazzcash || {}) },
            easypaisa: { ...(secondary.easypaisa || {}), ...(primary.easypaisa || {}) },
            bank: { ...(secondary.bank || {}), ...(primary.bank || {}) },
          }),
        );
        return;
      }
      setPaymentConfig(sanitizePaymentPublicConfig(publicDocData || legacyDocData));
    };

    const unsubPaymentSettings = onSnapshot(
      doc(db, 'paymentSettings', 'public'),
      (snap) => {
        publicDocData = snap.exists() ? (snap.data() as Partial<PaymentGatewayPublicConfig>) : null;
        applyLatest();
      },
      () => {
        // ignore offline/network errors silently
      },
    );

    const unsubLegacyConfig = onSnapshot(
      doc(db, 'config', 'payments'),
      (snap) => {
        legacyDocData = snap.exists() ? (snap.data() as Partial<PaymentGatewayPublicConfig>) : null;
        applyLatest();
      },
      () => {
        // ignore offline/network errors silently
      },
    );

    return () => {
      unsubPaymentSettings();
      unsubLegacyConfig();
    };
  }, []);

  // Live-sync Firestore config/currencyRates across the entire website
  useEffect(() => {
    const unsubRates = onSnapshot(
      doc(db, 'config', 'currencyRates'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { rates?: Record<string, number> } & Record<string, unknown>;
          const rawRates =
            data.rates && typeof data.rates === 'object'
              ? data.rates
              : (data as Record<string, number>);
          const cleaned = sanitizeCurrencyRates(rawRates);
          setLiveCurrencyRates(cleaned);
          setCurrencyRatesState(cleaned);
        } else {
          setLiveCurrencyRates(DEFAULT_CURRENCY_RATES);
          setCurrencyRatesState({ ...DEFAULT_CURRENCY_RATES });
        }
      },
      () => {
        // Keep defaults on offline/network hiccup
      },
    );
    return () => unsubRates();
  }, []);

  // Live-sync Firestore reviews for real-time average ratings & review counts
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'reviews'), limit(300)),
      (snap) => {
        setLiveReviews(snap.docs.map((d) => d.data() as ProductReview));
      },
      () => {
        // ignore offline/network errors silently
      },
    );
    return () => unsub();
  }, []);
  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setNetworkStatus('offline');
      return;
    }
    void testFirestoreConnection().then((ok) => {
      if (!ok) setNetworkStatus('offline');
    });
  }, []);

  // Load public catalog from Firestore
  const refreshCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const [catSnap, sellerSnap, prodSnap] = await Promise.all([
        getDocs(query(collection(db, 'categories'), limit(30))),
        getDocs(query(collection(db, 'sellers'), where('status', '==', 'approved'), limit(40))),
        getDocs(query(collection(db, 'products'), where('status', '==', 'active'), limit(80))),
      ]);

      const fetchedCats = catSnap.docs.map((d) => d.data() as Category);
      const fetchedSellers = sellerSnap.docs.map((d) => d.data() as SellerStore);
      const fetchedProds = prodSnap.docs.map((d) => d.data() as Product);

      const resolvedCats = fetchedCats.length > 0 ? fetchedCats.sort((a, b) => a.sortOrder - b.sortOrder) : INITIAL_CATEGORIES;

      setCategories(resolvedCats);
      setRawSellers(fetchedSellers);
      setRawProducts(fetchedProds);

      void saveCachedCatalog({
        categories: resolvedCats,
        sellers: fetchedSellers,
        products: fetchedProds,
      });
      const now = new Date().toISOString();
      setLastSyncedAt(now);
      void setLastSyncTime(now);
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        setNetworkStatus((prev) => (prev === 'offline' ? 'online' : prev));
      }
    } catch (err) {
      console.warn('Public catalog using cached/starter catalog:', err);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setNetworkStatus('offline');
      }
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  const activeDemoSellers = useMemo(
    () => (demoMode ? demoSellersState.filter((s) => s.status === 'approved' && !s.isBlocked) : []),
    [demoMode, demoSellersState],
  );

  const activeDemoProducts = useMemo(
    () =>
      demoMode
        ? demoProductsState.filter(
            (p) =>
              p.status === 'active' &&
              p.moderationStatus !== 'rejected' &&
              p.moderationStatus !== 'suspended',
          )
        : [],
    [demoMode, demoProductsState],
  );

  const activeDemoReviews = useMemo(
    () => (demoMode ? demoReviewsState : []),
    [demoMode, demoReviewsState],
  );

  const sellers = useMemo(() => {
    const real = rawSellers.filter((s) => !isDummySeller(s));
    return mergeCatalogSellers(real, activeDemoSellers, demoMode);
  }, [activeDemoSellers, demoMode, rawSellers]);

  const reviewStatsByProduct = useMemo(() => {
    const map = new Map<string, { sum: number; count: number }>();
    for (const r of liveReviews) {
      if (isDemoReviewRecord(r)) continue;
      if (!r.productId || typeof r.rating !== 'number') continue;
      const cur = map.get(r.productId) || { sum: 0, count: 0 };
      cur.sum += r.rating;
      cur.count += 1;
      map.set(r.productId, cur);
    }
    if (demoMode) {
      for (const r of activeDemoReviews) {
        if (!r.productId || typeof r.rating !== 'number') continue;
        const cur = map.get(r.productId) || { sum: 0, count: 0 };
        cur.sum += r.rating;
        cur.count += 1;
        map.set(r.productId, cur);
      }
    }
    return map;
  }, [activeDemoReviews, demoMode, liveReviews]);

  const products = useMemo(() => {
    const real = rawProducts.filter((p) => !isDummyProduct(p));
    const combined = mergeCatalogProducts(real, activeDemoProducts, demoMode);
    return combined.map((p) => {
      const normalizedImages = getProductImages(p);
      const mainImage = normalizedImages[0] || p.imageUrl;
      const stats = reviewStatsByProduct.get(p.id);
      const isDemoProd = isDemoProductRecord(p);
      if (isDemoProd) {
        const count = stats?.count ?? (p.reviewCount || 0);
        const avg = stats && stats.count > 0 ? Number((stats.sum / stats.count).toFixed(1)) : p.rating || 0;
        return {
          ...p,
          ...(normalizedImages.length > 0 ? { images: normalizedImages, imageUrl: mainImage } : {}),
          rating: avg,
          reviewCount: count,
        };
      }
      const baseCount = p.reviewCount || 0;
      const baseRating = baseCount > 0 ? (p.rating || 0) : 0;
      if (stats && stats.count > 0) {
        const totalCount = baseCount + stats.count;
        const avg = (baseRating * baseCount + stats.sum) / totalCount;
        return {
          ...p,
          ...(normalizedImages.length > 0 ? { images: normalizedImages, imageUrl: mainImage } : {}),
          rating: Number(avg.toFixed(1)),
          reviewCount: totalCount,
        };
      }
      return {
        ...p,
        ...(normalizedImages.length > 0 ? { images: normalizedImages, imageUrl: mainImage } : {}),
        rating: baseCount > 0 ? baseRating : 0,
        reviewCount: baseCount,
      };
    });
  }, [activeDemoProducts, demoMode, rawProducts, reviewStatsByProduct]);

  const usingSampleCatalog = false;

  const setDemoMode = useCallback(
    async (enabled: boolean) => {
      if (!isAdmin) {
        showToast('Only Super Admin can change Demo Mode.', 'error');
        return;
      }
      const now = new Date().toISOString();
      try {
        await setDoc(
          doc(db, WEBSITE_SETTINGS_COLLECTION, WEBSITE_SETTINGS_DOC_ID),
          {
            demoMode: enabled,
            updatedAt: now,
            updatedBy: firebaseUser?.email || '',
          },
          { merge: true },
        );
        if (enabled) {
          await ensureDemoCollectionsSeeded().catch((seedErr) => {
            console.warn('Demo collections seed warning:', seedErr);
          });
        }
        setDemoModeState(enabled);
        try {
          localStorage.setItem(DEMO_MODE_STORAGE_KEY, enabled ? 'on' : 'off');
        } catch {
          // ignore storage errors
        }
        showToast(
          enabled
            ? 'Demo Mode ON - Showing Demo Data'
            : 'Demo Mode OFF - Showing Real Data Only',
          'success',
        );
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code === 'permission-denied') {
          // Allow instant local preview while reminding admin to publish updated firestore.rules
          setDemoModeState(enabled);
          try {
            localStorage.setItem(DEMO_MODE_STORAGE_KEY, enabled ? 'on' : 'off');
          } catch {
            // ignore storage errors
          }
          showToast(
            enabled
              ? 'Demo Mode ON locally (publish updated firestore.rules to save settings/websiteSettings).'
              : 'Demo Mode OFF locally (publish updated firestore.rules to save settings/websiteSettings).',
            'info',
          );
          return;
        }
        const msg = formatFriendlyFirestoreError(err, 'Failed to update Demo Mode setting.');
        showToast(msg, 'error');
        throw new Error(msg);
      }
    },
    [firebaseUser?.email, isAdmin, showToast],
  );

  const setFbaEnabled = useCallback(
    async (enabled: boolean) => {
      if (!isAdmin) {
        showToast('Only Admin can change AbbasiHub Fulfilled (FBA) settings.', 'error');
        return;
      }
      const now = new Date().toISOString();
      try {
        await setDoc(
          doc(db, WEBSITE_SETTINGS_COLLECTION, WEBSITE_SETTINGS_DOC_ID),
          {
            fbaEnabled: enabled,
            updatedAt: now,
            updatedBy: firebaseUser?.email || '',
          },
          { merge: true },
        );
        await setDoc(
          doc(db, 'config', 'generalSettings'),
          {
            fbaEnabled: enabled,
            updatedAt: now,
          },
          { merge: true },
        ).catch(() => {});
        setFbaEnabledState(enabled);
        try {
          localStorage.setItem(FBA_STORAGE_KEY, enabled ? 'on' : 'off');
        } catch {
          // ignore storage errors
        }
        showToast(
          enabled
            ? 'AbbasiHub Fulfilled (FBA) ENABLED for sellers and buyers.'
            : 'AbbasiHub Fulfilled (FBA) LOCKED — Seller Fulfilled (FBM) only.',
          'success',
        );
      } catch (err) {
        const msg = formatFriendlyFirestoreError(err, 'Failed to update FBA fulfillment setting.');
        showToast(msg, 'error');
        throw new Error(msg);
      }
    },
    [firebaseUser?.email, isAdmin, showToast],
  );

  const loadAdminPaymentSecrets = useCallback(async (): Promise<PaymentGatewaySecretConfig> => {
    if (!isAdmin) {
      return { stripeSecretKey: '', paypalClientSecret: '' };
    }
    const [newSnap, legacySnap] = await Promise.all([
      getDoc(doc(db, 'paymentSettings', 'secrets')).catch(() => null),
      getDoc(doc(db, 'adminSecrets', 'payments')).catch(() => null),
    ]);
    const pick = newSnap?.exists() ? newSnap : legacySnap?.exists() ? legacySnap : null;
    if (!pick) {
      return { stripeSecretKey: '', paypalClientSecret: '' };
    }
    const d = pick.data() as Partial<PaymentGatewaySecretConfig>;
    return {
      stripeSecretKey: String(d.stripeSecretKey || ''),
      paypalClientSecret: String(d.paypalClientSecret || ''),
      updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : undefined,
    };
  }, [isAdmin]);

  const savePaymentSection = useCallback(
    async (
      section: PaymentSettingsSection,
      publicCfg: PaymentGatewayPublicConfig,
      secretCfg?: PaymentGatewaySecretConfig,
    ) => {
      if (!isAdmin) {
        const msg = 'Only Super Admin can update payment settings.';
        showToast(msg, 'error');
        throw new Error(msg);
      }
      const now = new Date().toISOString();
      const sanitizedPublic: PaymentGatewayPublicConfig = {
        ...sanitizePaymentPublicConfig(publicCfg),
        updatedAt: now,
      };

      const buildSectionPayload = (): Record<string, unknown> => {
        switch (section) {
          case 'countries':
            return {
              countryMethods: sanitizedPublic.countryMethods,
              updatedAt: now,
            };
          case 'jazzcash':
            return {
              jazzcash: sanitizedPublic.jazzcash,
              updatedAt: now,
            };
          case 'easypaisa':
            return {
              easypaisa: sanitizedPublic.easypaisa,
              updatedAt: now,
            };
          case 'bank':
            return {
              bank: sanitizedPublic.bank,
              raastNote: sanitizedPublic.raastNote,
              updatedAt: now,
            };
          case 'gateway':
            return {
              stripePublishableKey: sanitizedPublic.stripePublishableKey,
              paypalEmail: sanitizedPublic.paypalEmail,
              paypalClientId: sanitizedPublic.paypalClientId,
              updatedAt: now,
            };
          case 'all':
          default:
            return { ...sanitizedPublic };
        }
      };

      const publicPayload = buildSectionPayload();

      try {
        const writeResults = await Promise.allSettled([
          setDoc(doc(db, 'paymentSettings', 'public'), publicPayload, { merge: true }),
          setDoc(doc(db, 'config', 'payments'), publicPayload, { merge: true }),
        ]);

        const anyPublicSucceeded = writeResults.some((r) => r.status === 'fulfilled');
        if (!anyPublicSucceeded) {
          const firstErr = writeResults.find((r) => r.status === 'rejected') as
            | PromiseRejectedResult
            | undefined;
          throw firstErr?.reason || new Error('Permission denied while saving paymentSettings.');
        }

        // Only write secret keys if user explicitly entered/updated them in Gateway section
        const stripeSecret = String(secretCfg?.stripeSecretKey || '').trim();
        const paypalSecret = String(secretCfg?.paypalClientSecret || '').trim();
        if ((section === 'gateway' || section === 'all') && (stripeSecret || paypalSecret)) {
          const secretPayload = {
            stripeSecretKey: stripeSecret,
            paypalClientSecret: paypalSecret,
            updatedAt: now,
          };
          const secretResults = await Promise.allSettled([
            setDoc(doc(db, 'paymentSettings', 'secrets'), secretPayload, { merge: true }),
            setDoc(doc(db, 'adminSecrets', 'payments'), secretPayload, { merge: true }),
          ]);
          const anySecretSucceeded = secretResults.some((r) => r.status === 'fulfilled');
          if (!anySecretSucceeded) {
            const firstErr = secretResults.find((r) => r.status === 'rejected') as
              | PromiseRejectedResult
              | undefined;
            throw firstErr?.reason || new Error('Permission denied while saving gateway secrets.');
          }
        }

        setPaymentConfig((prev) =>
          sanitizePaymentPublicConfig({
            ...prev,
            ...publicPayload,
            updatedAt: now,
          }),
        );
        showToast('Saved Successfully', 'success');
      } catch (err) {
        const msg = formatFriendlyFirestoreError(err, 'Failed to save payment settings.');
        showToast(msg, 'error');
        throw new Error(msg);
      }
    },
    [isAdmin, showToast],
  );

  const savePaymentSettings = useCallback(
    async (
      publicCfg: PaymentGatewayPublicConfig,
      secretCfg?: PaymentGatewaySecretConfig,
    ) => savePaymentSection('all', publicCfg, secretCfg),
    [savePaymentSection],
  );

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      firebaseUserRef.current = user;
      setFirebaseUser(user);
      if (user) {
        try {
          const [tokenResult, adminSnap, snap] = await Promise.all([
            user.getIdTokenResult().catch(() => null),
            getDoc(doc(db, 'admins', user.uid)).catch(() => null),
            getDoc(doc(db, 'users', user.uid)),
          ]);
          const userRef = doc(db, 'users', user.uid);
          const now = new Date().toISOString();
          const hasSuperAdminClaim = tokenResult?.claims?.super_admin === true;
          const hasDelegatedAdminClaim = tokenResult?.claims?.admin === true;
          const activeAdminDoc = Boolean(
            adminSnap &&
              adminSnap.exists() &&
              (adminSnap.data() as { active?: boolean }).active !== false,
          );
          setHasAdminClaim(hasSuperAdminClaim || hasDelegatedAdminClaim);
          setIsAdminDoc(activeAdminDoc);

          const googleIntent = pendingGoogleAuthRef.current;
          pendingGoogleAuthRef.current = null;

          const verifiedAdminEmail =
            Boolean(user.emailVerified) && isSuperAdminEmail(user.email);
          let profileRole: UserProfile['role'] | null = null;
          let existingProf: UserProfile | null = null;

          if (snap.exists()) {
            const prof = snap.data() as UserProfile;
            existingProf = prof;
            setUserProfile(prof);
            profileRole = prof.role;
            // Restore saved language/currency/country from Firestore if user hasn't picked locally this session
            if (prof.language && !userPickedLanguageRef.current) {
              setLanguageState(prof.language);
            }
            if (prof.currency && !userPickedCurrencyRef.current) {
              setCurrencyState(prof.currency);
              setDetectedLocaleNote(null);
            }
            if (prof.country && !userPickedCurrencyRef.current) {
              setCountryState(prof.country);
            }
          } else {
            const chosenSingleRole: 'buyer' | 'seller' =
              googleIntent?.portalRole === 'seller' ? 'seller' : 'buyer';
            const newProfile: UserProfile = {
              uid: user.uid,
              displayName: user.displayName || 'ABBASIHUB User',
              email: user.email || '',
              // Strict 1 Email = 1 Role Forever: single role string, never an array.
              role: chosenSingleRole,
              isSeller: false,
              sellerStatus: 'none',
              pendingSeller: false,
              buyerWalletBalance: 0,
              sellerWalletBalance: 0,
              sellerHeldBalance: 0,
              createdAt: now,
              updatedAt: now,
            };
            await setDoc(userRef, newProfile);
            existingProf = newProfile;
            setUserProfile(newProfile);
            profileRole = chosenSingleRole;
            if (chosenSingleRole === 'seller') {
              void notifyAdminNewSellerRequest({
                uid: user.uid,
                sellerName: user.displayName || user.email || 'New Seller',
                sellerEmail: user.email || '',
                source: 'google_signup',
              });
            }
          }

          const existingProfRoles: AccountRole[] | null = existingProf ? existingProf.roles || null : null;

          // Load seller store if user owns one (skip for Super Admin)
          const prelimRoles = resolveUserRoles({
            hasSuperAdminClaim,
            hasAdminClaim: hasDelegatedAdminClaim,
            isAdminDoc: activeAdminDoc,
            isVerifiedSuperAdminEmail: verifiedAdminEmail,
            isKnownSuperAdminEmail: isSuperAdminEmail(user.email),
            profileRole,
            profileRoles: existingProfRoles,
            isSeller: existingProf ? existingProf.isSeller : false,
            sellerStatus: existingProf ? existingProf.sellerStatus : 'none',
            pendingSeller: existingProf ? existingProf.pendingSeller : false,
            ownsApprovedSellerStore: false,
          });

          let ownsAnySellerStore = false;
          let ownsApprovedSeller = false;
          if (!prelimRoles.includes('super_admin')) {
            const sSnap = await getDocs(
              query(collection(db, 'sellers'), where('ownerId', '==', user.uid), limit(1)),
            );
            if (!sSnap.empty) {
              const store = sSnap.docs[0].data() as SellerStore;
              setMySellerStore(store);
              ownsAnySellerStore = true;
              ownsApprovedSeller = store.status === 'approved';
            } else {
              setMySellerStore(null);
            }
          } else {
            setMySellerStore(null);
          }

          const resolvedRoles = resolveUserRoles({
            hasSuperAdminClaim,
            hasAdminClaim: hasDelegatedAdminClaim,
            isAdminDoc: activeAdminDoc,
            isVerifiedSuperAdminEmail: verifiedAdminEmail,
            isKnownSuperAdminEmail: isSuperAdminEmail(user.email),
            profileRole,
            profileRoles: existingProfRoles,
            isSeller: existingProf ? existingProf.isSeller : false,
            sellerStatus: existingProf ? existingProf.sellerStatus : 'none',
            pendingSeller: existingProf ? existingProf.pendingSeller : false,
            ownsApprovedSellerStore: ownsApprovedSeller,
          });
          const resolvedPrimary: PrimaryRole = resolvedRoles.includes('super_admin')
            ? 'super_admin'
            : resolvedRoles.includes('seller')
              ? 'seller'
              : 'buyer';

          const isApprovedSellerUser =
            ownsApprovedSeller ||
            (existingProf?.isSeller === true && existingProf?.sellerStatus === 'approved');

          // Enforce Seller authorization on Google Seller Login while allowing authorized sellers to sign in as Buyer
          if (googleIntent && resolvedPrimary !== 'super_admin') {
            if (googleIntent.portalRole === 'seller' && resolvedPrimary === 'buyer') {
              const msg =
                'This email is registered as a Buyer. Login as Buyer and use Become a Seller, or sign up with a Seller account.';
              pendingLoginRedirectRef.current = false;
              setAuthErrorBanner(msg);
              showGuardToastOnce(msg);
              await signOut(auth);
              setFirebaseUser(null);
              setUserProfile(null);
              setMySellerStore(null);
              setAuthReady(true);
              return;
            }
            setAuthErrorBanner(null);
            showToast('Signed in to ABBASIHUB', 'success');
          }

          const hasSubmittedSellerSetup =
            ownsAnySellerStore ||
            existingProf?.isSeller === true ||
            existingProf?.sellerStatus === 'approved' ||
            existingProf?.sellerStatus === 'pending' ||
            existingProf?.pendingSeller === true;
          const savedMode = getSavedActiveMode(user.uid);
          const resolvedInitialMode: AppMode =
            resolvedPrimary === 'super_admin'
              ? 'buyer'
              : googleIntent?.portalRole === 'buyer'
                ? 'buyer'
                : googleIntent?.portalRole === 'seller' && isApprovedSellerUser
                  ? 'seller'
                  : isApprovedSellerUser && savedMode === 'seller'
                    ? 'seller'
                    : isApprovedSellerUser && !savedMode && resolvedPrimary === 'seller'
                      ? 'seller'
                      : 'buyer';

          const targetByRole: AppView =
            resolvedPrimary === 'super_admin'
              ? 'admin-dashboard'
              : resolvedPrimary === 'seller'
                ? isApprovedSellerUser
                  ? resolvedInitialMode === 'seller'
                    ? 'seller-dashboard'
                    : 'home'
                  : hasSubmittedSellerSetup
                    ? 'seller-onboarding'
                    : 'seller-onboarding'
                : 'home';

          if (pendingLoginRedirectRef.current) {
            pendingLoginRedirectRef.current = false;
            historyRef.current = [];
            setActiveMode(resolvedInitialMode);
            if (resolvedPrimary !== 'super_admin') {
              saveActiveModePreference(resolvedInitialMode, user.uid);
            }
            setView(targetByRole);
            syncBrowserUrl(targetByRole, true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            const guard = getRoleGuardRedirect(viewRef.current, resolvedRoles, true, ownsApprovedSeller);
            if (guard) {
              showGuardToastOnce(guard.message);
              historyRef.current = [];
              const nextMode: AppMode =
                guard.redirectTo === 'seller-dashboard' && isApprovedSellerUser ? 'seller' : 'buyer';
              setActiveMode(nextMode);
              if (resolvedPrimary !== 'super_admin') {
                saveActiveModePreference(nextMode, user.uid);
              }
              setView(guard.redirectTo);
              syncBrowserUrl(guard.redirectTo, true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (viewRef.current === 'seller-dashboard' && isApprovedSellerUser) {
              setActiveMode('seller');
              saveActiveModePreference('seller', user.uid);
            } else if (
              viewRef.current === 'home' &&
              savedMode === 'seller' &&
              isApprovedSellerUser
            ) {
              setActiveMode('seller');
              setView('seller-dashboard');
              syncBrowserUrl('seller-dashboard', true);
            } else {
              const fallbackMode: AppMode =
                savedMode === 'seller' && isApprovedSellerUser && !BUYER_MODE_VIEWS.has(viewRef.current)
                  ? 'seller'
                  : 'buyer';
              setActiveMode(fallbackMode);
              if (resolvedPrimary !== 'super_admin') {
                saveActiveModePreference(fallbackMode, user.uid);
              }
            }
          }

          // Load saved cart & wishlist for all non-admin users (so Sellers can shop seamlessly in Buyer Mode)
          if (resolvedPrimary !== 'super_admin') {
            const [cartDoc, wishDoc] = await Promise.all([
              getDoc(doc(db, 'carts', user.uid)),
              getDoc(doc(db, 'wishlists', user.uid)),
            ]);
            if (cartDoc.exists()) {
              const items = (cartDoc.data().items || []) as CartItem[];
              if (items.length > 0) setCart(items);
            }
            if (wishDoc.exists()) {
              const ids = (wishDoc.data().productIds || []) as string[];
              if (ids.length > 0) setWishlist(ids);
            }
          } else {
            setCart([]);
            setWishlist([]);
            setCompareList([]);
          }
        } catch (err) {
          console.warn('Auth profile sync warning:', err);
        }
      } else {
        setUserProfile(null);
        setMySellerStore(null);
        setIsAdminDoc(false);
        setHasAdminClaim(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Keep userProfile (isSeller, sellerStatus, role, roles) synced live with Firestore
  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
        }
      },
      () => {},
    );
    return unsub;
  }, [firebaseUser?.uid]);

  // Persist cart & wishlist locally (localStorage + IndexedDB)
  useEffect(() => {
    try {
      if (cart.length === 0) {
        localStorage.removeItem(CART_STORAGE_KEY);
      } else {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
      }
    } catch {
      // ignore storage errors
    }
    void saveCartToIdb(cart);
  }, [cart]);

  useEffect(() => {
    try {
      if (wishlist.length === 0) {
        localStorage.removeItem(WISHLIST_STORAGE_KEY);
      } else {
        localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlist));
      }
    } catch {
      // ignore storage errors
    }
  }, [wishlist]);

  const syncCartRemote = useCallback(
    async (next: CartItem[]) => {
      if (!firebaseUser) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await enqueueSyncAction('cart_snapshot', `cart:${firebaseUser.uid}`, {
          userId: firebaseUser.uid,
          items: next.slice(0, 50),
        });
        setSyncPendingCount((c) => Math.max(1, c));
        return;
      }
      try {
        await setDoc(doc(db, 'carts', firebaseUser.uid), {
          userId: firebaseUser.uid,
          items: next.slice(0, 50),
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        console.warn('Cart sync queued for retry:', err);
        await enqueueSyncAction('cart_snapshot', `cart:${firebaseUser.uid}`, {
          userId: firebaseUser.uid,
          items: next.slice(0, 50),
        });
        setSyncPendingCount((c) => c + 1);
      }
    },
    [firebaseUser],
  );

  const syncWishlistRemote = useCallback(
    async (next: string[]) => {
      if (!firebaseUser) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await enqueueSyncAction('wishlist_sync', `wishlist:${firebaseUser.uid}`, {
          userId: firebaseUser.uid,
          productIds: next.slice(0, 100),
        });
        setSyncPendingCount((c) => Math.max(1, c));
        return;
      }
      try {
        await setDoc(doc(db, 'wishlists', firebaseUser.uid), {
          userId: firebaseUser.uid,
          productIds: next.slice(0, 100),
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        console.warn('Wishlist sync queued for retry:', err);
        await enqueueSyncAction('wishlist_sync', `wishlist:${firebaseUser.uid}`, {
          userId: firebaseUser.uid,
          productIds: next.slice(0, 100),
        });
        setSyncPendingCount((c) => c + 1);
      }
    },
    [firebaseUser],
  );

  // Process permitted non-financial sync queue when back online
  const triggerManualSync = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setNetworkStatus('offline');
      return;
    }
    setNetworkStatus('syncing');
    try {
      const queue = await getSyncQueue();
      let remaining = 0;
      for (const item of queue) {
        if (item.status === 'failed' && item.retries >= 3) continue;
        // Only sync for the matching authenticated user (never cross-account)
        if (!firebaseUser || item.payload.userId !== firebaseUser.uid) {
          remaining += 1;
          continue;
        }
        try {
          await updateSyncQueueItem({ ...item, status: 'syncing' });
          if (item.type === 'cart_snapshot') {
            await setDoc(doc(db, 'carts', firebaseUser.uid), {
              userId: firebaseUser.uid,
              items: (item.payload.items as CartItem[]) || [],
              updatedAt: new Date().toISOString(),
            });
          } else if (item.type === 'wishlist_sync') {
            await setDoc(doc(db, 'wishlists', firebaseUser.uid), {
              userId: firebaseUser.uid,
              productIds: (item.payload.productIds as string[]) || [],
              updatedAt: new Date().toISOString(),
            });
          }
          await removeSyncQueueItem(item.id);
        } catch (err) {
          remaining += 1;
          await updateSyncQueueItem({
            ...item,
            retries: item.retries + 1,
            status: 'failed',
            lastError: err instanceof Error ? err.message : 'Sync failed',
          });
        }
      }
      await refreshCatalog();
      const now = new Date().toISOString();
      setLastSyncedAt(now);
      await setLastSyncTime(now);
      setSyncPendingCount(remaining);
      setNetworkStatus('synced');
      setTimeout(() => {
        setNetworkStatus((prev) => (prev === 'synced' ? 'online' : prev));
      }, 3500);
    } catch {
      setNetworkStatus('offline');
    }
  }, [firebaseUser, refreshCatalog]);

  // Listen to browser online/offline transitions
  useEffect(() => {
    const handleOffline = () => setNetworkStatus('offline');
    const handleOnline = () => {
      void triggerManualSync();
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [triggerManualSync]);

  const requestRoleRedirectOnNextLogin = useCallback(() => {
    pendingLoginRedirectRef.current = true;
  }, []);

  const loginWithGoogle = useCallback(
    async (portalRole: 'buyer' | 'seller' = authPortalRole, intent: 'login' | 'signup' = 'login') => {
      pendingLoginRedirectRef.current = true;
      pendingGoogleAuthRef.current = { portalRole, intent };
      setAuthErrorBanner(null);
      try {
        await signInWithPopup(auth, googleProvider);
      } catch (err) {
        pendingLoginRedirectRef.current = false;
        pendingGoogleAuthRef.current = null;
        const msg = err instanceof Error ? err.message : 'Sign-in cancelled';
        showToast(msg.includes('popup-closed') ? 'Sign-in popup closed.' : 'Sign-in failed. Please try again.', 'error');
      }
    },
    [authPortalRole, showToast],
  );

  const updateUserProfile = useCallback(
    async (
      updates: Partial<
        Pick<UserProfile, 'displayName' | 'phone' | 'city' | 'address' | 'postalCode' | 'photoURL'>
      >,
    ) => {
      if (!firebaseUser) {
        throw new Error('Please sign in first.');
      }
      const now = new Date().toISOString();
      const payload: Record<string, string> = { updatedAt: now };
      if (updates.displayName !== undefined) payload.displayName = updates.displayName.trim().slice(0, 120);
      if (updates.phone !== undefined) payload.phone = updates.phone.trim().slice(0, 32);
      if (updates.city !== undefined) payload.city = updates.city.trim().slice(0, 80);
      if (updates.address !== undefined) payload.address = updates.address.trim().slice(0, 300);
      if (updates.postalCode !== undefined) payload.postalCode = updates.postalCode.trim().slice(0, 20);
      if (updates.photoURL !== undefined) payload.photoURL = updates.photoURL.trim().slice(0, 300000);
      await updateDoc(doc(db, 'users', firebaseUser.uid), payload);
      setUserProfile((prev) =>
        prev
          ? { ...prev, ...payload }
          : {
              uid: firebaseUser.uid,
              displayName: payload.displayName || firebaseUser.displayName || 'ABBASIHUB User',
              email: firebaseUser.email || '',
              role: isSuperAdminEmail(firebaseUser.email) ? 'super_admin' : 'buyer',
              createdAt: now,
              ...payload,
              updatedAt: now,
            },
      );
      showToast('Profile saved successfully!', 'success');
    },
    [firebaseUser, showToast],
  );

  const logout = useCallback(async () => {
    const prevUid = firebaseUser?.uid;
    try {
      await signOut(auth);
    } catch (err) {
      console.warn('Firebase signOut error:', err);
    }
    // Security: clear user-scoped offline cache on logout so accounts remain isolated
    try {
      await clearUserScopedCache(prevUid);
    } catch (err) {
      console.warn('Offline user cache clear warning:', err);
    }
    setFirebaseUser(null);
    setMySellerStore(null);
    setUserProfile(null);
    setIsAdminDoc(false);
    setHasAdminClaim(false);
    setCart([]);
    setWishlist([]);
    setCompareList([]);
    setQuickViewProduct(null);
    setActiveMode('buyer');
    clearSavedActiveMode();
    try {
      localStorage.removeItem(CART_STORAGE_KEY);
      localStorage.removeItem(WISHLIST_STORAGE_KEY);
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (
          key &&
          (key.startsWith('firebase:') ||
            key.startsWith('abbasihub_user') ||
            key.startsWith('abbasihub_seller') ||
            key.startsWith('abbasihub_auth'))
        ) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        localStorage.removeItem(key);
      }
      sessionStorage.clear();
    } catch {
      // ignore storage errors
    }
    showToast('Logged out successfully', 'info');
    historyRef.current = [];
    setView('home');
    syncBrowserUrl('home', true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [firebaseUser?.uid, showToast]);

  const deleteMyAccount = useCallback(
    async (password?: string) => {
      const cleanup = await deleteCurrentAccountPermanently(password);
      setMySellerStore(null);
      setUserProfile(null);
      setIsAdminDoc(false);
      setHasAdminClaim(false);
      setCart([]);
      setWishlist([]);
      try {
        localStorage.removeItem(CART_STORAGE_KEY);
        localStorage.removeItem(WISHLIST_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
      await refreshCatalog();
      historyRef.current = [];
      setView('home');
      syncBrowserUrl('home', true);
      showToast(
        `Account permanently deleted (${cleanup.deletedProducts} products removed, ${cleanup.anonymizedOrders} orders anonymized). Your Gmail is now free to register again.`,
        'success',
      );
    },
    [refreshCatalog, showToast],
  );

  const addToCart = useCallback(
    (product: Product, quantity = 1, variant?: string) => {
      if (firebaseUser && isAdmin) {
        showToast('Admins cannot access Buyer Wallet', 'error');
        return;
      }
      const chosenVariant = variant || product.variants?.[0];
      const seller = sellers.find((s) => s.sellerId === product.sellerId);
      setCart((prev) => {
        const idx = prev.findIndex(
          (i) => i.productId === product.id && (i.variant || '') === (chosenVariant || ''),
        );
        let next: CartItem[];
        if (idx >= 0) {
          next = prev.map((item, i) =>
            i === idx ? { ...item, quantity: Math.min(item.quantity + quantity, product.stock || 99) } : item,
          );
        } else {
          next = [
            ...prev,
            {
              productId: product.id,
              sellerId: product.sellerId,
              sellerName: product.sellerName,
              sellerOwnerId: product.ownerId,
              title: product.title,
              price: product.price,
              previousPrice: product.previousPrice,
              shippingFee: product.shippingFee || 0,
              quantity,
              variant: chosenVariant,
              imageUrl: getMainProductImage(product),
              visualKey: product.visualKey,
              commissionRate: seller?.commissionRate ?? 10,
              fulfillmentMode: resolveEffectiveFulfillmentMode(product.fulfillmentMode, fbaEnabled),
            },
          ];
        }
        void syncCartRemote(next);
        return next;
      });
      showToast(`Added "${product.title}" to cart`, 'success');
    },
    [fbaEnabled, firebaseUser, isAdmin, sellers, showToast, syncCartRemote],
  );

  const updateCartQty = useCallback(
    (productId: string, variant: string | undefined, qty: number) => {
      setCart((prev) => {
        const next =
          qty <= 0
            ? prev.filter((i) => !(i.productId === productId && (i.variant || '') === (variant || '')))
            : prev.map((i) =>
                i.productId === productId && (i.variant || '') === (variant || '')
                  ? { ...i, quantity: qty }
                  : i,
              );
        void syncCartRemote(next);
        return next;
      });
    },
    [syncCartRemote],
  );

  const removeFromCart = useCallback(
    (productId: string, variant: string | undefined) => {
      setCart((prev) => {
        const next = prev.filter((i) => !(i.productId === productId && (i.variant || '') === (variant || '')));
        void syncCartRemote(next);
        return next;
      });
      showToast('Item removed from cart', 'info');
    },
    [showToast, syncCartRemote],
  );

  const clearCart = useCallback(() => {
    setCart([]);
    void syncCartRemote([]);
  }, [syncCartRemote]);

  const toggleWishlist = useCallback(
    (productId: string) => {
      if (firebaseUser && isAdmin) {
        showToast('Admins cannot use Wishlist.', 'error');
        return;
      }
      setWishlist((prev) => {
        const exists = prev.includes(productId);
        const next = exists ? prev.filter((id) => id !== productId) : [...prev, productId];
        void syncWishlistRemote(next);
        showToast(exists ? 'Removed from wishlist' : 'Saved to wishlist', 'info');
        return next;
      });
    },
    [firebaseUser, isAdmin, showToast, syncWishlistRemote],
  );

  const toggleCompare = useCallback(
    (productId: string) => {
      if (firebaseUser && isAdmin) {
        showToast('Admins cannot compare products.', 'error');
        return;
      }
      setCompareList((prev) => {
        if (prev.includes(productId)) {
          showToast('Removed from compare list', 'info');
          return prev.filter((id) => id !== productId);
        }
        if (prev.length >= 4) {
          showToast('You can compare up to 4 products at a time', 'error');
          return prev;
        }
        showToast('Added to compare list', 'success');
        return [...prev, productId];
      });
    },
    [firebaseUser, primaryRole, showToast],
  );

  const clearCompare = useCallback(() => setCompareList([]), []);

  const cartCount = useMemo(() => cart.reduce((sum, i) => sum + i.quantity, 0), [cart]);
  const cartSubtotal = useMemo(() => cart.reduce((sum, i) => sum + i.price * i.quantity, 0), [cart]);
  const cartShipping = useMemo(() => {
    const bySeller = new Map<string, number>();
    for (const item of cart) {
      const current = bySeller.get(item.sellerId) ?? 0;
      bySeller.set(item.sellerId, Math.max(current, item.shippingFee || 0));
    }
    return Array.from(bySeller.values()).reduce((a, b) => a + b, 0);
  }, [cart]);

  const seedStarterCatalog = useCallback(async () => {
    showToast('Demo/sample seeding is permanently disabled. Only real seller products are allowed.', 'info');
  }, [showToast]);

  const placeOrder = useCallback(
    async (payload: {
      buyerName: string;
      buyerPhone: string;
      shippingAddress: string;
      city: string;
      country?: string;
      postalCode?: string;
      paymentMethod: PaymentMethod;
      easyReturn?: boolean;
      tid?: string;
      paymentScreenshotUrl?: string;
    }): Promise<MarketplaceOrder> => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error('Checkout requires an internet connection. Your cart is saved locally.');
      }
      if (!firebaseUser) {
        throw new Error('Please sign in with Google to place an order.');
      }
      if (isAdmin) {
        throw new Error('Admins cannot access Buyer Wallet');
      }
      const selectedCountryName =
        payload.country ||
        COUNTRIES.find((c) => c.code === country)?.name ||
        country;

      // Display-only safeguard: Demo products NEVER enter the real `orders`, `sellerOrders`, or wallet collections.
      const containsDemoItem = cart.some((item) => isDemoCartItem(item));
      if (containsDemoItem) {
        if (!demoMode) {
          throw new Error('Demo products are hidden because Demo Mode is OFF. Please remove demo items from cart.');
        }
        const now = new Date().toISOString();
        const demoOrderId = `ORD-DEMO-${Date.now()}`;
        const demoSubtotal = cart.reduce((sum, i) => sum + i.price * i.quantity, 0);
        const demoShippingMap = new Map<string, number>();
        for (const item of cart) {
          demoShippingMap.set(
            item.sellerId,
            Math.max(demoShippingMap.get(item.sellerId) ?? 0, item.shippingFee || 0),
          );
        }
        const demoShippingTotal = Array.from(demoShippingMap.values()).reduce((a, b) => a + b, 0);
        const demoGrandTotal = demoSubtotal + demoShippingTotal;
        const demoOrder: MarketplaceOrder = {
          id: demoOrderId,
          buyerId: firebaseUser.uid,
          buyerName: payload.buyerName,
          buyerEmail: firebaseUser.email || '',
          buyerPhone: payload.buyerPhone,
          shippingAddress: payload.shippingAddress,
          city: payload.city,
          country: selectedCountryName,
          postalCode: payload.postalCode || '',
          paymentMethod: payload.paymentMethod,
          paymentStatus: payload.paymentMethod === 'cod' ? 'cod_pending' : 'paid',
          orderStatus: 'placed',
          easyReturn: payload.easyReturn ?? true,
          collectedByAdmin: payload.paymentMethod !== 'cod',
          subtotal: demoSubtotal,
          shippingTotal: demoShippingTotal,
          grandTotal: demoGrandTotal,
          currency,
          displayCurrency: currency,
          displayAmount:
            currency === 'PKR'
              ? demoGrandTotal
              : Number(convertFromPKRUtil(demoGrandTotal, currency, currencyRates).toFixed(2)),
          items: cart.map((item) => ({ ...item })),
          isDemo: true,
          createdAt: now,
          updatedAt: now,
        };
        setDemoSessionOrders((prev) => [demoOrder, ...prev]);
        clearCart();
        showToast(
          `Demo Order ${demoOrderId} simulated for display only (not saved to real orders).`,
          'info',
        );
        return demoOrder;
      }

      // Primary trusted path: Cloud Function computes prices, stock, shipping, commission & totals on the server.
      if (USE_CLOUD_FUNCTIONS) {
        try {
          const cleanTid = typeof payload.tid === 'string' ? payload.tid.trim().slice(0, 128) : '';
          const cleanScreenshot =
            typeof payload.paymentScreenshotUrl === 'string' ? payload.paymentScreenshotUrl : '';
          const { order: serverOrder } = await callCreateOrder({
            buyerName: payload.buyerName,
            buyerPhone: payload.buyerPhone,
            shippingAddress: payload.shippingAddress,
            city: payload.city,
            country: selectedCountryName,
            postalCode: payload.postalCode || '',
            currency,
            easyReturn: payload.easyReturn ?? true,
            paymentMethod: payload.paymentMethod,
            ...(cleanTid ? { tid: cleanTid } : {}),
            ...(cleanScreenshot ? { paymentScreenshotUrl: cleanScreenshot } : {}),
            idempotencyKey: generateIdempotencyKey('ord'),
            items: cart.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
              ...(item.variant ? { variant: item.variant } : {}),
            })),
          });
          clearCart();
          showToast(`Order ${serverOrder.id} placed successfully!`, 'success');
          return serverOrder;
        } catch (err) {
          console.error('Server createOrder failed:', err);
          throw new Error(
            formatFriendlyFirestoreError(err, 'Failed to place order securely. Please try again.'),
          );
        }
      }

      // Re-verify live prices, availability, stock & commission from Firestore before placing order
      const verifiedCart: CartItem[] = [];
      for (const item of cart) {
        const pSnap = await getDoc(doc(db, 'products', item.productId));
        if (!pSnap.exists()) {
          throw new Error(`Product "${item.title}" is no longer available.`);
        }
        const liveProd = pSnap.data() as Product;
        if (
          liveProd.status !== 'active' ||
          liveProd.moderationStatus === 'rejected' ||
          liveProd.moderationStatus === 'suspended'
        ) {
          throw new Error(`Product "${liveProd.title || item.title}" is currently unavailable.`);
        }
        const liveStock = Number(liveProd.stock) || 0;
        if (liveStock < item.quantity) {
          throw new Error(
            `Insufficient stock for "${liveProd.title || item.title}". Available: ${Math.max(0, liveStock)}.`,
          );
        }
        const livePrice = Number(liveProd.price);
        if (!Number.isFinite(livePrice) || livePrice < 0) {
          throw new Error(`Invalid pricing for "${liveProd.title || item.title}".`);
        }
        const sellerId = String(liveProd.sellerId || item.sellerId);
        const sSnap = await getDoc(doc(db, 'sellers', sellerId)).catch(() => null);
        const liveSeller = sSnap?.exists() ? (sSnap.data() as SellerStore) : undefined;
        if (
          liveSeller &&
          (liveSeller.status === 'suspended' ||
            liveSeller.status === 'rejected' ||
            liveSeller.status === 'pending' ||
            liveSeller.isBlocked === true)
        ) {
          throw new Error(`Store "${liveSeller.storeName || item.sellerName}" is currently unavailable.`);
        }
        const resolvedRate =
          typeof liveSeller?.commissionRate === 'number' && Number.isFinite(liveSeller.commissionRate)
            ? Math.max(0, Math.min(50, liveSeller.commissionRate))
            : item.commissionRate ?? 10;

        verifiedCart.push({
          ...item,
          price: livePrice,
          shippingFee: Math.max(0, Number(liveProd.shippingFee ?? item.shippingFee ?? 0)),
          sellerId,
          sellerOwnerId: String(liveSeller?.ownerId || liveProd.ownerId || item.sellerOwnerId),
          sellerName: String(liveSeller?.storeName || liveProd.sellerName || item.sellerName),
          commissionRate: resolvedRate,
          fulfillmentMode: resolveEffectiveFulfillmentMode(
            liveProd.fulfillmentMode ?? item.fulfillmentMode,
            fbaEnabled,
          ),
        });
      }

      const verifiedSubtotal = verifiedCart.reduce((s, i) => s + i.price * i.quantity, 0);
      const shippingBySeller = new Map<string, number>();
      for (const item of verifiedCart) {
        shippingBySeller.set(
          item.sellerId,
          Math.max(shippingBySeller.get(item.sellerId) ?? 0, item.shippingFee || 0),
        );
      }
      const verifiedShipping = Array.from(shippingBySeller.values()).reduce((a, b) => a + b, 0);

      const now = new Date().toISOString();
      const orderId = `ORD-${Date.now()}`;
      const grandTotal = verifiedSubtotal + verifiedShipping;
      const orderHasFba =
        fbaEnabled && verifiedCart.some((i) => i.fulfillmentMode === 'FBA');
      const orderFulfillmentMode = orderHasFba ? 'FBA' : 'FBM';
      const parentWalletPolicy = getFulfillmentWalletPolicy({
        fulfillmentMode: orderFulfillmentMode,
        fbaEnabled,
        paymentMethod: payload.paymentMethod,
        sellerNetAmount: grandTotal,
      });
      const collectedByAdmin = parentWalletPolicy.collectedByAdmin;

      const isManualMethod =
        payload.paymentMethod === 'jazzcash' ||
        payload.paymentMethod === 'easypaisa' ||
        payload.paymentMethod === 'bank';
      const cleanTid = typeof payload.tid === 'string' ? payload.tid.trim().slice(0, 128) : '';
      const cleanScreenshot =
        typeof payload.paymentScreenshotUrl === 'string' ? payload.paymentScreenshotUrl : '';

      const order: MarketplaceOrder = {
        id: orderId,
        buyerId: firebaseUser.uid,
        buyerName: payload.buyerName,
        buyerEmail: firebaseUser.email || '',
        buyerPhone: payload.buyerPhone,
        shippingAddress: payload.shippingAddress,
        city: payload.city,
        country: selectedCountryName,
        postalCode: payload.postalCode || '',
        paymentMethod: payload.paymentMethod,
        paymentStatus:
          payload.paymentMethod === 'buyer_wallet'
            ? 'paid'
            : payload.paymentMethod === 'cod'
            ? 'cod_pending'
            : isManualMethod
            ? 'payment_pending'
            : 'pending_verification',
        ...(cleanTid ? { tid: cleanTid, paymentTid: cleanTid } : {}),
        ...(cleanScreenshot
          ? { paymentScreenshotUrl: cleanScreenshot, screenshotUrl: cleanScreenshot }
          : {}),
        orderStatus: 'pending',
        easyReturn: payload.easyReturn ?? true,
        collectedByAdmin,
        fulfillmentMode: orderFulfillmentMode,
        subtotal: verifiedSubtotal,
        shippingTotal: verifiedShipping,
        grandTotal,
        currency,
        displayCurrency: currency,
        displayAmount:
          currency === 'PKR'
            ? grandTotal
            : Number(convertFromPKRUtil(grandTotal, currency, currencyRates).toFixed(2)),
        items: verifiedCart,
        createdAt: now,
        updatedAt: now,
      };

      try {
        if (payload.paymentMethod === 'buyer_wallet') {
          // Atomically debit ONLY buyerWalletBalance (never touches sellerWalletBalance)
          const userRef = doc(db, 'users', firebaseUser.uid);
          const orderRef = doc(db, 'orders', orderId);
          const txId = `WTX-ORD-${orderId}`;
          const txRef = doc(db, 'wallet_transactions', txId);

          await runTransaction(db, async (tx) => {
            const uSnap = await tx.get(userRef);
            if (!uSnap.exists()) {
              throw new Error('Buyer Wallet not found.');
            }
            const uData = uSnap.data() as UserProfile;
            const currentBuyerBal = getBuyerWalletBalance(uData);
            if (currentBuyerBal < grandTotal) {
              throw new Error(
                `Insufficient Buyer Wallet balance (Available: PKR ${Math.round(currentBuyerBal).toLocaleString()}).`,
              );
            }
            tx.update(userRef, {
              buyerWalletBalance: Math.max(0, Math.round((currentBuyerBal - grandTotal) * 100) / 100),
              updatedAt: now,
            });
            tx.set(orderRef, order);
            tx.set(txRef, {
              id: txId,
              userId: firebaseUser.uid,
              walletType: 'buyer',
              type: 'order_payment',
              amount: grandTotal,
              method: 'buyer_wallet',
              note: `Order payment ${orderId}`,
              status: 'completed',
              createdAt: now,
            });
          });
        } else {
          await setDoc(doc(db, 'orders', orderId), order);
        }

        await setDoc(doc(db, 'paymentTransactions', `PTX-${orderId}`), {
          id: `PTX-${orderId}`,
          orderId,
          buyerId: firebaseUser.uid,
          paymentMethod: payload.paymentMethod,
          provider: payload.paymentMethod,
          amountPKR: grandTotal,
          currency: 'PKR',
          status:
            payload.paymentMethod === 'buyer_wallet'
              ? 'paid'
              : payload.paymentMethod === 'cod'
                ? 'cod_pending'
                : 'pending_verification',
          ...(cleanTid ? { gatewayReference: cleanTid } : {}),
          createdAt: now,
          updatedAt: now,
        }).catch(() => {});

        // Group items by seller and create seller-wise sub-orders with commission math
        const groups = new Map<string, CartItem[]>();
        for (const item of verifiedCart) {
          const list = groups.get(item.sellerId) || [];
          list.push(item);
          groups.set(item.sellerId, list);
        }

        for (const [sellerId, items] of groups.entries()) {
          const first = items[0];
          const subTotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
          const shipFee = items.length > 0 ? Math.max(0, ...items.map((i) => i.shippingFee || 0)) : 0;
          const commRate = first.commissionRate ?? 10;
          const commAmount = Math.round((subTotal * commRate) / 100);
          const netAmount = subTotal - commAmount;
          const sellerOrderId = `SO-${Date.now()}-${sellerId.slice(-6)}`;
          const soHasFba =
            fbaEnabled && items.some((i) => i.fulfillmentMode === 'FBA');
          const soFulfillmentMode = soHasFba ? 'FBA' : 'FBM';
          const soWalletPolicy = getFulfillmentWalletPolicy({
            fulfillmentMode: soFulfillmentMode,
            fbaEnabled,
            paymentMethod: payload.paymentMethod,
            sellerNetAmount: netAmount,
          });

          const so: SellerOrder = {
            id: sellerOrderId,
            orderId,
            sellerId,
            sellerOwnerId: first.sellerOwnerId,
            sellerName: first.sellerName,
            buyerId: firebaseUser.uid,
            buyerName: payload.buyerName,
            city: payload.city,
            items,
            subtotal: subTotal,
            shippingFee: shipFee,
            commissionRate: commRate,
            commissionAmount: commAmount,
            sellerNetAmount: netAmount,
            paymentMethod: payload.paymentMethod,
            paymentStatus: order.paymentStatus,
            collectedByAdmin: soWalletPolicy.collectedByAdmin,
            fulfillmentMode: soFulfillmentMode,
            fulfillmentStatus: 'pending',
            createdAt: now,
            updatedAt: now,
          };
          await setDoc(doc(db, 'sellerOrders', sellerOrderId), so);
        }

        clearCart();
        showToast(`Order ${orderId} placed successfully!`, 'success');
        return order;
      } catch (err) {
        console.error(`Order placement failed (orders/${orderId}):`, err);
        throw new Error(formatFriendlyFirestoreError(err, 'Failed to place order. Please try again.'));
      }
    }, [cart, clearCart, country, currency, currencyRates, demoMode, fbaEnabled, firebaseUser, isAdmin, showToast]);

  const saveProduct = useCallback(
    async (product: Product) => {
      if (isDemoProductRecord(product)) {
        const msg = 'Demo products belong to demoProducts and cannot be saved into the real products collection.';
        showToast(msg, 'error');
        throw new Error(msg);
      }
      const now = new Date().toISOString();
      const safeId = String(product.id || `prod-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '-');
      const enforcedSellerId = isAdmin
        ? product.sellerId || (auth.currentUser ? `seller-${auth.currentUser.uid.slice(0, 12)}` : '')
        : mySellerStore?.sellerId ||
          (auth.currentUser ? `seller-${auth.currentUser.uid.slice(0, 12)}` : '');
      const safeSellerId = String(enforcedSellerId).replace(/[^a-zA-Z0-9_-]/g, '-');
      const safeOwnerId = isAdmin
        ? String(product.ownerId || auth.currentUser?.uid || '').trim()
        : String(auth.currentUser?.uid || '').trim();
      const safeCategoryId = String(product.categoryId || categories[0]?.id || 'electronics').trim();
      const safeTitle = String(product.title || '').trim();
      const safePrice = Number.isFinite(Number(product.price)) ? Number(product.price) : 0;
      const safeStock = Number.isFinite(Number(product.stock)) ? Number(product.stock) : 0;
      const safeStatus: Product['status'] =
        product.status === 'draft' || product.status === 'archived' ? product.status : 'active';

      if (!auth.currentUser) {
        const msg = 'You must be signed in to save a product.';
        console.log('Save product error: no authenticated user');
        showToast(msg, 'error');
        throw new Error(msg);
      }
      if (!safeId || !safeSellerId || !safeOwnerId || !safeCategoryId || safeTitle.length < 2) {
        const msg =
          safeTitle.length < 2
            ? 'Product name must be at least 2 characters.'
            : 'Missing required product fields (sellerId, ownerId, or categoryId).';
        console.log('Save product validation failed:', {
          id: safeId,
          sellerId: safeSellerId,
          ownerId: safeOwnerId,
          categoryId: safeCategoryId,
          title: safeTitle,
        });
        showToast(msg, 'error');
        throw new Error(msg);
      }

      // Build plain Firestore payload with ZERO undefined values
      const rawPayload: Record<string, unknown> = {
        id: safeId,
        sellerId: safeSellerId,
        sellerName: String(product.sellerName || 'ABBASIHUB Store').trim(),
        ownerId: safeOwnerId,
        title: safeTitle.slice(0, 160),
        sku: String(product.sku || `SKU-${Date.now().toString().slice(-5)}`).trim().slice(0, 64),
        categoryId: safeCategoryId.slice(0, 80),
        categoryName: String(product.categoryName || 'Other Products').trim(),
        brand: String(product.brand || product.sellerName || 'ABBASIHUB').trim().slice(0, 80),
        price: Math.max(0, Math.min(50000000, safePrice)),
        stock: Math.max(0, Math.min(1000000, safeStock)),
        status: safeStatus,
        visualKey: product.visualKey || 'office',
        description: String(product.description || 'Quality product listed on ABBASIHUB.')
          .trim()
          .slice(0, 2500),
        rating: Number.isFinite(Number(product.rating)) ? Number(product.rating) : 5.0,
        reviewCount: Number.isFinite(Number(product.reviewCount)) ? Number(product.reviewCount) : 0,
        shippingFee: Math.max(0, Number.isFinite(Number(product.shippingFee)) ? Number(product.shippingFee) : 0),
        deliveryEstimate: String(product.deliveryEstimate || '2-4 business days').trim().slice(0, 80) || '2-4 business days',
        fulfillmentMode: isAdmin
          ? resolveEffectiveFulfillmentMode(product.fulfillmentMode, fbaEnabled)
          : resolveEffectiveFulfillmentMode(product.fulfillmentMode, fbaEnabled),
        createdAt: product.createdAt || now,
        updatedAt: now,
      };

      const cleanedVariants = Array.isArray(product.variants)
        ? Array.from(
            new Set(
              product.variants
                .map((v) => String(v || '').trim().slice(0, 60))
                .filter((v) => v.length > 0),
            ),
          ).slice(0, 20)
        : [];
      rawPayload.variants = cleanedVariants;

      const cleanedSpecs = Array.isArray(product.specifications)
        ? product.specifications
            .map((s) => ({
              label: String(s?.label || '').trim().slice(0, 60),
              value: String(s?.value || '').trim().slice(0, 120),
            }))
            .filter((s) => s.label.length > 0 && s.value.length > 0)
            .slice(0, 30)
        : [];
      rawPayload.specifications = cleanedSpecs;

      if (
        typeof product.previousPrice === 'number' &&
        Number.isFinite(product.previousPrice) &&
        product.previousPrice > Number(rawPayload.price)
      ) {
        rawPayload.previousPrice = product.previousPrice;
      }

      const normalizedImages = getProductImages(product);
      if (normalizedImages.length > MAX_PRODUCT_IMAGES) {
        showToast(`Maximum ${MAX_PRODUCT_IMAGES} images allowed per product.`, 'error');
        throw new Error(`Maximum ${MAX_PRODUCT_IMAGES} images allowed per product.`);
      }
      if (normalizedImages.length > 0) {
        rawPayload.images = normalizedImages;
        rawPayload.imageUrl = normalizedImages[0];
      }

      if (estimateFirestoreDocBytes(rawPayload) > PRODUCT_DOC_SAFE_MAX_BYTES) {
        showToast(PRODUCT_SIZE_WARNING_MESSAGE, 'error');
        throw new Error(PRODUCT_SIZE_WARNING_MESSAGE);
      }

      const payload = rawPayload as unknown as Product;

      console.log('Saving product to Firestore:', {
        id: payload.id,
        sellerId: payload.sellerId,
        ownerId: payload.ownerId,
        title: payload.title,
        categoryId: payload.categoryId,
        price: payload.price,
        stock: payload.stock,
        status: payload.status,
        imageCount: normalizedImages.length,
        hasImage: Boolean(payload.imageUrl),
        authUid: auth.currentUser.uid,
      });

      try {
        const prodRef = doc(db, 'products', payload.id);
        const existingSnap = await getDoc(prodRef).catch(() => null);
        const writePromise = existingSnap && existingSnap.exists()
          ? updateDoc(prodRef, {
              title: rawPayload.title,
              sku: rawPayload.sku,
              categoryId: rawPayload.categoryId,
              categoryName: rawPayload.categoryName,
              brand: rawPayload.brand,
              sellerName: rawPayload.sellerName,
              price: rawPayload.price,
              stock: rawPayload.stock,
              status: rawPayload.status,
              visualKey: rawPayload.visualKey,
              description: rawPayload.description,
              shippingFee: rawPayload.shippingFee,
              deliveryEstimate: rawPayload.deliveryEstimate,
              fulfillmentMode: rawPayload.fulfillmentMode,
              variants: cleanedVariants,
              specifications: cleanedSpecs,
              updatedAt: now,
              ...(rawPayload.previousPrice !== undefined ? { previousPrice: rawPayload.previousPrice } : {}),
              ...(rawPayload.imageUrl !== undefined ? { imageUrl: rawPayload.imageUrl } : {}),
              ...(rawPayload.images !== undefined ? { images: rawPayload.images } : {}),
            })
          : setDoc(prodRef, payload);
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => {
            reject(
              new Error(
                'Firestore save timed out (15s). Please check your internet connection and Firestore rules.',
              ),
            );
          }, 15000);
        });

        await Promise.race([writePromise, timeoutPromise]);

        setRawProducts((prev) => {
          const idx = prev.findIndex((p) => p.id === payload.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = payload;
            return copy;
          }
          return [payload, ...prev];
        });
      } catch (err) {
        console.log('Firestore saveProduct error:', err);
        const firebaseCode =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        const rawMsg = err instanceof Error ? err.message : String(err);
        const friendlyMsg =
          firebaseCode === 'permission-denied' || rawMsg.includes('Missing or insufficient permissions')
            ? `Firestore permission denied (${firebaseCode || 'permission-denied'}). Check required fields & firestore.rules.`
            : firebaseCode
              ? `Save failed (${firebaseCode}): ${rawMsg}`
              : `Save failed: ${rawMsg}`;
        showToast(friendlyMsg, 'error');
        throw new Error(friendlyMsg);
      }
    },
    [categories, isAdmin, mySellerStore?.sellerId, showToast],
  );

  const deleteProductById = useCallback(
    async (productId: string) => {
      if (productId.startsWith('demo-prod-')) {
        showToast('Demo products are managed in demoProducts and hidden when Demo Mode is OFF.', 'info');
        return;
      }
      try {
        await deleteDoc(doc(db, 'products', productId));
        setRawProducts((prev) => prev.filter((p) => p.id !== productId));
        showToast('Product deleted', 'info');
      } catch (err) {
        console.error(`Delete product ${productId} failed:`, err);
        const msg = formatFriendlyFirestoreError(err, 'Failed to delete product.');
        showToast(msg, 'error');
        throw new Error(msg);
      }
    },
    [showToast],
  );

  const updateSellerLocal = useCallback((store: SellerStore) => {
    setMySellerStore(store);
    setRawSellers((prev) => {
      const idx = prev.findIndex((s) => s.sellerId === store.sellerId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = store;
        return copy;
      }
      return [store, ...prev];
    });
  }, []);

  // Ensure unused updateDoc isn't flagged later if needed
  void updateDoc;

  const value: MarketplaceContextValue = {
    view,
    selectedCategoryId,
    selectedProductId,
    selectedSellerId,
    searchQuery,
    searchCategory,
    setSearchQuery,
    setSearchCategory,
    buyerAccountSection,
    setBuyerAccountSection,
    sellerActiveTab,
    setSellerActiveTab,
    openSellerTab,
    unreadNotificationsCount,
    sellerPendingOrdersCount,
    navigate,
    goBack,
    currency,
    setCurrency,
    country,
    setCountry,
    language,
    setLanguage,
    currencyRates,
    saveCurrencyRates: async (nextRates: CurrencyRatesMap) => {
      const sanitized = sanitizeCurrencyRates(nextRates);
      await setDoc(
        doc(db, 'config', 'currencyRates'),
        {
          rates: sanitized,
          base: 'PKR',
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      );
      setLiveCurrencyRates(sanitized);
      setCurrencyRatesState(sanitized);
    },
    formatCurrency,
    convertFromPKR,
    convertToPKR,
    autoDetectCurrency,
    t,
    ap,
    translateCat,
    isRtl,
    detectedLocaleNote,
    darkMode,
    setDarkMode,
    toggleDarkMode,
    notificationsEnabled,
    setNotificationsEnabled,
    toggleNotifications,
    firebaseUser,
    userProfile,
    authReady,
    primaryRole,
    roles,
    hasBuyerRole,
    hasSellerRole,
    sellerStatus,
    isDualRole,
    activeMode,
    switchMode,
    isAdmin,
    isSellerAccount,
    mySellerStore,
    authPortalRole,
    setAuthPortalRole,
    authErrorBanner,
    setAuthErrorBanner,
    loginWithGoogle,
    requestRoleRedirectOnNextLogin,
    updateUserProfile,
    logout,
    deleteMyAccount,
    categories,
    sellers,
    products,
    demoSellers: demoMode ? demoSellersState : [],
    demoProducts: demoMode ? demoProductsState : [],
    demoReviews: demoMode ? demoReviewsState : [],
    demoOrders: demoMode ? [...demoSessionOrders, ...demoOrdersState] : [],
    demoSellerOrders: demoMode ? DEMO_SELLER_ORDERS : [],
    demoSessionOrders: demoMode ? demoSessionOrders : [],
    catalogLoading,
    usingSampleCatalog,
    demoMode,
    setDemoMode,
    fbaEnabled,
    setFbaEnabled,
    refreshCatalog,
    seedStarterCatalog,
    cart,
    cartCount,
    cartSubtotal,
    cartShipping,
    wishlist,
    compareList,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    toggleWishlist,
    toggleCompare,
    clearCompare,
    paymentConfig,
    savePaymentSettings,
    savePaymentSection,
    loadAdminPaymentSecrets,
    placeOrder,
    quickViewProduct,
    setQuickViewProduct,
    toast,
    showToast,
    deleteProductById,
    saveProduct,
    updateSellerLocal,
    networkStatus,
    isOffline: networkStatus === 'offline',
    syncPendingCount,
    lastSyncedAt,
    recentlyViewedIds,
    offlineCenterOpen,
    openOfflineCenter,
    closeOfflineCenter,
    triggerManualSync,
  };

  return <MarketplaceContext.Provider value={value}>{children}</MarketplaceContext.Provider>;
};

export function useMarketplace() {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) throw new Error('useMarketplace must be used inside MarketplaceProvider');
  return ctx;
}
