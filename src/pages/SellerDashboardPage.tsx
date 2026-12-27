import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  writeBatch,
} from 'firebase/firestore';
import {
  Activity,
  ArrowRight,
  Award,
  BarChart3,
  Bell,
  Boxes,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  HelpCircle,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  Link2,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  MessageCircle,
  MessageSquare,
  Minus,
  Moon,
  Package,
  Pencil,
  Play,
  Plus,
  PlusCircle,
  Receipt,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
  Sun,
  Tag,
  ThumbsUp,
  Trash2,
  Truck,
  Upload,
  Users,
  Video,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { db } from '../lib/firebase';
import { cleanPlainString, compressImageToDataUrl } from '../lib/imageCompress';
import { ProductMultiImageUploader } from '../components/ProductMultiImageUploader';
import {
  getMainProductImage,
  getProductImages,
  validateProductImageList,
} from '../lib/productImages';
import {
  checkVideoFileConstraints,
  detectVideoPlatform,
  isCloudinaryVideoEnabled,
  uploadVideoToCloudinary,
  validateProductVideoLink,
  VIDEO_LINK_HELPER,
  VIDEO_PLATFORM_LABELS,
  VIDEO_UPLOAD_DISABLED_NOTE,
  hasProductVideo,
} from '../lib/productVideos';
import { NO_LINKED_PRODUCT_VALUE } from '../lib/videoYehiChahiye';
import { ALL_COUNTRIES, resolveSellerCountry } from '../lib/nearbyBazaar';
import {
  callRequestSellerPayout,
  callSellerUpdateFulfillment,
  generateIdempotencyKey,
  USE_CLOUD_FUNCTIONS,
} from '../lib/secureBackend';
import { COURIER_PARTNERS, formatPrice } from '../data/catalog';
import { exportToCsv } from '../lib/adminPermissions';
import { getOrderStatusLabel } from '../lib/orderTracking';
import { getEffectivePaymentStatus, getOrderPaymentStatusBadge } from '../lib/manualPayments';
import { buildWalletLedgerEntry } from '../lib/financialLedger';
import {
  FBA_DISABLED_MESSAGE,
  getFulfillmentBadgeMeta,
  resolveEffectiveFulfillmentMode,
} from '../lib/fulfillment';
import {
  AppNotification,
  ChatThread,
  Coupon,
  FulfillmentMode,
  ManualWalletTransaction,
  PayoutRequest,
  Product,
  ProductReview,
  ProductSpec,
  SellerOrder,
  SellerRequest,
  SellerVerification,
  SupportTicket,
} from '../types/marketplace';
import { SellerChatBox } from '../components/SellerChatBox';
import { SellerSponsoredPanel } from '../components/SellerSponsoredPanel';
import { SellerBuyerRequestsPanel } from '../components/SellerBuyerRequestsPanel';
import { SellerGroupDealsPanel } from '../components/SellerGroupDealsPanel';
import {
  DEFAULT_GROUP_DEAL_SETTINGS,
  GROUP_DEAL_SETTINGS_DOC,
  GROUP_DEALS_COLLECTION,
  createOrUpdateProductGroupDeal,
  normalizeGroupDealSettings,
  validateGroupDealInput,
} from '../lib/groupDeals';
import { ModeSwitcherToggle } from '../components/ModeSwitcherToggle';
import { LoginDropdown } from '../components/LoginDropdown';
import { getSellerHeldBalance, getSellerWalletBalance } from '../lib/walletBalances';
import { isDemoReviewRecord } from '../lib/demoModeHelpers';
import { SellerBadgePill } from '../components/SellerBadgePill';
import {
  getSellerBadgeProgress,
  resolveEffectiveSellerBadge,
} from '../lib/sellerBadges';
import {
  DateFilterPreset,
  OrderFilter,
  ProductStockFilter,
  SellerTab,
  buildLast7DaysSparkline,
  buildSalesChartSeries,
  computeAccountHealth,
  computePercentDelta,
  computeTopSellingProducts,
  filterOrdersByRange,
  getDateRangeBounds,
  getPreviousRangeBounds,
} from './seller/sellerUtils';
import { SellerOverviewPanel } from './seller/SellerOverviewPanel';
import { SellerBusinessPanels } from './seller/SellerBusinessPanels';
import { SellerSecondaryPanels } from './seller/SellerSecondaryPanels';
import { safeArray } from '../lib/safeArrays';

interface NavSubItem {
  id: SellerTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  orderFilterPreset?: OrderFilter;
  productFilterPreset?: ProductStockFilter;
  badge?: number;
}

interface NavGroupConfig {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  items: NavSubItem[];
}

export const SellerDashboardPage: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    mySellerStore,
    categories,
    products,
    currency,
    navigate,
    saveProduct,
    deleteProductById,
    refreshCatalog,
    updateSellerLocal,
    darkMode,
    toggleDarkMode,
    logout,
    switchMode,
    showToast,
    hasSellerRole,
    demoMode,
    fbaEnabled,
    cloudinarySettings,
    sellerBadgeConfig,
    recalculateSellerBadge,
    cityList,
    reviews: marketplaceReviews,
    sellerActiveTab: tab,
    setSellerActiveTab: setTab,
  } = useMarketplace();

  const [sellerDrawerOpen, setSellerDrawerOpen] = useState(false);
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    finance: false,
    marketing: false,
    customers: false,
    support: false,
  });
  const [drawerStoreMenuOpen, setDrawerStoreMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [globalSearchFocused, setGlobalSearchFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const [sellerRequest, setSellerRequest] = useState<SellerRequest | null>(null);
  const [sellerVerification, setSellerVerification] = useState<SellerVerification | null>(null);
  const [checkingApproval, setCheckingApproval] = useState(true);
  const [loadingDashboardData, setLoadingDashboardData] = useState(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [ownProducts, setOwnProducts] = useState<Product[]>([]);
  const [sellerReviews, setSellerReviews] = useState<ProductReview[]>([]);
  const [activeCoupons, setActiveCoupons] = useState<Coupon[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [walletTransactions, setWalletTransactions] = useState<ManualWalletTransaction[]>([]);

  const [sellerWalletBalance, setSellerWalletBalance] = useState(0);
  const [sellerHeldBalance, setSellerHeldBalance] = useState(0);

  // Overview Date Range Filters
  const [dateFilter, setDateFilter] = useState<DateFilterPreset>('last_7_days');
  const [customStartDate, setCustomStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return d.toISOString().slice(0, 10);
  });
  const [customEndDate, setCustomEndDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Orders & Products Filter State
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<SellerOrder | null>(null);
  const [trackingModalOrder, setTrackingModalOrder] = useState<SellerOrder | null>(null);
  const [trackingTargetStatus, setTrackingTargetStatus] =
    useState<SellerOrder['fulfillmentStatus']>('shipped');
  const [trackingCourier, setTrackingCourier] = useState<string>(COURIER_PARTNERS[0]);
  const [trackingCustomCourier, setTrackingCustomCourier] = useState('');
  const [trackingNumberInput, setTrackingNumberInput] = useState('');
  const [updatingTracking, setUpdatingTracking] = useState(false);
  const [markingPaidOrderId, setMarkingPaidOrderId] = useState<string | null>(null);

  const [productSearch, setProductSearch] = useState('');
  const [productStockFilter, setProductStockFilter] = useState<ProductStockFilter>('all');
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [adjustingStockId, setAdjustingStockId] = useState<string | null>(null);

  // Add / Edit Product Form State
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [sku, setSku] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || 'electronics');
  const [brand, setBrand] = useState('');
  const [price, setPrice] = useState('');
  const [originalPrice, setOriginalPrice] = useState('');
  const [discountPrice, setDiscountPrice] = useState('');
  const [stock, setStock] = useState('10');
  const [shippingFee, setShippingFee] = useState('250');
  const [deliveryEstimate, setDeliveryEstimate] = useState('2-4 business days');
  const [fulfillmentMode, setFulfillmentMode] = useState<FulfillmentMode>('FBM');
  const [fbaLockNotice, setFbaLockNotice] = useState(false);
  const [variants, setVariants] = useState<string[]>([]);
  const [variantInput, setVariantInput] = useState('');
  const [specifications, setSpecifications] = useState<ProductSpec[]>([]);
  const [productImages, setProductImages] = useState<string[]>([]);
  const [videoLink, setVideoLink] = useState('');
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState('');
  const [videoLinkedProductId, setVideoLinkedProductId] = useState('');
  const [groupDealEnabled, setGroupDealEnabled] = useState(false);
  const [groupDealPrice, setGroupDealPrice] = useState('');
  const [groupDealRequiredPeople, setGroupDealRequiredPeople] = useState('5');
  const [groupDealDurationDays, setGroupDealDurationDays] = useState('3');
  const [groupDealDefaults, setGroupDealDefaults] = useState(DEFAULT_GROUP_DEAL_SETTINGS);
  const [videoLinkError, setVideoLinkError] = useState('');
  const [videoUploading, setVideoUploading] = useState(false);
  const [videoUploadProgress, setVideoUploadProgress] = useState(0);
  const [videoUploadError, setVideoUploadError] = useState('');
  const [description, setDescription] = useState('');
  const [savingProduct, setSavingProduct] = useState(false);
  const videoUploadEnabled = isCloudinaryVideoEnabled(cloudinarySettings);
  const detectedVideoPlatform = useMemo(() => detectVideoPlatform(videoLink), [videoLink]);

  // Payout Request Form & Seller Payout Account Settings
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<'jazzcash' | 'easypaisa' | 'bank'>('jazzcash');
  const [jazzcashTitle, setJazzcashTitle] = useState('');
  const [jazzcashNumber, setJazzcashNumber] = useState('');
  const [easypaisaTitle, setEasypaisaTitle] = useState('');
  const [easypaisaNumber, setEasypaisaNumber] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountTitle, setAccountTitle] = useState('');
  const [ibanOrAccount, setIbanOrAccount] = useState('');

  // Messages / Chats & Notifications
  const [sellerChats, setSellerChats] = useState<ChatThread[]>([]);
  const [activeSellerChat, setActiveSellerChat] = useState<ChatThread | null>(null);
  const [chatSearch, setChatSearch] = useState('');
  const [firestoreNotifications, setFirestoreNotifications] = useState<AppNotification[]>([]);

  // Store Settings Form
  const [settingStoreName, setSettingStoreName] = useState('');
  const [settingTagline, setSettingTagline] = useState('');
  const [settingLogoUrl, setSettingLogoUrl] = useState('');
  const [settingBannerUrl, setSettingBannerUrl] = useState('');
  const [settingDescription, setSettingDescription] = useState('');
  const [settingPolicies, setSettingPolicies] = useState('');
  const [settingWhatsappNumber, setSettingWhatsappNumber] = useState('');
  const [settingShowWhatsapp, setSettingShowWhatsapp] = useState(false);
  const [settingCountry, setSettingCountry] = useState('Pakistan');
  const [settingCity, setSettingCity] = useState('');
  const [settingArea, setSettingArea] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const effectiveSellerId = (
    mySellerStore?.sellerId ||
    (firebaseUser ? `seller-${firebaseUser.uid.slice(0, 12)}` : '')
  ).replace(/[^a-zA-Z0-9_-]/g, '-');

  const effectiveStoreName =
    mySellerStore?.storeName || sellerRequest?.store?.storeName || 'My Store';

  const myProducts = useMemo(() => {
    const merged = new Map<string, Product>();
    for (const p of products) {
      if (
        (firebaseUser && p.ownerId === firebaseUser.uid) ||
        (effectiveSellerId && p.sellerId === effectiveSellerId)
      ) {
        merged.set(p.id, p);
      }
    }
    for (const p of ownProducts) {
      merged.set(p.id, p);
    }
    return Array.from(merged.values()).sort((a, b) =>
      (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''),
    );
  }, [effectiveSellerId, firebaseUser, ownProducts, products]);

  // Close mobile drawer on Escape + click-away for header menus
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSellerDrawerOpen(false);
        setProfileMenuOpen(false);
        setGlobalSearchFocused(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchBoxRef.current && !searchBoxRef.current.contains(target)) {
        setGlobalSearchFocused(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(target)) {
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

  const fetchSecondarySellerData = useCallback(async () => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    try {
      const verDocId = (
        mySellerStore?.sellerId || `seller-${uid.slice(0, 12)}`
      ).replace(/[^a-zA-Z0-9_-]/g, '-');

      const [reqSnap, verSnap, prodSnap, revSnap, couponSnap, ticketSnap, walletTxSnap] =
        await Promise.all([
          getDocs(
            query(collection(db, 'seller_requests'), where('uid', '==', uid), limit(1)),
          ).catch(() => null),
          getDoc(doc(db, 'sellerVerifications', verDocId)).catch(() => null),
          getDocs(
            query(collection(db, 'products'), where('ownerId', '==', uid), limit(120)),
          ).catch(() => null),
          getDocs(query(collection(db, 'reviews'), limit(120))).catch(() => null),
          getDocs(
            query(collection(db, 'coupons'), where('active', '==', true), limit(40)),
          ).catch(() => null),
          getDocs(
            query(collection(db, 'supportTickets'), where('requesterId', '==', uid), limit(40)),
          ).catch(() => null),
          getDocs(
            query(collection(db, 'wallet_transactions'), where('userId', '==', uid), limit(60)),
          ).catch(() => null),
        ]);

      if (reqSnap && !reqSnap.empty) {
        const reqData = {
          ...(reqSnap.docs[0].data() as SellerRequest),
          id: reqSnap.docs[0].id,
        };
        setSellerRequest(reqData);
        setSettingStoreName((prev) => prev || reqData.store?.storeName || '');
        setSettingTagline((prev) => prev || reqData.store?.tagline || '');
        setSettingLogoUrl((prev) => prev || reqData.store?.logo || reqData.store?.logoUrl || '');
        setSettingBannerUrl((prev) => prev || reqData.store?.banner || reqData.store?.bannerUrl || '');
        setSettingDescription((prev) => prev || reqData.store?.description || '');
        if (reqData.payout?.bankName) setBankName((p) => p || reqData.payout.bankName);
        if (reqData.payout?.accountTitle) setAccountTitle((p) => p || reqData.payout.accountTitle);
        if (reqData.payout?.ibanOrAccount) setIbanOrAccount((p) => p || reqData.payout.ibanOrAccount);
        if (reqData.payout?.jazzCashEasypaisa) {
          setJazzcashNumber((p) => p || reqData.payout.jazzCashEasypaisa);
        }
      } else {
        setSellerRequest(null);
      }

      if (verSnap && verSnap.exists()) {
        const ver = verSnap.data() as SellerVerification;
        setSellerVerification(ver);
        if (ver.payoutMethod) setPayoutMethod(ver.payoutMethod);
        if (ver.jazzcashTitle) setJazzcashTitle(ver.jazzcashTitle);
        if (ver.jazzcashNumber) setJazzcashNumber(ver.jazzcashNumber);
        if (ver.easypaisaTitle) setEasypaisaTitle(ver.easypaisaTitle);
        if (ver.easypaisaNumber) setEasypaisaNumber(ver.easypaisaNumber);
        if (ver.bankName) setBankName(ver.bankName);
        if (ver.accountTitle) setAccountTitle(ver.accountTitle);
        if (ver.ibanOrAccount) setIbanOrAccount(ver.ibanOrAccount);
      } else {
        setSellerVerification(null);
      }

      const loadedProducts = prodSnap ? prodSnap.docs.map((d) => d.data() as Product) : [];
      if (prodSnap) {
        setOwnProducts(loadedProducts);
      }

      if (revSnap) {
        const sellerProductIds = new Set(loadedProducts.map((p) => p.id));
        const allRevs = revSnap.docs.map((d) => ({ ...(d.data() as ProductReview), id: d.id }));
        const matchedRevs = allRevs
          .filter(
            (r) =>
              !isDemoReviewRecord(r) &&
              ((verDocId && r.sellerId === verDocId) || sellerProductIds.has(r.productId)),
          )
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setSellerReviews(matchedRevs);
      }

      if (couponSnap) {
        setActiveCoupons(
          couponSnap.docs
            .map((d) => ({ ...(d.data() as Coupon), id: d.id }))
            .filter((c) => !c.sellerId || c.sellerId === verDocId),
        );
      }

      if (ticketSnap) {
        setSupportTickets(
          ticketSnap.docs
            .map((d) => ({ ...(d.data() as SupportTicket), id: d.id }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
      }

      if (walletTxSnap) {
        setWalletTransactions(
          walletTxSnap.docs
            .map((d) => ({ ...(d.data() as ManualWalletTransaction), id: d.id }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
        );
      }
      setDashboardError(null);
    } catch (err) {
      setDashboardError(
        err instanceof Error ? err.message : 'Could not load complete seller store data.',
      );
    } finally {
      setCheckingApproval(false);
      setLoadingDashboardData(false);
    }
  }, [firebaseUser, mySellerStore?.sellerId]);

  // Live Firestore subscriptions for orders, payouts, wallet, chats, notifications + initial load
  useEffect(() => {
    let active = true;
    if (!firebaseUser) {
      setSellerRequest(null);
      setSellerVerification(null);
      setSellerOrders([]);
      setPayouts([]);
      setSellerWalletBalance(0);
      setSellerHeldBalance(0);
      setCheckingApproval(false);
      setLoadingDashboardData(false);
      return;
    }

    setCheckingApproval(true);
    setLoadingDashboardData(true);

    const unsubOrders = onSnapshot(
      query(
        collection(db, 'sellerOrders'),
        where('sellerOwnerId', '==', firebaseUser.uid),
        limit(150),
      ),
      (snap) => {
        if (!active) return;
        const list = snap.docs
          .map((d) => d.data() as SellerOrder)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setSellerOrders(list);
      },
      () => {
        if (!active) return;
        setDashboardError('Unable to sync live orders from Firestore.');
      },
    );

    const unsubPayouts = onSnapshot(
      query(
        collection(db, 'payoutRequests'),
        where('ownerId', '==', firebaseUser.uid),
        limit(60),
      ),
      (snap) => {
        if (!active) return;
        const list = snap.docs
          .map((d) => d.data() as PayoutRequest)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setPayouts(list);
      },
      () => {},
    );

    const unsubUserWallet = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (!active || !snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        setSellerWalletBalance(getSellerWalletBalance(data));
        setSellerHeldBalance(getSellerHeldBalance(data));
      },
      () => {},
    );

    const unsubChats = onSnapshot(
      query(
        collection(db, 'chats'),
        where('sellerOwnerId', '==', firebaseUser.uid),
        limit(50),
      ),
      (snap) => {
        if (!active) return;
        const list = snap.docs
          .map((d) => ({ ...(d.data() as ChatThread), id: d.id }))
          .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        setSellerChats(list);
      },
      () => {},
    );

    const unsubNotifs = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('recipientId', '==', firebaseUser.uid),
        limit(30),
      ),
      (snap) => {
        if (!active) return;
        const list = snap.docs
          .map((d) => ({ ...(d.data() as AppNotification), id: d.id }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setFirestoreNotifications(list);
      },
      () => {},
    );

    void fetchSecondarySellerData();

    return () => {
      active = false;
      unsubOrders();
      unsubPayouts();
      unsubUserWallet();
      unsubChats();
      unsubNotifs();
    };
  }, [firebaseUser, fetchSecondarySellerData, retryCounter]);

  // Seed store settings from mySellerStore if available
  useEffect(() => {
    if (mySellerStore) {
      setSettingStoreName((prev) => prev || mySellerStore.storeName || '');
      setSettingTagline((prev) => prev || mySellerStore.tagline || '');
      setSettingLogoUrl((prev) => prev || mySellerStore.logo || '');
      setSettingBannerUrl((prev) => prev || mySellerStore.banner || '');
      setSettingDescription((prev) => prev || mySellerStore.description || '');
      setSettingPolicies((prev) => prev || mySellerStore.policies || '');
      setSettingWhatsappNumber((prev) => prev || mySellerStore.whatsappNumber || '');
      setSettingShowWhatsapp(Boolean(mySellerStore.showWhatsappToBuyers));
      setSettingCountry(resolveSellerCountry(mySellerStore));
      setSettingCity((prev) => prev || mySellerStore.city || '');
      setSettingArea((prev) => prev || mySellerStore.area || '');
    }
  }, [mySellerStore]);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'config', GROUP_DEAL_SETTINGS_DOC),
      (snap) => {
        if (snap.exists()) {
          const norm = normalizeGroupDealSettings(snap.data());
          setGroupDealDefaults(norm);
        }
      },
      () => {},
    );
    return () => unsub();
  }, []);

  // Notifications derived from real Firestore records + pending orders
  const notifications = useMemo(() => {
    const items: Array<{
      id: string;
      rawId?: string;
      title: string;
      body: string;
      tone: 'success' | 'info' | 'warn';
      time?: string;
      read?: boolean;
      canMarkRead?: boolean;
    }> = [];

    for (const fn of firestoreNotifications) {
      items.push({
        id: `fs-${fn.id}`,
        rawId: fn.id,
        title: fn.title,
        body: fn.message,
        tone:
          fn.type === 'payout' || fn.type === 'seller_registration'
            ? 'success'
            : fn.type === 'refund' || fn.type === 'complaint'
              ? 'warn'
              : 'info',
        time: fn.createdAt,
        read: fn.read,
        canMarkRead: !fn.read,
      });
    }

    if (sellerRequest?.status === 'approved') {
      items.push({
        id: 'notif-approved',
        title: 'Store Approved by Admin',
        body: `Your store "${effectiveStoreName}" is approved and live on ABBASIHUB.`,
        tone: 'success',
        time: sellerRequest.updatedAt,
        read: true,
      });
    }
    if (sellerRequest?.adminNote) {
      items.push({
        id: 'notif-admin-note',
        title: 'Admin Message',
        body: sellerRequest.adminNote,
        tone: 'info',
        time: sellerRequest.updatedAt,
        read: true,
      });
    }
    for (const o of sellerOrders
      .filter((x) => x.fulfillmentStatus === 'pending' || x.fulfillmentStatus === 'placed')
      .slice(0, 10)) {
      items.push({
        id: `notif-order-${o.id}`,
        title: `New Pending Order #${o.orderId}`,
        body: `${o.buyerName} (${o.city}) placed an order worth ${formatPrice(o.subtotal, currency)}.`,
        tone: 'warn',
        time: o.createdAt,
        read: false,
      });
    }
    return items;
  }, [currency, effectiveStoreName, firestoreNotifications, sellerOrders, sellerRequest]);

  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  // Date-filtered metrics for Overview & Analytics
  const dateRangeBounds = useMemo(
    () => getDateRangeBounds(dateFilter, customStartDate, customEndDate),
    [dateFilter, customStartDate, customEndDate],
  );
  const prevRangeBounds = useMemo(() => getPreviousRangeBounds(dateRangeBounds), [dateRangeBounds]);

  const ordersInRange = useMemo(
    () => filterOrdersByRange(sellerOrders, dateRangeBounds),
    [sellerOrders, dateRangeBounds],
  );
  const ordersInPrevRange = useMemo(
    () => filterOrdersByRange(sellerOrders, prevRangeBounds),
    [sellerOrders, prevRangeBounds],
  );

  const activeInRange = useMemo(
    () =>
      ordersInRange.filter(
        (o) =>
          o.fulfillmentStatus !== 'cancelled' &&
          o.fulfillmentStatus !== 'refunded' &&
          o.fulfillmentStatus !== 'return_requested',
      ),
    [ordersInRange],
  );
  const activeInPrevRange = useMemo(
    () =>
      ordersInPrevRange.filter(
        (o) =>
          o.fulfillmentStatus !== 'cancelled' &&
          o.fulfillmentStatus !== 'refunded' &&
          o.fulfillmentStatus !== 'return_requested',
      ),
    [ordersInPrevRange],
  );

  const filteredTotalSales = activeInRange.reduce((s, o) => s + (Number(o.subtotal) || 0), 0);
  const prevTotalSales = activeInPrevRange.reduce((s, o) => s + (Number(o.subtotal) || 0), 0);
  const filteredNetEarnings = activeInRange.reduce(
    (s, o) => s + (Number(o.sellerNetAmount) || 0),
    0,
  );
  const prevNetEarnings = activeInPrevRange.reduce(
    (s, o) => s + (Number(o.sellerNetAmount) || 0),
    0,
  );
  const filteredTotalOrders = ordersInRange.length;
  const prevTotalOrders = ordersInPrevRange.length;
  const filteredUnitsSold = activeInRange.reduce(
    (s, o) => s + (o.items?.reduce((acc, item) => acc + (item.quantity || 1), 0) || 1),
    0,
  );
  const prevUnitsSold = activeInPrevRange.reduce(
    (s, o) => s + (o.items?.reduce((acc, item) => acc + (item.quantity || 1), 0) || 1),
    0,
  );

  const salesSeries = useMemo(
    () => buildSalesChartSeries(ordersInRange, dateRangeBounds),
    [ordersInRange, dateRangeBounds],
  );

  const topSellingInRange = useMemo(
    () => computeTopSellingProducts(ordersInRange, myProducts),
    [ordersInRange, myProducts],
  );

  const accountHealth = useMemo(
    () => computeAccountHealth(sellerOrders, sellerReviews, mySellerStore),
    [sellerOrders, sellerReviews, mySellerStore],
  );

  const resetProductForm = useCallback(() => {
    setEditingProductId(null);
    setTitle('');
    setSku('');
    setCategoryId(categories[0]?.id || 'electronics');
    setBrand('');
    setPrice('');
    setOriginalPrice('');
    setDiscountPrice('');
    setStock('10');
    setShippingFee('250');
    setDeliveryEstimate('2-4 business days');
    setFulfillmentMode('FBM');
    setFbaLockNotice(false);
    setVariants([]);
    setVariantInput('');
    setSpecifications([]);
    setProductImages([]);
    setVideoLink('');
    setUploadedVideoUrl('');
    setVideoLinkedProductId('');
    setGroupDealEnabled(false);
    setGroupDealPrice('');
    setGroupDealRequiredPeople(String(groupDealDefaults.defaultRequiredPeople || 5));
    setGroupDealDurationDays(String(groupDealDefaults.defaultDurationDays || 3));
    setVideoLinkError('');
    setVideoUploading(false);
    setVideoUploadProgress(0);
    setVideoUploadError('');
    setDescription('');
  }, [categories]);

  useEffect(() => {
    if (tab !== 'add-product' && editingProductId) {
      resetProductForm();
    }
  }, [tab, editingProductId, resetProductForm]);

  // Minimal Auth-Gate Header (used only when unauthenticated / pending / rejected)
  const renderAuthGateHeader = (storeTitle?: string) => (
    <>
      <header className="fixed top-0 left-0 right-0 z-40 bg-gradient-to-r from-[#0756BE] to-[#0964D8] text-white shadow-sm">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white text-[#0964D8] flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="font-display font-extrabold text-sm sm:text-base truncate">
                ABBASIHUB
              </div>
              <div className="text-[10px] text-blue-100 truncate">
                {storeTitle || 'Seller Center'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!firebaseUser ? (
              <LoginDropdown tone="inverse" />
            ) : (
              <button
                type="button"
                onClick={() => void logout()}
                className="h-8 px-3 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            )}
          </div>
        </div>
      </header>
      <div className="h-14 sm:h-16 shrink-0" aria-hidden="true" />
    </>
  );

  // =========================================================================
  // STRICT ACCESS GATING: AUTH + ADMIN APPROVAL REQUIRED
  // =========================================================================
  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-[#F3F6FC]">
        {renderAuthGateHeader('Seller Center')}
        <div className="max-w-xl mx-auto px-4 py-16 text-center">
          <div className="bg-white rounded-2xl border border-[#E5EAF2] p-10 space-y-4">
            <Store className="w-10 h-10 text-[#0964D8] mx-auto" />
            <h1 className="font-display font-bold text-xl text-[#17233B]">ABBASIHUB Seller Center</h1>
            <p className="text-sm text-[#758197]">
              Please sign in with your Seller account to access your dashboard.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => navigate('login')}
                className="h-10 px-6 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-sm font-semibold cursor-pointer"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => navigate('signup')}
                className="h-10 px-6 rounded-xl border border-[#E5EAF2] hover:bg-slate-50 text-[#17233B] text-sm font-semibold cursor-pointer"
              >
                Sign Up
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (checkingApproval) {
    return (
      <div className="min-h-screen bg-[#F3F6FC]">
        {renderAuthGateHeader('Seller Center')}
        <div className="max-w-xl mx-auto px-4 py-16 text-center">
          <div className="bg-white rounded-2xl border border-[#E5EAF2] p-10 text-sm text-[#758197]">
            Verifying seller approval status...
          </div>
        </div>
      </div>
    );
  }

  const isApproved = hasSellerRole;

  if (!isApproved) {
    if (sellerRequest?.status === 'pending') {
      return (
        <div className="min-h-screen bg-[#F3F6FC]">
          {renderAuthGateHeader('Seller Center')}
          <div className="max-w-2xl mx-auto px-4 py-8 sm:py-12 space-y-5">
            <div className="bg-white rounded-2xl border border-[#E5EAF2] p-8 sm:p-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-50 text-[#F59E0B] flex items-center justify-center mx-auto">
                <Clock className="w-8 h-8" />
              </div>
              <div className="flex justify-center">
                <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-700 text-xs font-extrabold uppercase tracking-wide">
                  PENDING
                </span>
              </div>
              <h1 className="font-display font-extrabold text-2xl text-[#17233B]">
                Your Application is Under Review
              </h1>
              <p className="text-sm text-[#758197] max-w-md mx-auto">
                Admin will verify your details soon. You will get access after approval.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => switchMode('buyer')}
                  className="h-10 px-5 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" /> Switch to Buyer Mode
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="h-10 px-5 rounded-xl border border-[#E5EAF2] text-[#17233B] text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" /> Logout
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (sellerRequest?.status === 'rejected') {
      return (
        <div className="min-h-screen bg-[#F3F6FC]">
          {renderAuthGateHeader('Seller Center')}
          <div className="max-w-2xl mx-auto px-4 py-8 sm:py-12 space-y-5">
            <div className="bg-white rounded-2xl border border-[#E5EAF2] p-8 sm:p-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-red-50 text-[#EF4444] flex items-center justify-center mx-auto">
                <XCircle className="w-8 h-8" />
              </div>
              <div className="flex justify-center">
                <span className="px-3 py-1 rounded-full bg-red-100 text-red-700 text-xs font-extrabold uppercase tracking-wide">
                  REJECTED
                </span>
              </div>
              <h1 className="font-display font-extrabold text-2xl text-[#17233B]">
                Application Rejected
              </h1>
              <p className="text-sm text-[#758197] max-w-md mx-auto">
                Your seller application was not approved by Admin.
              </p>
              {sellerRequest.adminNote && (
                <div className="max-w-md mx-auto rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-left text-xs text-red-800">
                  <div className="font-bold mb-1">Admin Reason:</div>
                  <div>{sellerRequest.adminNote}</div>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    await deleteDoc(doc(db, 'seller_requests', sellerRequest.id)).catch(() => {});
                    setSellerRequest(null);
                    showToast('Old rejected application cleared. Please submit a fresh application.', 'info');
                    navigate('seller-onboarding');
                  }}
                  className="h-10 px-6 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-sm font-semibold cursor-pointer"
                >
                  Re-Apply as Seller
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('buyer')}
                  className="h-10 px-5 rounded-xl border border-[#E5EAF2] text-[#17233B] text-sm font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Switch to Buyer Mode
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-[#F3F6FC]">
        {renderAuthGateHeader('Seller Center')}
        <div className="max-w-xl mx-auto px-4 py-8 sm:py-12 space-y-5">
          <div className="bg-white rounded-2xl border border-[#E5EAF2] p-8 sm:p-10 space-y-4 text-center">
            <Store className="w-10 h-10 text-[#0964D8] mx-auto" />
            <h1 className="font-display font-bold text-xl text-[#17233B]">No Approved Storefront</h1>
            <p className="text-sm text-[#758197]">
              Submit your seller application and wait for Admin approval to unlock the Seller Dashboard.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => navigate('seller-onboarding')}
                className="h-10 px-6 rounded-xl bg-[#0964D8] text-white text-sm font-semibold cursor-pointer"
              >
                Complete Store Setup
              </button>
              <button
                type="button"
                onClick={() => switchMode('buyer')}
                className="h-10 px-5 rounded-xl border border-[#E5EAF2] text-[#17233B] text-sm font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Switch to Buyer Mode
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // REAL COMPUTED METRICS (ALL-TIME & QUEUES)
  // =========================================================================
  const activeSellerOrders = sellerOrders.filter(
    (o) =>
      o.fulfillmentStatus !== 'cancelled' &&
      o.fulfillmentStatus !== 'refunded' &&
      o.fulfillmentStatus !== 'return_requested',
  );
  const effectiveCommissionRate = mySellerStore?.commissionRate ?? 10;
  const totalSales = activeSellerOrders.reduce((s, o) => s + (Number(o.subtotal) || 0), 0);
  const totalAdminCommission = activeSellerOrders.reduce(
    (s, o) => s + (Number(o.commissionAmount) || 0),
    0,
  );
  const pendingDeliveryEarnings = activeSellerOrders
    .filter((o) => o.fulfillmentStatus !== 'delivered')
    .reduce((s, o) => s + (Number(o.sellerNetAmount) || 0), 0);
  const deliveredNetEarnings = activeSellerOrders
    .filter((o) => o.fulfillmentStatus === 'delivered')
    .reduce((s, o) => s + (Number(o.sellerNetAmount) || 0), 0);

  const paidPayoutAmount = payouts
    .filter((p) => p.status === 'paid')
    .reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const requestedPayoutAmount = payouts
    .filter((p) => p.status === 'pending' || p.status === 'approved')
    .reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const pendingPayoutAmount = pendingDeliveryEarnings + requestedPayoutAmount;

  const pendingOrdersCount = sellerOrders.filter(
    (o) => o.fulfillmentStatus === 'pending' || o.fulfillmentStatus === 'placed',
  ).length;
  const returnRequestsCount = sellerOrders.filter(
    (o) => o.fulfillmentStatus === 'return_requested' || o.fulfillmentStatus === 'refunded',
  ).length;
  const lowStockProducts = myProducts.filter((p) => (Number(p.stock) || 0) <= 5);
  const activeProductsCount = myProducts.filter((p) => p.status === 'active').length;
  const pendingPayoutRequestsCount = payouts.filter(
    (p) => p.status === 'pending' || p.status === 'approved',
  ).length;

  const hasSavedPayoutAccount = Boolean(
    jazzcashNumber.trim() || easypaisaNumber.trim() || ibanOrAccount.trim(),
  );

  // Sparkline 7-day real trends
  const salesSparkline = buildLast7DaysSparkline(
    activeSellerOrders,
    (o) => Number(o.subtotal) || 0,
  );
  const earningsSparkline = buildLast7DaysSparkline(
    activeSellerOrders,
    (o) => Number(o.sellerNetAmount) || 0,
  );
  const ordersSparkline = buildLast7DaysSparkline(sellerOrders, () => 1);
  const pendingSparkline = buildLast7DaysSparkline(
    sellerOrders.filter((o) => o.fulfillmentStatus === 'pending' || o.fulfillmentStatus === 'placed'),
    () => 1,
  );
  const unitsSparkline = buildLast7DaysSparkline(
    activeSellerOrders,
    (o) => o.items?.reduce((s, i) => s + (i.quantity || 1), 0) || 1,
  );
  const returnsSparkline = buildLast7DaysSparkline(
    sellerOrders.filter(
      (o) => o.fulfillmentStatus === 'return_requested' || o.fulfillmentStatus === 'refunded',
    ),
    () => 1,
  );
  const lowStockSparkline = [
    lowStockProducts.length,
    lowStockProducts.length,
    lowStockProducts.length,
    lowStockProducts.length,
    lowStockProducts.length,
    lowStockProducts.length,
    lowStockProducts.length,
  ];

  const filteredOrders = sellerOrders.filter((o) => {
    const matchesStatus =
      orderFilter === 'all'
        ? true
        : orderFilter === 'pending'
          ? o.fulfillmentStatus === 'pending' || o.fulfillmentStatus === 'placed'
          : o.fulfillmentStatus === orderFilter;
    if (!matchesStatus) return false;
    const q = orderSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      o.orderId.toLowerCase().includes(q) ||
      o.buyerName.toLowerCase().includes(q) ||
      o.city.toLowerCase().includes(q) ||
      (o.trackingNumber || '').toLowerCase().includes(q) ||
      (o.courierName || '').toLowerCase().includes(q)
    );
  });

  const filteredProducts = myProducts.filter((p) => {
    if (productStockFilter === 'active' && p.status !== 'active') return false;
    if (productStockFilter === 'draft' && p.status === 'active') return false;
    if (productStockFilter === 'low_stock' && (Number(p.stock) || 0) > 5) return false;
    const q = productSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      (p.sku || '').toLowerCase().includes(q) ||
      (p.brand || '').toLowerCase().includes(q) ||
      (p.categoryName || '').toLowerCase().includes(q)
    );
  });

  const filteredChats = sellerChats.filter((c) => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (c.buyerName || '').toLowerCase().includes(q) ||
      (c.lastMessage || '').toLowerCase().includes(q)
    );
  });

  // =========================================================================
  // HANDLERS
  // =========================================================================
  const addVariantChip = () => {
    const clean = variantInput.trim().slice(0, 60);
    if (!clean) return;
    if (variants.length >= 20) {
      showToast('Maximum 20 product options allowed.', 'error');
      return;
    }
    if (!variants.some((v) => v.toLowerCase() === clean.toLowerCase())) {
      setVariants((prev) => [...prev, clean]);
    }
    setVariantInput('');
  };

  const addSpecRow = () => {
    if (specifications.length >= 30) {
      showToast('Maximum 30 technical specifications allowed.', 'error');
      return;
    }
    setSpecifications((prev) => [...prev, { label: '', value: '' }]);
  };

  const refreshMyProducts = async () => {
    if (!firebaseUser) return;
    try {
      const prodSnap = await getDocs(
        query(
          collection(db, 'products'),
          where('ownerId', '==', firebaseUser.uid),
          limit(120),
        ),
      );
      setOwnProducts(prodSnap.docs.map((d) => d.data() as Product));
    } catch (err) {
      console.log('Could not refresh seller products list:', err);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasSellerRole || mySellerStore?.status !== 'approved' || mySellerStore?.isBlocked) {
      showToast('Only Admin-approved, active sellers can list or edit products.', 'error');
      return;
    }
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      showToast('Product name must be at least 2 characters.', 'error');
      return;
    }
    const resolvedCategoryId = (categoryId || categories[0]?.id || 'electronics').trim();
    const resolvedSellerId = (
      effectiveSellerId || `seller-${firebaseUser.uid.slice(0, 12)}`
    ).replace(/[^a-zA-Z0-9_-]/g, '-');
    const resolvedOwnerId = firebaseUser.uid;
    const basePrice = Number(discountPrice || price);

    if (!Number.isFinite(basePrice) || basePrice < 0) {
      showToast('Please enter a valid price.', 'error');
      return;
    }
    if (!resolvedSellerId || !resolvedOwnerId || !resolvedCategoryId) {
      showToast('Missing required seller or category info. Please reload and try again.', 'error');
      return;
    }

    const imgCheck = validateProductImageList(productImages);
    if (!imgCheck.valid) {
      showToast(imgCheck.error || 'Please upload at least 1 product image.', 'error');
      return;
    }

    if (videoUploading) {
      showToast('Please wait for the product video upload to finish.', 'info');
      return;
    }

    const isNewProduct = !editingProductId;
    const videoCheck = validateProductVideoLink(videoLink, isNewProduct);
    if (!videoCheck.valid) {
      setVideoLinkError(videoCheck.error || '');
      showToast(videoCheck.error || 'Please enter a valid product video link.', 'error');
      return;
    }
    setVideoLinkError('');

    setSavingProduct(true);
    try {
      const cat = categories.find((c) => c.id === resolvedCategoryId);
      const prevPriceNum = originalPrice
        ? Number(originalPrice)
        : discountPrice && price
          ? Number(price)
          : null;
      const existing = editingProductId
        ? myProducts.find((p) => p.id === editingProductId)
        : undefined;
      const now = new Date().toISOString();

      const cleanedSpecs = specifications
        .map((s) => ({
          label: s.label.trim().slice(0, 60),
          value: s.value.trim().slice(0, 120),
        }))
        .filter((s) => s.label.length > 0 && s.value.length > 0);

      const pendingVariant = variantInput.trim().slice(0, 60);
      const cleanedVariants = Array.from(
        new Set(
          [...variants, ...(pendingVariant ? [pendingVariant] : [])]
            .map((v) => v.trim().slice(0, 60))
            .filter(Boolean),
        ),
      ).slice(0, 20);

      const prod: Product = {
        id: editingProductId || `prod-${Date.now()}`,
        sellerId: resolvedSellerId,
        sellerName: effectiveStoreName,
        ownerId: resolvedOwnerId,
        title: cleanTitle,
        sku: sku.trim() || existing?.sku || `SKU-${Date.now().toString().slice(-5)}`,
        categoryId: resolvedCategoryId,
        categoryName: cat?.name || 'Other Products',
        brand: brand.trim() || effectiveStoreName,
        price: basePrice,
        stock: Number.isFinite(Number(stock)) ? Math.max(0, Number(stock)) : 0,
        status: existing?.status || 'active',
        visualKey: existing?.visualKey || 'office',
        description: description.trim() || 'Quality product listed on ABBASIHUB.',
        variants: cleanedVariants,
        specifications: cleanedSpecs,
        rating: (existing?.reviewCount ?? 0) > 0 ? existing?.rating ?? 0 : 0,
        reviewCount: existing?.reviewCount ?? 0,
        shippingFee: Number.isFinite(Number(shippingFee)) ? Math.max(0, Number(shippingFee)) : 0,
        deliveryEstimate: deliveryEstimate.trim().slice(0, 80) || '2-4 business days',
        fulfillmentMode: resolveEffectiveFulfillmentMode(fulfillmentMode, fbaEnabled),
        images: imgCheck.cleaned,
        imageUrl: imgCheck.cleaned[0],
        videoLink: videoCheck.normalizedUrl,
        videoPlatform: videoCheck.platform || '',
        uploadedVideoUrl: uploadedVideoUrl.trim(),
        videoLinkedProductId: videoLinkedProductId.trim(),
        groupDealEnabled: Boolean(groupDealEnabled && groupDealDefaults.enabled),
        ...(groupDealEnabled
          ? {
              groupDealPrice: Math.max(0, Math.round(Number(groupDealPrice) || 0)),
              groupDealRequiredPeople: Math.max(2, Math.floor(Number(groupDealRequiredPeople) || 5)),
              groupDealDurationDays: Math.max(1, Math.floor(Number(groupDealDurationDays) || 3)),
            }
          : {}),
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      if (groupDealEnabled && groupDealDefaults.enabled) {
        const gdCheck = validateGroupDealInput({
          normalPrice: basePrice,
          groupPrice: Number(groupDealPrice),
          requiredPeople: Number(groupDealRequiredPeople),
          durationDays: Number(groupDealDurationDays),
        });
        if (!gdCheck.valid) {
          showToast(gdCheck.error || 'Invalid Group Deal settings.', 'error');
          setSavingProduct(false);
          return;
        }
      }

      if (prevPriceNum !== null && Number.isFinite(prevPriceNum) && prevPriceNum > basePrice) {
        prod.previousPrice = prevPriceNum;
      }

      await saveProduct(prod);
      // Sync Group Deal doc in Firestore groupDeals collection (best-effort, never breaks product save)
      try {
        const existingGdSnap = await getDocs(
          query(collection(db, GROUP_DEALS_COLLECTION), where('productId', '==', prod.id), limit(5)),
        );
        const existingActive = existingGdSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as import('../types/marketplace').GroupDeal)
          .find((d) => d.status === 'active') || null;
        await createOrUpdateProductGroupDeal({
          product: prod,
          enabled: Boolean(groupDealEnabled && groupDealDefaults.enabled),
          requiredPeople: Number(groupDealRequiredPeople) || groupDealDefaults.defaultRequiredPeople,
          groupPrice: Number(groupDealPrice) || 0,
          durationDays: Number(groupDealDurationDays) || groupDealDefaults.defaultDurationDays,
          existingDeal: existingActive,
        });
      } catch (gdErr) {
        console.warn('Could not sync group deal doc:', gdErr);
      }
      setOwnProducts((prev) => {
        const idx = prev.findIndex((p) => p.id === prod.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = prod;
          return copy;
        }
        return [prod, ...prev];
      });
      void refreshMyProducts();
      void refreshCatalog();
      showToast(
        editingProductId ? 'Product updated successfully!' : 'You have Successfully Listed Your Product',
        'success',
      );
      resetProductForm();
      setTab('products');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save product.';
      showToast(msg, 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const startEditProduct = (p: Product) => {
    setEditingProductId(p.id);
    setTitle(p.title);
    setSku(p.sku || '');
    setCategoryId(p.categoryId || categories[0]?.id || 'electronics');
    setBrand(p.brand || '');
    setPrice(String(p.price));
    setOriginalPrice(p.previousPrice ? String(p.previousPrice) : '');
    setDiscountPrice('');
    setStock(String(p.stock));
    setShippingFee(String(p.shippingFee ?? 0));
    setDeliveryEstimate(p.deliveryEstimate || '2-4 business days');
    setFulfillmentMode(resolveEffectiveFulfillmentMode(p.fulfillmentMode, fbaEnabled));
    setFbaLockNotice(false);
    setVariants(Array.isArray(p.variants) ? p.variants : []);
    setVariantInput('');
    setSpecifications(Array.isArray(p.specifications) ? p.specifications : []);
    setProductImages(getProductImages(p));
    setVideoLink(p.videoLink || '');
    setUploadedVideoUrl(p.uploadedVideoUrl || '');
    setVideoLinkedProductId(p.videoLinkedProductId || '');
    setGroupDealEnabled(Boolean(p.groupDealEnabled));
    setGroupDealPrice(p.groupDealPrice ? String(p.groupDealPrice) : '');
    setGroupDealRequiredPeople(
      String(p.groupDealRequiredPeople || groupDealDefaults.defaultRequiredPeople || 5),
    );
    setGroupDealDurationDays(
      String(p.groupDealDurationDays || groupDealDefaults.defaultDurationDays || 3),
    );
    setVideoLinkError('');
    setVideoUploadError('');
    setVideoUploadProgress(0);
    setDescription(p.description || '');
    setTab('add-product');
  };

  const handleVideoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!videoUploadEnabled) {
      setVideoUploadError(VIDEO_UPLOAD_DISABLED_NOTE);
      return;
    }
    setVideoUploadError('');
    const check = await checkVideoFileConstraints(file);
    if (!check.valid) {
      setVideoUploadError(check.error || 'Invalid video file.');
      showToast(check.error || 'Invalid video file.', 'error');
      return;
    }
    setVideoUploading(true);
    setVideoUploadProgress(0);
    try {
      const secureUrl = await uploadVideoToCloudinary({
        file,
        cloudName: cloudinarySettings.cloudName,
        uploadPreset: cloudinarySettings.uploadPreset,
        onProgress: (pct) => setVideoUploadProgress(pct),
      });
      setUploadedVideoUrl(secureUrl);
      showToast('Product video uploaded successfully!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to upload product video.';
      setVideoUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setVideoUploading(false);
    }
  };

  const toggleProductStatus = async (p: Product) => {
    if (!hasSellerRole || mySellerStore?.status !== 'approved' || mySellerStore?.isBlocked) {
      showToast('Only Admin-approved, active sellers can change product status.', 'error');
      return;
    }
    try {
      const nextStatus: Product['status'] = p.status === 'active' ? 'draft' : 'active';
      const updated = { ...p, status: nextStatus, updatedAt: new Date().toISOString() };
      await saveProduct(updated);
      setOwnProducts((prev) => prev.map((x) => (x.id === p.id ? updated : x)));
      showToast(`Product marked ${nextStatus === 'active' ? 'Active' : 'Inactive'}`, 'success');
    } catch (err) {
      console.log('toggleProductStatus failed:', err);
    }
  };

  const handleSaveProductDeal = async (p: Product, nextDeal: boolean) => {
    try {
      const updated: Product = {
        ...p,
        isDeal: nextDeal,
        updatedAt: new Date().toISOString(),
      };
      await saveProduct(updated);
      setOwnProducts((prev) => prev.map((x) => (x.id === p.id ? updated : x)));
      showToast(
        nextDeal ? `"${p.title}" added to Flash Deals.` : `"${p.title}" removed from Flash Deals.`,
        'success',
      );
    } catch {
      showToast('Failed to update deal status.', 'error');
    }
  };

  const handleQuickStockAdjust = async (p: Product, delta: number) => {
    const nextStock = Math.max(0, (Number(p.stock) || 0) + delta);
    if (nextStock === p.stock) return;
    setAdjustingStockId(p.id);
    try {
      const updated: Product = {
        ...p,
        stock: nextStock,
        updatedAt: new Date().toISOString(),
      };
      await saveProduct(updated);
      setOwnProducts((prev) => prev.map((x) => (x.id === p.id ? updated : x)));
      showToast(`Stock updated to ${nextStock}`, 'success');
    } catch {
      showToast('Failed to update stock.', 'error');
    } finally {
      setAdjustingStockId(null);
    }
  };

  const handleExportProductsCsv = () => {
    if (filteredProducts.length === 0) {
      showToast('No products to export.', 'info');
      return;
    }
    exportToCsv(`abbasihub-products-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['ID', 'SKU', 'Title', 'Category', 'Brand', 'Price (PKR)', 'Stock', 'Status', 'Shipping Fee', 'Delivery Estimate'],
      ...safeArray(filteredProducts).map((p) => [
        p.id,
        p.sku,
        p.title,
        p.categoryName,
        p.brand,
        p.price,
        p.stock,
        p.status,
        p.shippingFee,
        p.deliveryEstimate,
      ]),
    ]);
    showToast('Products exported to CSV.', 'success');
  };

  const handleExportOrdersCsv = () => {
    if (filteredOrders.length === 0) {
      showToast('No orders to export.', 'info');
      return;
    }
    exportToCsv(`abbasihub-orders-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['SubOrder ID', 'Order ID', 'Buyer', 'City', 'Items', 'Subtotal', 'Commission', 'Net Earning', 'Status', 'Courier', 'Tracking #', 'Created At'],
      ...safeArray(filteredOrders).map((o) => [
        o.id,
        o.orderId,
        o.buyerName,
        o.city,
        safeArray(o.items).map((i) => `${i.title} x${i.quantity}`).join(' | ') || '',
        o.subtotal,
        o.commissionAmount,
        o.sellerNetAmount,
        getOrderStatusLabel(o.fulfillmentStatus),
        o.courierName || '',
        o.trackingNumber || '',
        o.createdAt,
      ]),
    ]);
    showToast('Orders exported to CSV.', 'success');
  };

  const openTrackingModal = (order: SellerOrder) => {
    const canEnterTracking =
      order.fulfillmentStatus === 'packed' ||
      order.fulfillmentStatus === 'shipped' ||
      order.fulfillmentStatus === 'out_for_delivery';
    if (!canEnterTracking) {
      showToast('Please mark the order as Packed before entering a Courier Tracking Number.', 'error');
      return;
    }
    const existingCourier = order.courierName || COURIER_PARTNERS[0];
    const isListed = COURIER_PARTNERS.includes(existingCourier);
    const nextStatus: SellerOrder['fulfillmentStatus'] =
      order.fulfillmentStatus === 'out_for_delivery' ? 'out_for_delivery' : 'shipped';
    setTrackingModalOrder(order);
    setTrackingTargetStatus(nextStatus);
    setTrackingCourier(isListed ? existingCourier : '__custom__');
    setTrackingCustomCourier(isListed ? '' : existingCourier);
    setTrackingNumberInput(order.trackingNumber || '');
  };

  const commitFulfillmentUpdate = async (
    order: SellerOrder,
    status: SellerOrder['fulfillmentStatus'],
    courierName: string,
    trackingNumber: string,
  ) => {
    try {
      const nowIso = new Date().toISOString();
      if (USE_CLOUD_FUNCTIONS) {
        await callSellerUpdateFulfillment({
          sellerOrderId: order.id,
          fulfillmentStatus: status,
          courierName,
          trackingNumber,
        });
      } else {
        await updateDoc(doc(db, 'sellerOrders', order.id), {
          fulfillmentStatus: status,
          courierName,
          trackingNumber,
          updatedAt: nowIso,
        });
      }
      setSellerOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                fulfillmentStatus: status,
                courierName,
                trackingNumber,
                updatedAt: nowIso,
              }
            : o,
        ),
      );
      setSelectedOrderDetail((prev) =>
        prev && prev.id === order.id
          ? { ...prev, fulfillmentStatus: status, courierName, trackingNumber, updatedAt: nowIso }
          : prev,
      );
      showToast(`Order updated to ${getOrderStatusLabel(status)}`, 'success');
      if (status === 'delivered' || status === 'cancelled' || status === 'refunded') {
        void recalculateSellerBadge(order.sellerId);
      }
    } catch {
      showToast('Could not update order status', 'error');
    }
  };

  const handleUpdateFulfillment = async (
    order: SellerOrder,
    status: SellerOrder['fulfillmentStatus'],
  ) => {
    // Sellers can ONLY manually move orders to Confirmed, Packed (or Cancelled before shipping).
    // Shipped is set automatically when Courier Tracking Number is entered after Packed.
    // Delivered is confirmed by the Buyer via "Order Received".
    const allowedManualBySeller: Record<string, SellerOrder['fulfillmentStatus'][]> = {
      pending: ['confirmed', 'cancelled'],
      placed: ['confirmed', 'cancelled'],
      confirmed: ['packed', 'cancelled'],
      packed: ['cancelled'],
      shipped: [],
      out_for_delivery: [],
      delivered: [],
      cancelled: [],
      return_requested: [],
      refunded: [],
    };
    const nextAllowed = allowedManualBySeller[order.fulfillmentStatus] || [];
    if (order.fulfillmentStatus !== status && !nextAllowed.includes(status)) {
      showToast(
        `Sellers cannot manually change status from ${getOrderStatusLabel(order.fulfillmentStatus)} to ${getOrderStatusLabel(status)}.`,
        'error',
      );
      return;
    }

    await commitFulfillmentUpdate(
      order,
      status,
      order.courierName || '',
      order.trackingNumber || '',
    );
  };

  const handleMarkCodPaymentReceived = async (order: SellerOrder) => {
    if (!firebaseUser) return;
    if (String(order.paymentMethod || '').toLowerCase() !== 'cod') return;
    if (resolveEffectiveFulfillmentMode(order.fulfillmentMode, fbaEnabled) === 'FBA') {
      showToast('AbbasiHub handles payment collection for FBA orders.', 'info');
      return;
    }
    if (
      order.fulfillmentStatus !== 'shipped' &&
      order.fulfillmentStatus !== 'out_for_delivery' &&
      order.fulfillmentStatus !== 'delivered'
    ) {
      showToast('Ship the order first before marking COD payment as received.', 'error');
      return;
    }
    if (order.paymentStatus === 'paid' && order.sellerWalletCredited) return;

    setMarkingPaidOrderId(order.id);
    try {
      const nowIso = new Date().toISOString();
      const netAmt = Math.max(0, Math.round((Number(order.sellerNetAmount) || 0) * 100) / 100);
      const subRef = doc(db, 'sellerOrders', order.id);
      const userRef = order.sellerOwnerId ? doc(db, 'users', order.sellerOwnerId) : null;
      const earnTxId = `WTX-EARN-${order.id}`;
      const earnTxRef = doc(db, 'wallet_transactions', earnTxId);
      let didCredit = false;

      await runTransaction(db, async (tx) => {
        const snaps = userRef
          ? await Promise.all([tx.get(subRef), tx.get(earnTxRef), tx.get(userRef)])
          : await Promise.all([tx.get(subRef), tx.get(earnTxRef)]);
        const soSnap = snaps[0];
        const txSnap = snaps[1];
        const uSnap = userRef ? snaps[2] : null;
        if (!soSnap.exists()) throw new Error('Order not found.');
        const latestSo = soSnap.data() as SellerOrder;
        const canCredit =
          !latestSo.sellerWalletCredited &&
          !txSnap.exists() &&
          netAmt > 0 &&
          Boolean(userRef && uSnap && uSnap.exists());

        const soUpdate: Record<string, unknown> = {
          paymentStatus: 'paid',
          updatedAt: nowIso,
        };
        if (canCredit && userRef && uSnap && uSnap.exists()) {
          const prevBal = getSellerWalletBalance(uSnap.data());
          const nextBal = Math.round((prevBal + netAmt) * 100) / 100;
          soUpdate.sellerWalletCredited = true;
          soUpdate.sellerWalletCreditedAt = nowIso;
          soUpdate.settlementStatus = 'credited';
          tx.update(userRef, {
            sellerWalletBalance: nextBal,
            lastCreditedSellerOrderId: order.id,
            updatedAt: nowIso,
          });
          tx.set(
            earnTxRef,
            buildWalletLedgerEntry({
              id: earnTxId,
              userId: order.sellerOwnerId,
              walletType: 'seller',
              type: 'seller_earning',
              amount: netAmt,
              previousBalance: prevBal,
              newBalance: nextBal,
              orderId: order.orderId,
              sellerOrderId: order.id,
              relatedId: order.orderId,
              method: 'cod',
              note: `COD payment received for order #${order.orderId}`,
              status: 'completed',
              createdAt: nowIso,
            }),
          );
          didCredit = true;
        }
        tx.update(subRef, soUpdate);
      });
      const shouldCredit = didCredit;

      setSellerOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                paymentStatus: 'paid',
                ...(shouldCredit
                  ? { sellerWalletCredited: true, sellerWalletCreditedAt: nowIso }
                  : {}),
                updatedAt: nowIso,
              }
            : o,
        ),
      );
      setSelectedOrderDetail((prev) =>
        prev && prev.id === order.id
          ? {
              ...prev,
              paymentStatus: 'paid',
              ...(shouldCredit
                ? { sellerWalletCredited: true, sellerWalletCreditedAt: nowIso }
                : {}),
              updatedAt: nowIso,
            }
          : prev,
      );
      showToast(
        shouldCredit
          ? `COD payment marked Paid & ${formatPrice(netAmt, currency)} released to Seller Wallet.`
          : 'COD payment marked as Paid.',
        'success',
      );
    } catch {
      showToast('Could not mark COD payment as received. Please try again.', 'error');
    } finally {
      setMarkingPaidOrderId(null);
    }
  };

  const handleSaveTrackingModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackingModalOrder) return;
    if (
      trackingModalOrder.fulfillmentStatus !== 'packed' &&
      trackingModalOrder.fulfillmentStatus !== 'shipped' &&
      trackingModalOrder.fulfillmentStatus !== 'out_for_delivery'
    ) {
      showToast('Mark the order as Packed before adding a Courier Tracking Number.', 'error');
      return;
    }
    const resolvedCourier =
      trackingCourier === '__custom__'
        ? trackingCustomCourier.trim().slice(0, 80)
        : trackingCourier;
    const resolvedTracking = trackingNumberInput.trim().slice(0, 80);
    if (!resolvedCourier) {
      showToast('Please select or enter a courier name.', 'error');
      return;
    }
    if (resolvedTracking.length < 3) {
      showToast('Please enter a valid Courier Tracking Number (minimum 3 characters).', 'error');
      return;
    }
    // Entering a valid Courier Tracking Number on a Packed order automatically marks it Shipped.
    const autoStatus: SellerOrder['fulfillmentStatus'] =
      trackingModalOrder.fulfillmentStatus === 'out_for_delivery'
        ? 'out_for_delivery'
        : 'shipped';
    setUpdatingTracking(true);
    try {
      await commitFulfillmentUpdate(
        trackingModalOrder,
        autoStatus,
        resolvedCourier,
        resolvedTracking,
      );
      setTrackingModalOrder(null);
    } finally {
      setUpdatingTracking(false);
    }
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(payoutAmount);
    if (!amt || amt <= 0) {
      showToast('Enter a valid payout amount', 'error');
      return;
    }
    if (amt > sellerWalletBalance) {
      showToast(
        sellerWalletBalance > 0
          ? `Insufficient Seller Wallet balance. Available: ${formatPrice(sellerWalletBalance, currency)}.`
          : 'Your Seller Wallet balance is 0. Earnings are credited once Admin marks orders Delivered.',
        'error',
      );
      return;
    }

    const activeAccountTitle =
      payoutMethod === 'jazzcash'
        ? jazzcashTitle.trim() || accountTitle.trim()
        : payoutMethod === 'easypaisa'
          ? easypaisaTitle.trim() || accountTitle.trim()
          : accountTitle.trim();
    const activeAccountNumber =
      payoutMethod === 'jazzcash'
        ? jazzcashNumber.trim()
        : payoutMethod === 'easypaisa'
          ? easypaisaNumber.trim()
          : ibanOrAccount.trim();
    const activeBankOrChannel =
      payoutMethod === 'jazzcash'
        ? 'JazzCash'
        : payoutMethod === 'easypaisa'
          ? 'Easypaisa'
          : bankName.trim() || 'Bank Transfer';

    if (!activeAccountTitle || !activeAccountNumber) {
      showToast(
        `Please add your ${activeBankOrChannel} Account Title & Number in Store Settings first.`,
        'error',
      );
      setTab('settings');
      return;
    }

    try {
      if (USE_CLOUD_FUNCTIONS) {
        await callRequestSellerPayout({
          sellerId: effectiveSellerId,
          amount: amt,
          payoutMethod,
          bankName: activeBankOrChannel,
          accountTitle: activeAccountTitle,
          ibanOrAccount: activeAccountNumber,
          idempotencyKey: generateIdempotencyKey('po'),
        });
      } else {
        const id = `PO-${Date.now()}`;
        const now = new Date().toISOString();
        const req: PayoutRequest = {
          id,
          sellerId: effectiveSellerId,
          ownerId: firebaseUser.uid,
          sellerName: effectiveStoreName,
          amount: amt,
          payoutMethod,
          bankName: activeBankOrChannel,
          accountTitle: activeAccountTitle,
          ibanOrAccount: activeAccountNumber,
          ...(payoutMethod === 'jazzcash' ? { jazzcashNumber: activeAccountNumber } : {}),
          ...(payoutMethod === 'easypaisa' ? { easypaisaNumber: activeAccountNumber } : {}),
          status: 'pending',
          createdAt: now,
          updatedAt: now,
        };

        const userRef = doc(db, 'users', firebaseUser.uid);
        const payoutRef = doc(db, 'payoutRequests', id);

        await runTransaction(db, async (tx) => {
          const uSnap = await tx.get(userRef);
          if (!uSnap.exists()) throw new Error('Account record not found.');
          const uData = uSnap.data() as Record<string, unknown>;
          const currentSellerBal = getSellerWalletBalance(uData);
          const currentSellerHeld = getSellerHeldBalance(uData);
          if (amt > currentSellerBal) {
            throw new Error(
              `Insufficient Seller Wallet balance. Available: ${formatPrice(currentSellerBal, currency)}.`,
            );
          }

          tx.update(userRef, {
            sellerWalletBalance: Math.max(0, Math.round((currentSellerBal - amt) * 100) / 100),
            sellerHeldBalance: Math.round((currentSellerHeld + amt) * 100) / 100,
            updatedAt: now,
          });
          tx.set(payoutRef, req);
        });
      }
      setPayoutAmount('');
      showToast('Withdrawal request submitted from Seller Wallet to Admin!', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not submit payout request',
        'error',
      );
    }
  };

  const handleSaveStoreSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (settingStoreName.trim().length < 2) {
      showToast('Store name must be at least 2 characters', 'error');
      return;
    }
    setSavingSettings(true);
    const now = new Date().toISOString();
    try {
      const cleanLogo = cleanPlainString(settingLogoUrl).slice(0, 300000);
      const cleanBanner = cleanPlainString(settingBannerUrl).slice(0, 300000);
      const cleanStore = cleanPlainString(settingStoreName).slice(0, 120);
      const cleanTagline = cleanPlainString(settingTagline).slice(0, 180);
      const cleanPolicies = cleanPlainString(settingPolicies).slice(0, 800);
      const cleanDesc = cleanPlainString(settingDescription).slice(0, 1000);
      const cleanWhatsapp = cleanPlainString(settingWhatsappNumber).replace(/[^\d+\s-]/g, '').slice(0, 32);
      const cleanCountry = cleanPlainString(settingCountry).slice(0, 80) || 'Pakistan';
      const cleanCity = cleanPlainString(settingCity).slice(0, 60);
      const cleanArea = cleanPlainString(settingArea).slice(0, 100);
      if (effectiveSellerId) {
        await updateDoc(doc(db, 'sellers', effectiveSellerId), {
          storeName: cleanStore,
          tagline: cleanTagline,
          country: cleanCountry,
          city: cleanCity,
          area: cleanArea,
          logo: cleanLogo,
          banner: cleanBanner,
          description: cleanDesc,
          policies: cleanPolicies,
          whatsappNumber: cleanWhatsapp,
          showWhatsappToBuyers: Boolean(settingShowWhatsapp),
          updatedAt: now,
        });

        const verRef = doc(db, 'sellerVerifications', effectiveSellerId);
        const existingVer = await getDoc(verRef).catch(() => null);
        const payoutPayload = {
          payoutMethod,
          jazzcashTitle: cleanPlainString(jazzcashTitle).slice(0, 120),
          jazzcashNumber: cleanPlainString(jazzcashNumber).slice(0, 40),
          easypaisaTitle: cleanPlainString(easypaisaTitle).slice(0, 120),
          easypaisaNumber: cleanPlainString(easypaisaNumber).slice(0, 40),
          bankName: cleanPlainString(bankName).slice(0, 100),
          accountTitle: cleanPlainString(accountTitle).slice(0, 120),
          ibanOrAccount: cleanPlainString(ibanOrAccount).slice(0, 64),
          updatedAt: now,
        };
        if (existingVer && existingVer.exists()) {
          await updateDoc(verRef, payoutPayload);
        } else {
          await setDoc(verRef, {
            sellerId: effectiveSellerId,
            ownerId: firebaseUser.uid,
            fullName: (
              sellerRequest?.verification?.fullName ||
              userProfile?.displayName ||
              firebaseUser.displayName ||
              cleanStore
            ).slice(0, 120),
            phone: (sellerRequest?.verification?.phone || '').slice(0, 32),
            email: (firebaseUser.email || '').slice(0, 180),
            businessName: cleanStore.slice(0, 140),
            businessAddress: (sellerRequest?.verification?.businessAddress || '').slice(0, 300),
            cnicNumber: (sellerRequest?.verification?.cnicNumber || '').slice(0, 40),
            status: 'pending',
            submittedAt: now,
            ...payoutPayload,
          });
        }
      }
      if (mySellerStore) {
        updateSellerLocal({
          ...mySellerStore,
          storeName: cleanStore,
          tagline: cleanTagline,
          city: cleanCity,
          area: cleanArea,
          logo: cleanLogo,
          banner: cleanBanner,
          description: cleanDesc,
          policies: cleanPolicies,
          whatsappNumber: cleanWhatsapp,
          showWhatsappToBuyers: Boolean(settingShowWhatsapp),
          updatedAt: now,
        });
      }
      showToast('Store & payout settings saved successfully!', 'success');
    } catch {
      showToast('Failed to save store settings', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  // =========================================================================
  // SELLER MODE PRIMARY NAVIGATION + SECONDARY TOOL GROUPS
  // =========================================================================
  const primarySellerNav: NavSubItem[] = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    {
      id: 'products',
      label: 'My Products',
      icon: Package,
      productFilterPreset: 'all',
      badge: myProducts.length || undefined,
    },
    {
      id: 'add-product',
      label: editingProductId ? 'Edit Product' : 'Add Product',
      icon: PlusCircle,
    },
    {
      id: 'orders',
      label: 'Orders',
      icon: ShoppingCart,
      orderFilterPreset: 'all',
      badge: pendingOrdersCount || sellerOrders.length || undefined,
    },
    {
      id: 'buyer-requests',
      label: 'Buyer Requests',
      icon: Megaphone,
    },
    {
      id: 'group-deals',
      label: 'Group Deals',
      icon: Users,
    },
    {
      id: 'inventory',
      label: 'Inventory',
      icon: Boxes,
      productFilterPreset: 'low_stock',
      badge: lowStockProducts.length || undefined,
    },
    { id: 'analytics', label: 'Sales & Earnings', icon: BarChart3 },
    { id: 'wallet', label: 'Wallet', icon: Wallet },
    { id: 'settings', label: 'Store Settings', icon: Settings },
    { id: 'account', label: 'Seller Account', icon: Store },
  ];

  const navGroups: NavGroupConfig[] = [
    {
      id: 'finance',
      label: 'Business & Payouts',
      icon: FileSpreadsheet,
      badge: pendingPayoutRequestsCount || returnRequestsCount || undefined,
      items: [
        { id: 'reports', label: 'Business Reports', icon: FileSpreadsheet },
        { id: 'health', label: 'Account Health', icon: Activity },
        { id: 'shipping', label: 'Shipping & Delivery', icon: Truck },
        { id: 'returns', label: 'Returns & Refunds', icon: RotateCcw, badge: returnRequestsCount || undefined },
        { id: 'payouts', label: 'Earnings & Payout', icon: Wallet },
        { id: 'transactions', label: 'Transactions', icon: Receipt },
        { id: 'payout-history', label: 'Payout History', icon: History, badge: pendingPayoutRequestsCount || undefined },
      ],
    },
    {
      id: 'marketing',
      label: 'Marketing',
      icon: Megaphone,
      items: [
        { id: 'sponsored', label: 'Sponsored Products', icon: Megaphone },
        { id: 'campaigns', label: 'Campaigns', icon: Megaphone },
        { id: 'coupons', label: 'Coupons & Discounts', icon: Tag },
      ],
    },
    {
      id: 'customers',
      label: 'Customers',
      icon: Users,
      items: [
        { id: 'messages', label: 'Messages', icon: MessageSquare, badge: sellerChats.length || undefined },
        { id: 'reviews', label: 'Reviews & Ratings', icon: Star, badge: sellerReviews.length || undefined },
        { id: 'feedback', label: 'Customer Feedback', icon: ThumbsUp },
      ],
    },
    {
      id: 'support',
      label: 'Verification & Support',
      icon: ShieldCheck,
      items: [
        { id: 'verification', label: 'Seller Verification', icon: ShieldCheck },
        { id: 'team', label: 'Team Management', icon: Users },
        { id: 'support', label: 'Help & Support', icon: HelpCircle },
      ],
    },
  ];

  const selectSellerNav = (
    nextTab: SellerTab,
    opts?: { orderPreset?: OrderFilter; productPreset?: ProductStockFilter },
  ) => {
    if (nextTab !== 'add-product' && editingProductId) {
      resetProductForm();
    }
    if (nextTab === 'add-product' && tab !== 'add-product') {
      resetProductForm();
    }
    if (opts?.orderPreset) {
      setOrderFilter(opts.orderPreset);
    }
    if (opts?.productPreset) {
      setProductStockFilter(opts.productPreset);
    }
    setTab(nextTab);
    setSellerDrawerOpen(false);
  };

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  // Global Header Search Results
  const globalSearchResults = (() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return { products: [], orders: [], modules: [] };
    const flatModules = [...primarySellerNav, ...navGroups.flatMap((g) => g.items)];
    return {
      products: myProducts
        .filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            (p.sku || '').toLowerCase().includes(q),
        )
        .slice(0, 4),
      orders: sellerOrders
        .filter(
          (o) =>
            o.orderId.toLowerCase().includes(q) ||
            o.buyerName.toLowerCase().includes(q),
        )
        .slice(0, 4),
      modules: flatModules
        .filter((m) => m.label.toLowerCase().includes(q))
        .slice(0, 4),
    };
  })();

  const isInventoryView = tab === 'inventory';
  const showProductsList = tab === 'products' || tab === 'inventory';

  return (
    <div className="min-h-screen bg-[#F3F6FC] dark:bg-slate-950 text-[#17233B]">
      {/* ==================== TOP FULL-WIDTH BLUE HEADER ==================== */}
      <header className="fixed top-0 left-0 right-0 z-40 h-14 sm:h-16 bg-gradient-to-r from-[#0756BE] to-[#0964D8] dark:from-[#0B1A33] dark:to-[#0F264A] text-white border-b border-white/15 shadow-sm">
        <div className="h-full px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Hamburger + ABBASIHUB Seller Center Logo */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              aria-label="Toggle Seller Navigation"
              onClick={() => {
                if (window.innerWidth >= 1024) {
                  setDesktopSidebarCollapsed((prev) => !prev);
                } else {
                  setSellerDrawerOpen(true);
                }
              }}
              className="w-9 h-9 rounded-lg hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => selectSellerNav('overview')}
              className="flex items-center gap-2 min-w-0 cursor-pointer text-left"
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white text-[#0964D8] flex items-center justify-center shrink-0 shadow-xs">
                <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="font-display font-extrabold text-sm sm:text-base tracking-tight whitespace-nowrap flex items-center gap-1.5">
                  <span>ABBASIHUB</span>
                  {demoMode && (
                    <span
                      data-no-translate="true"
                      className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black uppercase tracking-wider"
                    >
                      DEMO MODE
                    </span>
                  )}
                </div>
                <div className="text-[10px] sm:text-[11px] text-blue-100 font-medium whitespace-nowrap">
                  Seller Center
                </div>
              </div>
            </button>
          </div>

          {/* Center: Global Seller Center Search (Desktop) */}
          <div ref={searchBoxRef} className="hidden lg:block relative flex-1 max-w-md mx-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#758197] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={globalSearch}
                onFocus={() => setGlobalSearchFocused(true)}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  setGlobalSearchFocused(true);
                }}
                placeholder="Search in Seller Center..."
                className="w-full h-9 pl-10 pr-8 rounded-full bg-white text-xs text-[#17233B] placeholder:text-[#758197] outline-none shadow-xs"
              />
              {globalSearch && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setGlobalSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#758197] hover:text-[#17233B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {globalSearchFocused && globalSearch.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-11 bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] shadow-xl overflow-hidden z-50 text-[#17233B]">
                {globalSearchResults.modules.length === 0 &&
                globalSearchResults.products.length === 0 &&
                globalSearchResults.orders.length === 0 ? (
                  <div className="p-4 text-xs text-[#758197] text-center">
                    No matching products, orders, or Seller Center modules.
                  </div>
                ) : (
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#E5EAF2] text-xs">
                    {globalSearchResults.modules.length > 0 && (
                      <div className="p-2">
                        <div className="px-2 py-1 text-[10px] font-bold uppercase text-[#758197]">
                          Tools &amp; Sections
                        </div>
                        {safeArray(globalSearchResults.modules).map((m) => (
                          <button
                            key={`${m.id}-${m.label}`}
                            type="button"
                            onClick={() => {
                              selectSellerNav(m.id, {
                                orderPreset: m.orderFilterPreset,
                                productPreset: m.productFilterPreset,
                              });
                              setGlobalSearch('');
                              setGlobalSearchFocused(false);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between text-left cursor-pointer"
                          >
                            <span className="font-semibold">{m.label}</span>
                            <ChevronRight className="w-3.5 h-3.5 text-[#758197]" />
                          </button>
                        ))}
                      </div>
                    )}
                    {globalSearchResults.products.length > 0 && (
                      <div className="p-2">
                        <div className="px-2 py-1 text-[10px] font-bold uppercase text-[#758197]">
                          My Products
                        </div>
                        {safeArray(globalSearchResults.products).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              startEditProduct(p);
                              setGlobalSearch('');
                              setGlobalSearchFocused(false);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between text-left cursor-pointer"
                          >
                            <span className="truncate font-semibold">{p.title}</span>
                            <span className="text-[#0964D8] font-bold tabular-nums shrink-0 ml-2">
                              {formatPrice(p.price, currency)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {globalSearchResults.orders.length > 0 && (
                      <div className="p-2">
                        <div className="px-2 py-1 text-[10px] font-bold uppercase text-[#758197]">
                          Orders
                        </div>
                        {safeArray(globalSearchResults.orders).map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => {
                              setSelectedOrderDetail(o);
                              setGlobalSearch('');
                              setGlobalSearchFocused(false);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between text-left cursor-pointer"
                          >
                            <span className="font-mono font-semibold">
                              #{o.orderId} · {o.buyerName}
                            </span>
                            <span className="text-[#758197] shrink-0 ml-2">
                              {getOrderStatusLabel(o.fulfillmentStatus)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Compact Mode Switcher (Seller Mode <-> Buyer Mode) */}
            <ModeSwitcherToggle tone="dark" compact />

            {/* Notifications Bell */}
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => selectSellerNav('notifications')}
              className="relative w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer transition-colors"
            >
              <Bell className="w-5 h-5" />
              {unreadNotifCount > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                </span>
              )}
            </button>

            {/* Desktop Help Icon */}
            <button
              type="button"
              aria-label="Help and Support"
              onClick={() => selectSellerNav('support')}
              className="hidden sm:flex w-9 h-9 rounded-full hover:bg-white/15 items-center justify-center cursor-pointer transition-colors"
            >
              <HelpCircle className="w-5 h-5" />
            </button>

            {/* Desktop Profile Avatar & Dropdown */}
            <div ref={profileMenuRef} className="relative hidden sm:block">
              <button
                type="button"
                aria-label="Open Seller Account Menu"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                className="flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full hover:bg-white/15 cursor-pointer transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-white/20 border border-white/40 text-white font-bold text-xs flex items-center justify-center overflow-hidden">
                  {settingLogoUrl ? (
                    <img src={settingLogoUrl} alt={effectiveStoreName} className="w-full h-full object-cover" />
                  ) : (
                    effectiveStoreName.charAt(0).toUpperCase()
                  )}
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-blue-100" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 top-11 w-56 bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] shadow-xl py-2 text-xs text-[#17233B] z-50">
                  <div className="px-4 py-2 border-b border-[#E5EAF2]">
                    <div className="font-bold truncate">{effectiveStoreName}</div>
                    <div className="text-[11px] text-[#758197] truncate">{firebaseUser.email}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      selectSellerNav('settings');
                    }}
                    className="w-full px-4 py-2 text-left hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#758197]" />
                    Store Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      selectSellerNav('verification');
                    }}
                    className="w-full px-4 py-2 text-left hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#12B981]" />
                    Seller Verification
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      selectSellerNav('wallet');
                    }}
                    className="w-full px-4 py-2 text-left hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Wallet className="w-3.5 h-3.5 text-[#0964D8]" />
                    Seller Wallet
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      switchMode('buyer');
                    }}
                    className="w-full px-4 py-2 text-left hover:bg-blue-50 text-[#0B5ED7] font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    Switch to Buyer Mode
                  </button>
                  <div className="my-1 border-t border-[#E5EAF2]" />
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      void logout();
                    }}
                    className="w-full px-4 py-2 text-left hover:bg-red-50 text-[#EF4444] font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
      <div className="h-14 sm:h-16 shrink-0" aria-hidden="true" />

      {/* ==================== MOBILE WHITE LEFT-SIDE DRAWER ==================== */}
      {sellerDrawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 transition-opacity"
            onClick={() => setSellerDrawerOpen(false)}
          />
          <aside className="relative w-[80vw] max-w-[320px] bg-white dark:bg-slate-900 h-full shadow-2xl flex flex-col overflow-hidden z-10">
            {/* Drawer Blue Top Strip */}
            <div className="bg-gradient-to-r from-[#0756BE] to-[#0964D8] text-white px-4 h-14 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white text-[#0964D8] flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="font-display font-extrabold text-sm truncate">ABBASIHUB</div>
                  <div className="text-[10px] text-blue-100">Seller Center</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-label="Close Seller Drawer"
                  onClick={() => setSellerDrawerOpen(false)}
                  className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Store Profile Block + Mode Switcher */}
            <div className="p-4 border-b border-[#E5EAF2] dark:border-slate-800 shrink-0 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-[#0964D8] text-white font-bold flex items-center justify-center overflow-hidden shrink-0">
                    {settingLogoUrl ? (
                      <img src={settingLogoUrl} alt={effectiveStoreName} className="w-full h-full object-cover" />
                    ) : (
                      <Store className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="font-display font-bold text-sm text-[#17233B] dark:text-white truncate">
                        {effectiveStoreName}
                      </span>
                      <CheckCircle2 className="w-4 h-4 text-[#0964D8] shrink-0" />
                    </div>
                    <div className="text-xs font-semibold text-[#12B981]">Verified Seller</div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Toggle Store Actions"
                  onClick={() => setDrawerStoreMenuOpen((p) => !p)}
                  className="w-8 h-8 rounded-full border border-[#E5EAF2] flex items-center justify-center text-[#758197] cursor-pointer shrink-0"
                >
                  {drawerStoreMenuOpen ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
              </div>

              {drawerStoreMenuOpen && (
                <div className="pt-2.5 border-t border-[#E5EAF2] flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSellerDrawerOpen(false);
                      selectSellerNav('settings');
                    }}
                    className="flex-1 h-8 px-2.5 rounded-lg bg-blue-50 text-[#0964D8] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" /> Store Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSellerDrawerOpen(false);
                      selectSellerNav('wallet');
                    }}
                    className="flex-1 h-8 px-2.5 rounded-lg border border-[#E5EAF2] text-[#17233B] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Wallet className="w-3.5 h-3.5" /> Seller Wallet
                  </button>
                </div>
              )}

              <ModeSwitcherToggle variant="panel" onAfterSelect={() => setSellerDrawerOpen(false)} />
            </div>

            {/* Primary Seller Navigation + Secondary Tools */}
            <nav aria-label="Seller Navigation" className="flex-1 overflow-y-auto p-3 space-y-3">
              <div className="space-y-1">
                <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#758197]">
                  Seller Menu
                </div>
                {primarySellerNav.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        selectSellerNav(item.id, {
                          orderPreset: item.orderFilterPreset,
                          productPreset: item.productFilterPreset,
                        })
                      }
                      className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs font-bold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#0B1F3A] text-white shadow-xs'
                          : 'text-[#17233B] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#0964D8]'}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span
                          className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold inline-flex items-center justify-center tabular-nums ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-blue-50 text-[#0964D8]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-[#E5EAF2] dark:border-slate-800 space-y-1.5">
                <div className="px-2.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[#758197]">
                  More Tools
                </div>
                {navGroups.map((group) => {
                  const GroupIcon = group.icon;
                  const isOpen = Boolean(expandedGroups[group.id]);
                  const groupHasActive = group.items.some((it) => it.id === tab);
                  return (
                    <div key={group.id} className="rounded-xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.id)}
                        className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs font-bold cursor-pointer transition-colors ${
                          isOpen || groupHasActive
                            ? 'bg-blue-50 text-[#0964D8]'
                            : 'text-[#17233B] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <GroupIcon className="w-4 h-4 shrink-0 text-[#0964D8]" />
                          <span className="truncate">{group.label}</span>
                          {group.badge !== undefined && group.badge > 0 && (
                            <span className="min-w-[18px] h-4 px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                              {group.badge}
                            </span>
                          )}
                        </span>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 shrink-0" />
                        )}
                      </button>

                      {isOpen && (
                        <div className="ml-5 pl-3 border-l border-[#E5EAF2] my-1 space-y-0.5">
                          {group.items.map((sub) => {
                            const active =
                              tab === sub.id &&
                              (!sub.orderFilterPreset || orderFilter === sub.orderFilterPreset);
                            return (
                              <button
                                key={`${sub.id}-${sub.label}`}
                                type="button"
                                onClick={() =>
                                  selectSellerNav(sub.id, {
                                    orderPreset: sub.orderFilterPreset,
                                    productPreset: sub.productFilterPreset,
                                  })
                                }
                                className={`w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 cursor-pointer text-left ${
                                  active
                                    ? 'text-[#0964D8] font-bold bg-blue-50/70'
                                    : 'text-[#17233B] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                              >
                                <span className="truncate">{sub.label}</span>
                                {sub.badge !== undefined && sub.badge > 0 && (
                                  <span className="text-[11px] font-mono text-[#758197] tabular-nums">
                                    {sub.badge}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </nav>

            {/* Drawer Pinned Footer: Dark Mode & Logout */}
            <div className="border-t border-[#E5EAF2] dark:border-slate-800 p-3 space-y-1 shrink-0">
              <button
                type="button"
                role="switch"
                aria-checked={darkMode}
                onClick={toggleDarkMode}
                className="w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold text-[#17233B] hover:bg-slate-50 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  {darkMode ? (
                    <Moon className="w-4 h-4 text-[#0964D8]" />
                  ) : (
                    <Sun className="w-4 h-4 text-[#F59E0B]" />
                  )}
                  <span>Dark Mode</span>
                </span>
                <span
                  className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                    darkMode ? 'bg-[#0964D8]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                      darkMode ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSellerDrawerOpen(false);
                  void logout();
                }}
                className="w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-[#EF4444] hover:bg-red-50 cursor-pointer text-left"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* ==================== DESKTOP FIXED LEFT NAVY SIDEBAR + MAIN SHELL ==================== */}
      <div className="flex min-h-[calc(100vh-4rem)]">
        {/* Desktop Navy Sidebar (~250px fixed left) */}
        <aside
          className={`hidden lg:flex flex-col justify-between bg-[#102D55] dark:bg-[#091326] text-white shrink-0 border-r border-white/10 transition-all duration-200 ${
            desktopSidebarCollapsed ? 'w-0 overflow-hidden border-r-0 opacity-0' : 'w-[250px]'
          }`}
        >
          <div className="flex-1 overflow-y-auto no-scrollbar">
            {/* Store Profile Header inside Navy Sidebar */}
            <div className="p-4 border-b border-white/10 text-center space-y-2.5">
              <div className="flex items-center gap-3 text-left">
                <div className="w-11 h-11 rounded-full bg-[#0964D8] border-2 border-white/25 text-white flex items-center justify-center overflow-hidden shrink-0">
                  {settingLogoUrl ? (
                    <img
                      src={settingLogoUrl}
                      alt={effectiveStoreName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Store className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-display font-bold text-sm text-white truncate">
                      {effectiveStoreName}
                    </span>
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#12B981] shrink-0" />
                  </div>
                  <div className="text-[11px] text-blue-200">Verified Seller</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => selectSellerNav('settings')}
                className="w-full h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>Store Settings</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Primary Seller Mode Navigation */}
            <div className="p-3 space-y-1">
              <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-blue-200/75">
                Seller Navigation
              </div>
              {primarySellerNav.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      selectSellerNav(item.id, {
                        orderPreset: item.orderFilterPreset,
                        productPreset: item.productFilterPreset,
                      })
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#0964D8] text-white shadow-sm'
                        : 'text-blue-100 hover:bg-white/10'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={`min-w-[18px] h-4 px-1.5 rounded-full text-[10px] font-bold inline-flex items-center justify-center tabular-nums ${
                          active ? 'bg-white/25 text-white' : 'bg-white/15 text-blue-100'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Secondary Expandable Tool Groups */}
              <div className="pt-3 mt-2 border-t border-white/10 space-y-1">
                <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-blue-200/75">
                  More Tools
                </div>
                {navGroups.map((group) => {
                  const GroupIcon = group.icon;
                  const isOpen = Boolean(expandedGroups[group.id]);
                  return (
                    <div key={group.id} className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.id)}
                        className="w-full px-3 py-2 rounded-lg text-xs font-bold text-blue-100/90 hover:bg-white/10 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <GroupIcon className="w-4 h-4 shrink-0 text-blue-200" />
                          <span className="truncate">{group.label}</span>
                          {group.badge !== undefined && group.badge > 0 && (
                            <span className="min-w-[18px] h-4 px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                              {group.badge}
                            </span>
                          )}
                        </span>
                        {isOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-blue-200 shrink-0" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-blue-200 shrink-0" />
                        )}
                      </button>

                      {isOpen && (
                        <div className="pl-7 pr-1 py-0.5 space-y-0.5">
                          {group.items.map((sub) => {
                            const active =
                              tab === sub.id &&
                              (!sub.orderFilterPreset || orderFilter === sub.orderFilterPreset);
                            return (
                              <button
                                key={`${sub.id}-${sub.label}`}
                                type="button"
                                onClick={() =>
                                  selectSellerNav(sub.id, {
                                    orderPreset: sub.orderFilterPreset,
                                    productPreset: sub.productFilterPreset,
                                  })
                                }
                                className={`w-full px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 cursor-pointer text-left transition-colors ${
                                  active
                                    ? 'bg-[#0964D8] text-white font-semibold'
                                    : 'text-blue-100/80 hover:text-white hover:bg-white/10'
                                }`}
                              >
                                <span className="truncate">{sub.label}</span>
                                {sub.badge !== undefined && sub.badge > 0 && (
                                  <span className="text-[10px] font-mono tabular-nums text-blue-200">
                                    {sub.badge}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bottom Sidebar Footer */}
          <div className="p-3 border-t border-white/10 space-y-1 shrink-0">
            <button
              type="button"
              onClick={() => selectSellerNav('wallet')}
              className="w-full px-3 py-2 rounded-lg text-xs font-semibold text-blue-100 hover:bg-white/10 flex items-center gap-2.5 cursor-pointer text-left"
            >
              <Wallet className="w-4 h-4 shrink-0" />
              <span>Seller Wallet</span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={darkMode}
              onClick={toggleDarkMode}
              className="w-full px-3 py-2 rounded-lg text-xs font-semibold text-blue-100 hover:bg-white/10 flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                {darkMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-300" />}
                <span>Dark Mode</span>
              </span>
              <span
                className={`w-8 h-4 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                  darkMode ? 'bg-[#0964D8]' : 'bg-white/25'
                }`}
              >
                <span
                  className={`w-3 h-3 rounded-full bg-white shadow-xs transition-transform ${
                    darkMode ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full px-3 py-2 rounded-lg text-xs font-semibold text-red-400 hover:bg-red-500/15 flex items-center gap-2.5 cursor-pointer text-left"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Logout</span>
            </button>
          </div>
        </aside>

        {/* ==================== MAIN CONTENT WORKSPACE ==================== */}
        <main className="flex-1 min-w-0 p-3 sm:p-5 lg:p-6 pb-24">
          <div className="max-w-[1260px] mx-auto space-y-5">
            {/* 1. OVERVIEW DASHBOARD */}
            {tab === 'overview' && (() => {
              const myRevs = safeArray(marketplaceReviews).filter((r) => r.sellerId === effectiveSellerId);
              const badgeInfo = resolveEffectiveSellerBadge(
                mySellerStore || { sellerId: effectiveSellerId, storeName: effectiveStoreName },
                sellerBadgeConfig,
                myRevs,
                safeArray(sellerOrders),
              );
              const badgeProgress = getSellerBadgeProgress(
                badgeInfo.metrics,
                badgeInfo.level,
                sellerBadgeConfig,
              );
              return (
              <div className="space-y-4">
                <section className="bg-white rounded-2xl border border-[#E5EAF2] p-4 sm:p-5 space-y-3 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#758197]">
                        <Award className="w-4 h-4 text-[#0B5ED7]" />
                        Seller Badge
                      </span>
                      <SellerBadgePill
                        level={badgeInfo.level}
                        config={badgeInfo.levelConfig}
                        size="md"
                      />
                      {badgeInfo.isManualOverride && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                          Assigned by Admin
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-[#0B5ED7]">
                      {badgeProgress.nextBenefitText}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-700">
                        {badgeProgress.summaryText}
                      </span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {badgeProgress.progressPct}%
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        style={{
                          width: `${badgeProgress.progressPct}%`,
                          backgroundColor:
                            badgeProgress.nextLevelConfig?.color || badgeInfo.levelConfig.color,
                        }}
                        className="h-full rounded-full transition-all duration-300"
                      />
                    </div>
                  </div>
                </section>
              <SellerOverviewPanel
                loading={loadingDashboardData}
                dataError={dashboardError}
                onRetryData={() => setRetryCounter((c) => c + 1)}
                effectiveStoreName={effectiveStoreName}
                storeLogoUrl={settingLogoUrl}
                lastLoginAt={firebaseUser.metadata?.lastSignInTime}
                currency={currency}
                dateFilter={dateFilter}
                onChangeDateFilter={setDateFilter}
                customStartDate={customStartDate}
                customEndDate={customEndDate}
                onChangeCustomStart={setCustomStartDate}
                onChangeCustomEnd={setCustomEndDate}
                dateRangeLabel={dateRangeBounds.label}
                filteredTotalSales={filteredTotalSales}
                filteredNetEarnings={filteredNetEarnings}
                filteredTotalOrders={filteredTotalOrders}
                filteredUnitsSold={filteredUnitsSold}
                pendingOrdersCount={pendingOrdersCount}
                lowStockCount={lowStockProducts.length}
                returnRequestsCount={returnRequestsCount}
                storeRating={accountHealth.customerRating}
                storeReviewCount={accountHealth.reviewCount}
                salesDeltaPct={computePercentDelta(filteredTotalSales, prevTotalSales)}
                earningsDeltaPct={computePercentDelta(filteredNetEarnings, prevNetEarnings)}
                ordersDeltaPct={computePercentDelta(filteredTotalOrders, prevTotalOrders)}
                unitsDeltaPct={computePercentDelta(filteredUnitsSold, prevUnitsSold)}
                salesSparkline={salesSparkline}
                earningsSparkline={earningsSparkline}
                ordersSparkline={ordersSparkline}
                pendingSparkline={pendingSparkline}
                unitsSparkline={unitsSparkline}
                lowStockSparkline={lowStockSparkline}
                returnsSparkline={returnsSparkline}
                salesSeries={salesSeries}
                accountHealth={accountHealth}
                unansweredMessagesCount={sellerChats.length}
                pendingPayoutRequestsCount={pendingPayoutRequestsCount}
                recentOrders={sellerOrders}
                topSellingProducts={topSellingInRange}
                allProducts={myProducts}
                onNavigateTab={(t) => selectSellerNav(t)}
                onSelectOrderFilter={setOrderFilter}
                onSelectProductFilter={setProductStockFilter}
                onOpenOrderDetail={setSelectedOrderDetail}
                onEditProduct={startEditProduct}
              />
              </div>
              );
            })()}

            {/* 2. MY BUSINESS: ANALYTICS, REPORTS, ACCOUNT HEALTH */}
            {(tab === 'analytics' || tab === 'reports' || tab === 'health') && (
              <SellerBusinessPanels
                mode={tab}
                currency={currency}
                dateFilter={dateFilter}
                onChangeDateFilter={setDateFilter}
                dateRangeLabel={dateRangeBounds.label}
                filteredOrders={ordersInRange}
                allOrders={sellerOrders}
                products={myProducts}
                payouts={payouts}
                salesSeries={salesSeries}
                topSellingProducts={topSellingInRange}
                accountHealth={accountHealth}
                showToast={showToast}
                onNavigateTab={(t) => selectSellerNav(t)}
              />
            )}

            {/* 3. ADD / EDIT PRODUCT */}
            {tab === 'add-product' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="min-w-0">
                    <h1 className="font-display font-extrabold text-xl text-[#17233B] truncate">
                      {editingProductId ? 'Edit Product Listing' : 'Add New Product'}
                    </h1>
                    <p className="text-xs text-[#758197] mt-0.5">
                      Configure pricing, 1–6 multi-images, buyer options, and specifications.
                    </p>
                  </div>
                  {editingProductId && (
                    <button
                      type="button"
                      onClick={() => {
                        resetProductForm();
                        setTab('products');
                      }}
                      className="h-9 px-4 rounded-xl border border-[#E5EAF2] bg-white hover:bg-slate-50 text-[#17233B] text-xs font-semibold cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <form onSubmit={handleSaveProduct} className="space-y-5">
                  <div className="bg-white rounded-2xl border border-[#E5EAF2] p-5 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#758197]">
                      1. Basic Product Information
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-[#17233B] mb-1">Product Name *</label>
                        <input
                          required
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="e.g. Wireless Earbuds with Noise Cancellation & 30H Case"
                          className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#17233B] mb-1">Category *</label>
                        <select
                          value={categoryId || safeArray(categories)[0]?.id || 'electronics'}
                          onChange={(e) => setCategoryId(e.target.value)}
                          className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm bg-white outline-none focus:border-[#0964D8]"
                        >
                          {safeArray(categories).map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#17233B] mb-1">Brand</label>
                        <input
                          value={brand}
                          onChange={(e) => setBrand(e.target.value)}
                          placeholder={effectiveStoreName}
                          className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#17233B] mb-1">SKU</label>
                        <input
                          value={sku}
                          onChange={(e) => setSku(e.target.value)}
                          placeholder="Auto-generated if left blank"
                          className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm font-mono outline-none focus:border-[#0964D8]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#17233B] mb-1">Stock Quantity *</label>
                        <input
                          required
                          type="number"
                          min={0}
                          value={stock}
                          onChange={(e) => setStock(e.target.value)}
                          className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm tabular-nums outline-none focus:border-[#0964D8]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-[#E5EAF2] p-5 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#758197]">
                      2. Pricing &amp; Delivery Settings
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#17233B] mb-1">Sale Price (PKR) *</label>
                        <input
                          required
                          type="number"
                          min={0}
                          value={price}
                          onChange={(e) => setPrice(e.target.value)}
                          placeholder="e.g. 2500"
                          className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm tabular-nums outline-none focus:border-[#0964D8]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#17233B] mb-1">Original / List Price (optional)</label>
                        <input
                          type="number"
                          min={0}
                          value={originalPrice}
                          onChange={(e) => setOriginalPrice(e.target.value)}
                          placeholder="e.g. 3200 (shows % off)"
                          className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm tabular-nums outline-none focus:border-[#0964D8]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#17233B] mb-1">Flash Discount Price (optional)</label>
                        <input
                          type="number"
                          min={0}
                          value={discountPrice}
                          onChange={(e) => setDiscountPrice(e.target.value)}
                          placeholder="Overrides sale price if set"
                          className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm tabular-nums outline-none focus:border-[#0964D8]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#17233B] mb-1">Shipping Fee (PKR)</label>
                        <input
                          type="number"
                          min={0}
                          value={shippingFee}
                          onChange={(e) => setShippingFee(e.target.value)}
                          placeholder="0 for FREE delivery"
                          className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm tabular-nums outline-none focus:border-[#0964D8]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-[#17233B] mb-1">Delivery Estimate</label>
                        <input
                          value={deliveryEstimate}
                          onChange={(e) => setDeliveryEstimate(e.target.value)}
                          placeholder="e.g. 2-4 business days"
                          maxLength={80}
                          className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-2 pt-1">
                        <label className="block text-xs font-semibold text-[#17233B]">
                          Fulfillment Mode
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setFulfillmentMode('FBM');
                              setFbaLockNotice(false);
                            }}
                            className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                              resolveEffectiveFulfillmentMode(fulfillmentMode, fbaEnabled) === 'FBM'
                                ? 'border-[#0964D8] bg-blue-50/70'
                                : 'border-[#E5EAF2] bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#17233B]">
                                Seller Fulfilled (FBM)
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                Active
                              </span>
                            </div>
                            <p className="text-[11px] text-[#758197] mt-1">
                              You pack and ship orders directly with courier tracking.
                            </p>
                          </button>

                          {fbaEnabled ? (
                            <button
                              type="button"
                              onClick={() => {
                                setFulfillmentMode('FBA');
                                setFbaLockNotice(false);
                              }}
                              className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                                fulfillmentMode === 'FBA'
                                  ? 'border-[#0964D8] bg-blue-50/70'
                                  : 'border-[#E5EAF2] bg-white hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#17233B]">
                                  AbbasiHub Fulfilled (FBA)
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-blue-100 text-[#0B5ED7] text-[10px] font-bold">
                                  Available
                                </span>
                              </div>
                              <p className="text-[11px] text-[#758197] mt-1">
                                AbbasiHub handles delivery and payment settlement.
                              </p>
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-disabled="true"
                              onClick={() => {
                                setFulfillmentMode('FBM');
                                setFbaLockNotice(true);
                                showToast(FBA_DISABLED_MESSAGE, 'info');
                              }}
                              className="text-left p-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed opacity-85"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-600 inline-flex items-center gap-1.5">
                                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                                  AbbasiHub Fulfilled (FBA)
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                  Locked
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-1">
                                {FBA_DISABLED_MESSAGE}
                              </p>
                            </button>
                          )}
                        </div>
                        {!fbaEnabled && fbaLockNotice && (
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                            <Lock className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                            <span>{FBA_DISABLED_MESSAGE}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-[#E5EAF2] p-5 space-y-5">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#758197]">
                      3. Product Media (1–6 Images &amp; Video)
                    </div>
                    <ProductMultiImageUploader
                      images={productImages}
                      onChange={setProductImages}
                      showToast={showToast}
                    />

                    {/* Product Video Link (Required for new products) */}
                    <div className="pt-4 border-t border-[#E5EAF2] space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="seller-product-video-link"
                          className="text-xs font-semibold text-[#17233B] inline-flex items-center gap-1.5"
                        >
                          <Video className="w-3.5 h-3.5 text-[#0964D8]" />
                          Product Video Link
                          {!editingProductId ? (
                            <span className="text-red-500">*</span>
                          ) : (
                            <span className="text-[11px] font-normal text-[#758197]">
                              (Optional for existing products)
                            </span>
                          )}
                        </label>
                        {detectedVideoPlatform && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[#0B5ED7] text-[10px] font-bold">
                            <Check className="w-3 h-3" />
                            Detected: {VIDEO_PLATFORM_LABELS[detectedVideoPlatform]}
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="seller-product-video-link"
                          type="url"
                          value={videoLink}
                          onChange={(e) => {
                            const val = e.target.value;
                            setVideoLink(val);
                            if (videoLinkError) {
                              const check = validateProductVideoLink(val, !editingProductId);
                              setVideoLinkError(check.valid ? '' : check.error || '');
                            }
                          }}
                          onBlur={() => {
                            if (videoLink.trim()) {
                              const check = validateProductVideoLink(videoLink, !editingProductId);
                              setVideoLinkError(check.valid ? '' : check.error || '');
                            }
                          }}
                          placeholder="https://youtube.com/shorts/... or TikTok / Facebook / Instagram link"
                          maxLength={500}
                          required={!editingProductId}
                          className={`w-full h-10 pl-9 pr-3 rounded-xl border text-sm outline-none transition-colors ${
                            videoLinkError
                              ? 'border-red-400 focus:border-red-500 bg-red-50/40'
                              : 'border-[#E5EAF2] focus:border-[#0964D8]'
                          }`}
                        />
                      </div>
                      <p className="text-[11px] text-[#758197]">{VIDEO_LINK_HELPER}</p>
                      {videoLinkError && (
                        <p role="alert" className="text-xs font-medium text-red-600">
                          {videoLinkError}
                        </p>
                      )}
                    </div>

                    {/* Optional Direct MP4 Upload via Cloudinary */}
                    <div className="pt-4 border-t border-[#E5EAF2] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-[#17233B] inline-flex items-center gap-1.5">
                          <Upload className="w-3.5 h-3.5 text-[#0964D8]" />
                          Upload Video (Optional)
                        </label>
                        <span className="text-[11px] text-[#758197]">
                          MP4 · Max 30 sec · Max 20 MB
                        </span>
                      </div>

                      {!videoUploadEnabled ? (
                        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 text-xs text-slate-600 flex items-center gap-2">
                          <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{VIDEO_UPLOAD_DISABLED_NOTE}</span>
                        </div>
                      ) : uploadedVideoUrl ? (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-16 h-16 rounded-lg overflow-hidden bg-black shrink-0 relative">
                              <video
                                src={uploadedVideoUrl}
                                muted
                                playsInline
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white">
                                <Play className="w-4 h-4 fill-white" />
                              </span>
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-emerald-800 flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Uploaded MP4 Ready
                              </div>
                              <p className="text-[11px] text-emerald-700 truncate max-w-[260px]">
                                Plays first on Videos page &amp; product modal.
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setUploadedVideoUrl('');
                              setVideoUploadProgress(0);
                            }}
                            className="h-8 px-3 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-xs font-semibold text-red-600 inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <label
                            className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
                              videoUploading
                                ? 'border-blue-300 bg-blue-50/40 cursor-wait'
                                : 'border-[#CBD5E1] bg-slate-50 hover:bg-blue-50/40 hover:border-[#0964D8] cursor-pointer'
                            }`}
                          >
                            <input
                              type="file"
                              accept="video/mp4,.mp4"
                              disabled={videoUploading}
                              onChange={(e) => void handleVideoFileSelected(e)}
                              className="hidden"
                            />
                            {videoUploading ? (
                              <>
                                <Loader2 className="w-5 h-5 text-[#0964D8] animate-spin" />
                                <span className="text-xs font-semibold text-[#0B5ED7]">
                                  Uploading video... {videoUploadProgress}%
                                </span>
                              </>
                            ) : (
                              <>
                                <Upload className="w-5 h-5 text-[#0964D8]" />
                                <span className="text-xs font-semibold text-[#17233B]">
                                  Click to select an MP4 video
                                </span>
                                <span className="text-[11px] text-[#758197]">
                                  Direct upload via Cloudinary (max 30 seconds, max 20 MB)
                                </span>
                              </>
                            )}
                          </label>

                          {videoUploading && (
                            <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full bg-[#0B5ED7] transition-all duration-200"
                                style={{ width: `${videoUploadProgress}%` }}
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {videoUploadError && (
                        <p role="alert" className="text-xs font-medium text-red-600">
                          {videoUploadError}
                        </p>
                      )}
                    </div>

                    {/* Link own product for "I Want This" button */}
                    <div className="space-y-1.5 pt-2 border-t border-slate-100">
                      <label className="block text-xs font-semibold text-[#17233B]">
                        Link Product to This Video (for &ldquo;I Want This&rdquo; button)
                      </label>
                      <select
                        value={videoLinkedProductId}
                        onChange={(e) => setVideoLinkedProductId(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] bg-white text-xs sm:text-sm text-[#17233B] outline-none focus:border-[#0964D8] cursor-pointer"
                      >
                        <option value="">This product (default)</option>
                        <option value={NO_LINKED_PRODUCT_VALUE}>
                          No linked product — open &ldquo;I Want This&rdquo; form
                        </option>
                        {safeArray(myProducts)
                          .filter((item) => item.id !== editingProductId)
                          .map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.title}
                            </option>
                          ))}
                      </select>
                      <p className="text-[11px] text-[#758197]">
                        If no product is linked, tapping &ldquo;I Want This&rdquo; opens the Request form pre-filled with your video title.
                      </p>
                    </div>
                  </div>

                  {/* Group Deal Settings */}
                  {groupDealDefaults.enabled && (
                    <div className="bg-white rounded-2xl border border-[#E5EAF2] p-5 space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-bold uppercase tracking-wider text-[#0B5ED7]">
                            Group Deal
                          </div>
                          <p className="text-xs text-[#758197] mt-0.5">
                            Allow buyers to team up for a lower price. No payment until target is reached.
                          </p>
                        </div>
                        <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                          <span className="text-xs font-bold text-[#17233B]">
                            Allow Group Deal
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={groupDealEnabled}
                            onClick={() => setGroupDealEnabled((v) => !v)}
                            className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${
                              groupDealEnabled ? 'bg-[#0B5ED7]' : 'bg-slate-300'
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                                groupDealEnabled ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </label>
                      </div>

                      {groupDealEnabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
                          <div>
                            <label className="block text-xs font-semibold text-[#17233B] mb-1">
                              People needed
                            </label>
                            <input
                              type="number"
                              min={2}
                              max={100}
                              value={groupDealRequiredPeople}
                              onChange={(e) => setGroupDealRequiredPeople(e.target.value)}
                              className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-[#17233B] mb-1">
                              Group Price (Rs) *
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={groupDealPrice}
                              onChange={(e) => setGroupDealPrice(e.target.value)}
                              placeholder="Less than normal price"
                              className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-[#17233B] mb-1">
                              Deal duration (days)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={60}
                              value={groupDealDurationDays}
                              onChange={(e) => setGroupDealDurationDays(e.target.value)}
                              className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none tabular-nums"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="bg-white rounded-2xl border border-[#E5EAF2] p-5 space-y-5">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#758197]">
                      4. Variants, Specifications &amp; Description
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-[#17233B]">
                        Selectable Options / Variants (e.g. Color, Size, Storage)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={variantInput}
                          onChange={(e) => setVariantInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addVariantChip();
                            }
                          }}
                          placeholder="Type option (e.g. Matte Black, Size M) and press Add"
                          maxLength={60}
                          className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
                        />
                        <button
                          type="button"
                          onClick={addVariantChip}
                          className="h-10 px-4 rounded-xl border border-[#E5EAF2] bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#17233B] inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Tag className="w-3.5 h-3.5 text-[#0964D8]" />
                          Add Option
                        </button>
                      </div>
                      {safeArray(variants).length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {safeArray(variants).map((v) => (
                            <span
                              key={v}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#E5EAF2] bg-slate-50 text-xs font-semibold text-[#17233B]"
                            >
                              {v}
                              <button
                                type="button"
                                aria-label={`Remove ${v}`}
                                onClick={() => setVariants((prev) => prev.filter((item) => item !== v))}
                                className="text-[#758197] hover:text-red-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[#E5EAF2]">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <label className="block text-xs font-semibold text-[#17233B]">
                            Key Highlights &amp; Specifications
                          </label>
                          <p className="text-[11px] text-[#758197]">
                            Top 4 specifications appear as highlight icons on the product page.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={addSpecRow}
                          className="h-8 px-3 rounded-lg border border-[#E5EAF2] bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0964D8] inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Spec
                        </button>
                      </div>
                      {safeArray(specifications).length > 0 && (
                        <div className="space-y-2">
                          {safeArray(specifications).map((spec, idx) => (
                            <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                              <input
                                value={spec.label}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setSpecifications((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, label: val } : row)),
                                  );
                                }}
                                placeholder="Label (e.g. Battery Life)"
                                maxLength={60}
                                className="h-9 px-3 rounded-xl border border-[#E5EAF2] text-xs outline-none focus:border-[#0964D8]"
                              />
                              <input
                                value={spec.value}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setSpecifications((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, value: val } : row)),
                                  );
                                }}
                                placeholder="Value (e.g. 30 Hours)"
                                maxLength={120}
                                className="h-9 px-3 rounded-xl border border-[#E5EAF2] text-xs outline-none focus:border-[#0964D8]"
                              />
                              <button
                                type="button"
                                aria-label="Remove specification"
                                onClick={() =>
                                  setSpecifications((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-2 rounded-lg text-[#758197] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-[#E5EAF2]">
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">
                        Description / Bullet Features
                      </label>
                      <textarea
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        rows={4}
                        placeholder="Write each key feature on a new line to display bullet points on your product page..."
                        className="w-full p-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3">
                    {editingProductId && (
                      <button
                        type="button"
                        onClick={() => {
                          resetProductForm();
                          setTab('products');
                        }}
                        className="h-11 px-5 rounded-xl border border-[#E5EAF2] bg-white text-[#17233B] text-sm font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={savingProduct}
                      className="h-11 px-7 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {savingProduct
                        ? 'Saving...'
                        : editingProductId
                          ? 'Update Product'
                          : 'Publish Product'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* 4. MANAGE PRODUCTS & INVENTORY MANAGEMENT */}
            {showProductsList && (
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="min-w-0">
                    <h1 className="font-display font-extrabold text-xl text-[#17233B] truncate">
                      {isInventoryView ? 'Inventory Management' : 'Manage Products'} ({filteredProducts.length})
                    </h1>
                    <p className="text-xs text-[#758197] mt-0.5">
                      {isInventoryView
                        ? 'Monitor low-stock alerts, adjust live stock levels inline, and export stock valuations.'
                        : 'Search listings, toggle Active/Inactive visibility, or edit prices and media.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={handleExportProductsCsv}
                      className="h-9 px-3.5 rounded-xl border border-[#E5EAF2] bg-white hover:bg-slate-50 text-[#17233B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetProductForm();
                        setTab('add-product');
                      }}
                      className="h-9 px-4 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Add New Product
                    </button>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[#E5EAF2] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-4 h-4 text-[#758197] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Search by product name, SKU, brand, or category..."
                      className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#E5EAF2] text-xs outline-none focus:border-[#0964D8]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'all', label: `All (${myProducts.length})` },
                        { id: 'active', label: `Active (${activeProductsCount})` },
                        { id: 'draft', label: `Inactive (${myProducts.length - activeProductsCount})` },
                        { id: 'low_stock', label: `Low Stock (${lowStockProducts.length})` },
                      ] as Array<{ id: ProductStockFilter; label: string }>
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setProductStockFilter(f.id)}
                        className={`h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                          productStockFilter === f.id
                            ? 'bg-[#0964D8] text-white border-[#0964D8]'
                            : 'bg-white text-[#758197] border-[#E5EAF2] hover:text-[#17233B]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[#E5EAF2] overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-[#758197] text-left border-b border-[#E5EAF2]">
                      <tr>
                        <th className="px-4 py-3">Product</th>
                        <th className="px-4 py-3">Price</th>
                        <th className="px-4 py-3">Stock</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5EAF2]">
                      {filteredProducts.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-[#758197] text-xs">
                            {myProducts.length === 0
                              ? 'No products yet. Click "Add New Product" to publish your first listing.'
                              : 'No products matched your current search or filter.'}
                          </td>
                        </tr>
                      ) : (
                        safeArray(filteredProducts).map((p) => {
                          const imgCount = getProductImages(p).length;
                          const stockVal = Number(p.stock) || 0;
                          return (
                            <tr key={p.id} className="hover:bg-slate-50/60">
                              <td className="px-4 py-3 font-semibold text-[#17233B]">
                                <div className="flex items-center gap-2.5">
                                  {getMainProductImage(p) ? (
                                    <img
                                      src={getMainProductImage(p)}
                                      alt={p.title}
                                      className="w-10 h-10 rounded-lg object-cover border border-[#E5EAF2] shrink-0"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded-lg bg-slate-100 border border-[#E5EAF2] flex items-center justify-center shrink-0">
                                      <Package className="w-4 h-4 text-[#758197]" />
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <div className="truncate max-w-[230px] text-xs font-bold text-[#17233B]">
                                      {p.title}
                                    </div>
                                    <div className="text-[11px] font-normal text-[#758197] flex items-center gap-2 flex-wrap">
                                      <span className="font-mono">{p.sku}</span>
                                      <span>·</span>
                                      <span>{imgCount} photo{imgCount === 1 ? '' : 's'}</span>
                                      {safeArray(p.variants).length > 0 && (
                                        <>
                                          <span>·</span>
                                          <span>{safeArray(p.variants).length} opt</span>
                                        </>
                                      )}
                                      {(() => {
                                        const fmBadge = getFulfillmentBadgeMeta(p.fulfillmentMode, fbaEnabled);
                                        return (
                                          <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase ${fmBadge.className}`}>
                                            {fmBadge.label}
                                          </span>
                                        );
                                      })()}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 tabular-nums text-xs">
                                <div className="font-bold text-[#17233B]">{formatPrice(p.price, currency)}</div>
                                {p.previousPrice && p.previousPrice > p.price && (
                                  <div className="text-[11px] text-[#758197] line-through">
                                    {formatPrice(p.previousPrice, currency)}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={adjustingStockId === p.id || stockVal <= 0}
                                    onClick={() => void handleQuickStockAdjust(p, -1)}
                                    aria-label="Decrease stock"
                                    className="w-6 h-6 rounded border border-[#E5EAF2] bg-white hover:bg-slate-100 flex items-center justify-center text-[#17233B] disabled:opacity-40 cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span
                                    className={`min-w-[28px] text-center text-xs font-bold tabular-nums ${
                                      stockVal === 0
                                        ? 'text-[#EF4444]'
                                        : stockVal <= 5
                                          ? 'text-[#F59E0B]'
                                          : 'text-[#12B981]'
                                    }`}
                                  >
                                    {stockVal}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={adjustingStockId === p.id}
                                    onClick={() => void handleQuickStockAdjust(p, 1)}
                                    aria-label="Increase stock"
                                    className="w-6 h-6 rounded border border-[#E5EAF2] bg-white hover:bg-slate-100 flex items-center justify-center text-[#17233B] disabled:opacity-40 cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() => void toggleProductStatus(p)}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase cursor-pointer ${
                                    p.status === 'active'
                                      ? 'bg-emerald-50 text-[#12B981] border border-emerald-200'
                                      : 'bg-slate-100 text-[#758197] border border-[#E5EAF2]'
                                  }`}
                                >
                                  {p.status === 'active' ? 'Active' : 'Inactive'}
                                </button>
                                {hasProductVideo(p) && (
                                  <div className="mt-1 text-[10px] font-semibold text-fuchsia-700 whitespace-nowrap">
                                    Requested from this video: {Number(p.yehiChahiyeTaps || 0)}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                                <button
                                  type="button"
                                  onClick={() => navigate('product', { productId: p.id })}
                                  className="text-[#758197] hover:bg-slate-100 p-1.5 rounded cursor-pointer"
                                  aria-label="View product page"
                                  title="View live listing"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEditProduct(p)}
                                  className="text-[#0964D8] hover:bg-blue-50 p-1.5 rounded cursor-pointer"
                                  aria-label="Edit product"
                                  title="Edit listing"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(p)}
                                  className="text-[#EF4444] hover:bg-red-50 p-1.5 rounded cursor-pointer"
                                  aria-label="Delete product"
                                  title="Delete listing"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 5. ORDERS QUEUE */}
            {tab === 'orders' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="min-w-0">
                    <h1 className="font-display font-extrabold text-xl text-[#17233B] truncate">
                      {orderFilter === 'pending' ? 'Pending Orders' : 'All Orders'} ({filteredOrders.length})
                    </h1>
                    <p className="text-xs text-[#758197] mt-0.5">
                      Inspect ordered items, assign courier partners &amp; tracking numbers, and advance fulfillment.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportOrdersCsv}
                    className="h-9 px-3.5 rounded-xl border border-[#E5EAF2] bg-white hover:bg-slate-50 text-[#17233B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV
                  </button>
                </div>

                <div className="bg-white rounded-2xl border border-[#E5EAF2] p-3 space-y-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#758197] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search by Order ID, Buyer Name, City, Courier, or Tracking Number..."
                      className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#E5EAF2] text-xs outline-none focus:border-[#0964D8]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        'all',
                        'pending',
                        'confirmed',
                        'packed',
                        'shipped',
                        ...(sellerOrders.some((o) => o.fulfillmentStatus === 'out_for_delivery')
                          ? (['out_for_delivery'] as OrderFilter[])
                          : []),
                        'delivered',
                        'cancelled',
                      ] as OrderFilter[]
                    ).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setOrderFilter(f)}
                        className={`h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                          orderFilter === f
                            ? 'bg-[#0964D8] text-white border-[#0964D8]'
                            : 'bg-white text-[#758197] border-[#E5EAF2] hover:text-[#17233B]'
                        }`}
                      >
                        {f === 'all' ? 'All' : getOrderStatusLabel(f)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[#E5EAF2] overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-[#758197] text-left border-b border-[#E5EAF2]">
                      <tr>
                        <th className="px-4 py-3">Order &amp; Tracking</th>
                        <th className="px-4 py-3">Buyer</th>
                        <th className="px-4 py-3">Subtotal</th>
                        <th className="px-4 py-3">Commission</th>
                        <th className="px-4 py-3">Net Earning</th>
                        <th className="px-4 py-3">Status &amp; Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5EAF2]">
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center text-[#758197] text-xs">
                            No orders found matching this filter.
                          </td>
                        </tr>
                      ) : (
                        safeArray(filteredOrders).map((o) => (
                          <tr key={o.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3">
                              <div className="font-mono text-xs font-semibold text-[#17233B]">{o.orderId}</div>
                              <div className="text-[11px] text-[#758197]">
                                {safeArray(o.items).reduce((s, i) => s + (i.quantity || 1), 0) || 1} item(s) ·{' '}
                                {o.createdAt ? new Date(o.createdAt).toLocaleDateString() : ''}
                              </div>
                              {o.trackingNumber && (
                                <div className="text-[11px] text-[#0964D8] font-mono mt-0.5">
                                  {o.courierName || 'Courier'} · {o.trackingNumber}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <div className="font-semibold text-[#17233B]">{o.buyerName}</div>
                              <div className="text-[#758197]">{o.city}</div>
                            </td>
                            <td className="px-4 py-3 tabular-nums text-xs">{formatPrice(o.subtotal, currency)}</td>
                            <td className="px-4 py-3 tabular-nums text-xs text-[#EF4444]">
                              -{formatPrice(o.commissionAmount, currency)} ({o.commissionRate}%)
                            </td>
                            <td className="px-4 py-3 tabular-nums text-xs font-bold text-[#12B981]">
                              {formatPrice(o.sellerNetAmount, currency)}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {['pending', 'placed', 'confirmed', 'packed'].includes(
                                  o.fulfillmentStatus,
                                ) ? (
                                  <select
                                    value={o.fulfillmentStatus === 'placed' ? 'pending' : o.fulfillmentStatus}
                                    onChange={(e) =>
                                      void handleUpdateFulfillment(
                                        o,
                                        e.target.value as SellerOrder['fulfillmentStatus'],
                                      )
                                    }
                                    className="h-8 px-2 rounded-lg border border-[#E5EAF2] text-xs font-semibold bg-white"
                                  >
                                    {(o.fulfillmentStatus === 'pending' ||
                                      o.fulfillmentStatus === 'placed') && (
                                      <option value="pending" disabled>
                                        Placed
                                      </option>
                                    )}
                                    {(o.fulfillmentStatus === 'pending' ||
                                      o.fulfillmentStatus === 'placed' ||
                                      o.fulfillmentStatus === 'confirmed') && (
                                      <option value="confirmed">Confirmed</option>
                                    )}
                                    {(o.fulfillmentStatus === 'confirmed' ||
                                      o.fulfillmentStatus === 'packed') && (
                                      <option value="packed">Packed</option>
                                    )}
                                    <option value="cancelled">Cancelled</option>
                                  </select>
                                ) : (
                                  <span
                                    className={`inline-flex items-center h-8 px-2.5 rounded-lg border text-xs font-semibold ${
                                      o.fulfillmentStatus === 'delivered'
                                        ? 'bg-emerald-50 text-[#12B981] border-emerald-200'
                                        : o.fulfillmentStatus === 'shipped' ||
                                            o.fulfillmentStatus === 'out_for_delivery'
                                          ? 'bg-blue-50 text-[#0964D8] border-blue-200'
                                          : 'bg-red-50 text-[#EF4444] border-red-200'
                                    }`}
                                  >
                                    {getOrderStatusLabel(o.fulfillmentStatus)}
                                  </span>
                                )}
                                {o.fulfillmentStatus === 'packed' && (
                                  <button
                                    type="button"
                                    onClick={() => openTrackingModal(o)}
                                    title="Enter Courier Tracking Number to mark Shipped"
                                    className="h-8 px-2.5 rounded-lg bg-[#0964D8] hover:bg-[#0756BE] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Truck className="w-3.5 h-3.5" />
                                    <span>Enter Tracking #</span>
                                  </button>
                                )}
                                {(o.fulfillmentStatus === 'shipped' ||
                                  o.fulfillmentStatus === 'out_for_delivery') && (
                                  <button
                                    type="button"
                                    onClick={() => openTrackingModal(o)}
                                    title="Update Courier Tracking Number"
                                    className="h-8 px-2.5 rounded-lg border border-[#E5EAF2] bg-white hover:bg-slate-50 text-[#17233B] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Truck className="w-3.5 h-3.5 text-[#0964D8]" />
                                    <span className="hidden xl:inline">Tracking</span>
                                  </button>
                                )}
                                {(() => {
                                  const effPay = getEffectivePaymentStatus(o);
                                  const pBadge = getOrderPaymentStatusBadge(effPay, o.paymentMethod);
                                  const isFbaOrder =
                                    resolveEffectiveFulfillmentMode(o.fulfillmentMode, fbaEnabled) === 'FBA';
                                  const fmBadge = getFulfillmentBadgeMeta(o.fulfillmentMode, fbaEnabled);
                                  const canMarkCodPaid =
                                    !isFbaOrder &&
                                    String(o.paymentMethod || '').toLowerCase() === 'cod' &&
                                    effPay !== 'paid' &&
                                    (o.fulfillmentStatus === 'shipped' ||
                                      o.fulfillmentStatus === 'out_for_delivery' ||
                                      o.fulfillmentStatus === 'delivered');
                                  return (
                                    <>
                                      <span
                                        className={`inline-flex items-center h-8 px-2 rounded-lg border text-[10px] font-bold uppercase ${fmBadge.className}`}
                                      >
                                        {fmBadge.label}
                                      </span>
                                      <span
                                        className={`inline-flex items-center h-8 px-2 rounded-lg border text-[10px] font-bold uppercase ${pBadge.className}`}
                                      >
                                        {pBadge.label}
                                      </span>
                                      {canMarkCodPaid && (
                                        <button
                                          type="button"
                                          disabled={markingPaidOrderId === o.id}
                                          onClick={() => void handleMarkCodPaymentReceived(o)}
                                          title="Mark COD payment received and release net amount to Seller Wallet"
                                          className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                          <span>
                                            {markingPaidOrderId === o.id
                                              ? 'Saving...'
                                              : 'Mark Payment Received'}
                                          </span>
                                        </button>
                                      )}
                                    </>
                                  );
                                })()}
                                <button
                                  type="button"
                                  onClick={() => setSelectedOrderDetail(o)}
                                  title="View Order Items"
                                  className="h-8 px-2.5 rounded-lg border border-[#E5EAF2] bg-white hover:bg-slate-50 text-[#17233B] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5 text-[#758197]" />
                                  <span className="hidden xl:inline">Items</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 6. EARNINGS & PAYOUTS */}
            {tab === 'payouts' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <h1 className="font-display font-extrabold text-xl text-[#17233B] truncate">
                    Earnings &amp; Payouts
                  </h1>
                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className="h-9 px-3.5 rounded-xl border border-[#E5EAF2] bg-white text-xs font-semibold text-[#0964D8] hover:bg-blue-50 cursor-pointer"
                  >
                    {hasSavedPayoutAccount ? 'Update Payout Details' : 'Add JazzCash / Easypaisa / Bank'}
                  </button>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="bg-white rounded-2xl border border-[#E5EAF2] p-4">
                    <div className="text-xs text-[#758197] mb-1">Total Sales</div>
                    <div className="font-display font-extrabold text-xl text-[#17233B] tabular-nums">
                      {formatPrice(totalSales, currency)}
                    </div>
                    <div className="text-[11px] text-[#758197] mt-0.5">
                      {activeSellerOrders.length} active orders
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-[#E5EAF2] p-4">
                    <div className="text-xs text-[#758197] mb-1">
                      Admin Commission ({effectiveCommissionRate}%)
                    </div>
                    <div className="font-display font-extrabold text-xl text-[#0964D8] tabular-nums">
                      {formatPrice(totalAdminCommission, currency)}
                    </div>
                    <div className="text-[11px] text-[#758197] mt-0.5">
                      Platform fee deducted
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-[#E5EAF2] p-4">
                    <div className="text-xs text-[#758197] mb-1">Pending Payout</div>
                    <div className="font-display font-extrabold text-xl text-[#F59E0B] tabular-nums">
                      {formatPrice(pendingPayoutAmount, currency)}
                    </div>
                    <div className="text-[11px] text-[#758197] mt-0.5">
                      Held until Delivered + requested
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-[#E5EAF2] p-4">
                    <div className="text-xs text-[#758197] mb-1">Paid Payout</div>
                    <div className="font-display font-extrabold text-xl text-[#12B981] tabular-nums">
                      {formatPrice(paidPayoutAmount, currency)}
                    </div>
                    <div className="text-[11px] text-[#758197] mt-0.5">
                      Sent to your account
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#12B981] text-white text-[10px] font-black uppercase tracking-wider shrink-0">
                        Seller Wallet
                      </span>
                      <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-emerald-800">
                        Earnings Only · Withdraw to Bank / JazzCash / Easypaisa
                      </span>
                    </div>
                    <div className="font-display font-extrabold text-2xl sm:text-3xl text-[#12B981] tabular-nums">
                      {formatPrice(sellerWalletBalance, currency)}
                    </div>
                    <p className="text-xs text-[#758197]">
                      Completely separate from your Buyer Wallet (no cross-wallet transfers). Earnings are credited once orders are marked <strong>Delivered</strong>.
                    </p>
                  </div>
                  <div className="text-xs text-[#758197] space-y-1 shrink-0 bg-white rounded-xl border border-[#E5EAF2] p-3 w-full sm:w-auto sm:min-w-[230px]">
                    <div className="flex justify-between gap-4">
                      <span>Pending Payout Hold:</span>
                      <strong className="tabular-nums text-[#F59E0B]">{formatPrice(sellerHeldBalance, currency)}</strong>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span>Delivered Net:</span>
                      <strong className="tabular-nums text-[#17233B]">{formatPrice(deliveredNetEarnings, currency)}</strong>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span>Awaiting Delivery:</span>
                      <strong className="tabular-nums text-[#F59E0B]">{formatPrice(pendingDeliveryEarnings, currency)}</strong>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span>Requested Payouts:</span>
                      <strong className="tabular-nums text-[#0964D8]">{formatPrice(requestedPayoutAmount, currency)}</strong>
                    </div>
                    <div className="flex justify-between gap-4 border-t border-[#E5EAF2] pt-1">
                      <span>Paid Out:</span>
                      <strong className="tabular-nums text-[#12B981]">{formatPrice(paidPayoutAmount, currency)}</strong>
                    </div>
                  </div>
                </div>

                {!hasSavedPayoutAccount && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-center justify-between flex-wrap gap-3">
                    <div className="text-xs text-amber-900">
                      <strong>Payout Details Required:</strong> Add your JazzCash, Easypaisa, or Bank account details in Store Settings so Admin can send your payouts.
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('settings')}
                      className="h-9 px-4 rounded-xl bg-[#0964D8] text-white text-xs font-semibold cursor-pointer"
                    >
                      Configure in Store Settings
                    </button>
                  </div>
                )}

                <form
                  onSubmit={handleRequestPayout}
                  className="bg-white rounded-2xl border border-[#E5EAF2] p-5 space-y-4"
                >
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h2 className="font-display font-bold text-base text-[#17233B]">
                      Withdraw from Seller Wallet
                    </h2>
                    <span className="text-xs font-semibold text-[#12B981] tabular-nums">
                      Seller Wallet Balance: {formatPrice(sellerWalletBalance, currency)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">
                        Payout Method *
                      </label>
                      <select
                        value={payoutMethod}
                        onChange={(e) =>
                          setPayoutMethod(e.target.value as 'jazzcash' | 'easypaisa' | 'bank')
                        }
                        className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm bg-white"
                      >
                        <option value="jazzcash">JazzCash</option>
                        <option value="easypaisa">Easypaisa</option>
                        <option value="bank">Bank Transfer</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">
                        Withdrawal Amount ({currency}) *
                      </label>
                      <input
                        required
                        type="number"
                        min={1}
                        max={sellerWalletBalance > 0 ? sellerWalletBalance : undefined}
                        value={payoutAmount}
                        onChange={(e) => setPayoutAmount(e.target.value)}
                        placeholder={sellerWalletBalance > 0 ? `Max ${sellerWalletBalance}` : '0'}
                        className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">
                        Account Title *
                      </label>
                      <input
                        required
                        value={
                          payoutMethod === 'jazzcash'
                            ? jazzcashTitle
                            : payoutMethod === 'easypaisa'
                              ? easypaisaTitle
                              : accountTitle
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (payoutMethod === 'jazzcash') setJazzcashTitle(val);
                          else if (payoutMethod === 'easypaisa') setEasypaisaTitle(val);
                          else setAccountTitle(val);
                        }}
                        placeholder="Account holder name"
                        className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">
                        {payoutMethod === 'jazzcash'
                          ? 'JazzCash Account Number *'
                          : payoutMethod === 'easypaisa'
                            ? 'Easypaisa Account Number *'
                            : 'Bank IBAN / Account Number *'}
                      </label>
                      <input
                        required
                        value={
                          payoutMethod === 'jazzcash'
                            ? jazzcashNumber
                            : payoutMethod === 'easypaisa'
                              ? easypaisaNumber
                              : ibanOrAccount
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (payoutMethod === 'jazzcash') setJazzcashNumber(val);
                          else if (payoutMethod === 'easypaisa') setEasypaisaNumber(val);
                          else setIbanOrAccount(val);
                        }}
                        placeholder={payoutMethod === 'bank' ? 'IBAN / Account #' : '+92 3XX-XXXXXXX'}
                        className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm font-mono"
                      />
                    </div>
                  </div>

                  {payoutMethod === 'bank' && (
                    <div className="sm:max-w-xs">
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">
                        Bank Name *
                      </label>
                      <input
                        required
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="e.g. HSBC, Chase, Emirates NBD, Meezan Bank"
                        className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={sellerWalletBalance <= 0}
                    className="h-10 px-5 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {sellerWalletBalance > 0
                      ? 'Submit Withdrawal Request'
                      : 'Deliver Orders to Unlock Seller Wallet'}
                  </button>
                </form>

                <div className="bg-white rounded-2xl border border-[#E5EAF2] overflow-x-auto">
                  <div className="px-4 py-3 border-b border-[#E5EAF2] font-bold text-sm">
                    Payout History ({payouts.length})
                  </div>
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-[#758197] text-left border-b border-[#E5EAF2]">
                      <tr>
                        <th className="px-4 py-3">ID</th>
                        <th className="px-4 py-3">Method &amp; Account</th>
                        <th className="px-4 py-3">Amount</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5EAF2]">
                      {payouts.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-6 text-center text-[#758197]">
                            No payout requests submitted yet.
                          </td>
                        </tr>
                      ) : (
                        safeArray(payouts).map((po) => (
                          <tr key={po.id}>
                            <td className="px-4 py-3 font-mono text-xs">{po.id}</td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-xs text-[#17233B]">{po.bankName}</div>
                              <div className="text-[11px] text-[#758197] font-mono">
                                {po.accountTitle} · {po.ibanOrAccount}
                              </div>
                            </td>
                            <td className="px-4 py-3 tabular-nums font-semibold">
                              {formatPrice(po.amount, currency)}
                            </td>
                            <td className="px-4 py-3">
                              <div className="uppercase text-xs font-semibold text-[#0964D8]">
                                {po.status}
                              </div>
                              {po.paidVia && (
                                <div className="text-[11px] text-[#12B981]">
                                  Sent via {po.paidVia}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 7. STORE SETTINGS */}
            {tab === 'settings' && (
              <div className="space-y-4">
                <h1 className="font-display font-extrabold text-xl text-[#17233B] truncate">
                  Store Settings
                </h1>
                <form
                  onSubmit={handleSaveStoreSettings}
                  className="bg-white rounded-2xl border border-[#E5EAF2] p-6 space-y-5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">Store Name *</label>
                      <input
                        required
                        value={settingStoreName}
                        onChange={(e) => setSettingStoreName(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">Store Tagline</label>
                      <input
                        value={settingTagline}
                        onChange={(e) => setSettingTagline(e.target.value)}
                        placeholder="e.g. Official Electronics & Gadgets Store"
                        maxLength={180}
                        className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#0964D8]" />
                        Country *
                      </label>
                      <select
                        required
                        value={settingCountry}
                        onChange={(e) => setSettingCountry(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] bg-white text-sm outline-none focus:border-[#0964D8] cursor-pointer"
                      >
                        {ALL_COUNTRIES.map((countryName) => (
                          <option key={countryName} value={countryName}>
                            {countryName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#0964D8]" />
                        City *
                      </label>
                      <input
                        type="text"
                        required
                        list="seller-store-cities"
                        value={settingCity}
                        onChange={(e) => setSettingCity(e.target.value)}
                        placeholder="e.g. Lahore, Dubai, London"
                        maxLength={60}
                        className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] bg-white text-sm outline-none focus:border-[#0964D8]"
                      />
                      <datalist id="seller-store-cities">
                        {safeArray(cityList).map((cityName) => (
                          <option key={cityName} value={cityName} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">
                        Area (Optional)
                      </label>
                      <input
                        value={settingArea}
                        onChange={(e) => setSettingArea(e.target.value)}
                        placeholder="e.g. Downtown, Saddar, Gulberg"
                        maxLength={100}
                        className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">Store Logo</label>
                      <div className="flex gap-2">
                        <input
                          value={settingLogoUrl}
                          onChange={(e) => setSettingLogoUrl(e.target.value)}
                          placeholder="Logo URL or upload"
                          className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-[#E5EAF2] text-xs outline-none focus:border-[#0964D8]"
                        />
                        <label className="h-10 px-3 rounded-xl border border-[#E5EAF2] bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#17233B] inline-flex items-center gap-1 cursor-pointer shrink-0">
                          <ImageIcon className="w-3.5 h-3.5 text-[#0964D8]" />
                          Upload
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (!f) return;
                              void compressImageToDataUrl(f)
                                .then((url) => setSettingLogoUrl(url))
                                .catch((err) =>
                                  showToast(
                                    err instanceof Error ? err.message : 'Failed to compress store logo.',
                                    'error',
                                  ),
                                );
                            }}
                          />
                        </label>
                      </div>
                      {settingLogoUrl && (
                        <img
                          src={settingLogoUrl}
                          alt="Logo"
                          className="mt-2 w-14 h-14 object-cover rounded-xl border border-[#E5EAF2]"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">Store Banner</label>
                      <div className="flex gap-2">
                        <input
                          value={settingBannerUrl}
                          onChange={(e) => setSettingBannerUrl(e.target.value)}
                          placeholder="Banner URL or upload"
                          className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-[#E5EAF2] text-xs outline-none focus:border-[#0964D8]"
                        />
                        <label className="h-10 px-3 rounded-xl border border-[#E5EAF2] bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#17233B] inline-flex items-center gap-1 cursor-pointer shrink-0">
                          <ImageIcon className="w-3.5 h-3.5 text-[#0964D8]" />
                          Upload
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (!f) return;
                              void compressImageToDataUrl(f)
                                .then((url) => setSettingBannerUrl(url))
                                .catch((err) =>
                                  showToast(
                                    err instanceof Error ? err.message : 'Failed to compress store banner.',
                                    'error',
                                  ),
                                );
                            }}
                          />
                        </label>
                      </div>
                      {settingBannerUrl && (
                        <img
                          src={settingBannerUrl}
                          alt="Banner"
                          className="mt-2 w-full h-16 object-cover rounded-xl border border-[#E5EAF2]"
                        />
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">Store Description</label>
                      <textarea
                        rows={3}
                        value={settingDescription}
                        onChange={(e) => setSettingDescription(e.target.value)}
                        placeholder="Introduce your store, specialties, and quality guarantees..."
                        maxLength={1000}
                        className="w-full p-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">Shipping &amp; Return Policies</label>
                      <textarea
                        rows={3}
                        value={settingPolicies}
                        onChange={(e) => setSettingPolicies(e.target.value)}
                        placeholder="e.g. Same-day dispatch before 4 PM. 7-day replacement warranty..."
                        maxLength={800}
                        className="w-full p-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
                      />
                    </div>
                  </div>

                  {/* WhatsApp Buyer Contact Settings (gated by Seller Badge Level) */}
                  {(() => {
                    const myRevs = safeArray(marketplaceReviews).filter((r) => r.sellerId === effectiveSellerId);
                    const badgeInfo = resolveEffectiveSellerBadge(
                      mySellerStore || { sellerId: effectiveSellerId, storeName: effectiveStoreName },
                      sellerBadgeConfig,
                      myRevs,
                      safeArray(sellerOrders),
                    );
                    const requiredLvl = sellerBadgeConfig?.whatsappStartLevel ?? 3;
                    const requiredLvlCfg = safeArray(sellerBadgeConfig?.levels).find((l) => l.level === requiredLvl);
                    return (
                      <div className="pt-4 border-t border-[#E5EAF2] space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h2 className="font-display font-bold text-base text-[#17233B] flex items-center gap-2">
                              <MessageCircle className="w-4 h-4 text-emerald-600" />
                              WhatsApp Contact for Buyers
                            </h2>
                            <p className="text-xs text-[#758197] mt-0.5">
                              {badgeInfo.whatsappAllowedByBadge
                                ? 'Your badge unlocks WhatsApp. Buyers will see the WhatsApp button only when the toggle below is ON.'
                                : `WhatsApp button unlocks at Level ${requiredLvl} (${requiredLvlCfg?.name || 'Trusted Seller'}). Your current badge is Level ${badgeInfo.level} (${badgeInfo.levelConfig.name}).`}
                            </p>
                          </div>
                          <SellerBadgePill level={badgeInfo.level} config={badgeInfo.levelConfig} size="sm" />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                          <div>
                            <label className="block text-xs font-semibold text-[#17233B] mb-1">
                              WhatsApp Number
                            </label>
                            <input
                              type="tel"
                              value={settingWhatsappNumber}
                              onChange={(e) => setSettingWhatsappNumber(e.target.value)}
                              placeholder="e.g. +923001234567"
                              maxLength={32}
                              className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
                            />
                          </div>

                          <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#E5EAF2] bg-slate-50/70 cursor-pointer">
                            <span className="text-xs font-semibold text-[#17233B]">
                              Show my WhatsApp to buyers
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={settingShowWhatsapp}
                              onClick={() => setSettingShowWhatsapp((v) => !v)}
                              className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                                settingShowWhatsapp ? 'bg-emerald-600' : 'bg-slate-300'
                              }`}
                            >
                              <span
                                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                                  settingShowWhatsapp ? 'translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </label>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="pt-4 border-t border-[#E5EAF2] space-y-4">
                    <div>
                      <h2 className="font-display font-bold text-base text-[#17233B] flex items-center gap-2">
                        <Wallet className="w-4 h-4 text-[#0964D8]" />
                        Seller Payout Details (JazzCash / Easypaisa / Bank)
                      </h2>
                      <p className="text-xs text-[#758197] mt-0.5">
                        Add your receiving account details so Admin can send your delivered-order earnings.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#17233B] mb-1">
                        Preferred Payout Method
                      </label>
                      <select
                        value={payoutMethod}
                        onChange={(e) =>
                          setPayoutMethod(e.target.value as 'jazzcash' | 'easypaisa' | 'bank')
                        }
                        className="w-full sm:w-64 h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm bg-white"
                      >
                        <option value="jazzcash">JazzCash</option>
                        <option value="easypaisa">Easypaisa</option>
                        <option value="bank">Bank Transfer</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-xl border border-[#E5EAF2] p-4 space-y-2.5">
                        <div className="text-xs font-bold uppercase tracking-wider text-[#17233B]">
                          JazzCash Account
                        </div>
                        <input
                          type="text"
                          value={jazzcashTitle}
                          onChange={(e) => setJazzcashTitle(e.target.value)}
                          placeholder="JazzCash account holder name"
                          className="w-full h-9 px-3 rounded-xl border border-[#E5EAF2] text-xs outline-none focus:border-[#0964D8]"
                        />
                        <input
                          type="text"
                          value={jazzcashNumber}
                          onChange={(e) => setJazzcashNumber(e.target.value)}
                          placeholder="+92 3XX-XXXXXXX"
                          className="w-full h-9 px-3 rounded-xl border border-[#E5EAF2] text-xs font-mono outline-none focus:border-[#0964D8]"
                        />
                      </div>

                      <div className="rounded-xl border border-[#E5EAF2] p-4 space-y-2.5">
                        <div className="text-xs font-bold uppercase tracking-wider text-[#17233B]">
                          Easypaisa Account
                        </div>
                        <input
                          type="text"
                          value={easypaisaTitle}
                          onChange={(e) => setEasypaisaTitle(e.target.value)}
                          placeholder="Easypaisa account holder name"
                          className="w-full h-9 px-3 rounded-xl border border-[#E5EAF2] text-xs outline-none focus:border-[#0964D8]"
                        />
                        <input
                          type="text"
                          value={easypaisaNumber}
                          onChange={(e) => setEasypaisaNumber(e.target.value)}
                          placeholder="+92 3XX-XXXXXXX"
                          className="w-full h-9 px-3 rounded-xl border border-[#E5EAF2] text-xs font-mono outline-none focus:border-[#0964D8]"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#E5EAF2] p-4 space-y-2.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-[#17233B]">
                        Bank Transfer Account
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          value={bankName}
                          onChange={(e) => setBankName(e.target.value)}
                          placeholder="Bank name (e.g. HSBC, Chase, Meezan)"
                          className="w-full h-9 px-3 rounded-xl border border-[#E5EAF2] text-xs outline-none focus:border-[#0964D8]"
                        />
                        <input
                          type="text"
                          value={accountTitle}
                          onChange={(e) => setAccountTitle(e.target.value)}
                          placeholder="Bank account holder name"
                          className="w-full h-9 px-3 rounded-xl border border-[#E5EAF2] text-xs outline-none focus:border-[#0964D8]"
                        />
                        <input
                          type="text"
                          value={ibanOrAccount}
                          onChange={(e) => setIbanOrAccount(e.target.value)}
                          placeholder="IBAN / Account Number (e.g. GB29 / US / PKXX...)"
                          className="w-full h-9 px-3 rounded-xl border border-[#E5EAF2] text-xs font-mono outline-none focus:border-[#0964D8]"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="h-10 px-6 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {savingSettings ? 'Saving...' : 'Save Store & Payout Settings'}
                  </button>
                </form>
              </div>
            )}

            {/* 8. MESSAGES / CHATS */}
            {tab === 'messages' && (
              <div className="space-y-4">
                <div>
                  <h1 className="font-display font-extrabold text-xl text-[#17233B] truncate">
                    Customer Messages ({sellerChats.length})
                  </h1>
                  <p className="text-xs text-[#758197] mt-0.5">
                    Real-time in-app inbox for buyer inquiries from your storefront and product pages.
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 items-start">
                  <div className="bg-white rounded-2xl border border-[#E5EAF2] overflow-hidden">
                    <div className="p-3 border-b border-[#E5EAF2]">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#758197] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={chatSearch}
                          onChange={(e) => setChatSearch(e.target.value)}
                          placeholder="Search buyer conversations..."
                          className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-[#E5EAF2] text-xs outline-none focus:border-[#0964D8]"
                        />
                      </div>
                    </div>
                    {filteredChats.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#758197]">
                        {sellerChats.length === 0
                          ? 'No buyer messages yet. Messages sent from your store "Chat Here" button appear here live.'
                          : 'No conversations matched your search.'}
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E5EAF2] max-h-[420px] overflow-y-auto">
                        {safeArray(filteredChats).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setActiveSellerChat(c)}
                            className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer ${
                              activeSellerChat?.id === c.id ? 'bg-blue-50/70' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-xs text-[#17233B] truncate">{c.buyerName}</div>
                              <div className="text-[11px] text-[#758197] truncate mt-0.5">{c.lastMessage}</div>
                            </div>
                            <span className="text-[10px] font-mono text-[#758197] shrink-0 tabular-nums">
                              {c.updatedAt ? new Date(c.updatedAt).toLocaleDateString() : ''}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    {activeSellerChat ? (
                      <SellerChatBox
                        chatId={activeSellerChat.id}
                        currentUserId={firebaseUser.uid}
                        currentUserName={effectiveStoreName}
                        buyerId={activeSellerChat.buyerId}
                        buyerName={activeSellerChat.buyerName}
                        sellerId={activeSellerChat.sellerId}
                        sellerOwnerId={activeSellerChat.sellerOwnerId}
                        sellerName={activeSellerChat.sellerName}
                        title={`Chat with ${activeSellerChat.buyerName}`}
                        onClose={() => setActiveSellerChat(null)}
                      />
                    ) : (
                      <div className="bg-white rounded-2xl border border-[#E5EAF2] p-10 text-center text-xs text-[#758197]">
                        <MessageSquare className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        Select a buyer conversation on the left to reply in real time.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 8B. BUYER REQUESTS ("I Want This") */}
            {tab === 'buyer-requests' && (
              <SellerBuyerRequestsPanel seller={mySellerStore} myProducts={myProducts} />
            )}

            {/* 8C. GROUP DEALS */}
            {tab === 'group-deals' && (
              <SellerGroupDealsPanel seller={mySellerStore} />
            )}

            {/* 9. NOTIFICATIONS */}
            {tab === 'notifications' && (
              <div className="space-y-4">
                <h1 className="font-display font-extrabold text-xl text-[#17233B] truncate">
                  Notifications ({notifications.length})
                </h1>
                <div className="space-y-3">
                  {notifications.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-[#E5EAF2] p-8 text-center text-sm text-[#758197]">
                      No new notifications right now.
                    </div>
                  ) : (
                    safeArray(notifications).map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-2xl border p-4 flex items-start gap-3 ${
                          n.tone === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : n.tone === 'warn'
                              ? 'bg-amber-50 border-amber-200 text-amber-900'
                              : 'bg-blue-50 border-blue-200 text-blue-900'
                        }`}
                      >
                        <Bell className="w-4 h-4 mt-0.5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-sm">{n.title}</div>
                          <div className="text-xs opacity-90 mt-0.5">{n.body}</div>
                          {n.time && (
                            <div className="text-[11px] opacity-70 mt-1 tabular-nums">
                              {new Date(n.time).toLocaleString()}
                            </div>
                          )}
                        </div>
                        {n.canMarkRead && n.rawId && (
                          <button
                            type="button"
                            onClick={() => {
                              void updateDoc(doc(db, 'notifications', n.rawId!), { read: true }).catch(() => {});
                            }}
                            className="h-7 px-2.5 rounded-lg bg-white/80 hover:bg-white text-[11px] font-semibold text-[#17233B] inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Check className="w-3 h-3" /> Mark read
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* 10. SPONSORED PRODUCTS & CAMPAIGNS */}
            {(tab === 'sponsored' || tab === 'campaigns') && (
              <SellerSponsoredPanel
                sellerId={effectiveSellerId}
                sellerOwnerId={firebaseUser.uid}
                sellerName={effectiveStoreName}
                sellerEmail={firebaseUser.email || undefined}
                ownProducts={myProducts}
                showToast={showToast}
              />
            )}

            {/* 11. SECONDARY MODULES (SHIPPING, RETURNS, WALLET, TRANSACTIONS, PAYOUT HISTORY, COUPONS, REVIEWS, FEEDBACK, VERIFICATION, TEAM, SUPPORT) */}
            {(tab === 'shipping' ||
              tab === 'returns' ||
              tab === 'wallet' ||
              tab === 'transactions' ||
              tab === 'payout-history' ||
              tab === 'coupons' ||
              tab === 'reviews' ||
              tab === 'feedback' ||
              tab === 'verification' ||
              tab === 'team' ||
              tab === 'support') && (
              <SellerSecondaryPanels
                mode={tab}
                uid={firebaseUser.uid}
                userEmail={firebaseUser.email || ''}
                userName={userProfile?.displayName || firebaseUser.displayName || effectiveStoreName}
                effectiveSellerId={effectiveSellerId}
                effectiveStoreName={effectiveStoreName}
                currency={currency}
                sellerStore={mySellerStore}
                sellerRequest={sellerRequest}
                sellerVerification={sellerVerification}
                orders={sellerOrders}
                products={myProducts}
                payouts={payouts}
                walletTransactions={walletTransactions}
                reviews={sellerReviews}
                coupons={activeCoupons}
                chats={sellerChats}
                supportTickets={supportTickets}
                sellerWalletBalance={sellerWalletBalance}
                sellerHeldBalance={sellerHeldBalance}
                pendingDeliveryEarnings={pendingDeliveryEarnings}
                deliveredNetEarnings={deliveredNetEarnings}
                paidPayoutAmount={paidPayoutAmount}
                onNavigateTab={(t) => selectSellerNav(t)}
                onOpenTrackingModal={openTrackingModal}
                onOpenOrderDetail={setSelectedOrderDetail}
                onSaveProductDeal={handleSaveProductDeal}
                onRefreshVerification={setSellerVerification}
                onRefreshTickets={() => void fetchSecondarySellerData()}
                showToast={showToast}
              />
            )}

            {/* 12. SELLER ACCOUNT HUB */}
            {tab === 'account' && (
              <div className="space-y-4 max-w-4xl">
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] dark:border-slate-800 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-blue-100 bg-[#0964D8] text-white flex items-center justify-center shrink-0">
                      {settingLogoUrl ? (
                        <img
                          src={settingLogoUrl}
                          alt={effectiveStoreName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Store className="w-6 h-6" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h1 className="font-display font-extrabold text-lg sm:text-xl text-[#17233B] dark:text-white truncate">
                          {effectiveStoreName}
                        </h1>
                        <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-extrabold uppercase tracking-wide">
                          SELLER ACCOUNT
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-[#758197] truncate mt-0.5">
                        {firebaseUser.email}
                      </p>
                    </div>
                  </div>
                  <div className="w-full sm:w-auto sm:min-w-[230px]">
                    <ModeSwitcherToggle variant="panel" />
                  </div>
                </div>

                <div className="space-y-2.5" role="menu" aria-label="Seller Account Menu">
                  {[
                    {
                      id: 'my-store',
                      title: 'My Store',
                      subtitle: 'View your live public storefront',
                      icon: Store,
                      onClick: () => navigate('seller-store', { sellerId: effectiveSellerId }),
                    },
                    {
                      id: 'inventory',
                      title: 'Inventory',
                      subtitle: 'Stock levels & low-stock alerts',
                      icon: Boxes,
                      badge: lowStockProducts.length || undefined,
                      onClick: () => selectSellerNav('inventory', { productPreset: 'low_stock' }),
                    },
                    {
                      id: 'reports',
                      title: 'Sales Reports',
                      subtitle: 'Business performance & CSV exports',
                      icon: FileSpreadsheet,
                      onClick: () => selectSellerNav('reports'),
                    },
                    {
                      id: 'analytics',
                      title: 'Earnings',
                      subtitle: 'Gross sales, commission & net earnings',
                      icon: BarChart3,
                      onClick: () => selectSellerNav('analytics'),
                    },
                    {
                      id: 'wallet',
                      title: 'Seller Wallet',
                      subtitle: 'Available balance & transaction ledger',
                      icon: Wallet,
                      metaText: formatPrice(sellerWalletBalance, currency),
                      onClick: () => selectSellerNav('wallet'),
                    },
                    {
                      id: 'payouts',
                      title: 'Withdraw Money',
                      subtitle: 'Request payout to JazzCash, Easypaisa or Bank',
                      icon: Download,
                      badge: pendingPayoutRequestsCount || undefined,
                      onClick: () => selectSellerNav('payouts'),
                    },
                    {
                      id: 'reviews',
                      title: 'Reviews',
                      subtitle: 'Verified buyer ratings & feedback',
                      icon: Star,
                      badge: sellerReviews.length || undefined,
                      onClick: () => selectSellerNav('reviews'),
                    },
                    {
                      id: 'shipping',
                      title: 'Shipping Settings',
                      subtitle: 'Courier partners, dispatch & tracking rules',
                      icon: Truck,
                      onClick: () => selectSellerNav('shipping'),
                    },
                    {
                      id: 'settings',
                      title: 'Store Settings',
                      subtitle: 'Store profile, logo & payout accounts',
                      icon: Settings,
                      onClick: () => selectSellerNav('settings'),
                    },
                    {
                      id: 'support',
                      title: 'Help & Support',
                      subtitle: 'Seller support tickets & assistance',
                      icon: HelpCircle,
                      onClick: () => selectSellerNav('support'),
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={item.onClick}
                        className="w-full bg-white dark:bg-slate-900 rounded-[12px] border border-[#E5EAF2] dark:border-slate-800 hover:border-blue-200 hover:bg-slate-50/70 dark:hover:bg-slate-800 px-4 py-3.5 min-h-[64px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer shadow-2xs"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-blue-50 text-[#0B5ED7] flex items-center justify-center shrink-0">
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-display font-bold text-sm sm:text-[15px] text-[#17233B] dark:text-white truncate">
                              {item.title}
                            </div>
                            <div className="text-xs text-[#758197] truncate mt-0.5">
                              {item.subtitle}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {item.metaText && (
                            <span className="text-xs font-bold text-[#0B5ED7] tabular-nums">
                              {item.metaText}
                            </span>
                          )}
                          {typeof item.badge === 'number' && item.badge > 0 && (
                            <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-blue-50 text-[#0B5ED7] text-xs font-bold flex items-center justify-center tabular-nums">
                              {item.badge}
                            </span>
                          )}
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </div>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void logout()}
                    className="w-full bg-white dark:bg-slate-900 rounded-[12px] border border-red-200 hover:bg-red-50/60 px-4 py-3.5 min-h-[64px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer shadow-2xs"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                        <LogOut className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm sm:text-[15px] text-red-600 truncate">
                          Logout
                        </div>
                        <div className="text-xs text-red-400 truncate mt-0.5">
                          Sign out of your account safely
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-red-400 shrink-0" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Delete Product Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl border border-[#E5EAF2]">
            <h3 className="font-display font-bold text-base text-[#17233B]">Delete Product?</h3>
            <p className="text-xs text-[#758197]">
              Permanently remove <strong className="text-[#17233B]">{deleteTarget.title}</strong> from your store and catalog?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-4 rounded-xl border border-[#E5EAF2] text-xs font-semibold text-[#17233B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = deleteTarget.id;
                  setDeleteTarget(null);
                  void deleteProductById(targetId)
                    .then(() => {
                      setOwnProducts((prev) => prev.filter((x) => x.id !== targetId));
                    })
                    .catch(() => {});
                }}
                className="h-9 px-4 rounded-xl bg-[#EF4444] hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Details Modal */}
      {selectedOrderDetail && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl border border-[#E5EAF2]">
            <div className="flex items-center justify-between border-b border-[#E5EAF2] pb-3">
              <div>
                <div className="font-display font-bold text-base text-[#17233B]">
                  Order #{selectedOrderDetail.orderId}
                </div>
                <div className="text-xs text-[#758197]">
                  Sub-order: <span className="font-mono">{selectedOrderDetail.id}</span> ·{' '}
                  {selectedOrderDetail.createdAt
                    ? new Date(selectedOrderDetail.createdAt).toLocaleString()
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderDetail(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-[#758197] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 rounded-xl p-3.5 border border-[#E5EAF2]">
              <div>
                <div className="text-[#758197]">Buyer &amp; Destination</div>
                <div className="font-semibold text-[#17233B] mt-0.5">
                  {selectedOrderDetail.buyerName} · {selectedOrderDetail.city}
                </div>
              </div>
              <div>
                <div className="text-[#758197]">Fulfillment &amp; Courier</div>
                <div className="font-semibold text-[#0964D8] mt-0.5">
                  {getOrderStatusLabel(selectedOrderDetail.fulfillmentStatus)}
                  {selectedOrderDetail.trackingNumber
                    ? ` (${selectedOrderDetail.courierName || 'Courier'}: ${selectedOrderDetail.trackingNumber})`
                    : ''}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-[#17233B]">Ordered Line Items</div>
              <div className="divide-y divide-[#E5EAF2] border border-[#E5EAF2] rounded-xl overflow-hidden">
                {safeArray(selectedOrderDetail.items).map((item, idx) => (
                  <div key={`${item.productId}-${idx}`} className="p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          className="w-11 h-11 rounded-lg object-cover border border-[#E5EAF2] shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-slate-100 border border-[#E5EAF2] flex items-center justify-center shrink-0">
                          <Package className="w-4 h-4 text-[#758197]" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#17233B] truncate">{item.title}</div>
                        <div className="text-[11px] text-[#758197]">
                          Qty: <strong className="tabular-nums">{item.quantity}</strong>
                          {item.variant ? ` · Option: ${item.variant}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-xs font-bold text-[#17233B] tabular-nums shrink-0">
                      {formatPrice(item.price * item.quantity, currency)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#E5EAF2] p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#758197]">Items Subtotal</span>
                <span className="tabular-nums font-semibold">{formatPrice(selectedOrderDetail.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#758197]">Shipping Allocation</span>
                <span className="tabular-nums font-semibold">{formatPrice(selectedOrderDetail.shippingFee || 0, currency)}</span>
              </div>
              <div className="flex justify-between text-[#EF4444]">
                <span>Platform Commission ({selectedOrderDetail.commissionRate}%)</span>
                <span className="tabular-nums">-{formatPrice(selectedOrderDetail.commissionAmount, currency)}</span>
              </div>
              <div className="flex justify-between border-t border-[#E5EAF2] pt-1.5 text-sm font-bold text-[#12B981]">
                <span>Seller Net Earning</span>
                <span className="tabular-nums">{formatPrice(selectedOrderDetail.sellerNetAmount, currency)}</span>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[#758197]">Fulfillment</span>
                {(() => {
                  const fmBadge = getFulfillmentBadgeMeta(selectedOrderDetail.fulfillmentMode, fbaEnabled);
                  return (
                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${fmBadge.className}`}>
                      {fmBadge.label}
                    </span>
                  );
                })()}
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[#758197]">Payment Status</span>
                {(() => {
                  const effPay = getEffectivePaymentStatus(selectedOrderDetail);
                  const pBadge = getOrderPaymentStatusBadge(effPay, selectedOrderDetail.paymentMethod);
                  return (
                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${pBadge.className}`}>
                      {pBadge.label}
                    </span>
                  );
                })()}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
              {resolveEffectiveFulfillmentMode(selectedOrderDetail.fulfillmentMode, fbaEnabled) !== 'FBA' &&
                String(selectedOrderDetail.paymentMethod || '').toLowerCase() === 'cod' &&
                getEffectivePaymentStatus(selectedOrderDetail) !== 'paid' &&
                (selectedOrderDetail.fulfillmentStatus === 'shipped' ||
                  selectedOrderDetail.fulfillmentStatus === 'out_for_delivery' ||
                  selectedOrderDetail.fulfillmentStatus === 'delivered') && (
                  <button
                    type="button"
                    disabled={markingPaidOrderId === selectedOrderDetail.id}
                    onClick={() => void handleMarkCodPaymentReceived(selectedOrderDetail)}
                    className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {markingPaidOrderId === selectedOrderDetail.id
                      ? 'Saving...'
                      : 'Mark Payment Received'}
                  </button>
                )}
              {(selectedOrderDetail.fulfillmentStatus === 'packed' ||
                selectedOrderDetail.fulfillmentStatus === 'shipped' ||
                selectedOrderDetail.fulfillmentStatus === 'out_for_delivery') && (
                <button
                  type="button"
                  onClick={() => {
                    const orderRef = selectedOrderDetail;
                    setSelectedOrderDetail(null);
                    openTrackingModal(orderRef);
                  }}
                  className="h-9 px-4 rounded-xl bg-[#0964D8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  {selectedOrderDetail.fulfillmentStatus === 'packed'
                    ? 'Enter Tracking # to Ship'
                    : 'Update Courier Tracking'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedOrderDetail(null)}
                className="h-9 px-4 rounded-xl border border-[#E5EAF2] text-xs font-semibold text-[#17233B] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Courier & Tracking Assignment Modal */}
      {trackingModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTrackingModal}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl border border-[#E5EAF2]"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[#17233B] flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#0964D8]" />
                Dispatch &amp; Tracking Details
              </h3>
              <button
                type="button"
                onClick={() => setTrackingModalOrder(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-[#758197] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-[#758197] bg-slate-50 rounded-xl p-3 border border-[#E5EAF2]">
              Order <strong className="font-mono text-[#17233B]">{trackingModalOrder.orderId}</strong> ·{' '}
              {trackingModalOrder.buyerName} ({trackingModalOrder.city})
            </div>

            <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-xs text-blue-900 leading-relaxed">
              {trackingModalOrder.fulfillmentStatus === 'packed' ? (
                <>
                  Enter the real Courier Tracking Number below. As soon as you save it, the order status will{' '}
                  <strong>automatically change to Shipped</strong>.
                </>
              ) : (
                <>
                  Current status: <strong>{getOrderStatusLabel(trackingTargetStatus)}</strong>. Updating tracking keeps it synced for the buyer.
                </>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17233B] mb-1">
                Courier Partner *
              </label>
              <select
                value={trackingCourier}
                onChange={(e) => setTrackingCourier(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-xs font-semibold bg-white outline-none focus:border-[#0964D8]"
              >
                {COURIER_PARTNERS.map((cp) => (
                  <option key={cp} value={cp}>
                    {cp}
                  </option>
                ))}
                <option value="__custom__">Other Courier Partner...</option>
              </select>
            </div>

            {trackingCourier === '__custom__' && (
              <div>
                <label className="block text-xs font-semibold text-[#17233B] mb-1">
                  Custom Courier Name *
                </label>
                <input
                  required
                  value={trackingCustomCourier}
                  onChange={(e) => setTrackingCustomCourier(e.target.value)}
                  placeholder="Enter courier company name"
                  maxLength={80}
                  className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#17233B] mb-1">
                Courier Tracking Number / Consignment # *
              </label>
              <input
                required
                minLength={3}
                value={trackingNumberInput}
                onChange={(e) => setTrackingNumberInput(e.target.value)}
                placeholder="e.g. TCS-88291044"
                maxLength={80}
                className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm font-mono outline-none focus:border-[#0964D8]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTrackingModalOrder(null)}
                className="h-9 px-4 rounded-xl border border-[#E5EAF2] text-xs font-semibold text-[#17233B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updatingTracking}
                className="h-9 px-5 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {updatingTracking
                  ? 'Saving...'
                  : trackingModalOrder.fulfillmentStatus === 'packed'
                    ? 'Save Tracking & Mark Shipped'
                    : 'Update Tracking Number'}
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
};
