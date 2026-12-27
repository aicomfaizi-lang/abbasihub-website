import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Award,
  BarChart3,
  Bell,
  CheckCircle2,
  CreditCard,
  Eye,
  FolderTree,
  HeadphonesIcon,
  Image as ImageIcon,
  LayoutDashboard,
  LayoutTemplate,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareWarning,
  Package,
  Palette,
  Percent,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Tag,
  Truck,
  Upload,
  UserCheck,
  UserCog,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { BrandLogoMark } from '../components/BrandLogoMark';
import { WebsiteNameSettingsCard } from './admin/WebsiteNameSettingsCard';
import { LANGUAGES, LanguageCode } from '../data/localization';
import { auth, db } from '../lib/firebase';
import { uploadSiteLogo } from '../lib/logoUpload';
import { formatPhoneForDisplay } from '../lib/phoneValidation';
import { normalizeGeneralSettingsConfig, safeArray } from '../lib/safeArrays';
import {
  callAdminModerateProduct,
  callAdminProcessPayout,
  callAdminReviewSellerRequest,
  USE_CLOUD_FUNCTIONS,
} from '../lib/secureBackend';
import {
  adminDeleteFirebaseAuthUser,
  permanentlyDeleteUserFirestoreData,
} from '../lib/accountDeletion';
import {
  isPrimarySuperAdminEmail,
  resetAllMarketplaceData,
} from '../lib/marketplaceReset';
import {
  ADMIN_ROLE_LABELS,
  ALL_ADMIN_MENUS,
  createAppNotification,
  hasMenuAccess,
  logAdminActivity,
} from '../lib/adminPermissions';
import {
  buildWalletLedgerEntry,
  canTransitionPayoutStatus,
} from '../lib/financialLedger';
import {
  isDemoProductRecord,
  isDemoSellerRecord,
} from '../data/demoCatalog';
import {
  mergeCatalogProducts,
  mergeCatalogSellers,
  mergeDisplayOrders,
  mergeDisplaySellerOrders,
} from '../lib/demoModeHelpers';
import {
  ActivityLog,
  AdminAccount,
  AdminMenuId,
  AdminRoleKey,
  AppNotification,
  BrandRecord,
  Category,
  Coupon,
  DisputeRecord,
  GeneralSettingsConfig,
  MarketplaceOrder,
  PayoutRequest,
  Product,
  ProductAttribute,
  SellerOrder,
  SellerRequest,
  SellerStore,
  SellerVerification,
  ShippingZone,
  StaticPageDoc,
  SupportTicket,
  UserProfile,
  ManualWalletTransaction,
  WalletTopupRequest,
  WalletTransaction,
  WalletWithdrawalRequest,
} from '../types/marketplace';
import {
  SuperAdminCommissionPayoutPanel,
  SuperAdminModerationPanel,
  SuperAdminSellersPanel,
  WebsiteControlsCard,
} from './admin/SuperAdminPanels';
import { SellerBadgesPanel } from './admin/SellerBadgesPanel';
import { BuyerRequestsAdminPanel } from './admin/BuyerRequestsAdminPanel';
import { GroupDealsAdminPanel } from './admin/GroupDealsAdminPanel';
import { CitySettingsCard } from './admin/CitySettingsCard';
import { SponsoredCampaignsPanel } from './admin/SponsoredCampaignsPanel';
import { PaymentSettingsPanel } from './admin/PaymentSettingsPanel';
import { PaymentMethodsControlPanel } from './admin/PaymentMethodsControlPanel';
import { AdminDashboardOverview } from './admin/AdminDashboardOverview';
import {
  CategoriesAttributesPanel,
  CustomerManagementPanel,
  ProductManagementPanel,
} from './admin/CustomerProductModules';
import {
  DisputesManagementPanel,
  OrdersManagementPanel,
  PaymentsTransactionsPanel,
  ReturnsRefundsPanel,
} from './admin/OrdersReturnsDisputesModules';
import {
  AnalyticsReportsPanel,
  CouponsPromotionsPanel,
  ShippingManagementPanel,
  WebsiteBannersAndPagesPanel,
} from './admin/OperationsModules';
import {
  ActivityLogsPanel,
  AdminManagementPanel,
  GeneralSettingsPanel,
  NotificationsPanel,
  SupportTicketsPanel,
} from './admin/PlatformModules';
import { BannerSettingsPanel } from './admin/BannerSettingsPanel';

type AdminTab = AdminMenuId;
type ReqFilter = 'all' | 'pending' | 'approved' | 'rejected';

const ALLOWED_ADMIN_EMAIL = 'faiziabbas51214@gmail.com';

const BADGE_MENU_IDS = [
  'seller-requests',
  'sellers',
  'moderation',
  'orders',
  'returns',
  'disputes',
  'payments',
  'commission-payout',
] as const;

type BadgeMenuId = (typeof BADGE_MENU_IDS)[number];

const BADGE_MENU_LABELS: Record<BadgeMenuId, string> = {
  'seller-requests': 'Seller Requests',
  sellers: 'Seller Management',
  moderation: 'Product Moderation',
  orders: 'Orders Management',
  returns: 'Returns & Refunds',
  disputes: 'Disputes Management',
  payments: 'Payments & Transactions',
  'commission-payout': 'Payouts & Commission',
};

const SEEN_STORAGE_PREFIX = 'abbasihub_admin_seen_v1_';

function toTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof raw === 'object') {
    if ('toDate' in raw && typeof (raw as { toDate?: unknown }).toDate === 'function') {
      const d = (raw as { toDate: () => Date }).toDate();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : 0;
    }
    if ('seconds' in raw && typeof (raw as { seconds?: unknown }).seconds === 'number') {
      return (raw as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

function formatDateLabel(raw: unknown): string {
  const ms = toTimestampMs(raw);
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString();
}

function sortSellerRequestsPendingFirst(list: SellerRequest[]): SellerRequest[] {
  return [...list].sort((a, b) => {
    const aPending = a.status === 'pending' ? 0 : 1;
    const bPending = b.status === 'pending' ? 0 : 1;
    if (aPending !== bPending) return aPending - bPending;
    return toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
  });
}

function readSeenIdsMap(uid: string | undefined): Partial<Record<BadgeMenuId, string[]>> {
  if (!uid || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(`${SEEN_STORAGE_PREFIX}${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Partial<Record<BadgeMenuId, string[]>> = {};
    for (const id of BADGE_MENU_IDS) {
      const arr = (parsed as Record<string, unknown>)[id];
      if (Array.isArray(arr)) {
        out[id] = arr.filter((v): v is string => typeof v === 'string').slice(-500);
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeSeenIdsMap(uid: string | undefined, next: Partial<Record<BadgeMenuId, string[]>>) {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${SEEN_STORAGE_PREFIX}${uid}`, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function extractPermissionDenied(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : '';
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  return code === 'permission-denied' || msg.includes('Missing or insufficient permissions');
}

const RED_BADGE_CLS =
  'ms-auto bg-[#FF0000] text-white text-[11px] font-bold rounded-full min-w-[20px] h-[20px] px-1 inline-flex items-center justify-center leading-none tabular-nums shrink-0';

export const AdminDashboardPage: React.FC = () => {
  const {
    firebaseUser,
    categories: contextCategories,
    paymentConfig,
    savePaymentSettings,
    savePaymentSection,
    loadAdminPaymentSecrets,
    logout,
    navigate,
    refreshCatalog,
    showToast,
    language,
    setLanguage,
    ap,
    demoMode,
    setDemoMode,
    fbaEnabled,
    setFbaEnabled,
    cloudinarySettings,
    saveCloudinarySettings,
    sellerBadgeConfig,
    saveSellerBadgeConfig,
    cityList,
    saveCityList,
    setSellerManualBadge,
    removeSellerManualBadge,
    reviews: liveMarketplaceReviews,
    demoSellers,
    demoProducts,
    demoOrders,
    demoSellerOrders,
  } = useMarketplace();
  const { config, websiteName, websiteTagline, saveWebsiteBranding, updateConfig } = useSiteConfig();

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [roleChecked, setRoleChecked] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [adminRole, setAdminRole] = useState<AdminRoleKey | null>(null);
  const [adminPermissions, setAdminPermissions] = useState<AdminMenuId[]>([]);

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [togglingDemoMode, setTogglingDemoMode] = useState(false);
  const [togglingFba, setTogglingFba] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement | null>(null);
  const [seenIdsByMenu, setSeenIdsByMenu] = useState<Partial<Record<BadgeMenuId, string[]>>>({});
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [reqFilter, setReqFilter] = useState<ReqFilter>('all');
  const [reqSearch, setReqSearch] = useState('');
  const [reqPage, setReqPage] = useState(1);
  const [requests, setRequests] = useState<SellerRequest[]>([]);
  const [reqLoading, setReqLoading] = useState(false);
  const [selectedReq, setSelectedReq] = useState<SellerRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [infoRequestNote, setInfoRequestNote] = useState('');
  const [cnicPreview, setCnicPreview] = useState<{ label: string; url: string } | null>(null);

  // Super Admin Firestore State
  const [dataLoading, setDataLoading] = useState(false);
  const [permissionDeniedCollections, setPermissionDeniedCollections] = useState<string[]>([]);
  const [sellers, setSellers] = useState<SellerStore[]>([]);
  const [sellerVerifications, setSellerVerifications] = useState<SellerVerification[]>([]);
  const [customers, setCustomers] = useState<UserProfile[]>([]);
  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<MarketplaceOrder[]>([]);
  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [disputes, setDisputes] = useState<DisputeRecord[]>([]);
  const [adminCategories, setAdminCategories] = useState<Category[]>(contextCategories);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);
  const [walletTopups, setWalletTopups] = useState<WalletTopupRequest[]>([]);
  const [walletWithdrawals, setWalletWithdrawals] = useState<WalletWithdrawalRequest[]>([]);
  const [manualWalletTxs, setManualWalletTxs] = useState<ManualWalletTransaction[]>([]);
  const [brands, setBrands] = useState<BrandRecord[]>([]);
  const [attributes, setAttributes] = useState<ProductAttribute[]>([]);
  const [shippingZones, setShippingZones] = useState<ShippingZone[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [staticPages, setStaticPages] = useState<StaticPageDoc[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  // Global Platform Settings State
  const [commissionRate, setCommissionRate] = useState<number>(10);
  const [defaultDeliveryCharge, setDefaultDeliveryCharge] = useState<number>(250);
  const [freeShippingThreshold, setFreeShippingThreshold] = useState<number>(10000);
  const [generalSettings, setGeneralSettings] = useState<GeneralSettingsConfig>(() =>
    normalizeGeneralSettingsConfig({
      siteName: websiteName,
      tagline: websiteTagline || 'Multi-Vendor Marketplace',
      logoUrl: config.header.logoImage || '',
      faviconUrl: config.header.logoImage || '',
    }),
  );

  // Strict Admin RBAC check: ONLY faiziabbas51214@gmail.com is permitted to open the Admin Panel.
  useEffect(() => {
    let active = true;
    void (async () => {
      if (!firebaseUser) {
        if (active) {
          setIsSuperAdmin(false);
          setAdminRole(null);
          setAdminPermissions([]);
          setRoleChecked(true);
        }
        return;
      }
      const normalizedEmail = (firebaseUser.email || '').trim().toLowerCase();
      if (normalizedEmail !== ALLOWED_ADMIN_EMAIL) {
        if (active) {
          setAdminRole(null);
          setAdminPermissions([]);
          setIsSuperAdmin(false);
          setRoleChecked(true);
        }
        return;
      }
      setRoleChecked(false);
      try {
        const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid)).catch(() => null);
        const adminData =
          adminSnap && adminSnap.exists() ? (adminSnap.data() as AdminAccount) : null;
        if (adminData && adminData.active === false) {
          if (active) {
            setAdminRole(null);
            setAdminPermissions([]);
            setIsSuperAdmin(false);
            setRoleChecked(true);
          }
          return;
        }
        if (active) {
          setAdminRole('super_admin');
          setAdminPermissions([]);
          setIsSuperAdmin(true);
          setRoleChecked(true);
        }
      } catch {
        if (active) {
          setAdminRole('super_admin');
          setAdminPermissions([]);
          setIsSuperAdmin(true);
          setRoleChecked(true);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  useEffect(() => {
    if (!roleChecked || !isSuperAdmin || !adminRole) return;
    if (!hasMenuAccess(adminRole, adminPermissions, tab)) {
      const fallbackTab =
        ALL_ADMIN_MENUS.find((m) => hasMenuAccess(adminRole, adminPermissions, m)) || 'dashboard';
      setTab(fallbackTab);
    }
  }, [adminPermissions, adminRole, isSuperAdmin, roleChecked, tab]);

  const recordLog = useCallback(
    async (action: string, module: string, targetType: string, targetId: string, details: string) => {
      if (!firebaseUser) return;
      const entry = await logAdminActivity({
        adminId: firebaseUser.uid,
        adminEmail: firebaseUser.email || 'admin',
        adminRole: adminRole || 'admin',
        action,
        module,
        targetType,
        targetId,
        details,
      });
      if (entry) {
        setActivityLogs((prev) => [entry, ...prev]);
      }
    },
    [adminRole, firebaseUser],
  );

  const sendNotification = useCallback(
    async (params: Omit<AppNotification, 'id' | 'read' | 'createdAt'>) => {
      const created = await createAppNotification(params);
      if (created) {
        setNotifications((prev) => [created, ...prev]);
      }
    },
    [],
  );

  const loadRequests = useCallback(async () => {
    if (!isSuperAdmin) return;
    setReqLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'seller_requests'), limit(150)));
      const list = snap.docs.map((d) => ({ ...(d.data() as SellerRequest), id: d.id }));
      setRequests(sortSellerRequestsPendingFirst(list));
    } catch (err) {
      if (extractPermissionDenied(err)) {
        setPermissionDeniedCollections((prev) =>
          prev.includes('seller_requests') ? prev : [...prev, 'seller_requests'],
        );
        showToast('Firestore rules blocked reading seller_requests.', 'error');
      } else {
        showToast('Could not load seller_requests from Firestore.', 'error');
      }
    } finally {
      setReqLoading(false);
    }
  }, [isSuperAdmin, showToast]);

  const loadAllAdminData = useCallback(async () => {
    if (!isSuperAdmin) return;
    setDataLoading(true);
    const denied: string[] = [];
    const safeRead = async <T,>(name: string, p: Promise<T>): Promise<T | null> => {
      try {
        return await p;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
        if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
          denied.push(name);
        }
        return null;
      }
    };
    try {
      const [
        reqSnap,
        sellersSnap,
        verificationsSnap,
        usersSnap,
        productsSnap,
        ordersSnap,
        sellerOrdersSnap,
        payoutsSnap,
        disputesSnap,
        categoriesSnap,
        walletTxSnap,
        brandsSnap,
        attrsSnap,
        shippingSnap,
        couponsSnap,
        pagesSnap,
        notifSnap,
        ticketsSnap,
        adminsSnap,
        logsSnap,
        configSnap,
        generalSnap,
      ] = await Promise.all([
        safeRead('seller_requests', getDocs(query(collection(db, 'seller_requests'), limit(150)))),
        safeRead('sellers', getDocs(query(collection(db, 'sellers'), limit(200)))),
        safeRead('sellerVerifications', getDocs(query(collection(db, 'sellerVerifications'), limit(200)))),
        safeRead('users', getDocs(query(collection(db, 'users'), limit(300)))),
        safeRead('products', getDocs(query(collection(db, 'products'), limit(300)))),
        safeRead('orders', getDocs(query(collection(db, 'orders'), limit(250)))),
        safeRead('sellerOrders', getDocs(query(collection(db, 'sellerOrders'), limit(300)))),
        safeRead('payoutRequests', getDocs(query(collection(db, 'payoutRequests'), limit(200)))),
        safeRead('disputes', getDocs(query(collection(db, 'disputes'), limit(200)))),
        safeRead('categories', getDocs(query(collection(db, 'categories'), limit(100)))),
        safeRead('walletTransactions', getDocs(query(collection(db, 'walletTransactions'), limit(250)))),
        safeRead('brands', getDocs(query(collection(db, 'brands'), limit(150)))),
        safeRead('productAttributes', getDocs(query(collection(db, 'productAttributes'), limit(150)))),
        safeRead('shippingZones', getDocs(query(collection(db, 'shippingZones'), limit(150)))),
        safeRead('coupons', getDocs(query(collection(db, 'coupons'), limit(150)))),
        safeRead('staticPages', getDocs(query(collection(db, 'staticPages'), limit(100)))),
        safeRead('notifications', getDocs(query(collection(db, 'notifications'), limit(200)))),
        safeRead('supportTickets', getDocs(query(collection(db, 'supportTickets'), limit(200)))),
        safeRead('admins', getDocs(query(collection(db, 'admins'), limit(100)))),
        safeRead('activityLogs', getDocs(query(collection(db, 'activityLogs'), limit(300)))),
        safeRead('config/marketplace', getDoc(doc(db, 'config', 'marketplace'))),
        safeRead('config/generalSettings', getDoc(doc(db, 'config', 'generalSettings'))),
      ]);
      setPermissionDeniedCollections(denied);

      if (reqSnap) {
        setRequests(
          sortSellerRequestsPendingFirst(
            reqSnap.docs.map((d) => ({ ...(d.data() as SellerRequest), id: d.id })),
          ),
        );
      }
      if (sellersSnap) {
        setSellers(sellersSnap.docs.map((d) => d.data() as SellerStore));
      }
      if (verificationsSnap) {
        setSellerVerifications(
          verificationsSnap.docs.map((d) => ({ ...(d.data() as SellerVerification), sellerId: d.id })),
        );
      }
      if (usersSnap) {
        setCustomers(usersSnap.docs.map((d) => ({ ...(d.data() as UserProfile), uid: d.id })));
      }
      if (productsSnap) {
        setAdminProducts(
          productsSnap.docs
            .map((d) => d.data() as Product)
            .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')),
        );
      }
      if (ordersSnap) {
        setOrders(
          ordersSnap.docs
            .map((d) => ({ ...(d.data() as MarketplaceOrder), id: d.id }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
      }
      if (sellerOrdersSnap) {
        setSellerOrders(
          sellerOrdersSnap.docs
            .map((d) => ({ ...(d.data() as SellerOrder), id: d.id }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
      }
      if (payoutsSnap) {
        setPayouts(
          payoutsSnap.docs
            .map((d) => ({ ...(d.data() as PayoutRequest), id: d.id }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
      }
      if (disputesSnap) {
        setDisputes(
          disputesSnap.docs
            .map((d) => ({ ...(d.data() as DisputeRecord), id: d.id }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
      }
      if (categoriesSnap && !categoriesSnap.empty) {
        setAdminCategories(
          categoriesSnap.docs
            .map((d) => d.data() as Category)
            .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
        );
      } else {
        setAdminCategories(contextCategories);
      }
      if (walletTxSnap) {
        setWalletTransactions(
          walletTxSnap.docs
            .map((d) => ({ ...(d.data() as WalletTransaction), id: d.id }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
      }
      if (brandsSnap) setBrands(brandsSnap.docs.map((d) => ({ ...(d.data() as BrandRecord), id: d.id })));
      if (attrsSnap) setAttributes(attrsSnap.docs.map((d) => ({ ...(d.data() as ProductAttribute), id: d.id })));
      if (shippingSnap) setShippingZones(shippingSnap.docs.map((d) => ({ ...(d.data() as ShippingZone), id: d.id })));
      if (couponsSnap) setCoupons(couponsSnap.docs.map((d) => ({ ...(d.data() as Coupon), id: d.id })));
      if (pagesSnap) setStaticPages(pagesSnap.docs.map((d) => ({ ...(d.data() as StaticPageDoc), id: d.id })));
      if (notifSnap) {
        setNotifications(
          notifSnap.docs
            .map((d) => ({ ...(d.data() as AppNotification), id: d.id }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
      }
      if (ticketsSnap) {
        setSupportTickets(
          ticketsSnap.docs
            .map((d) => ({ ...(d.data() as SupportTicket), id: d.id }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
      }
      if (adminsSnap) setAdmins(adminsSnap.docs.map((d) => ({ ...(d.data() as AdminAccount), uid: d.id })));
      if (logsSnap) {
        setActivityLogs(
          logsSnap.docs
            .map((d) => ({ ...(d.data() as ActivityLog), id: d.id }))
            .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || '')),
        );
      }
      if (configSnap && configSnap.exists()) {
        const data = configSnap.data();
        if (typeof data.defaultCommissionRate === 'number') setCommissionRate(data.defaultCommissionRate);
        if (typeof data.defaultDeliveryCharge === 'number') setDefaultDeliveryCharge(data.defaultDeliveryCharge);
        if (typeof data.freeShippingThreshold === 'number') setFreeShippingThreshold(data.freeShippingThreshold);
      }
      if (generalSnap && generalSnap.exists()) {
        setGeneralSettings((prev) =>
          normalizeGeneralSettingsConfig(generalSnap.data(), prev),
        );
      }
    } finally {
      setDataLoading(false);
    }
  }, [contextCategories, isSuperAdmin]);

  // Hydrate mark-as-seen IDs per admin UID from localStorage
  useEffect(() => {
    if (isSuperAdmin && firebaseUser?.uid) {
      setSeenIdsByMenu(readSeenIdsMap(firebaseUser.uid));
    } else {
      setSeenIdsByMenu({});
    }
  }, [isSuperAdmin, firebaseUser?.uid]);

  // Close Bell dropdown on outside click or Escape key
  useEffect(() => {
    if (!bellOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) {
        setBellOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBellOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [bellOpen]);

  // Refresh the 7 badge-driving collections in one parallel batch (used by 30s fallback timer)
  const refreshLiveBadgeCounts = useCallback(async () => {
    if (!isSuperAdmin) return;
    const denied: string[] = [];
    const safeRead = async <T,>(name: string, p: Promise<T>): Promise<T | null> => {
      try {
        return await p;
      } catch (err) {
        if (extractPermissionDenied(err)) {
          denied.push(name);
        }
        return null;
      }
    };
    const [reqSnap, sellersSnap, productsSnap, ordersSnap, disputesSnap, walletTxSnap, payoutsSnap, notifSnap] =
      await Promise.all([
        safeRead('seller_requests', getDocs(query(collection(db, 'seller_requests'), limit(150)))),
        safeRead('sellers', getDocs(query(collection(db, 'sellers'), limit(200)))),
        safeRead('products', getDocs(query(collection(db, 'products'), limit(300)))),
        safeRead('orders', getDocs(query(collection(db, 'orders'), limit(250)))),
        safeRead('disputes', getDocs(query(collection(db, 'disputes'), limit(200)))),
        safeRead('walletTransactions', getDocs(query(collection(db, 'walletTransactions'), limit(250)))),
        safeRead('payoutRequests', getDocs(query(collection(db, 'payoutRequests'), limit(200)))),
        safeRead('notifications', getDocs(query(collection(db, 'notifications'), limit(200)))),
      ]);
    if (reqSnap) {
      setRequests(
        sortSellerRequestsPendingFirst(
          reqSnap.docs.map((d) => ({ ...(d.data() as SellerRequest), id: d.id })),
        ),
      );
    }
    if (sellersSnap) {
      setSellers(sellersSnap.docs.map((d) => d.data() as SellerStore));
    }
    if (productsSnap) {
      setAdminProducts(
        productsSnap.docs
          .map((d) => d.data() as Product)
          .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')),
      );
    }
    if (ordersSnap) {
      setOrders(
        ordersSnap.docs
          .map((d) => ({ ...(d.data() as MarketplaceOrder), id: d.id }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
    }
    if (disputesSnap) {
      setDisputes(
        disputesSnap.docs
          .map((d) => ({ ...(d.data() as DisputeRecord), id: d.id }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
    }
    if (walletTxSnap) {
      setWalletTransactions(
        walletTxSnap.docs
          .map((d) => ({ ...(d.data() as WalletTransaction), id: d.id }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
    }
    if (payoutsSnap) {
      setPayouts(
        payoutsSnap.docs
          .map((d) => ({ ...(d.data() as PayoutRequest), id: d.id }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
    }
    if (notifSnap) {
      setNotifications(
        notifSnap.docs
          .map((d) => ({ ...(d.data() as AppNotification), id: d.id }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
    }
    if (denied.length > 0) {
      setPermissionDeniedCollections((prev) => Array.from(new Set([...prev, ...denied])));
    }
  }, [isSuperAdmin]);

  // Initial batch load + real-time Firestore onSnapshot listeners + 30s periodic refresh
  useEffect(() => {
    if (!isSuperAdmin) return;
    void loadAllAdminData();

    const addDenied = (name: string) => (err: unknown) => {
      if (extractPermissionDenied(err)) {
        setPermissionDeniedCollections((prev) => (prev.includes(name) ? prev : [...prev, name]));
      }
    };

    const unsubscribers = [
      onSnapshot(
        query(collection(db, 'seller_requests'), limit(150)),
        (snap) => {
          setRequests(
            sortSellerRequestsPendingFirst(
              snap.docs.map((d) => ({ ...(d.data() as SellerRequest), id: d.id })),
            ),
          );
        },
        addDenied('seller_requests'),
      ),
      onSnapshot(
        query(collection(db, 'sellers'), limit(200)),
        (snap) => {
          setSellers(snap.docs.map((d) => d.data() as SellerStore));
        },
        addDenied('sellers'),
      ),
      onSnapshot(
        query(collection(db, 'products'), limit(300)),
        (snap) => {
          setAdminProducts(
            snap.docs
              .map((d) => d.data() as Product)
              .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')),
          );
        },
        addDenied('products'),
      ),
      onSnapshot(
        query(collection(db, 'orders'), limit(250)),
        (snap) => {
          setOrders(
            snap.docs
              .map((d) => ({ ...(d.data() as MarketplaceOrder), id: d.id }))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
          );
        },
        addDenied('orders'),
      ),
      onSnapshot(
        query(collection(db, 'disputes'), limit(200)),
        (snap) => {
          setDisputes(
            snap.docs
              .map((d) => ({ ...(d.data() as DisputeRecord), id: d.id }))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
          );
        },
        addDenied('disputes'),
      ),
      onSnapshot(
        query(collection(db, 'walletTransactions'), limit(250)),
        (snap) => {
          setWalletTransactions(
            snap.docs
              .map((d) => ({ ...(d.data() as WalletTransaction), id: d.id }))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
          );
        },
        addDenied('walletTransactions'),
      ),
      onSnapshot(
        query(collection(db, 'payoutRequests'), limit(200)),
        (snap) => {
          setPayouts(
            snap.docs
              .map((d) => ({ ...(d.data() as PayoutRequest), id: d.id }))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
          );
        },
        addDenied('payoutRequests'),
      ),
      onSnapshot(
        query(collection(db, 'wallet_topups'), limit(200)),
        (snap) => {
          setWalletTopups(
            snap.docs
              .map((d) => ({ ...(d.data() as WalletTopupRequest), id: d.id }))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
          );
        },
        addDenied('wallet_topups'),
      ),
      onSnapshot(
        query(collection(db, 'wallet_withdrawals'), limit(200)),
        (snap) => {
          setWalletWithdrawals(
            snap.docs
              .map((d) => ({ ...(d.data() as WalletWithdrawalRequest), id: d.id }))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
          );
        },
        addDenied('wallet_withdrawals'),
      ),
      onSnapshot(
        query(collection(db, 'wallet_transactions'), limit(250)),
        (snap) => {
          setManualWalletTxs(
            snap.docs
              .map((d) => ({ ...(d.data() as ManualWalletTransaction), id: d.id }))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
          );
        },
        addDenied('wallet_transactions'),
      ),
      onSnapshot(
        query(collection(db, 'notifications'), limit(200)),
        (snap) => {
          setNotifications(
            snap.docs
              .map((d) => ({ ...(d.data() as AppNotification), id: d.id }))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
          );
        },
        addDenied('notifications'),
      ),
    ];

    const intervalId = window.setInterval(() => {
      void refreshLiveBadgeCounts();
    }, 30000);

    return () => {
      window.clearInterval(intervalId);
      for (const unsub of unsubscribers) {
        unsub();
      }
    };
  }, [isSuperAdmin, loadAllAdminData, refreshLiveBadgeCounts]);

  const unreadNewSellerNotifs = useMemo(
    () =>
      notifications.filter(
        (n) => n.audience === 'admin' && n.type === 'seller_registration' && !n.read,
      ),
    [notifications],
  );

  // Compute pending item IDs per menu for all 8 required badge menus
  const pendingIdsByMenu = useMemo<Record<BadgeMenuId, string[]>>(() => {
    const safeRequests = safeArray(requests);
    const safeSellers = safeArray(sellers);
    const safeAdminProducts = safeArray(adminProducts);
    const safeOrders = safeArray(orders);
    const safeDisputes = safeArray(disputes);
    const safeWalletTopups = safeArray(walletTopups);
    const safeWalletWithdrawals = safeArray(walletWithdrawals);
    const safeWalletTransactions = safeArray(walletTransactions);
    const safePayouts = safeArray(payouts);

    const baseSellerRequestIds = safeRequests
      .filter((r) => r.status === 'pending')
      .map((r) => r.id);
    const extraSellerNotifIds = safeArray(unreadNewSellerNotifs)
      .filter(
        (n) =>
          !safeRequests.some(
            (r) =>
              r.status === 'pending' &&
              ((n.recipientId && r.uid === n.recipientId) ||
                (n.message && r.email && n.message.toLowerCase().includes(r.email.toLowerCase()))),
          ),
      )
      .map((n) => `notif-${n.id}`);
    const sellerRequestIds = [...baseSellerRequestIds, ...extraSellerNotifIds];

    const sellerIds = safeSellers
      .filter((s) => s.status === 'pending' || s.status === 'suspended')
      .map((s) => s.sellerId || s.slug || s.storeName);

    const moderationIds = safeAdminProducts
      .filter((p) => {
        const mod = String(p.moderationStatus || '').toLowerCase();
        const st = String(p.status || '').toLowerCase();
        return (
          mod === 'pending' ||
          mod === 'pending_review' ||
          st === 'pending' ||
          st === 'pending_review' ||
          st === 'draft'
        );
      })
      .map((p) => p.id);

    const orderIds = safeOrders
      .filter((o) => {
        const st = String(o.orderStatus || '').toLowerCase();
        const ps = String(o.paymentStatus || '').toLowerCase();
        return st === 'pending' || st === 'new' || ps === 'payment_pending';
      })
      .map((o) => o.id);

    const returnIds = safeDisputes
      .filter(
        (d) =>
          (d.type === 'return' || d.type === 'refund') &&
          ['open', 'pending', 'investigating', 'escalated'].includes(String(d.status || '').toLowerCase()),
      )
      .map((d) => d.id);

    const disputeIds = safeDisputes
      .filter((d) => {
        const st = String(d.status || '').toLowerCase();
        return st === 'open' || st === 'pending';
      })
      .map((d) => d.id);

    const paymentIds = [
      ...safeWalletTopups.filter((t) => t.status === 'pending').map((t) => `topup-${t.id}`),
      ...safeWalletWithdrawals.filter((w) => w.status === 'pending').map((w) => `wdr-${w.id}`),
      ...safeWalletTransactions
        .filter((t) => {
          const legacy = String((t as WalletTransaction & { wallet_topup_status?: string }).wallet_topup_status || '').toLowerCase();
          return (t.type === 'topup' && t.status === 'pending') || legacy === 'pending';
        })
        .map((t) => t.id),
    ];

    const payoutIds = safePayouts
      .filter((p) => {
        const legacy = String((p as PayoutRequest & { payout_status?: string }).payout_status || '').toLowerCase();
        return p.status === 'pending' || legacy === 'pending';
      })
      .map((p) => p.id);

    return {
      'seller-requests': sellerRequestIds,
      sellers: sellerIds,
      moderation: moderationIds,
      orders: orderIds,
      returns: returnIds,
      disputes: disputeIds,
      payments: paymentIds,
      'commission-payout': payoutIds,
    };
  }, [adminProducts, disputes, orders, payouts, requests, sellers, unreadNewSellerNotifs, walletTopups, walletTransactions, walletWithdrawals]);

  const unseenCountsByMenu = useMemo<Record<BadgeMenuId, number>>(() => {
    const out = {} as Record<BadgeMenuId, number>;
    for (const menuId of BADGE_MENU_IDS) {
      const seenSet = new Set(seenIdsByMenu[menuId] || []);
      out[menuId] = pendingIdsByMenu[menuId].filter((id) => !seenSet.has(id)).length;
    }
    return out;
  }, [pendingIdsByMenu, seenIdsByMenu]);

  const markMenuItemsSeen = useCallback(
    (menuId: AdminTab) => {
      if (!(BADGE_MENU_IDS as readonly string[]).includes(menuId)) return;
      const typedId = menuId as BadgeMenuId;
      const currentIds = pendingIdsByMenu[typedId];
      if (!currentIds.length) return;
      setSeenIdsByMenu((prev) => {
        const merged = Array.from(new Set([...(prev[typedId] || []), ...currentIds])).slice(-500);
        const next = { ...prev, [typedId]: merged };
        writeSeenIdsMap(firebaseUser?.uid, next);
        return next;
      });
    },
    [firebaseUser?.uid, pendingIdsByMenu],
  );

  const markAllPendingSeen = useCallback(() => {
    setSeenIdsByMenu((prev) => {
      const next: Partial<Record<BadgeMenuId, string[]>> = { ...prev };
      for (const id of BADGE_MENU_IDS) {
        next[id] = Array.from(new Set([...(prev[id] || []), ...pendingIdsByMenu[id]])).slice(-500);
      }
      writeSeenIdsMap(firebaseUser?.uid, next);
      return next;
    });
  }, [firebaseUser?.uid, pendingIdsByMenu]);

  const recentPendingFeed = useMemo(() => {
    const items: Array<{
      id: string;
      menuId: BadgeMenuId;
      notifId?: string;
      title: string;
      subtitle: string;
      timestamp: number;
      unseen: boolean;
    }> = [];
    const seenMap = new Map<BadgeMenuId, Set<string>>();
    for (const id of BADGE_MENU_IDS) {
      seenMap.set(id, new Set(seenIdsByMenu[id] || []));
    }

    for (const n of unreadNewSellerNotifs) {
      const coveredByRequest = requests.some(
        (r) =>
          r.status === 'pending' &&
          ((n.recipientId && r.uid === n.recipientId) ||
            (n.message && r.email && n.message.toLowerCase().includes(r.email.toLowerCase()))),
      );
      if (coveredByRequest) continue;
      items.push({
        id: `sr-notif-${n.id}`,
        menuId: 'seller-requests',
        notifId: n.id,
        title: n.title || 'New Seller Request',
        subtitle: n.message || 'New seller account registered',
        timestamp: toTimestampMs(n.createdAt),
        unseen: !seenMap.get('seller-requests')?.has(`notif-${n.id}`),
      });
    }

    for (const r of requests.filter((x) => x.status === 'pending')) {
      items.push({
        id: `sr-${r.id}`,
        menuId: 'seller-requests',
        title: `New Seller Request: ${r.store?.storeName || r.verification?.fullName || 'New Store'}`,
        subtitle: `${r.email || 'No email'} · ${[r.store?.city, r.store?.country].filter(Boolean).join(', ') || 'Global Seller'}`,
        timestamp: toTimestampMs(r.createdAt),
        unseen: !seenMap.get('seller-requests')?.has(r.id),
      });
    }
    for (const s of sellers.filter((x) => x.status === 'pending' || x.status === 'suspended')) {
      const sid = s.sellerId || s.slug || s.storeName;
      items.push({
        id: `s-${sid}`,
        menuId: 'sellers',
        title: `Seller (${s.status}): ${s.storeName}`,
        subtitle: s.city || 'Marketplace Seller',
        timestamp: toTimestampMs(s.updatedAt || s.createdAt),
        unseen: !seenMap.get('sellers')?.has(sid),
      });
    }
    for (const p of adminProducts.filter((x) => pendingIdsByMenu.moderation.includes(x.id))) {
      items.push({
        id: `p-${p.id}`,
        menuId: 'moderation',
        title: `Product Review: ${p.title}`,
        subtitle: `${p.sellerName || 'Seller'} · ${p.status}`,
        timestamp: toTimestampMs(p.updatedAt || p.createdAt),
        unseen: !seenMap.get('moderation')?.has(p.id),
      });
    }
    for (const o of orders.filter((x) => pendingIdsByMenu.orders.includes(x.id))) {
      items.push({
        id: `o-${o.id}`,
        menuId: 'orders',
        title: `Pending Order: ${o.id}`,
        subtitle: `${o.buyerName || 'Customer'} · Rs ${Number(o.grandTotal || 0).toLocaleString()}`,
        timestamp: toTimestampMs(o.createdAt),
        unseen: !seenMap.get('orders')?.has(o.id),
      });
    }
    for (const d of disputes.filter((x) => pendingIdsByMenu.returns.includes(x.id))) {
      items.push({
        id: `ret-${d.id}`,
        menuId: 'returns',
        title: `Return/Refund: ${d.orderId}`,
        subtitle: d.reason || d.status,
        timestamp: toTimestampMs(d.createdAt),
        unseen: !seenMap.get('returns')?.has(d.id),
      });
    }
    for (const d of disputes.filter((x) => pendingIdsByMenu.disputes.includes(x.id) && !pendingIdsByMenu.returns.includes(x.id))) {
      items.push({
        id: `d-${d.id}`,
        menuId: 'disputes',
        title: `Open Dispute: ${d.orderId}`,
        subtitle: d.reason || d.status,
        timestamp: toTimestampMs(d.createdAt),
        unseen: !seenMap.get('disputes')?.has(d.id),
      });
    }
    for (const t of walletTopups.filter((x) => x.status === 'pending')) {
      items.push({
        id: `mtop-${t.id}`,
        menuId: 'payments',
        title: `Deposit Request: PKR ${Number(t.amount || 0).toLocaleString()}`,
        subtitle: `${t.userName || t.userEmail} · ${t.method.toUpperCase()} · TID: ${t.tid}`,
        timestamp: toTimestampMs(t.createdAt),
        unseen: !seenMap.get('payments')?.has(`topup-${t.id}`),
      });
    }
    for (const w of walletWithdrawals.filter((x) => x.status === 'pending')) {
      items.push({
        id: `mwdr-${w.id}`,
        menuId: 'payments',
        title: `Withdrawal Request: PKR ${Number(w.amount || 0).toLocaleString()}`,
        subtitle: `${w.userName} · ${w.method.toUpperCase()} · ${w.userAccountNumber}`,
        timestamp: toTimestampMs(w.createdAt),
        unseen: !seenMap.get('payments')?.has(`wdr-${w.id}`),
      });
    }
    for (const t of walletTransactions.filter((x) => pendingIdsByMenu.payments.includes(x.id))) {
      items.push({
        id: `tx-${t.id}`,
        menuId: 'payments',
        title: `Pending Top-up: Rs ${Number(t.amountPKR || 0).toLocaleString()}`,
        subtitle: t.title || t.userId,
        timestamp: toTimestampMs(t.createdAt),
        unseen: !seenMap.get('payments')?.has(t.id),
      });
    }
    for (const p of payouts.filter((x) => pendingIdsByMenu['commission-payout'].includes(x.id))) {
      items.push({
        id: `pay-${p.id}`,
        menuId: 'commission-payout',
        title: `Payout Request: ${p.sellerName}`,
        subtitle: `Rs ${Number(p.amount || 0).toLocaleString()} · ${p.bankName || p.payoutMethod || 'Payout'}`,
        timestamp: toTimestampMs(p.createdAt),
        unseen: !seenMap.get('commission-payout')?.has(p.id),
      });
    }

    return items
      .sort((a, b) => {
        if (a.unseen !== b.unseen) return a.unseen ? -1 : 1;
        return b.timestamp - a.timestamp;
      })
      .slice(0, 12);
  }, [adminProducts, disputes, orders, payouts, pendingIdsByMenu, requests, seenIdsByMenu, sellers, unreadNewSellerNotifs, walletTopups, walletTransactions, walletWithdrawals]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    const trimmedEmail = loginEmail.trim();
    if (trimmedEmail.toLowerCase() !== ALLOWED_ADMIN_EMAIL) {
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
      }
      setLoginError('Access Denied');
      return;
    }
    setLoginLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, trimmedEmail, loginPass);
      if ((cred.user.email || '').trim().toLowerCase() !== ALLOWED_ADMIN_EMAIL) {
        await signOut(auth).catch(() => {});
        setLoginError('Access Denied');
        return;
      }
      setLoginPass('');
    } catch {
      setLoginError('Access Denied');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleApproveReject = async (
    req: SellerRequest,
    status: 'approved' | 'rejected',
    note?: string,
  ) => {
    try {
      const now = new Date().toISOString();
      const adminNote = status === 'rejected' ? (note ?? rejectReason).trim() : '';
      if (USE_CLOUD_FUNCTIONS) {
        await callAdminReviewSellerRequest({
          reqId: req.id,
          status,
          adminNote,
          commissionRate,
        });
      } else {
        await updateDoc(doc(db, 'seller_requests', req.id), {
          status,
          adminNote,
          updatedAt: now,
        });
        const uRef = doc(db, 'users', req.uid);
        const [uSnap, ownedStoresSnap] = await Promise.all([
          getDoc(uRef).catch(() => null),
          getDocs(query(collection(db, 'sellers'), where('ownerId', '==', req.uid), limit(5))).catch(() => null),
        ]);
        const ownedStores = ownedStoresSnap
          ? ownedStoresSnap.docs.map((d) => d.data() as SellerStore)
          : [];
        const existingApprovedStore = ownedStores.find((s) => s.status === 'approved');
        const userDocData = uSnap && uSnap.exists() ? (uSnap.data() as { sellerId?: string; sellerWalletBalance?: number; sellerHeldBalance?: number }) : null;
        const sellerId =
          existingApprovedStore?.sellerId ||
          ownedStores[0]?.sellerId ||
          userDocData?.sellerId ||
          `seller-${req.uid.slice(0, 12)}`;

        if (status === 'approved') {
          // Grant dual profile ['buyer', 'seller'] while keeping existing buyerWalletBalance & legacy sellerId intact
          const existingSellerBal = userDocData ? Number(userDocData.sellerWalletBalance) : NaN;
          const existingSellerHeld = userDocData ? Number(userDocData.sellerHeldBalance) : NaN;
          await updateDoc(uRef, {
            role: 'seller',
            roles: ['buyer', 'seller'],
            isSeller: true,
            sellerStatus: 'approved',
            pendingSeller: false,
            sellerId,
            ...(Number.isFinite(existingSellerBal) ? {} : { sellerWalletBalance: 0 }),
            ...(Number.isFinite(existingSellerHeld) ? {} : { sellerHeldBalance: 0 }),
            updatedAt: now,
          }).catch(() => {});
          await setDoc(
            doc(db, 'sellers', sellerId),
            {
              sellerId,
              ownerId: req.uid,
              storeName: req.store?.storeName || 'Store',
              slug: req.store?.slug || sellerId,
              tagline: req.store?.tagline || `Independent Seller on ${websiteName}`,
              description: req.store?.description || 'Quality products delivered worldwide.',
              city: req.store?.city || req.verification?.city || '',
              ...((req.store?.province || req.verification?.province)
                ? { province: req.store?.province || req.verification?.province }
                : {}),
              country: req.store?.country || req.verification?.country || '',
              logoColor: 'bg-[#0B5ED7]',
              bannerStyle: 'from-[#0A3A82] via-[#0B5ED7] to-[#3B82F6]',
              status: 'approved',
              isBlocked: false,
              logo: req.store?.logo || req.store?.logoUrl || '',
              banner: req.store?.banner || req.store?.bannerUrl || '',
              commissionRate,
              updatedAt: now,
            },
            { merge: true },
          ).catch(() => {});
        } else {
          // Rejected applicant keeps full Buyer functionality + explicit 'rejected' sellerStatus
          await updateDoc(uRef, {
            role: 'buyer',
            roles: ['buyer'],
            isSeller: false,
            sellerStatus: 'rejected',
            pendingSeller: false,
            updatedAt: now,
          }).catch(() => {});
          await updateDoc(doc(db, 'sellers', sellerId), {
            status: 'rejected',
            updatedAt: now,
          }).catch(() => {});
        }
        void recordLog(
          status === 'approved' ? 'seller_request_approved' : 'seller_request_rejected',
          'seller-requests',
          'seller_request',
          req.id,
          `${status === 'approved' ? 'Approved' : 'Rejected'} ${req.store?.storeName || req.id}${adminNote ? ` — ${adminNote}` : ''}`,
        );
        void sendNotification({
          audience: 'seller',
          recipientId: req.uid,
          recipientEmail: req.email,
          type: 'seller_registration',
          title: status === 'approved' ? 'Seller Application Approved' : 'Seller Application Rejected',
          message:
            status === 'approved'
              ? `Congratulations! Your store "${req.store?.storeName}" is now approved on ${websiteName}.`
              : `Your store "${req.store?.storeName}" application was rejected.${adminNote ? ` Reason: ${adminNote}` : ''}`,
          deliveryChannel: 'in_app',
        });
      }
      setRequests((prev) =>
        prev.map((r) => (r.id === req.id ? { ...r, status, adminNote } : r)),
      );
      if (selectedReq?.id === req.id) {
        setSelectedReq({ ...req, status, adminNote });
      }
      if (status === 'rejected') {
        setRejectReason('');
      }
      void loadAllAdminData();
      showToast(
        status === 'approved'
          ? `Approved ${req.store.storeName}!`
          : `Rejected ${req.store.storeName}.`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update seller request.', 'error');
    }
  };

  const handleRequestSellerInfo = async (req: SellerRequest) => {
    const note = infoRequestNote.trim();
    if (!note) {
      showToast('Please write what additional information is needed.', 'error');
      return;
    }
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'seller_requests', req.id), {
        infoRequestNote: note,
        updatedAt: now,
      });
      setRequests((prev) =>
        prev.map((r) => (r.id === req.id ? { ...r, infoRequestNote: note } : r)),
      );
      if (selectedReq?.id === req.id) {
        setSelectedReq({ ...req, infoRequestNote: note });
      }
      setInfoRequestNote('');
      void recordLog(
        'seller_info_requested',
        'seller-requests',
        'seller_request',
        req.id,
        `Requested additional info from ${req.store?.storeName || req.id}: ${note}`,
      );
      void sendNotification({
        audience: 'seller',
        recipientId: req.uid,
        recipientEmail: req.email,
        type: 'seller_registration',
        title: 'Additional Information Required',
        message: `Admin requested more info for "${req.store?.storeName}": ${note}`,
        deliveryChannel: 'in_app',
      });
      showToast('Additional information request sent to seller.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save info request.', 'error');
    }
  };

  // ---------------- SELLER MANAGEMENT ACTION ----------------
  const handleSellerAction = async (
    seller: SellerStore,
    action: 'approved' | 'rejected' | 'suspended' | 'blocked',
  ) => {
    if (isDemoSellerRecord(seller)) {
      showToast('Demo sellers belong to demoSellers and are hidden when Demo Mode is OFF.', 'info');
      return;
    }
    const now = new Date().toISOString();
    const nextStatus: SellerStore['status'] =
      action === 'blocked' ? 'suspended' : action;
    const isBlocked = action === 'blocked';
    try {
      await updateDoc(doc(db, 'sellers', seller.sellerId), {
        status: nextStatus,
        isBlocked,
        updatedAt: now,
      });

      const isApprovedSellerAction = action === 'approved';
      if (seller.ownerId) {
        await updateDoc(doc(db, 'users', seller.ownerId), {
          role: isApprovedSellerAction ? 'seller' : 'buyer',
          roles: isApprovedSellerAction ? ['buyer', 'seller'] : ['buyer'],
          isSeller: isApprovedSellerAction,
          sellerStatus: isApprovedSellerAction
            ? 'approved'
            : action === 'rejected'
              ? 'rejected'
              : 'none',
          pendingSeller: false,
          ...(isApprovedSellerAction ? { sellerId: seller.sellerId } : {}),
          updatedAt: now,
        }).catch(() => {});
      }

      const matchingReq = requests.find((r) => r.uid === seller.ownerId);
      if (matchingReq && (action === 'approved' || action === 'rejected')) {
        await updateDoc(doc(db, 'seller_requests', matchingReq.id), {
          status: action,
          updatedAt: now,
        }).catch(() => {});
      }

      setSellers((prev) =>
        prev.map((s) =>
          s.sellerId === seller.sellerId ? { ...s, status: nextStatus, isBlocked } : s,
        ),
      );
      void recordLog(
        `seller_${action}`,
        'sellers',
        'seller',
        seller.sellerId,
        `Marked seller "${seller.storeName}" as ${action}.`,
      );
      showToast(`Seller "${seller.storeName}" marked ${action}.`, 'success');
      void refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update seller.', 'error');
    }
  };

  const handlePermanentDeleteUser = async (
    seller: SellerStore,
    options?: { firestoreOnly?: boolean },
  ): Promise<{ ok: boolean; authIamRequired?: boolean; message?: string }> => {
    if (isDemoSellerRecord(seller)) {
      showToast('Demo sellers are display-only and cannot be permanently deleted.', 'info');
      return { ok: false, message: 'Demo sellers are display-only.' };
    }
    const targetUid = String(seller.ownerId || '').trim();
    if (!targetUid) {
      showToast('Seller owner UID is missing.', 'error');
      return { ok: false, message: 'Seller owner UID is missing.' };
    }
    if (targetUid === firebaseUser?.uid) {
      showToast('You cannot delete your active Super Admin account from here.', 'error');
      return { ok: false, message: 'Cannot delete active Super Admin account.' };
    }

    try {
      if (!options?.firestoreOnly) {
        const authRes = await adminDeleteFirebaseAuthUser(targetUid);
        if (!authRes.ok) {
          if (authRes.error === 'FIREBASE_AUTH_IAM_REQUIRED') {
            return {
              ok: false,
              authIamRequired: true,
              message: authRes.message,
            };
          }
          showToast(authRes.message || 'Failed to delete user from Firebase Auth.', 'error');
          return { ok: false, message: authRes.message };
        }
      }

      const cleanup = await permanentlyDeleteUserFirestoreData({
        targetUid,
        sellerId: seller.sellerId,
      });

      setSellers((prev) =>
        prev.filter((s) => s.sellerId !== seller.sellerId && s.ownerId !== targetUid),
      );
      setRequests((prev) => prev.filter((r) => r.uid !== targetUid));
      setAdminProducts((prev) =>
        prev.filter((p) => p.ownerId !== targetUid && p.sellerId !== seller.sellerId),
      );
      setOrders((prev) =>
        prev.map((o) =>
          o.buyerId === targetUid
            ? {
                ...o,
                buyerName: 'Deleted User',
                buyerEmail: '',
                buyerPhone: 'Deleted',
                shippingAddress: 'Deleted User',
              }
            : o,
        ),
      );
      setSellerOrders((prev) =>
        prev.map((so) => ({
          ...so,
          buyerName: so.buyerId === targetUid ? 'Deleted User' : so.buyerName,
          sellerName: so.sellerOwnerId === targetUid ? 'Deleted User' : so.sellerName,
        })),
      );

      void refreshCatalog();
      showToast(
        options?.firestoreOnly
          ? `Deleted Firestore profile, store & ${cleanup.deletedProducts} products; anonymized ${cleanup.anonymizedOrders} orders.`
          : `Permanently deleted user from Auth & Firestore (${cleanup.deletedProducts} products deleted, ${cleanup.anonymizedOrders} orders anonymized).`,
        'success',
      );
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete user permanently.';
      showToast(msg, 'error');
      return { ok: false, message: msg };
    }
  };

  // ---------------- PRODUCT MODERATION ACTION ----------------
  const handleModerateProduct = async (
    product: Product,
    action: 'approved' | 'rejected' | 'suspended',
  ) => {
    if (isDemoProductRecord(product)) {
      showToast('Demo products belong to demoProducts and are hidden when Demo Mode is OFF.', 'info');
      return;
    }
    const now = new Date().toISOString();
    const nextStatus: Product['status'] =
      action === 'approved' ? 'active' : action === 'rejected' ? 'archived' : 'draft';
    try {
      if (USE_CLOUD_FUNCTIONS) {
        await callAdminModerateProduct({ productId: product.id, action });
      } else {
        await updateDoc(doc(db, 'products', product.id), {
          status: nextStatus,
          moderationStatus: action,
          updatedAt: now,
        });
        void recordLog(
          `product_${action}`,
          'moderation',
          'product',
          product.id,
          `Moderated product "${product.title}" -> ${action}`,
        );
      }
      setAdminProducts((prev) =>
        prev.map((p) =>
          p.id === product.id
            ? { ...p, status: nextStatus, moderationStatus: action, updatedAt: now }
            : p,
        ),
      );
      showToast(`Product "${product.title}" ${action}.`, 'success');
      void refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to moderate product.', 'error');
    }
  };

  const handleRemoveProductVideo = async (product: Product) => {
    if (isDemoProductRecord(product)) {
      showToast('Demo products belong to demoProducts and cannot be modified here.', 'info');
      return;
    }
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'products', product.id), {
        videoLink: '',
        videoPlatform: '',
        uploadedVideoUrl: '',
        updatedAt: now,
      });
      void recordLog(
        'product_video_removed',
        'moderation',
        'product',
        product.id,
        `Removed video link/upload from product "${product.title}"`,
      );
      setAdminProducts((prev) =>
        prev.map((p) =>
          p.id === product.id
            ? { ...p, videoLink: '', videoPlatform: '', uploadedVideoUrl: '', updatedAt: now }
            : p,
        ),
      );
      showToast(`Video removed from "${product.title}".`, 'success');
      void refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove product video.', 'error');
    }
  };

  // ---------------- COMMISSION, PAYOUT & SETTINGS ACTIONS ----------------
  const handleSaveMarketplaceSettings = async () => {
    const now = new Date().toISOString();
    try {
      await setDoc(
        doc(db, 'config', 'marketplace'),
        {
          defaultCommissionRate: Number(commissionRate) || 10,
          defaultDeliveryCharge: Number(defaultDeliveryCharge) || 0,
          freeShippingThreshold: Number(freeShippingThreshold) || 10000,
          updatedAt: now,
        },
        { merge: true },
      );
      void recordLog(
        'marketplace_settings_updated',
        'general-settings',
        'config',
        'marketplace',
        `Updated commission=${commissionRate}%, delivery=${defaultDeliveryCharge}, freeShipping=${freeShippingThreshold}`,
      );
      showToast('Commission & delivery settings saved to Firestore!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    }
  };

  const handleSaveGeneralSettings = async (next: GeneralSettingsConfig) => {
    const now = new Date().toISOString();
    const payload: GeneralSettingsConfig = normalizeGeneralSettingsConfig({
      ...next,
      updatedAt: now,
    });
    try {
      await setDoc(doc(db, 'config', 'generalSettings'), payload, { merge: true });
      await setDoc(
        doc(db, 'config', 'marketplace'),
        {
          defaultCommissionRate: Number(next.defaultCommissionRate) || 10,
          updatedAt: now,
        },
        { merge: true },
      );
      setGeneralSettings(payload);
      setCommissionRate(Number(next.defaultCommissionRate) || 10);
      if (next.siteName !== undefined) {
        await saveWebsiteBranding(next.siteName, next.tagline || '', firebaseUser?.email || '');
      }
      void recordLog(
        'general_settings_saved',
        'general-settings',
        'config',
        'generalSettings',
        `Saved general settings (${next.siteName}, ${next.defaultCurrency}, maintenance=${next.maintenanceMode}).`,
      );
      showToast('General Settings saved to Firestore!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save general settings.', 'error');
    }
  };

  const handleResetAllMarketplaceData = useCallback(async () => {
    if (!isPrimarySuperAdminEmail(firebaseUser?.email)) {
      showToast('Only faiziabbas51214@gmail.com can reset marketplace data.', 'error');
      return;
    }
    try {
      const report = await resetAllMarketplaceData();
      void recordLog(
        'marketplace_data_reset',
        'general-settings',
        'firestore',
        'reset-all',
        `Deleted ${report.totalDeletedDocs} docs across marketplace collections (kept admin, categories, and settings).`,
      );
      await Promise.all([loadAllAdminData(), refreshCatalog()]);
      if (report.skippedCollections.length > 0) {
        showToast(
          `Partial reset completed (${report.totalDeletedDocs} docs deleted). Publish updated firestore.rules to wipe: ${report.skippedCollections.join(', ')}`,
          'info',
        );
      } else {
        showToast('All Data Cleared Successfully', 'success');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to reset marketplace data.',
        'error',
      );
    }
  }, [firebaseUser?.email, loadAllAdminData, recordLog, refreshCatalog, showToast]);

  const displayedSellers = useMemo(
    () => mergeCatalogSellers(sellers, demoSellers, demoMode),
    [demoMode, demoSellers, sellers],
  );
  const displayedProducts = useMemo(
    () => mergeCatalogProducts(adminProducts, demoProducts, demoMode),
    [adminProducts, demoMode, demoProducts],
  );
  const displayedOrders = useMemo(
    () => mergeDisplayOrders(orders, demoOrders, [], demoMode),
    [demoMode, demoOrders, orders],
  );
  const displayedSellerOrders = useMemo(
    () => mergeDisplaySellerOrders(sellerOrders, demoSellerOrders, demoMode),
    [demoMode, demoSellerOrders, sellerOrders],
  );

  const handleToggleDemoMode = useCallback(
    async (next: boolean) => {
      setTogglingDemoMode(true);
      try {
        await setDemoMode(next);
        void recordLog(
          next ? 'demo_mode_enabled' : 'demo_mode_disabled',
          'website',
          'settings',
          'websiteSettings',
          next ? 'Demo Mode ON - Showing Demo Data' : 'Demo Mode OFF - Showing Real Data Only',
        );
      } finally {
        setTogglingDemoMode(false);
      }
    },
    [recordLog, setDemoMode],
  );

  const handleToggleFba = useCallback(
    async (next: boolean) => {
      setTogglingFba(true);
      try {
        await setFbaEnabled(next);
        void recordLog(
          next ? 'fba_enabled' : 'fba_disabled',
          'general-settings',
          'settings',
          'websiteSettings',
          next
            ? `${websiteName} Fulfilled (FBA) ENABLED`
            : `${websiteName} Fulfilled (FBA) LOCKED (FBM only)`,
        );
      } finally {
        setTogglingFba(false);
      }
    },
    [recordLog, setFbaEnabled],
  );

  const handleUpdatePayoutStatus = async (
    po: PayoutRequest,
    status: PayoutRequest['status'],
    paidVia?: string,
    meta?: { adminTid?: string; proofUrl?: string; adminNote?: string },
  ) => {
    const now = new Date().toISOString();
    const resolvedPaidVia =
      paidVia ||
      (po.payoutMethod === 'easypaisa'
        ? 'Easypaisa'
        : po.payoutMethod === 'bank'
          ? 'Bank Transfer'
          : 'JazzCash');
    const cleanAdminTid = meta?.adminTid?.trim().slice(0, 128) || '';
    const cleanProofUrl = meta?.proofUrl?.trim() || '';
    const cleanAdminNote = meta?.adminNote?.trim().slice(0, 400) || '';
    const updatePayload: Record<string, unknown> = {
      status,
      updatedAt: now,
      processedBy: firebaseUser?.email || firebaseUser?.uid || 'admin',
      ...(status === 'paid' ? { paidVia: resolvedPaidVia, paidAt: now } : {}),
      ...(cleanAdminTid ? { adminTid: cleanAdminTid } : {}),
      ...(cleanProofUrl ? { proofUrl: cleanProofUrl } : {}),
      ...(cleanAdminNote ? { adminNote: cleanAdminNote } : {}),
    };
    try {
      if (USE_CLOUD_FUNCTIONS && (status === 'approved' || status === 'paid' || status === 'rejected')) {
        await callAdminProcessPayout({
          payoutId: po.id,
          status,
          ...(status === 'paid' ? { paidVia: resolvedPaidVia } : {}),
          ...(cleanAdminTid ? { adminTid: cleanAdminTid } : {}),
          ...(cleanProofUrl ? { proofUrl: cleanProofUrl } : {}),
          ...(cleanAdminNote ? { adminNote: cleanAdminNote } : {}),
        });
      } else {
        const poRef = doc(db, 'payoutRequests', po.id);
        const sellerUserRef = po.ownerId ? doc(db, 'users', po.ownerId) : null;

        await runTransaction(db, async (tx) => {
          const snap = await tx.get(poRef);
          if (!snap.exists()) throw new Error('Payout request not found.');
          const latest = snap.data() as PayoutRequest;
          if (!canTransitionPayoutStatus(latest.status, status)) {
            throw new Error(`Cannot change payout from "${latest.status}" to "${status}".`);
          }
          const amt = Number(latest.amount) || 0;

          tx.update(poRef, updatePayload);

          // Settle ONLY Seller Wallet / Seller Held Balance — NEVER touch buyerWalletBalance
          if (sellerUserRef && amt > 0) {
            if (status === 'paid') {
              const uSnap = await tx.get(sellerUserRef);
              const curHeld = uSnap.exists()
                ? Math.max(0, Number((uSnap.data() as { sellerHeldBalance?: number }).sellerHeldBalance) || 0)
                : 0;
              const nextHeld = Math.max(0, Math.round((curHeld - amt) * 100) / 100);
              tx.update(sellerUserRef, {
                sellerHeldBalance: nextHeld,
                updatedAt: now,
              });
              tx.set(
                doc(db, 'wallet_transactions', `WTX-PAYOUT-${po.id}`),
                buildWalletLedgerEntry({
                  id: `WTX-PAYOUT-${po.id}`,
                  userId: po.ownerId,
                  walletType: 'seller',
                  type: 'seller_payout',
                  amount: amt,
                  previousBalance: curHeld,
                  newBalance: nextHeld,
                  relatedId: po.id,
                  adminId: firebaseUser?.email || firebaseUser?.uid || 'admin',
                  method: po.payoutMethod || 'jazzcash',
                  ...(cleanAdminTid ? { adminTid: cleanAdminTid } : {}),
                  note: cleanAdminNote || `Seller payout paid via ${resolvedPaidVia}`,
                  status: 'completed',
                  createdAt: now,
                }),
              );
            } else if (status === 'rejected' && (latest.status === 'pending' || latest.status === 'approved')) {
              const uSnap = await tx.get(sellerUserRef);
              const curHeld = uSnap.exists()
                ? Math.max(0, Number((uSnap.data() as { sellerHeldBalance?: number }).sellerHeldBalance) || 0)
                : 0;
              const curSellerBal = uSnap.exists()
                ? Math.max(0, Number((uSnap.data() as { sellerWalletBalance?: number }).sellerWalletBalance) || 0)
                : 0;
              const releaseAmt = Math.min(curHeld, amt);
              tx.update(sellerUserRef, {
                sellerWalletBalance: Math.round((curSellerBal + amt) * 100) / 100,
                sellerHeldBalance: Math.max(0, Math.round((curHeld - releaseAmt) * 100) / 100),
                updatedAt: now,
              });
            }
          }
        });
        void recordLog(
          `payout_${status}`,
          'commission-payout',
          'payout',
          po.id,
          `Updated payout ${po.id} -> ${status}${status === 'paid' ? ` via ${resolvedPaidVia}` : ''}${cleanAdminTid ? ` (Ref: ${cleanAdminTid})` : ''}`,
        );
      }
      setPayouts((prev) =>
        prev.map((p) =>
          p.id === po.id
            ? {
                ...p,
                status,
                updatedAt: now,
                ...(status === 'paid' ? { paidVia: resolvedPaidVia, paidAt: now } : {}),
                ...(cleanAdminTid ? { adminTid: cleanAdminTid } : {}),
                ...(cleanProofUrl ? { proofUrl: cleanProofUrl } : {}),
                ...(cleanAdminNote ? { adminNote: cleanAdminNote } : {}),
              }
            : p,
        ),
      );
      showToast(
        status === 'paid'
          ? `Payout ${po.id} marked Paid via ${resolvedPaidVia}.`
          : `Payout ${po.id} marked ${status}.`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update payout.', 'error');
    }
  };

  // ---------------- CATEGORY CRUD ACTIONS ----------------
  const handleSaveCategory = async (cat: Category, isEdit: boolean) => {
    try {
      await setDoc(doc(db, 'categories', cat.id), cat, { merge: true });
      setAdminCategories((prev) => {
        const idx = prev.findIndex((c) => c.id === cat.id);
        const next = idx >= 0 ? prev.map((c) => (c.id === cat.id ? cat : c)) : [...prev, cat];
        return next.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
      });
      updateConfig((prev) => {
        const exists = prev.categories.some((c) => c.id === cat.id);
        const nextCats = exists
          ? prev.categories.map((c) => (c.id === cat.id ? { ...c, ...cat } : c))
          : [...prev.categories, { ...cat, imageUrl: '', customLink: '' }];
        return { ...prev, categories: nextCats };
      });
      void refreshCatalog();
      showToast(isEdit ? `Updated category "${cat.name}"` : `Added category "${cat.name}"`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save category.', 'error');
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    try {
      await deleteDoc(doc(db, 'categories', catId)).catch(() => {});
      setAdminCategories((prev) => prev.filter((c) => c.id !== catId));
      updateConfig((prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => c.id !== catId),
      }));
      void refreshCatalog();
      showToast('Category deleted', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete category.', 'error');
    }
  };

  // ---------------- WEBSITE & APP LOGO UPLOAD ----------------
  const handleUploadSiteLogo = async (file: File) => {
    setUploadingLogo(true);
    try {
      const { url, storedInFirebaseStorage } = await uploadSiteLogo(file);
      await setDoc(
        doc(db, 'config', 'marketplace'),
        {
          siteLogo: url,
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      );
      updateConfig((p) => ({
        ...p,
        header: { ...p.header, logoImage: url },
      }));
      showToast(
        storedInFirebaseStorage
          ? 'New logo saved to Firebase Storage and updated across website & PWA icon!'
          : 'New logo saved and updated across Header, Footer, Login & PWA icon!',
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to upload site logo.', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleResetSiteLogo = async () => {
    setUploadingLogo(true);
    try {
      await setDoc(
        doc(db, 'config', 'marketplace'),
        {
          siteLogo: '',
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      );
      updateConfig((p) => ({
        ...p,
        header: { ...p.header, logoImage: '' },
      }));
      showToast('Site logo reset to default.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to reset logo.', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  // ---------------- LOADING / AUTH / ACCESS DENIED ----------------
  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-[#0B1F3A] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-2xl p-8 space-y-5">
          <div className="text-center space-y-2">
            <div className="flex justify-center">
              <BrandLogoMark
                className="w-14 h-14 rounded-2xl border border-slate-200"
                textClassName="text-2xl font-display font-extrabold"
              />
            </div>
            <h1 className="font-display font-extrabold text-xl text-slate-900">
              {websiteName} Admin Login
            </h1>
            <p className="text-xs text-slate-500">
              Sign in with faiziabbas51214@gmail.com and password to access the Admin Panel.
            </p>
          </div>
          <form onSubmit={handleAdminLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="Enter email"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                placeholder="Enter password"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>
            {loginError && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 text-center">
                {loginError}
              </div>
            )}
            <button
              type="submit"
              disabled={loginLoading}
              className="w-full h-10 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {loginLoading ? 'Signing In...' : 'Login'}
            </button>
          </form>
          <div className="text-center pt-1">
            <button
              type="button"
              onClick={() => navigate('home')}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Website
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!roleChecked) {
    return (
      <div className="min-h-screen bg-[#0B1F3A] flex items-center justify-center text-white text-sm">
        Verifying access...
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen bg-[#0B1F3A] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-2xl p-8 text-center space-y-4">
          <ShieldCheck className="w-10 h-10 text-red-600 mx-auto" />
          <h1 className="font-display font-extrabold text-xl text-slate-900">Access Denied</h1>
          <p className="text-sm text-slate-600">
            Access Denied. Account <strong>{firebaseUser.email}</strong> is not authorized for the Admin Panel.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={() => navigate('home')}
              className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Back to Website
            </button>
            <button
              onClick={() => void logout()}
              className="h-9 px-4 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const safeRequests = safeArray(requests);
  const filteredRequests = sortSellerRequestsPendingFirst(
    safeRequests.filter((r) => {
      if (reqFilter !== 'all' && r.status !== reqFilter) return false;
      const q = reqSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        (r.store?.storeName || '').toLowerCase().includes(q) ||
        (r.email || '').toLowerCase().includes(q) ||
        (r.verification?.fullName || '').toLowerCase().includes(q) ||
        (r.store?.city || '').toLowerCase().includes(q)
      );
    }),
  );
  const reqPageSize = 15;
  const reqTotalPages = Math.max(1, Math.ceil(filteredRequests.length / reqPageSize));
  const pagedRequests = filteredRequests.slice((reqPage - 1) * reqPageSize, reqPage * reqPageSize);
  const reqStatusCounts = {
    all: safeRequests.length,
    pending: safeRequests.filter((r) => r.status === 'pending').length,
    approved: safeRequests.filter((r) => r.status === 'approved').length,
    rejected: safeRequests.filter((r) => r.status === 'rejected').length,
  };
  const openTicketsCount = safeArray(supportTickets).filter((t) => t.status === 'open' || t.status === 'in_progress').length;
  const unreadNotifCount = safeArray(notifications).filter((n) => !n.read).length;

  const allNavItems: Array<{
    id: AdminTab;
    label: string;
    badge?: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: ap.adminDashboard, icon: LayoutDashboard },
    { id: 'seller-requests', label: ap.sellerRequests, badge: unseenCountsByMenu['seller-requests'] || undefined, icon: UserCheck },
    { id: 'sellers', label: ap.sellerManagement, badge: unseenCountsByMenu.sellers || undefined, icon: Store },
    { id: 'seller-badges', label: 'Seller Badges', icon: Award },
    { id: 'buyer-requests', label: 'Buyer Requests', icon: Megaphone },
    { id: 'group-deals', label: 'Group Deals', icon: Users },
    { id: 'customers', label: 'Customer Management', icon: Users },
    { id: 'products', label: 'Product Management', icon: Package },
    { id: 'moderation', label: ap.productModeration, badge: unseenCountsByMenu.moderation || undefined, icon: ShieldAlert },
    { id: 'categories', label: 'Categories & Attributes', icon: FolderTree },
    { id: 'orders', label: ap.ordersManagement, badge: unseenCountsByMenu.orders || undefined, icon: ShoppingCart },
    { id: 'returns', label: ap.returnsRefunds, badge: unseenCountsByMenu.returns || undefined, icon: RotateCcw },
    { id: 'disputes', label: 'Disputes Management', badge: unseenCountsByMenu.disputes || undefined, icon: AlertTriangle },
    { id: 'payments', label: ap.paymentsTransactions, badge: unseenCountsByMenu.payments || undefined, icon: Receipt },
    { id: 'commission-payout', label: ap.payoutsCommission, badge: unseenCountsByMenu['commission-payout'] || undefined, icon: Percent },
    { id: 'sponsored-campaigns', label: 'Sponsored Campaigns', icon: Megaphone },
    { id: 'payment-settings', label: ap.paymentSettings, icon: CreditCard },
    { id: 'shipping', label: 'Shipping Management', icon: Truck },
    { id: 'coupons', label: 'Coupons & Promotions', icon: Tag },
    { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
    { id: 'website', label: 'Website Settings', icon: LayoutTemplate },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'notifications', label: ap.notifications, badge: unreadNotifCount || undefined, icon: Bell },
    { id: 'support', label: 'Support & Complaints', badge: openTicketsCount || undefined, icon: HeadphonesIcon },
    { id: 'admins', label: 'Admin Management', icon: UserCog },
    { id: 'general-settings', label: ap.generalSettings, icon: Settings },
    { id: 'activity-logs', label: 'Activity Logs', icon: Activity },
  ];

  const navItems = allNavItems.filter((item) => hasMenuAccess(adminRole, adminPermissions, item.id));
  const accessibleBadgeMenuIds = BADGE_MENU_IDS.filter((id) => hasMenuAccess(adminRole, adminPermissions, id));
  const totalUnseenPendingCount = accessibleBadgeMenuIds.reduce((sum, id) => sum + unseenCountsByMenu[id], 0);
  const totalPendingCount = accessibleBadgeMenuIds.reduce((sum, id) => sum + pendingIdsByMenu[id].length, 0);
  const accessiblePendingFeed = recentPendingFeed.filter((item) =>
    hasMenuAccess(adminRole, adminPermissions, item.menuId),
  );
  const activeNavItem = navItems.find((n) => n.id === tab) || navItems[0] || allNavItems[0];

  const handleSelectNav = (id: AdminTab) => {
    if (!hasMenuAccess(adminRole, adminPermissions, id)) {
      showToast('Your admin role does not have access to this module.', 'error');
      return;
    }
    markMenuItemsSeen(id);
    setTab(id);
    setSidebarOpen(false);
    setBellOpen(false);
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#F4F6F9] text-slate-900">
      {/* Top Bar */}
      <header className="fixed top-0 left-0 right-0 z-40 bg-[#0B1F3A] text-white border-b border-white/10 shadow-sm">
        <div className="max-w-[1400px] mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open Super Admin Menu"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setSidebarOpen((prev) => !prev);
                } else {
                  setDesktopSidebarOpen((prev) => !prev);
                }
              }}
              className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <BrandLogoMark
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-white/20"
              textClassName="text-sm sm:text-base font-display font-extrabold"
            />
            <div className="min-w-0 flex items-center gap-1.5 sm:gap-2">
              <span className="font-display font-extrabold text-sm sm:text-base truncate">
                {websiteName}
              </span>
              <span className="shrink-0 whitespace-nowrap px-1.5 sm:px-2 py-0.5 rounded-full bg-amber-400 text-[#0B1F3A] text-[9px] sm:text-[10px] font-black uppercase tracking-wider">
                SUPER ADMIN
              </span>
              {demoMode && (
                <span
                  data-no-translate="true"
                  className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full bg-rose-500 text-white text-[9px] sm:text-[10px] font-black uppercase tracking-wider"
                >
                  DEMO MODE
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Super Admin Header Pending Alerts Bell */}
            <div ref={bellRef} className="relative">
              <button
                type="button"
                aria-label="Pending admin notifications"
                aria-expanded={bellOpen}
                onClick={() => setBellOpen((prev) => !prev)}
                className="relative w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer transition-colors"
              >
                <Bell className="w-4 h-4" />
                {totalUnseenPendingCount > 0 && (
                  <span
                    className="absolute -top-1.5 -right-1.5 bg-[#FF0000] text-white text-[11px] font-bold rounded-full min-w-[20px] h-[20px] px-1 inline-flex items-center justify-center leading-none tabular-nums shadow-xs ring-2 ring-[#0B1F3A]"
                  >
                    {totalUnseenPendingCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="fixed left-3 right-3 top-[100px] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl z-50 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 flex items-center gap-2">
                        Pending Alerts
                        {totalPendingCount > 0 && (
                          <span className="bg-[#FF0000] text-white text-[11px] font-bold rounded-full min-w-[20px] h-[20px] px-1 inline-flex items-center justify-center leading-none tabular-nums">
                            {totalPendingCount}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {totalUnseenPendingCount > 0
                          ? `${totalUnseenPendingCount} new unseen item${totalUnseenPendingCount === 1 ? '' : 's'}`
                          : 'All current pending items viewed'}
                      </div>
                    </div>
                    {totalUnseenPendingCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllPendingSeen}
                        className="text-[11px] font-semibold text-[#0B5ED7] hover:underline cursor-pointer shrink-0"
                      >
                        Mark all seen
                      </button>
                    )}
                  </div>

                  <div className="max-h-[65vh] overflow-y-auto divide-y divide-slate-100">
                    <div className="p-2 grid grid-cols-1 gap-0.5">
                      {accessibleBadgeMenuIds.map((menuId) => {
                        const totalCount = pendingIdsByMenu[menuId].length;
                        const unseenCount = unseenCountsByMenu[menuId];
                        if (totalCount === 0) return null;
                        return (
                          <button
                            key={menuId}
                            type="button"
                            onClick={() => handleSelectNav(menuId)}
                            className="w-full px-3 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-800 truncate">
                                {BADGE_MENU_LABELS[menuId]}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {totalCount} pending{unseenCount > 0 ? ` · ${unseenCount} new` : ''}
                              </div>
                            </div>
                            <span className="bg-[#FF0000] text-white text-[11px] font-bold rounded-full min-w-[20px] h-[20px] px-1 inline-flex items-center justify-center leading-none tabular-nums shrink-0">
                              {totalCount}
                            </span>
                          </button>
                        );
                      })}
                      {totalPendingCount === 0 && (
                        <div className="px-3 py-6 text-center text-xs text-slate-400">
                          No pending admin items right now.
                        </div>
                      )}
                    </div>

                    {accessiblePendingFeed.length > 0 && (
                      <div className="p-2 space-y-1">
                        <div className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Latest Pending Items
                        </div>
                        {accessiblePendingFeed.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              if (item.notifId) {
                                void updateDoc(doc(db, 'notifications', item.notifId), { read: true }).catch(() => {});
                                setNotifications((prev) =>
                                  prev.map((n) => (n.id === item.notifId ? { ...n, read: true } : n)),
                                );
                              }
                              handleSelectNav(item.menuId);
                            }}
                            className={`w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-50 cursor-pointer flex items-start justify-between gap-2 ${
                              item.unseen ? 'bg-red-50/50' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate flex items-center gap-1.5">
                                {item.unseen && (
                                  <span className="w-2 h-2 rounded-full bg-[#FF0000] shrink-0" />
                                )}
                                <span className="truncate">{item.title}</span>
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">{item.subtitle}</div>
                            </div>
                            <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0 pt-0.5">
                              {formatDateLabel(item.timestamp)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <select
              aria-label={ap.language}
              data-no-translate="true"
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="hidden sm:block h-9 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold outline-none cursor-pointer max-w-[130px]"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code} className="text-slate-900">
                  {lang.flag} {lang.nativeName}
                </option>
              ))}
            </select>

            <button
              type="button"
              aria-label={ap.logout}
              onClick={() => void logout()}
              className="h-9 px-2.5 sm:px-3 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden min-[440px]:inline">{ap.logout}</span>
            </button>
          </div>
        </div>
        {/* Mobile Row 2: Active section title + Language Selector */}
        <div className="sm:hidden border-t border-white/10 px-3 h-10 flex items-center justify-between gap-2 bg-[#08172B]">
          <span className="text-xs font-semibold text-slate-100 truncate min-w-0">
            {activeNavItem.label}
          </span>
          <select
            aria-label={ap.language}
            data-no-translate="true"
            value={language}
            onChange={(e) => setLanguage(e.target.value as LanguageCode)}
            className="h-7 px-2 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold outline-none cursor-pointer shrink-0 max-w-[140px]"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code} className="text-slate-900">
                {lang.flag} {lang.nativeName}
              </option>
            ))}
          </select>
        </div>
      </header>
      <div className="h-[96px] sm:h-16 shrink-0" aria-hidden="true" />

      {/* Mobile Sliding Hamburger Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 transition-opacity"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col overflow-y-auto z-10">
            <div className="p-4 bg-[#0B1F3A] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {config.header.logoImage ? (
                  <img
                    src={config.header.logoImage}
                    alt="Logo"
                    className="w-8 h-8 rounded-lg object-cover bg-white shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-lg bg-[#0B5ED7] flex items-center justify-center shrink-0">
                    <ShoppingBag className="w-4 h-4" />
                  </div>
                )}
                <span className="font-display font-bold text-sm truncate">Super Admin Menu</span>
              </div>
              <button
                type="button"
                aria-label="Close Menu"
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#0B5ED7] text-white shadow-xs'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        className={`${RED_BADGE_CLS} ${isActive ? 'ring-1 ring-white/70' : ''}`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-100 space-y-2">
              <div className="text-[11px] text-slate-500 text-center">
                Role: <strong className="text-slate-700">{adminRole ? ADMIN_ROLE_LABELS[adminRole] : 'Admin'}</strong>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  void logout();
                }}
                className="w-full h-9 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" /> {ap.logout}
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-5 lg:py-6 pb-24 lg:pb-6 flex items-start gap-6">
        {/* Desktop Left Sidebar Menu */}
        {desktopSidebarOpen && (
          <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 sticky top-20 max-h-[calc(100vh-6rem)] bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between shrink-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Super Admin ({navItems.length})
              </span>
              <span className="text-[10px] font-semibold text-[#0B5ED7]">
                {adminRole ? ADMIN_ROLE_LABELS[adminRole] : 'Admin'}
              </span>
            </div>
            <nav className="p-2 space-y-0.5 overflow-y-auto flex-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#0B5ED7] text-white shadow-xs'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        className={`${RED_BADGE_CLS} ${isActive ? 'ring-1 ring-white/70' : ''}`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        )}

        {/* Right Side Overview Content */}
        <main className="flex-1 min-w-0 space-y-6">

        {permissionDeniedCollections.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-start justify-between gap-3 text-xs text-amber-900">
            <div className="space-y-1 min-w-0">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                Firestore rules need publishing on project <code>abbaishub</code>
              </div>
              <p className="text-amber-800 leading-relaxed">
                Missing permissions for: <span className="font-mono">{permissionDeniedCollections.join(', ')}</span>. Copy the latest <code>firestore.rules</code> file and publish it in your Firebase Console → Firestore Database → Rules.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPermissionDeniedCollections([])}
              className="p-1 rounded hover:bg-amber-100 text-amber-800 cursor-pointer shrink-0"
              aria-label="Dismiss notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {!hasMenuAccess(adminRole, adminPermissions, tab) ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
            <ShieldCheck className="w-8 h-8 text-amber-600 mx-auto" />
            <h2 className="font-display font-bold text-base text-slate-900">Module Access Restricted</h2>
            <p className="text-xs text-slate-500">
              Your admin role ({adminRole ? ADMIN_ROLE_LABELS[adminRole] : 'Admin'}) does not have permission to open this module.
            </p>
            {navItems[0] && (
              <button
                type="button"
                onClick={() => handleSelectNav(navItems[0].id)}
                className="h-9 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer"
              >
                Go to {navItems[0].label}
              </button>
            )}
          </div>
        ) : (
        <>
        {/* ==================== 1. DASHBOARD ==================== */}
        {tab === 'dashboard' && (
          <AdminDashboardOverview
            sellers={displayedSellers}
            requests={requests}
            customers={customers}
            products={displayedProducts}
            orders={displayedOrders}
            sellerOrders={displayedSellerOrders}
            payouts={payouts}
            disputes={disputes}
            demoMode={demoMode}
            togglingDemoMode={togglingDemoMode}
            onToggleDemoMode={handleToggleDemoMode}
            onGoToTab={handleSelectNav}
            onRefreshAll={() => void loadAllAdminData()}
            loading={dataLoading}
          />
        )}

        {/* ==================== 2. SELLER REQUESTS ==================== */}
        {tab === 'seller-requests' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'pending', 'approved', 'rejected'] as ReqFilter[]).map((f) => (
                  <button
                    key={f}
                    onClick={() => {
                      setReqFilter(f);
                      setReqPage(1);
                    }}
                    className={`h-8 px-3.5 rounded-lg text-xs font-bold capitalize cursor-pointer border inline-flex items-center gap-1.5 ${
                      reqFilter === f
                        ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>{f}</span>
                    <span className={`text-[10px] tabular-nums ${reqFilter === f ? 'text-white/90' : 'text-slate-400'}`}>
                      ({reqStatusCounts[f]})
                    </span>
                  </button>
                ))}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    value={reqSearch}
                    onChange={(e) => {
                      setReqSearch(e.target.value);
                      setReqPage(1);
                    }}
                    placeholder="Search store, applicant, city..."
                    className="h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs outline-none focus:border-[#0B5ED7]"
                  />
                </div>
              </div>
              <button
                onClick={() => void loadRequests()}
                className="h-8 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reqLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 text-left">
                    <tr>
                      <th className="px-4 py-3">Store Name</th>
                      <th className="px-4 py-3">Applicant</th>
                      <th className="px-4 py-3">City / Category</th>
                      <th className="px-4 py-3">Submitted</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedRequests.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                          {reqLoading ? 'Loading seller requests...' : 'No seller requests found in this filter.'}
                        </td>
                      </tr>
                    ) : (
                      pagedRequests.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <button
                              onClick={() => {
                                setSelectedReq(r);
                                setRejectReason(r.adminNote || '');
                                setInfoRequestNote(r.infoRequestNote || '');
                              }}
                              className="font-bold text-[#0B5ED7] hover:underline cursor-pointer text-left"
                            >
                              {r.store?.storeName || 'Unnamed Store'}
                            </button>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{r.verification?.fullName || r.username}</div>
                            <div className="text-[11px] text-slate-500">{r.email}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {r.store?.city} · {r.store?.category}
                          </td>
                          <td className="px-4 py-3 text-slate-500">
                            {formatDateLabel(r.createdAt)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                r.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : r.status === 'rejected'
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-amber-100 text-amber-700'
                              }`}
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                            <button
                              onClick={() => {
                                setSelectedReq(r);
                                setRejectReason(r.adminNote || '');
                                setInfoRequestNote(r.infoRequestNote || '');
                              }}
                              className="h-7 px-2.5 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" /> View
                            </button>
                            {r.status !== 'approved' && (
                              <button
                                onClick={() => void handleApproveReject(r, 'approved')}
                                className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3 h-3" /> Approve
                              </button>
                            )}
                            {r.status !== 'rejected' && (
                              <button
                                onClick={() => {
                                  setSelectedReq(r);
                                  setRejectReason(r.adminNote || '');
                                  setInfoRequestNote(r.infoRequestNote || '');
                                }}
                                className="h-7 px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3 h-3" /> Reject
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {reqTotalPages > 1 && (
                <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>Page {reqPage} of {reqTotalPages} ({filteredRequests.length} total)</span>
                  <div className="flex gap-1.5">
                    <button
                      disabled={reqPage <= 1}
                      onClick={() => setReqPage((p) => Math.max(1, p - 1))}
                      className="h-7 px-2.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"
                    >
                      Prev
                    </button>
                    <button
                      disabled={reqPage >= reqTotalPages}
                      onClick={() => setReqPage((p) => Math.min(reqTotalPages, p + 1))}
                      className="h-7 px-2.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== 3. SELLER MANAGEMENT ==================== */}
        {tab === 'sellers' && (
          <SuperAdminSellersPanel
            sellers={displayedSellers}
            requests={requests}
            loading={dataLoading}
            onRefresh={() => void loadAllAdminData()}
            onSellerAction={handleSellerAction}
            onPermanentDeleteUser={handlePermanentDeleteUser}
          />
        )}

        {/* ==================== 3B. SELLER BADGES ==================== */}
        {tab === 'seller-badges' && (
          <SellerBadgesPanel
            badgeConfig={sellerBadgeConfig}
            sellers={displayedSellers}
            sellerOrders={sellerOrders}
            reviews={liveMarketplaceReviews}
            onSaveConfig={saveSellerBadgeConfig}
            onAssignManualBadge={async (sellerId, level) => {
              await setSellerManualBadge(sellerId, level);
              setSellers((prev) =>
                prev.map((s) =>
                  s.sellerId === sellerId
                    ? { ...s, badgeOverrideLevel: level, badgeLevel: level }
                    : s,
                ),
              );
            }}
            onRemoveManualBadge={async (sellerId) => {
              await removeSellerManualBadge(sellerId);
              setSellers((prev) =>
                prev.map((s) =>
                  s.sellerId === sellerId ? { ...s, badgeOverrideLevel: null } : s,
                ),
              );
            }}
          />
        )}

        {/* ==================== 3C. BUYER REQUESTS ==================== */}
        {tab === 'buyer-requests' && (
          <BuyerRequestsAdminPanel adminEmail={firebaseUser?.email || undefined} />
        )}

        {/* ==================== 3D. GROUP DEALS ==================== */}
        {tab === 'group-deals' && (
          <GroupDealsAdminPanel adminEmail={firebaseUser?.email || undefined} />
        )}

        {/* ==================== 4. CUSTOMER MANAGEMENT ==================== */}
        {tab === 'customers' && (
          <CustomerManagementPanel
            customers={customers}
            orders={displayedOrders}
            disputes={disputes}
            walletTransactions={walletTransactions}
            onRefresh={() => void loadAllAdminData()}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'customers', targetType, targetId, details)
            }
            showToast={showToast}
          />
        )}

        {/* ==================== 5. PRODUCT MANAGEMENT ==================== */}
        {tab === 'products' && (
          <ProductManagementPanel
            products={displayedProducts}
            categories={adminCategories}
            sellers={displayedSellers}
            adminUid={firebaseUser.uid}
            onRefresh={() => void loadAllAdminData()}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'products', targetType, targetId, details)
            }
            showToast={showToast}
          />
        )}

        {/* ==================== 6. PRODUCT MODERATION ==================== */}
        {tab === 'moderation' && (
          <SuperAdminModerationPanel
            products={displayedProducts}
            loading={dataLoading}
            onRefresh={() => void loadAllAdminData()}
            onModerateProduct={handleModerateProduct}
            onRemoveProductVideo={handleRemoveProductVideo}
          />
        )}

        {/* ==================== 7. CATEGORIES & ATTRIBUTES ==================== */}
        {tab === 'categories' && (
          <CategoriesAttributesPanel
            categories={adminCategories}
            products={displayedProducts}
            brands={brands}
            attributes={attributes}
            onSaveCategory={handleSaveCategory}
            onDeleteCategory={handleDeleteCategory}
            onRefresh={() => void loadAllAdminData()}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'categories', targetType, targetId, details)
            }
            showToast={showToast}
          />
        )}

        {/* ==================== 8. ORDERS MANAGEMENT ==================== */}
        {tab === 'orders' && (
          <OrdersManagementPanel
            orders={displayedOrders}
            sellerOrders={displayedSellerOrders}
            adminEmail={firebaseUser.email || 'admin'}
            onRefresh={() => void loadAllAdminData()}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'orders', targetType, targetId, details)
            }
            onNotify={async (recipientId, type, title, message) => {
              await sendNotification({
                audience: 'customer',
                recipientId,
                type,
                title,
                message,
                deliveryChannel: 'in_app',
              });
            }}
            onNotifySeller={async (recipientId, type, title, message) => {
              await sendNotification({
                audience: 'seller',
                recipientId,
                type,
                title,
                message,
                deliveryChannel: 'in_app',
              });
            }}
            showToast={showToast}
          />
        )}

        {/* ==================== 9. RETURNS & REFUNDS ==================== */}
        {tab === 'returns' && (
          <ReturnsRefundsPanel
            disputes={disputes}
            onRefresh={() => void loadAllAdminData()}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'returns', targetType, targetId, details)
            }
            onNotify={async (recipientId, type, title, message) => {
              await sendNotification({
                audience: 'customer',
                recipientId,
                type,
                title,
                message,
                deliveryChannel: 'in_app',
              });
            }}
            showToast={showToast}
          />
        )}

        {/* ==================== 10. DISPUTES MANAGEMENT ==================== */}
        {tab === 'disputes' && (
          <DisputesManagementPanel
            disputes={disputes}
            onRefresh={() => void loadAllAdminData()}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'disputes', targetType, targetId, details)
            }
            showToast={showToast}
          />
        )}

        {/* ==================== 11. PAYMENTS & TRANSACTIONS ==================== */}
        {tab === 'payments' && (
          <PaymentsTransactionsPanel
            orders={orders}
            walletTransactions={walletTransactions}
            walletTopups={walletTopups}
            walletWithdrawals={walletWithdrawals}
            manualWalletTxs={manualWalletTxs}
            adminEmail={firebaseUser.email || 'admin'}
            onRefresh={() => void loadAllAdminData()}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'payments', targetType, targetId, details)
            }
            showToast={showToast}
          />
        )}

        {/* ==================== 12. PAYOUTS & COMMISSION ==================== */}
        {tab === 'commission-payout' && (
          <SuperAdminCommissionPayoutPanel
            commissionRate={commissionRate}
            setCommissionRate={setCommissionRate}
            onSaveCommission={handleSaveMarketplaceSettings}
            sellers={sellers}
            sellerVerifications={sellerVerifications}
            sellerOrders={sellerOrders}
            orders={orders}
            payouts={payouts}
            onUpdatePayoutStatus={handleUpdatePayoutStatus}
          />
        )}

        {/* ==================== SPONSORED CAMPAIGNS ==================== */}
        {tab === 'sponsored-campaigns' && (
          <SponsoredCampaignsPanel
            adminEmail={firebaseUser.email || ''}
            adminUid={firebaseUser.uid}
            adminRole={adminRole || 'admin'}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'sponsored', targetType, targetId, details)
            }
            showToast={showToast}
          />
        )}

        {/* ==================== 13. PAYMENT SETTINGS ==================== */}
        {tab === 'payment-settings' && (
          <PaymentSettingsPanel
            adminEmail={firebaseUser.email || ''}
            paymentConfig={paymentConfig}
            loadSecrets={loadAdminPaymentSecrets}
            onSave={savePaymentSettings}
            onSaveSection={savePaymentSection}
          />
        )}

        {/* ==================== 14. SHIPPING MANAGEMENT ==================== */}
        {tab === 'shipping' && (
          <ShippingManagementPanel
            zones={shippingZones}
            sellers={sellers}
            onRefresh={() => void loadAllAdminData()}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'shipping', targetType, targetId, details)
            }
            showToast={showToast}
          />
        )}

        {/* ==================== 15. COUPONS & PROMOTIONS ==================== */}
        {tab === 'coupons' && (
          <CouponsPromotionsPanel
            coupons={coupons}
            sellers={sellers}
            onRefresh={() => void loadAllAdminData()}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'coupons', targetType, targetId, details)
            }
            showToast={showToast}
          />
        )}

        {/* ==================== 16. ANALYTICS & REPORTS ==================== */}
        {tab === 'analytics' && (
          <AnalyticsReportsPanel
            orders={displayedOrders}
            sellerOrders={displayedSellerOrders}
            customers={customers}
            sellers={displayedSellers}
          />
        )}

        {/* ==================== 17. WEBSITE SETTINGS ==================== */}
        {tab === 'website' && (
          <div className="space-y-5">
            <div>
              <h2 className="font-display font-bold text-xl text-slate-900">Website Settings</h2>
              <p className="text-xs text-slate-500">
                Toggle Demo Mode, manage website logo, homepage sliders, and static pages.
              </p>
            </div>
            <WebsiteNameSettingsCard
              isAdmin={isSuperAdmin}
              adminEmail={firebaseUser.email || ''}
              onLog={(action, targetType, targetId, details) =>
                recordLog(action, 'website', targetType, targetId, details)
              }
              onSyncedGeneralSettings={(siteName, tagline) =>
                setGeneralSettings((prev) => ({ ...prev, siteName, tagline }))
              }
              showToast={showToast}
            />

            <WebsiteControlsCard
              demoMode={demoMode}
              togglingDemoMode={togglingDemoMode}
              onToggleDemoMode={handleToggleDemoMode}
            />

            {/* Website & App Logo Upload */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#0B5ED7]" /> Website &amp; App Logo
                </div>
                <span className="text-[11px] text-slate-500">
                  Updates Header, Footer, Login Page, Favicon &amp; PWA App Icon automatically
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-20 h-20 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                  <BrandLogoMark
                    className="w-16 h-16 rounded-xl"
                    textClassName="text-2xl font-display font-extrabold"
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-2.5">
                  <div className="text-xs text-slate-600 leading-relaxed">
                    Upload a square PNG, JPG, or WEBP logo (recommended 512×512px). Saved in Firebase Storage and synced automatically across Header, Footer, Login Pages, Browser Favicon, and PWA App Icon.
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className="h-9 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors">
                      {uploadingLogo ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Uploading Logo...
                        </>
                      ) : (
                        <>
                          <Upload className="w-3.5 h-3.5" />
                          Upload New Logo
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingLogo}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void handleUploadSiteLogo(file);
                          }
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>

                    {config.header.logoImage && (
                      <button
                        type="button"
                        disabled={uploadingLogo}
                        onClick={() => void handleResetSiteLogo()}
                        className="h-9 px-3.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset Default Logo
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <PaymentMethodsControlPanel
              onLog={(action, targetType, targetId, details) =>
                recordLog(action, 'website', targetType, targetId, details)
              }
            />

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h2 className="font-display font-bold text-base">Theme Colors</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Main Theme Color</label>
                  <input
                    type="color"
                    value={config.theme.mainColor}
                    onChange={(e) =>
                      updateConfig((p) => ({ ...p, theme: { ...p.theme, mainColor: e.target.value } }))
                    }
                    className="w-16 h-9 rounded border border-slate-200 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Button Color</label>
                  <input
                    type="color"
                    value={config.theme.buttonColor}
                    onChange={(e) =>
                      updateConfig((p) => ({ ...p, theme: { ...p.theme, buttonColor: e.target.value } }))
                    }
                    className="w-16 h-9 rounded border border-slate-200 cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <WebsiteBannersAndPagesPanel
              staticPages={staticPages}
              onRefresh={() => void loadAllAdminData()}
              onLog={(action, targetType, targetId, details) =>
                recordLog(action, 'website', targetType, targetId, details)
              }
              showToast={showToast}
            />
          </div>
        )}

        {/* ==================== 18. NOTIFICATIONS ==================== */}
        {tab === 'notifications' && (
          <NotificationsPanel
            notifications={notifications}
            onRefresh={() => void loadAllAdminData()}
            onCreateNotification={sendNotification}
            showToast={showToast}
          />
        )}

        {/* ==================== 19. SUPPORT & COMPLAINTS ==================== */}
        {tab === 'support' && (
          <SupportTicketsPanel
            tickets={supportTickets}
            adminEmail={firebaseUser.email || 'admin'}
            onRefresh={() => void loadAllAdminData()}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'support', targetType, targetId, details)
            }
            showToast={showToast}
          />
        )}

        {/* ==================== 20. ADMIN MANAGEMENT ==================== */}
        {tab === 'admins' && (
          <AdminManagementPanel
            admins={admins}
            currentAdminEmail={firebaseUser.email || ''}
            isSuperAdminRole={adminRole === 'super_admin'}
            onRefresh={() => void loadAllAdminData()}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'admins', targetType, targetId, details)
            }
            showToast={showToast}
          />
        )}

        {/* ==================== 21. GENERAL SETTINGS ==================== */}
        {tab === 'general-settings' && (
          <div className="space-y-6">
            <GeneralSettingsPanel
              settings={generalSettings}
              onSaveSettings={handleSaveGeneralSettings}
              adminEmail={firebaseUser.email || ''}
              onLog={(action, targetType, targetId, details) =>
                recordLog(action, 'general-settings', targetType, targetId, details)
              }
              showToast={showToast}
              onResetAllData={handleResetAllMarketplaceData}
              fbaEnabled={fbaEnabled}
              togglingFba={togglingFba}
              onToggleFba={handleToggleFba}
              cloudinarySettings={cloudinarySettings}
              onSaveCloudinarySettings={saveCloudinarySettings}
            />
            <CitySettingsCard
              cities={safeArray<string>(cityList)}
              onSaveCities={saveCityList}
              showToast={showToast}
            />
          </div>
        )}

        {/* ==================== APPEARANCE > BANNER SETTINGS ==================== */}
        {tab === 'appearance' && (
          <BannerSettingsPanel
            adminEmail={firebaseUser.email || ''}
            onLog={(action, targetType, targetId, details) =>
              recordLog(action, 'appearance', targetType, targetId, details)
            }
            showToast={showToast}
          />
        )}

        {/* ==================== 22. ACTIVITY LOGS ==================== */}
        {tab === 'activity-logs' && <ActivityLogsPanel logs={activityLogs} />}
        </>
        )}

      </main>
      </div>

      {/* ==================== SELLER REQUEST DETAIL MODAL ==================== */}
      {selectedReq && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display font-extrabold text-xl text-slate-900">
                  {selectedReq.store?.storeName}
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedReq.email} · Status: <strong className="uppercase">{selectedReq.status}</strong>
                </p>
              </div>
              <button
                onClick={() => setSelectedReq(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 space-y-1.5">
                <div className="font-bold text-slate-900 uppercase text-[11px]">Storefront Details</div>
                <div><strong>Name:</strong> {selectedReq.store?.storeName}</div>
                <div><strong>Slug:</strong> {selectedReq.store?.slug}</div>
                <div><strong>Category:</strong> {selectedReq.store?.category}</div>
                <div><strong>City:</strong> {selectedReq.store?.city}</div>
                {(selectedReq.store?.province || selectedReq.verification?.province) && (
                  <div><strong>Province / State:</strong> {selectedReq.store?.province || selectedReq.verification?.province}</div>
                )}
                <div><strong>Country:</strong> {selectedReq.store?.country || selectedReq.verification?.country || '—'}</div>
                <div><strong>Description:</strong> {selectedReq.store?.description}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 space-y-1.5">
                <div className="font-bold text-slate-900 uppercase text-[11px]">Verification Details</div>
                <div><strong>Full Name:</strong> {selectedReq.verification?.fullName}</div>
                <div><strong>Phone:</strong> <span dir="ltr">{formatPhoneForDisplay(selectedReq.verification?.phone) || '—'}</span></div>
                <div><strong>ID / CNIC / Passport:</strong> {selectedReq.verification?.cnicNumber || '—'}</div>
                <div><strong>Address:</strong> {selectedReq.verification?.businessAddress}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 space-y-1.5 sm:col-span-2">
                <div className="font-bold text-slate-900 uppercase text-[11px]">Payout Details</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <div><strong>Bank:</strong> {selectedReq.payout?.bankName || '—'}</div>
                  <div><strong>Title:</strong> {selectedReq.payout?.accountTitle || '—'}</div>
                  <div><strong>IBAN/Account:</strong> {selectedReq.payout?.ibanOrAccount || '—'}</div>
                  <div><strong>Mobile Wallet / PayPal:</strong> {selectedReq.payout?.jazzCashEasypaisa || '—'}</div>
                </div>
              </div>
            </div>

            {/* Government ID / Passport / CNIC Image Buttons */}
            <div className="flex flex-wrap gap-2">
              {selectedReq.verification?.cnicFrontUrl && (
                <button
                  onClick={() =>
                    setCnicPreview({ label: 'ID / CNIC Front', url: selectedReq.verification.cnicFrontUrl! })
                  }
                  className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-[#0B5ED7] hover:bg-blue-50 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" /> View ID Front
                </button>
              )}
              {selectedReq.verification?.cnicBackUrl && (
                <button
                  onClick={() =>
                    setCnicPreview({ label: 'ID / CNIC Back', url: selectedReq.verification.cnicBackUrl! })
                  }
                  className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-[#0B5ED7] hover:bg-blue-50 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" /> View ID Back
                </button>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="block text-xs font-bold text-slate-700">
                Request Additional Information (optional note sent to seller)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={infoRequestNote}
                  onChange={(e) => setInfoRequestNote(e.target.value)}
                  placeholder="e.g. Please upload a clearer photo of your bank document or government ID / passport."
                  className="flex-1 h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
                />
                <button
                  type="button"
                  onClick={() => void handleRequestSellerInfo(selectedReq)}
                  className="h-9 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <MessageSquareWarning className="w-3.5 h-3.5" /> Request Info
                </button>
              </div>
              {selectedReq.infoRequestNote && (
                <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  Last info request: {selectedReq.infoRequestNote}
                </div>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="block text-xs font-bold text-slate-700">
                Rejection Reason (shown to seller if rejected)
              </label>
              <textarea
                rows={2}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Verification ID photo is blurry, please resubmit clearer documents."
                className="w-full p-2.5 rounded-lg border border-slate-200 text-xs outline-none focus:border-red-500"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                onClick={() => void handleApproveReject(selectedReq, 'rejected', rejectReason)}
                className="h-10 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                <XCircle className="w-4 h-4" /> Reject Seller
              </button>
              <button
                onClick={() => void handleApproveReject(selectedReq, 'approved')}
                className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" /> Approve Seller
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CNIC Image Lightbox */}
      {cnicPreview && (
        <div
          onClick={() => setCnicPreview(null)}
          className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl p-4 max-w-xl w-full space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm">{cnicPreview.label}</span>
              <button onClick={() => setCnicPreview(null)} className="p-1 rounded hover:bg-slate-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={cnicPreview.url} alt={cnicPreview.label} className="w-full rounded-xl object-contain max-h-[70vh]" />
          </div>
        </div>
      )}
      {/* Mobile Super Admin Bottom Navigation (RBAC-filtered) */}
      <nav
        aria-label="Super Admin Bottom Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 h-16 px-2 shadow-[0_-2px_10px_rgba(0,0,0,0.05)]"
      >
        <div className="max-w-[1400px] mx-auto h-full flex items-center justify-around">
          {[
            { id: 'dashboard' as AdminTab, label: 'Dashboard', icon: LayoutDashboard },
            { id: 'customers' as AdminTab, label: 'Users', icon: Users },
            { id: 'orders' as AdminTab, label: 'Orders', icon: ShoppingCart, badge: unseenCountsByMenu.orders || 0 },
            { id: 'payments' as AdminTab, label: 'Payments', icon: Receipt, badge: unseenCountsByMenu.payments || 0 },
            { id: 'general-settings' as AdminTab, label: 'Settings', icon: Settings },
          ]
            .filter((item) => hasMenuAccess(adminRole, adminPermissions, item.id))
            .map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  className={`relative flex flex-col items-center justify-center flex-1 min-w-0 px-0.5 h-full gap-0.5 text-[10px] sm:text-[11px] font-medium cursor-pointer transition-colors ${
                    active ? 'text-[#0B5ED7]' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="truncate max-w-full">{item.label}</span>
                  {Boolean(item.badge && item.badge > 0) && (
                    <span className="absolute top-1.5 right-1/2 translate-x-4 min-w-[16px] h-4 px-1 rounded-full bg-[#FF0000] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
        </div>
      </nav>
    </div>
  );
};
