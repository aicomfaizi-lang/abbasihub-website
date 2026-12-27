import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  ChevronRight,
  CreditCard,
  GitCompareArrows,
  Headphones,
  Heart,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  MessageSquare,
  PackageSearch,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
  Trash2,
  User as UserIcon,
  Wallet,
  X,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { db } from '../lib/firebase';
import { formatPrice } from '../data/catalog';
import { SupportContactForm } from '../components/SupportContactForm';
import { buildWhatsAppSupportUrl, resolveSupportEmail } from '../lib/supportContact';
import { getMainProductImage } from '../lib/productImages';
import {
  getEffectiveOrderStatus,
  getOrderStatusLabel,
  isWithinSevenDays,
} from '../lib/orderTracking';
import {
  AppNotification,
  BuyerAccountSection,
  CartItem,
  ChatThread,
  DisputeRecord,
  MarketplaceOrder,
  ProductReview,
  SellerOrder,
} from '../types/marketplace';
import { ProductCard } from '../components/ProductCard';
import { ProductVisual } from '../components/VisualAssets';
import { SellerChatBox } from '../components/SellerChatBox';
import { BuyerMyRequestsSection } from '../components/BuyerMyRequestsSection';
import { OrderStatusTimeline } from '../components/OrderStatusTimeline';
import { isDemoOrderRecord } from '../data/demoCatalog';
import { mergeDisplayOrders, mergeDisplaySellerOrders } from '../lib/demoModeHelpers';
import {
  BuyerAddressesSection,
  BuyerProfileSettingsSection,
  BuyerWalletHeroAndLedger,
  BuyerWishlistSection,
} from '../components/BuyerWalletSections';
import {
  getConfiguredManualMethods,
  getEffectivePaymentStatus,
  getOrderPaymentStatusBadge,
} from '../lib/manualPayments';
import { getFulfillmentWalletPolicy } from '../lib/fulfillment';
import { getCheckoutPaymentOptions } from '../lib/paymentConfig';
import { safeArray } from '../lib/safeArrays';

export const AccountPage: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    isAdmin,
    hasSellerRole,
    sellerStatus,
    isDualRole,
    switchMode,
    wishlist,
    loginWithGoogle,
    logout,
    deleteMyAccount,
    navigate,
    currency,
    country,
    paymentConfig,
    notificationsEnabled,
    toggleNotifications,
    buyerAccountSection: activeSection,
    setBuyerAccountSection: setActiveSection,
    unreadNotificationsCount,
    showToast,
    demoMode,
    fbaEnabled,
    demoOrders,
    demoSellerOrders,
    demoSessionOrders,
    recalculateSellerBadge,
  } = useMarketplace();
  const { config } = useSiteConfig();
  const [addressesCount, setAddressesCount] = useState(0);
  const [orders, setOrders] = useState<MarketplaceOrder[]>([]);
  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [myReviews, setMyReviews] = useState<ProductReview[]>([]);
  const [chats, setChats] = useState<ChatThread[]>([]);
  const [notificationsList, setNotificationsList] = useState<AppNotification[]>([]);
  const [activeChat, setActiveChat] = useState<ChatThread | null>(null);
  const [disputeOrderId, setDisputeOrderId] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [reviewTarget, setReviewTarget] = useState<{ order: MarketplaceOrder; item: CartItem } | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [receiveConfirmTarget, setReceiveConfirmTarget] = useState<{
    order: MarketplaceOrder;
    relatedSOs: SellerOrder[];
  } | null>(null);
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);

  const handleConfirmOrderReceived = async (
    order: MarketplaceOrder,
    relatedSOs: SellerOrder[],
  ) => {
    if (!firebaseUser || isDemoOrderRecord(order)) return;
    setConfirmingOrderId(order.id);
    try {
      const nowIso = new Date().toISOString();
      const shippedSOs = safeArray(relatedSOs).filter(
        (so) =>
          so.fulfillmentStatus === 'shipped' ||
          so.fulfillmentStatus === 'out_for_delivery',
      );
      const isParentCod = String(order.paymentMethod || '').toLowerCase() === 'cod';
      const batch = writeBatch(db);
      const creditedSoIds = new Set<string>();
      const paidSoIds = new Set<string>();

      for (const so of shippedSOs) {
        const isCodSo = isParentCod || String(so.paymentMethod || '').toLowerCase() === 'cod';
        const netAmt = Math.max(0, Math.round((Number(so.sellerNetAmount) || 0) * 100) / 100);
        const soUpdate: Record<string, unknown> = {
          fulfillmentStatus: 'delivered',
          updatedAt: nowIso,
        };

        if (isCodSo) {
          soUpdate.paymentStatus = 'paid';
          paidSoIds.add(so.id);
          const walletPolicy = getFulfillmentWalletPolicy({
            fulfillmentMode: so.fulfillmentMode || order.fulfillmentMode,
            fbaEnabled,
            paymentMethod: so.paymentMethod || order.paymentMethod,
            sellerNetAmount: netAmt,
          });
          if (!so.sellerWalletCredited && netAmt > 0 && so.sellerOwnerId) {
            soUpdate.sellerWalletCredited = true;
            soUpdate.sellerWalletCreditedAt = nowIso;
            creditedSoIds.add(so.id);
            batch.update(doc(db, 'users', so.sellerOwnerId), {
              sellerWalletBalance: increment(netAmt),
              lastCreditedSellerOrderId: so.id,
              updatedAt: nowIso,
            });
            batch.set(doc(db, 'wallet_transactions', `WTX-EARN-${so.id}`), {
              id: `WTX-EARN-${so.id}`,
              sellerOrderId: so.id,
              orderId: so.orderId,
              userId: so.sellerOwnerId,
              walletType: 'seller',
              type: 'seller_earning',
              amount: netAmt,
              method: walletPolicy.walletTransactionMethod,
              note:
                walletPolicy.effectiveMode === 'FBA'
                  ? `AbbasiHub Fulfilled (FBA) settlement for delivered order #${so.orderId}`
                  : `COD payment received for delivered order #${so.orderId}`,
              status: 'completed',
              createdAt: nowIso,
            });
          }
        }

        batch.update(doc(db, 'sellerOrders', so.id), soUpdate);
      }

      const shippedIds = new Set(shippedSOs.map((so) => so.id));
      const allNonCancelledDelivered =
        relatedSOs.length > 0 &&
        relatedSOs.every(
          (so) =>
            so.fulfillmentStatus === 'cancelled' ||
            so.fulfillmentStatus === 'delivered' ||
            shippedIds.has(so.id),
        );
      const shouldUpdateParentOrder =
        allNonCancelledDelivered ||
        (relatedSOs.length === 0 &&
          (order.orderStatus === 'shipped' || order.orderStatus === 'out_for_delivery'));

      if (shouldUpdateParentOrder) {
        const orderUpdate: Record<string, unknown> = {
          orderStatus: 'delivered',
          updatedAt: nowIso,
        };
        if (isParentCod && order.paymentStatus !== 'paid') {
          orderUpdate.paymentStatus = 'paid';
        }
        if (
          order.orderStatus !== 'shipped' &&
          order.orderStatus !== 'out_for_delivery' &&
          shippedSOs.length > 0
        ) {
          orderUpdate.confirmedSellerOrderId = shippedSOs[0].id;
        }
        batch.update(doc(db, 'orders', order.id), orderUpdate);
      }

      if (shippedSOs.length > 0 || shouldUpdateParentOrder) {
        await batch.commit();
      }

      if (shippedSOs.length > 0) {
        for (const so of shippedSOs) {
          void recalculateSellerBadge(so.sellerId);
        }
        setSellerOrders((prev) =>
          prev.map((so) =>
            shippedIds.has(so.id)
              ? {
                  ...so,
                  fulfillmentStatus: 'delivered',
                  ...(paidSoIds.has(so.id) ? { paymentStatus: 'paid' as const } : {}),
                  ...(creditedSoIds.has(so.id)
                    ? { sellerWalletCredited: true, sellerWalletCreditedAt: nowIso }
                    : {}),
                  updatedAt: nowIso,
                }
              : so,
          ),
        );
      }
      if (shouldUpdateParentOrder) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === order.id
              ? {
                  ...o,
                  orderStatus: 'delivered',
                  ...(isParentCod ? { paymentStatus: 'paid' as const } : {}),
                  updatedAt: nowIso,
                }
              : o,
          ),
        );
      }
      setReceiveConfirmTarget(null);
      showToast(
        isParentCod
          ? 'Order marked as Delivered & COD payment updated to Paid!'
          : 'Order marked as Delivered. Thank you for confirming!',
        'success',
      );
    } catch {
      showToast('Could not confirm delivery right now. Please try again.', 'error');
    } finally {
      setConfirmingOrderId(null);
    }
  };

  useEffect(() => {
    if (!firebaseUser) {
      setOrders([]);
      setSellerOrders([]);
      setMyReviews([]);
      setChats([]);
      setNotificationsList([]);
      setAddressesCount(0);
      return;
    }

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), where('buyerId', '==', firebaseUser.uid), limit(40)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as MarketplaceOrder)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setOrders(list);
      },
      () => setOrders([]),
    );

    const unsubSellerOrders = onSnapshot(
      query(collection(db, 'sellerOrders'), where('buyerId', '==', firebaseUser.uid), limit(80)),
      (snap) => {
        setSellerOrders(snap.docs.map((d) => d.data() as SellerOrder));
      },
      () => setSellerOrders([]),
    );

    const unsubReviews = onSnapshot(
      query(collection(db, 'reviews'), where('buyerId', '==', firebaseUser.uid), limit(80)),
      (snap) => {
        setMyReviews(snap.docs.map((d) => ({ ...(d.data() as ProductReview), id: d.id })));
      },
      () => setMyReviews([]),
    );

    const unsubChats = onSnapshot(
      query(collection(db, 'chats'), where('buyerId', '==', firebaseUser.uid), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as ChatThread), id: d.id }))
          .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        setChats(list);
      },
      () => {},
    );

    const unsubAddresses = onSnapshot(
      query(collection(db, 'users', firebaseUser.uid, 'addresses'), limit(20)),
      (snap) => setAddressesCount(snap.size),
      () => setAddressesCount(0),
    );

    const unsubNotifications = onSnapshot(
      query(collection(db, 'notifications'), where('recipientId', '==', firebaseUser.uid), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as AppNotification), id: d.id }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setNotificationsList(list);
      },
      () => setNotificationsList([]),
    );

    return () => {
      unsubOrders();
      unsubSellerOrders();
      unsubReviews();
      unsubChats();
      unsubAddresses();
      unsubNotifications();
    };
  }, [firebaseUser]);

  if (!firebaseUser) {
    const handleGoogleSignIn = async () => {
      setGoogleBusy(true);
      try {
        await loginWithGoogle();
      } finally {
        setGoogleBusy(false);
      }
    };

    return (
      <div className="min-h-[calc(100vh-11rem)] flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-7 sm:p-9 text-center">
          {config.header.logoImage ? (
            <img
              src={config.header.logoImage}
              alt={config.header.logoText || 'ABBASIHUB'}
              className="w-16 h-16 rounded-2xl object-cover border border-slate-200 mx-auto mb-5 shadow-xs"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-[#0B5ED7] text-white flex items-center justify-center mx-auto mb-5 shadow-xs">
              <ShoppingBag className="w-7 h-7" />
            </div>
          )}

          <h1 className="font-display font-extrabold text-2xl text-slate-900 tracking-tight mb-6">
            Welcome Back to ABBASIHUB
          </h1>

          <div className="space-y-3">
            <button
              type="button"
              disabled={googleBusy}
              onClick={() => navigate('login', { authRole: 'buyer' })}
              className="w-full h-12 px-5 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-bold inline-flex items-center justify-center gap-2.5 shadow-xs cursor-pointer transition-colors disabled:opacity-60"
            >
              <ShoppingBag className="w-4.5 h-4.5 shrink-0" />
              <span>Login as Buyer</span>
            </button>

            <button
              type="button"
              disabled={googleBusy}
              onClick={() => navigate('login', { authRole: 'seller' })}
              className="w-full h-12 px-5 rounded-xl bg-[#0B1F3A] hover:bg-[#132E54] text-white text-sm font-bold inline-flex items-center justify-center gap-2.5 shadow-xs cursor-pointer transition-colors disabled:opacity-60"
            >
              <Store className="w-4.5 h-4.5 shrink-0" />
              <span>Login as Seller</span>
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                or
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <button
              type="button"
              disabled={googleBusy}
              onClick={() => void handleGoogleSignIn()}
              className="w-full h-12 px-5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-3 shadow-xs cursor-pointer transition-colors disabled:opacity-60"
            >
              {googleBusy ? (
                <Loader2 className="w-5 h-5 animate-spin text-slate-500 shrink-0" />
              ) : (
                <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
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
              )}
              <span>{googleBusy ? 'Signing in with Google...' : 'Continue with Google'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isAdmin) {
    return (
      <div className="max-w-lg mx-auto px-4 py-14 text-center">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 space-y-4">
          <h1 className="font-display font-bold text-xl text-slate-900">Admins cannot access Buyer Wallet</h1>
          <p className="text-sm text-slate-500">
            Super Admin accounts are completely separate and do not have a Buyer or Seller Wallet.
          </p>
          <button
            onClick={() => navigate('admin-dashboard')}
            className="h-10 px-6 rounded-lg bg-[#0B1F3A] text-white text-sm font-semibold cursor-pointer"
          >
            Go to Super Admin Dashboard
          </button>
        </div>
      </div>
    );
  }

  const submitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disputeOrderId.startsWith('ORD-DEMO-')) {
      showToast('Demo orders are for display only and cannot create real disputes.', 'info');
      return;
    }
    if (!disputeOrderId || disputeReason.trim().length < 5) {
      showToast('Please select an order and describe your return reason (at least 5 characters).', 'error');
      return;
    }
    const id = `DSP-${Date.now()}`;
    const now = new Date().toISOString();
    const matchedOrder = safeArray(orders).find((o) => o.id === disputeOrderId);
    const firstItem = safeArray(matchedOrder?.items)[0];
    const record: DisputeRecord = {
      id,
      orderId: disputeOrderId,
      buyerId: firebaseUser.uid,
      ...(firstItem?.sellerId ? { sellerId: firstItem.sellerId } : {}),
      ...(firstItem?.sellerOwnerId ? { sellerOwnerId: firstItem.sellerOwnerId } : {}),
      type: 'return',
      reason: disputeReason.trim().slice(0, 1000),
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'disputes', id), record);
      await updateDoc(doc(db, 'orders', disputeOrderId), {
        orderStatus: 'refund_requested',
        updatedAt: now,
      }).catch(() => {});
      setDisputeOrderId('');
      setDisputeReason('');
      showToast('7-Day Return / Refund request submitted to support.', 'success');
    } catch {
      showToast('Could not submit return request.', 'error');
    }
  };

  const submitOrderItemReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget || !firebaseUser) return;
    if (isDemoOrderRecord(reviewTarget.order)) {
      showToast('Demo order reviews are for display only.', 'info');
      setReviewTarget(null);
      return;
    }
    if (reviewComment.trim().length < 5) {
      showToast('Please write at least 5 characters for your review.', 'error');
      return;
    }
    setSubmittingReview(true);
    try {
      const id = `REV-${Date.now()}`;
      const rev: ProductReview = {
        id,
        productId: reviewTarget.item.productId,
        sellerId: reviewTarget.item.sellerId,
        buyerId: firebaseUser.uid,
        buyerName: (userProfile?.displayName || firebaseUser.displayName || 'Verified Buyer').slice(0, 120),
        orderId: reviewTarget.order.id,
        rating: reviewRating,
        comment: reviewComment.trim().slice(0, 1000),
        verifiedPurchase: true,
        createdAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'reviews', id), rev);
      void recalculateSellerBadge(reviewTarget.item.sellerId);
      setReviewTarget(null);
      setReviewComment('');
      setReviewRating(5);
      showToast('Thank you! Your verified review has been published.', 'success');
    } catch {
      showToast('Could not submit review right now.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutConfirmOpen(false);
    setDeleteModalOpen(false);
    setActiveChat(null);
    try {
      await logout();
    } catch {
      showToast('Could not complete logout. Please try again.', 'error');
    } finally {
      setLoggingOut(false);
    }
  };

  const openDeleteAccountFlow = () => {
    if (isAdmin || userProfile?.role === 'super_admin') {
      showToast('Super Admin accounts cannot be deleted from Buyer Wallet.', 'error');
      return;
    }
    setDeleteError('');
    setDeletePassword('');
    setDeleteConfirmText('');
    setDeleteStep(1);
    setDeleteModalOpen(true);
  };

  const avatarUrl = userProfile?.photoURL || firebaseUser.photoURL || '';

  const openSubSection = (sec: BuyerAccountSection) => {
    setActiveSection(sec);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const markNotificationRead = async (notificationId: string) => {
    try {
      await updateDoc(doc(db, 'notifications', notificationId), { read: true });
    } catch {
      showToast('Could not mark notification as read.', 'error');
    }
  };

  const sectionLabels: Record<Exclude<BuyerAccountSection, 'menu'>, string> = {
    orders: 'My Orders',
    wallet: 'My Wallet',
    profile: 'My Profile',
    addresses: 'Saved Addresses',
    'payment-methods': 'Payment Methods',
    notifications: 'Notifications',
    wishlist: 'Wishlist',
    messages: 'Messages',
    'my-requests': 'My Requests',
  };

  const displayedOrdersCount = mergeDisplayOrders(
    orders,
    demoOrders,
    demoSessionOrders,
    demoMode,
  ).length;

  const menuItems: Array<{
    id: string;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
    onClick: () => void;
  }> = [
    {
      id: 'orders',
      title: 'My Orders',
      subtitle: 'Order history, live updates & 7-day returns',
      icon: ShoppingBag,
      count: displayedOrdersCount,
      onClick: () => openSubSection('orders'),
    },
    {
      id: 'wallet',
      title: 'My Wallet',
      subtitle: 'Wallet balance, add money & transactions',
      icon: Wallet,
      onClick: () => openSubSection('wallet'),
    },
    {
      id: 'my-requests',
      title: 'My Requests',
      subtitle: 'Your "I Want This" posts & seller offers',
      icon: Megaphone,
      onClick: () => openSubSection('my-requests'),
    },
    {
      id: 'profile',
      title: 'My Profile',
      subtitle: 'Name, email, phone & account details',
      icon: UserIcon,
      onClick: () => openSubSection('profile'),
    },
    {
      id: 'addresses',
      title: 'Saved Addresses',
      subtitle: 'Shipping addresses & delivery defaults',
      icon: MapPin,
      count: addressesCount,
      onClick: () => openSubSection('addresses'),
    },
    {
      id: 'payment-methods',
      title: 'Payment Methods',
      subtitle: 'COD, Wallet, JazzCash, Easypaisa & Bank accounts',
      icon: CreditCard,
      onClick: () => openSubSection('payment-methods'),
    },
    {
      id: 'track-order',
      title: 'Track Orders',
      subtitle: 'Track shipment status by Order ID',
      icon: PackageSearch,
      onClick: () => navigate('track-order'),
    },
    {
      id: 'notifications',
      title: 'Notifications',
      subtitle: 'Order alerts, wallet updates & preferences',
      icon: Bell,
      count: unreadNotificationsCount,
      onClick: () => openSubSection('notifications'),
    },
    {
      id: 'wishlist',
      title: 'Wishlist',
      subtitle: 'Products saved for later',
      icon: Heart,
      count: wishlist.length,
      onClick: () => openSubSection('wishlist'),
    },
    {
      id: 'messages',
      title: 'Messages',
      subtitle: 'Conversations with sellers',
      icon: MessageSquare,
      count: chats.length,
      onClick: () => openSubSection('messages'),
    },
    {
      id: 'support',
      title: 'Help & Support',
      subtitle: 'FAQs, disputes & 24/7 customer support',
      icon: Headphones,
      onClick: () => navigate('support'),
    },
    {
      id: 'seller-switch',
      title: hasSellerRole
        ? 'Switch to Seller Mode'
        : sellerStatus === 'pending'
          ? 'Seller Application Pending'
          : sellerStatus === 'rejected'
            ? 'Seller Application Rejected'
            : 'Become a Seller',
      subtitle: hasSellerRole
        ? 'Open Seller Dashboard, products & orders'
        : sellerStatus === 'pending'
          ? 'Awaiting Admin approval — view status'
          : sellerStatus === 'rejected'
            ? 'Review Admin feedback & re-apply'
            : 'Apply to open your store on ABBASIHUB',
      icon: Store,
      onClick: () => {
        if (hasSellerRole) {
          switchMode('seller');
        } else {
          navigate('seller-onboarding');
        }
      },
    },
    {
      id: 'settings',
      title: 'Settings',
      subtitle: 'Country, currency, language & appearance',
      icon: Settings,
      onClick: () => navigate('settings'),
    },
  ];

  const availablePaymentOptions = getCheckoutPaymentOptions(country, paymentConfig);
  const manualAccountMethods = getConfiguredManualMethods(paymentConfig);

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-5 space-y-5">

      {/* Main Buyer Account View: Header Card + Clean Vertical List Menu */}
      {activeSection === 'menu' ? (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 flex items-center gap-3.5 shadow-2xs">
            <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-blue-100 bg-blue-50 flex items-center justify-center shrink-0">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={userProfile?.displayName || firebaseUser.displayName || 'Buyer'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserIcon className="w-6 h-6 text-[#0B5ED7]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display font-extrabold text-lg sm:text-xl text-slate-900 truncate">
                  {userProfile?.displayName || firebaseUser.displayName || 'ABBASIHUB Buyer'}
                </h1>
                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#0B5ED7] text-[10px] font-extrabold uppercase tracking-wide">
                  {isDualRole ? 'BUYER & SELLER ACCOUNT' : 'BUYER ACCOUNT'}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 truncate mt-0.5">{firebaseUser.email}</p>
            </div>
          </div>

          <div className="space-y-2.5" role="menu" aria-label="Buyer Account Menu">
            {menuItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onClick={item.onClick}
                  className="w-full bg-white rounded-[12px] border border-slate-200/80 hover:border-blue-200 hover:bg-slate-50/70 px-4 py-3.5 min-h-[64px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer shadow-2xs"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-blue-50 text-[#0B5ED7] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm sm:text-[15px] text-slate-900 truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-blue-50 text-[#0B5ED7] text-xs font-bold flex items-center justify-center tabular-nums">
                        {item.count}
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
              disabled={loggingOut}
              onClick={() => setLogoutConfirmOpen(true)}
              className="w-full bg-white rounded-[12px] border border-red-200 hover:bg-red-50/60 px-4 py-3.5 min-h-[64px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer shadow-2xs disabled:opacity-60"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                  {loggingOut ? <Loader2 className="w-5 h-5 animate-spin" /> : <LogOut className="w-5 h-5" />}
                </div>
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm sm:text-[15px] text-red-600 truncate">
                    {loggingOut ? 'Logging out...' : 'Logout'}
                  </div>
                  <div className="text-xs text-red-400 truncate mt-0.5">
                    Sign out of your account safely
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-red-400 shrink-0" />
            </button>

            <div className="pt-4">
              <button
                type="button"
                role="menuitem"
                onClick={openDeleteAccountFlow}
                className="w-full bg-white rounded-[12px] border border-red-200 hover:bg-red-50/60 px-4 py-3.5 min-h-[64px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer shadow-2xs"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display font-bold text-sm sm:text-[15px] text-red-600 truncate">
                      Permanently Delete Account
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      Permanently delete your account and data
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-red-400 shrink-0" />
              </button>
              <p className="text-xs text-slate-500 mt-1.5 px-1">
                This action cannot be undone.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => openSubSection('menu')}
            className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs sm:text-sm font-bold text-slate-800 cursor-pointer transition-colors shadow-2xs"
          >
            <ArrowLeft className="w-4 h-4 text-[#0B5ED7]" />
            <span>Back to Account</span>
          </button>
          <span className="text-xs sm:text-sm font-bold text-slate-700 truncate">
            {sectionLabels[activeSection]}
          </span>
        </div>
      )}

      {/* SECTION: My Wallet Balance + Add Money + Transaction History */}
      {activeSection === 'wallet' && (
        <BuyerWalletHeroAndLedger
          ordersCount={orders.length}
          addressesCount={addressesCount}
          wishlistCount={wishlist.length}
          onJumpSection={(sec) => {
            openSubSection(sec);
          }}
        />
      )}

      {/* SECTION 4: My Orders with Live 6-Stage Tracking, Delivered Item Reviews & 7-Day Returns */}
      {activeSection === 'orders' && (() => {
        const displayedOrders = safeArray(mergeDisplayOrders(orders, demoOrders, demoSessionOrders, demoMode));
        const displayedSellerOrders = safeArray(mergeDisplaySellerOrders(sellerOrders, demoSellerOrders, demoMode));
        return (
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
          <div className="font-display font-bold text-base text-slate-900">
            My Orders &amp; Live Tracking ({displayedOrders.length})
          </div>
          <span className="text-xs text-slate-500">
            Live updates from sellers &amp; courier partners
          </span>
        </div>

        {displayedOrders.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500">
            You have not placed any orders yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {displayedOrders.map((o) => {
              const isDemoOrd = isDemoOrderRecord(o);
              const relatedSOs = displayedSellerOrders.filter((so) => so.orderId === o.id);
              const effectiveStatus = getEffectiveOrderStatus(o, relatedSOs);
              const trackingSO = relatedSOs.find((so) => so.trackingNumber) || relatedSOs[0];
              const isDelivered = effectiveStatus === 'delivered';
              const canConfirmReceived =
                !isDemoOrd &&
                (effectiveStatus === 'shipped' || effectiveStatus === 'out_for_delivery') &&
                (relatedSOs.some(
                  (so) =>
                    so.fulfillmentStatus === 'shipped' ||
                    so.fulfillmentStatus === 'out_for_delivery',
                ) ||
                  o.orderStatus === 'shipped' ||
                  o.orderStatus === 'out_for_delivery');
              const canEasyReturn =
                !isDemoOrd &&
                isDelivered &&
                o.easyReturn !== false &&
                isWithinSevenDays(trackingSO?.updatedAt || o.updatedAt || o.createdAt);

              return (
                <div key={o.id} className="p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-slate-900">{o.id}</span>
                        {isDemoOrd && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-black uppercase">
                            DEMO
                          </span>
                        )}
                        <span className="text-xs font-bold text-[#0B5ED7]">
                          {getOrderStatusLabel(effectiveStatus)}
                        </span>
                        {(() => {
                          const effPayStatus = getEffectivePaymentStatus(o, relatedSOs);
                          const pBadge = getOrderPaymentStatusBadge(effPayStatus, o.paymentMethod);
                          return (
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${pBadge.className}`}
                            >
                              Payment: {pBadge.label}
                            </span>
                          );
                        })()}
                      </div>
                      <div className="text-xs text-slate-500">
                        {o.createdAt ? new Date(o.createdAt).toLocaleDateString() : ''} ·{' '}
                        {o.city}{o.country ? `, ${o.country}` : ''} ·{' '}
                        <span className="uppercase">{String(o.paymentMethod || 'cod').replace(/_/g, ' ')}</span>
                        {(o.tid || o.paymentTid) && (
                          <>
                            {' '}· <span className="font-mono">TID: {o.tid || o.paymentTid}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-display font-extrabold text-base text-slate-900 tabular-nums">
                        {formatPrice(o.grandTotal, currency)}
                      </div>
                      {canConfirmReceived && (
                        <button
                          type="button"
                          disabled={confirmingOrderId === o.id}
                          onClick={() => setReceiveConfirmTarget({ order: o, relatedSOs })}
                          className="mt-1.5 inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {confirmingOrderId === o.id ? 'Confirming...' : 'Order Received'}
                        </button>
                      )}
                      {canEasyReturn && (
                        <button
                          type="button"
                          onClick={() => {
                            setDisputeOrderId(o.id);
                            document.getElementById('return-refund-form')?.scrollIntoView({ behavior: 'smooth' });
                          }}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Request 7-Day Return
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 6-Step Tracking Timeline */}
                  <div className="rounded-xl bg-slate-50/80 border border-slate-100 p-3.5">
                    <OrderStatusTimeline
                      status={effectiveStatus}
                      courierName={trackingSO?.courierName}
                      trackingNumber={trackingSO?.trackingNumber}
                      easyReturn={o.easyReturn !== false}
                    />
                  </div>

                  {/* Ordered Items + Post-Delivery 1-5 Star Review */}
                  {safeArray(o.items).length > 0 && (
                    <div className="space-y-2">
                      {safeArray(o.items).map((item) => {
                        const existingRev = myReviews.find(
                          (r) =>
                            r.productId === item.productId &&
                            (r.orderId === o.id || !r.orderId),
                        );
                        return (
                          <div
                            key={`${o.id}-${item.productId}-${item.variant || ''}`}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-2.5"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-11 h-11 rounded-lg border border-slate-100 bg-white p-1 shrink-0">
                                <ProductVisual
                                  imageUrl={item.imageUrl}
                                  visualKey={item.visualKey}
                                  title={item.title}
                                />
                              </div>
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => navigate('product', { productId: item.productId })}
                                  className="text-xs font-semibold text-slate-900 hover:text-[#0B5ED7] text-left truncate block max-w-[260px] sm:max-w-[380px] cursor-pointer"
                                >
                                  {item.title}
                                </button>
                                <div className="text-[11px] text-slate-500 tabular-nums">
                                  Qty {item.quantity} · {formatPrice(item.price, currency)}
                                  {item.variant ? ` · ${item.variant}` : ''}
                                </div>
                              </div>
                            </div>

                            {isDelivered && !isDemoOrd && (
                              <div className="shrink-0">
                                {existingRev ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                    <Check className="w-3.5 h-3.5" />
                                    Reviewed ({existingRev.rating}★)
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewTarget({ order: o, item });
                                      setReviewRating(5);
                                      setReviewComment('');
                                    }}
                                    className="h-8 px-3 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Star className="w-3 h-3 fill-white" />
                                    Rate &amp; Review
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
        );
      })()}

      {/* Confirm Order Received Modal */}
      {receiveConfirmTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900">
                  Confirm Order Received
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Order <span className="font-mono font-semibold text-slate-800">{receiveConfirmTarget.order.id}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiveConfirmTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Have you received this parcel in good condition? Confirming will mark the order status as{' '}
              <strong className="text-emerald-700">Delivered</strong> and unlock reviews and 7-day return requests.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReceiveConfirmTarget(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Not Yet
              </button>
              <button
                type="button"
                disabled={confirmingOrderId === receiveConfirmTarget.order.id}
                onClick={() =>
                  void handleConfirmOrderReceived(
                    receiveConfirmTarget.order,
                    receiveConfirmTarget.relatedSOs,
                  )
                }
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                {confirmingOrderId === receiveConfirmTarget.order.id
                  ? 'Confirming...'
                  : 'Yes, Order Received'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Review Modal for Delivered Items */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={submitOrderItemReview}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display font-extrabold text-base text-slate-900">
                  Rate &amp; Review Product
                </h3>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {reviewTarget.item.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">Your Rating</div>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReviewRating(star)}
                    className="p-1 cursor-pointer"
                    aria-label={`Rate ${star} stars`}
                  >
                    <Star
                      className={`w-6 h-6 ${
                        star <= reviewRating ? 'text-amber-400 fill-amber-400' : 'text-slate-300'
                      }`}
                    />
                  </button>
                ))}
                <span className="ml-2 text-xs font-bold text-slate-700">{reviewRating} / 5</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Review Comment *
              </label>
              <textarea
                required
                maxLength={1000}
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share quality, packaging, and delivery feedback..."
                className="w-full p-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReview}
                className="h-9 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {submittingReview ? 'Submitting...' : 'Submit Review'}
              </button>
            </div>
          </form>
        </div>
      )}

      {activeSection === 'orders' && orders.length > 0 && (
        <form
          id="return-refund-form"
          onSubmit={submitReturn}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-emerald-600" />
              7 Days Easy Return / Refund Request
            </h2>
            <span className="text-xs text-slate-500">
              Select your delivered order to submit a return or refund request
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              required
              value={disputeOrderId}
              onChange={(e) => setDisputeOrderId(e.target.value)}
              className="h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white"
            >
              <option value="">Select Order...</option>
              {safeArray(orders).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.id} — {formatPrice(o.grandTotal, currency)} ({getOrderStatusLabel(getEffectiveOrderStatus(o, safeArray(sellerOrders).filter((so) => so.orderId === o.id)))})
                </option>
              ))}
            </select>
            <input
              required
              maxLength={1000}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Describe reason for return or issue..."
              className="h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <button type="submit" className="h-9 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer">
            Submit Return Request
          </button>
        </form>
      )}

      {/* SECTION 3: Wishlist / Saved Items */}
      {activeSection === 'wishlist' && <BuyerWishlistSection />}
      {activeSection === 'my-requests' && <BuyerMyRequestsSection />}

      {/* SECTION 5: Buyer Chat History */}
      {activeSection === 'messages' && (
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="p-4 border-b border-slate-100 font-display font-bold text-base text-slate-900 flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#0B5ED7]" />
          My Messages ({chats.length})
        </div>
        {safeArray(chats).length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            No conversations yet. Visit any seller store and click &quot;Chat Here&quot; to start chatting.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {safeArray(chats).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveChat(c)}
                className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer ${
                  activeChat?.id === c.id ? 'bg-blue-50/70' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-slate-900 truncate">{c.sellerName}</div>
                  <div className="text-xs text-slate-500 truncate">{c.lastMessage}</div>
                </div>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {c.updatedAt ? new Date(c.updatedAt).toLocaleDateString() : ''}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      )}

      {activeChat && (
        <SellerChatBox
          chatId={activeChat.id}
          currentUserId={firebaseUser.uid}
          currentUserName={userProfile?.displayName || firebaseUser.displayName || firebaseUser.email || 'Buyer'}
          buyerId={activeChat.buyerId}
          buyerName={activeChat.buyerName}
          sellerId={activeChat.sellerId}
          sellerOwnerId={activeChat.sellerOwnerId}
          sellerName={activeChat.sellerName}
          title={`Chat with ${activeChat.sellerName}`}
          onClose={() => setActiveChat(null)}
        />
      )}

      {/* SECTION: My Profile Settings */}
      {activeSection === 'profile' && (
        <div className="space-y-5">
          <BuyerProfileSettingsSection />

          <div id="profile-addresses">
            <BuyerAddressesSection onCountChange={setAddressesCount} />
          </div>
        </div>
      )}

      {/* SECTION: Saved Addresses */}
      {activeSection === 'addresses' && (
        <BuyerAddressesSection onCountChange={setAddressesCount} />
      )}

      {/* SECTION: Payment Methods */}
      {activeSection === 'payment-methods' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#0B5ED7] flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-base text-slate-900">
                  ABBASIHUB Buyer Wallet
                </h2>
                <p className="text-xs text-slate-500">
                  Pay instantly at checkout or add balance via JazzCash, Easypaisa &amp; Bank Transfer.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openSubSection('wallet')}
              className="h-9 px-4 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold cursor-pointer shrink-0 transition-colors"
            >
              Manage Wallet Balance
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#0B5ED7]" />
                Checkout Payment Methods ({country})
              </div>
              <button
                type="button"
                onClick={() => navigate('settings')}
                className="text-xs font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
              >
                Change Region
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {safeArray(availablePaymentOptions).map((opt) => (
                <div key={opt.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900">{opt.label}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{opt.description}</div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold shrink-0 ${
                      opt.badgeTone === 'active'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : opt.badgeTone === 'coming_soon'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                    }`}
                  >
                    {opt.badgeText}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {safeArray(manualAccountMethods).length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
              <div className="p-4 border-b border-slate-100 font-display font-bold text-base text-slate-900">
                Verified Merchant Accounts
              </div>
              <div className="divide-y divide-slate-100">
                {safeArray(manualAccountMethods).map((method) => (
                  <div key={method.id} className="p-4 space-y-1 text-xs">
                    <div className="font-bold text-sm text-slate-900">
                      {method.label}{method.bankName ? ` — ${method.bankName}` : ''}
                    </div>
                    {method.accountTitle && (
                      <div className="text-slate-600">Title: {method.accountTitle}</div>
                    )}
                    <div className="font-mono text-slate-800">Account: {method.accountNumber}</div>
                    {method.iban && <div className="font-mono text-slate-700">IBAN: {method.iban}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION: Buyer Notifications */}
      {activeSection === 'notifications' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-blue-50 text-[#0B5ED7] flex items-center justify-center shrink-0">
                {notificationsEnabled ? <Bell className="w-5 h-5" /> : <BellOff className="w-5 h-5 text-slate-400" />}
              </div>
              <div className="min-w-0">
                <div className="font-display font-bold text-sm text-slate-900">
                  Order &amp; Wallet Alerts
                </div>
                <div className="text-xs text-slate-500 truncate">
                  {notificationsEnabled
                    ? 'Order tracking and payment alerts are enabled'
                    : 'Notifications are muted'}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notificationsEnabled}
              onClick={toggleNotifications}
              className={`w-12 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                notificationsEnabled ? 'bg-[#0B5ED7]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  notificationsEnabled ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#0B5ED7]" />
                Notifications ({notificationsList.length})
              </div>
              {unreadNotificationsCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-xs font-bold tabular-nums">
                  {unreadNotificationsCount} unread
                </span>
              )}
            </div>
            {safeArray(notificationsList).length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No notifications yet. Order updates, refunds, and wallet alerts will appear here.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {safeArray(notificationsList).map((n) => (
                  <div
                    key={n.id}
                    className={`p-4 flex items-start justify-between gap-3 ${
                      n.read ? 'bg-white' : 'bg-blue-50/40'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        {!n.read && (
                          <span className="w-2 h-2 rounded-full bg-[#0B5ED7] shrink-0" />
                        )}
                        <span className="font-semibold text-sm text-slate-900">{n.title}</span>
                      </div>
                      <p className="text-xs text-slate-600">{n.message}</p>
                      <div className="text-[11px] text-slate-400">
                        {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
                      </div>
                    </div>
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => void markNotificationRead(n.id)}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 shrink-0 cursor-pointer"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirm Logout Dialog */}
      {logoutConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                  <LogOut className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display font-extrabold text-base text-slate-900">
                    Logout
                  </h3>
                  <p className="text-xs text-slate-500 truncate max-w-[210px]">
                    {firebaseUser.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => setLogoutConfirmOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-700">
              Are you sure you want to logout?
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => setLogoutConfirmOpen(false)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                No
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void handleLogout()}
                className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {loggingOut ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Logging out...
                  </>
                ) : (
                  'Yes'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete My Account 2-Step Modal (reuses deleteMyAccount) */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display font-extrabold text-base text-slate-900">
                    {deleteStep === 1
                      ? 'Are you sure? This cannot be undone'
                      : 'Final Confirmation — Delete Account?'}
                  </h3>
                  <p className="text-xs text-slate-500 truncate max-w-[240px]">
                    {firebaseUser.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setDeleteModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {deleteStep === 1 ? (
              <>
                <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-800 space-y-1.5">
                  <div className="font-bold">Step 1 of 2 — This action cannot be undone:</div>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>Your Firebase Auth account &amp; Firestore profile will be permanently deleted.</li>
                    <li>Any seller store and products you listed will be removed.</li>
                    <li>Your past orders will remain in records as &quot;Deleted User&quot;.</li>
                    <li>Your Gmail will be freed to register again anytime.</li>
                  </ul>
                </div>

                {!safeArray(firebaseUser.providerData).some((p) => p.providerId === 'google.com') &&
                  safeArray(firebaseUser.providerData).some((p) => p.providerId === 'password') && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Confirm Your Password
                      </label>
                      <input
                        type="password"
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        placeholder="Enter account password"
                        className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-red-500"
                      />
                    </div>
                  )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Type <span className="font-mono font-bold text-red-600">CONFIRM</span> to proceed
                  </label>
                  <input
                    type="text"
                    value={deleteConfirmText}
                    onChange={(e) => {
                      setDeleteConfirmText(e.target.value);
                      if (deleteError) setDeleteError('');
                    }}
                    placeholder="Type CONFIRM"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-red-500"
                  />
                </div>

                {deleteError && (
                  <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                    {deleteError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDeleteModalOpen(false)}
                    className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const needsPassword =
                        !safeArray(firebaseUser.providerData).some((p) => p.providerId === 'google.com') &&
                        safeArray(firebaseUser.providerData).some((p) => p.providerId === 'password');
                      if (needsPassword && !deletePassword.trim()) {
                        setDeleteError('Please enter your account password to continue.');
                        return;
                      }
                      if (deleteConfirmText.trim().toUpperCase() !== 'CONFIRM') {
                        setDeleteError('Please type CONFIRM to proceed to final confirmation.');
                        return;
                      }
                      setDeleteError('');
                      setDeleteStep(2);
                    }}
                    className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Continue
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-800 space-y-1.5">
                  <div className="font-bold">Step 2 of 2 — Final Confirmation</div>
                  <p>
                    Are you completely sure you want to permanently delete <strong>{firebaseUser.email}</strong> from Firebase Auth and Firestore? This cannot be undone.
                  </p>
                </div>

                {deleteError && (
                  <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                    {deleteError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={deletingAccount}
                    onClick={() => {
                      setDeleteError('');
                      setDeleteStep(1);
                    }}
                    className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={deletingAccount}
                    onClick={async () => {
                      if (isAdmin || userProfile?.role === 'super_admin') {
                        setDeleteError('Super Admin accounts cannot be deleted from Buyer Wallet.');
                        return;
                      }
                      setDeleteError('');
                      setDeletingAccount(true);
                      try {
                        await deleteMyAccount(deletePassword || undefined);
                        setDeleteModalOpen(false);
                      } catch (err) {
                        const msg =
                          err instanceof Error
                            ? err.message
                            : 'Could not delete account. Please sign in again and retry.';
                        setDeleteError(msg);
                        showToast(msg, 'error');
                      } finally {
                        setDeletingAccount(false);
                      }
                    }}
                    className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {deletingAccount ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Deleting...
                      </>
                    ) : (
                      <>
                        <Trash2 className="w-3.5 h-3.5" />
                        Yes, Permanently Delete
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const WishlistPage: React.FC = () => {
  const { wishlist, products, navigate } = useMarketplace();
  const safeWishlist = safeArray<string>(wishlist);
  const saved = safeArray(products).filter((p) => safeWishlist.includes(p.id));

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <h1 className="font-display font-extrabold text-2xl text-slate-900 flex items-center gap-2">
        <Heart className="w-6 h-6 text-red-500" />
        My Wishlist ({saved.length})
      </h1>
      {saved.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <p className="text-slate-600 mb-4">Your wishlist is empty.</p>
          <button onClick={() => navigate('home')} className="h-10 px-5 rounded-lg bg-[#0B5ED7] text-white text-sm font-semibold cursor-pointer">
            Explore Products
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {saved.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      )}
    </div>
  );
};

export const ComparePage: React.FC = () => {
  const { compareList, products, currency, toggleCompare, clearCompare, addToCart, navigate } = useMarketplace();
  const safeCompare = safeArray<string>(compareList);
  const items = safeArray(products).filter((p) => safeCompare.includes(p.id));

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="font-display font-extrabold text-2xl text-slate-900 flex items-center gap-2">
          <GitCompareArrows className="w-6 h-6 text-[#0B5ED7]" />
          Compare Products ({items.length})
        </h1>
        {items.length > 0 && (
          <button onClick={clearCompare} className="text-xs font-semibold text-red-600 hover:underline cursor-pointer">
            Clear All
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <p className="text-slate-600 mb-4">Click the compare icon on any product page to compare up to 4 items side by side.</p>
          <button onClick={() => navigate('category', { categoryId: 'all' })} className="h-10 px-5 rounded-lg bg-[#0B5ED7] text-white text-sm font-semibold cursor-pointer">
            Browse Catalog
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-x-auto">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="p-4 font-semibold text-slate-500 w-36">Product</td>
                {items.map((p) => (
                  <td key={p.id} className="p-4 min-w-[200px] align-top">
                    <div className="h-32 mb-2">
                      <ProductVisual imageUrl={getMainProductImage(p)} visualKey={p.visualKey} title={p.title} />
                    </div>
                    <div className="font-bold text-slate-900 mb-2">{p.title}</div>
                    <div className="flex gap-2">
                      <button onClick={() => addToCart(p, 1)} className="px-3 py-1.5 rounded bg-[#0B5ED7] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer">
                        <ShoppingCart className="w-3 h-3" /> Add
                      </button>
                      <button onClick={() => toggleCompare(p.id)} className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                ))}
              </tr>
              <tr><td className="p-4 font-semibold text-slate-500">Price</td>{items.map((p) => <td key={p.id} className="p-4 font-bold text-[#0B5ED7] tabular-nums">{formatPrice(p.price, currency)}</td>)}</tr>
              <tr><td className="p-4 font-semibold text-slate-500">Brand</td>{items.map((p) => <td key={p.id} className="p-4">{p.brand}</td>)}</tr>
              <tr><td className="p-4 font-semibold text-slate-500">Seller</td>{items.map((p) => <td key={p.id} className="p-4">{p.sellerName}</td>)}</tr>
              <tr><td className="p-4 font-semibold text-slate-500">Rating</td>{items.map((p) => <td key={p.id} className="p-4 tabular-nums">{(p.reviewCount ?? 0) > 0 ? (Number(p.rating) || 0).toFixed(1) : '0.0'} ({p.reviewCount ?? 0})</td>)}</tr>
              <tr><td className="p-4 font-semibold text-slate-500">Stock</td>{items.map((p) => <td key={p.id} className="p-4 tabular-nums">{p.stock ?? 0} units</td>)}</tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const TrackOrderPage: React.FC = () => {
  const {
    firebaseUser,
    currency,
    demoMode,
    fbaEnabled,
    demoOrders,
    demoSellerOrders,
    demoSessionOrders,
    showToast,
    recalculateSellerBadge,
  } = useMarketplace();
  const [orderId, setOrderId] = useState('');
  const [orders, setOrders] = useState<MarketplaceOrder[]>([]);
  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [searched, setSearched] = useState(false);
  const [confirmingReceipt, setConfirmingReceipt] = useState(false);

  const handleTrackOrderReceived = async (
    order: MarketplaceOrder,
    soList: SellerOrder[],
  ) => {
    if (!firebaseUser || order.buyerId !== firebaseUser.uid || isDemoOrderRecord(order)) return;
    setConfirmingReceipt(true);
    try {
      const nowIso = new Date().toISOString();
      const shippedSOs = soList.filter(
        (so) =>
          so.fulfillmentStatus === 'shipped' ||
          so.fulfillmentStatus === 'out_for_delivery',
      );
      const isParentCod = String(order.paymentMethod || '').toLowerCase() === 'cod';
      const batch = writeBatch(db);

      for (const so of shippedSOs) {
        const isCodSo = isParentCod || String(so.paymentMethod || '').toLowerCase() === 'cod';
        const netAmt = Math.max(0, Math.round((Number(so.sellerNetAmount) || 0) * 100) / 100);
        const soUpdate: Record<string, unknown> = {
          fulfillmentStatus: 'delivered',
          updatedAt: nowIso,
        };
        if (isCodSo) {
          soUpdate.paymentStatus = 'paid';
          const walletPolicy = getFulfillmentWalletPolicy({
            fulfillmentMode: so.fulfillmentMode || order.fulfillmentMode,
            fbaEnabled,
            paymentMethod: so.paymentMethod || order.paymentMethod,
            sellerNetAmount: netAmt,
          });
          if (!so.sellerWalletCredited && netAmt > 0 && so.sellerOwnerId) {
            soUpdate.sellerWalletCredited = true;
            soUpdate.sellerWalletCreditedAt = nowIso;
            batch.update(doc(db, 'users', so.sellerOwnerId), {
              sellerWalletBalance: increment(netAmt),
              lastCreditedSellerOrderId: so.id,
              updatedAt: nowIso,
            });
            batch.set(doc(db, 'wallet_transactions', `WTX-EARN-${so.id}`), {
              id: `WTX-EARN-${so.id}`,
              sellerOrderId: so.id,
              orderId: so.orderId,
              userId: so.sellerOwnerId,
              walletType: 'seller',
              type: 'seller_earning',
              amount: netAmt,
              method: walletPolicy.walletTransactionMethod,
              note:
                walletPolicy.effectiveMode === 'FBA'
                  ? `AbbasiHub Fulfilled (FBA) settlement for delivered order #${so.orderId}`
                  : `COD payment received for delivered order #${so.orderId}`,
              status: 'completed',
              createdAt: nowIso,
            });
          }
        }
        batch.update(doc(db, 'sellerOrders', so.id), soUpdate);
      }

      const shippedIds = new Set(shippedSOs.map((so) => so.id));
      const allNonCancelledDelivered =
        soList.length > 0 &&
        soList.every(
          (so) =>
            so.fulfillmentStatus === 'cancelled' ||
            so.fulfillmentStatus === 'delivered' ||
            shippedIds.has(so.id),
        );
      const shouldUpdateParentOrder =
        allNonCancelledDelivered ||
        (soList.length === 0 &&
          (order.orderStatus === 'shipped' || order.orderStatus === 'out_for_delivery'));

      if (shouldUpdateParentOrder) {
        const orderUpdate: Record<string, unknown> = {
          orderStatus: 'delivered',
          updatedAt: nowIso,
        };
        if (isParentCod && order.paymentStatus !== 'paid') {
          orderUpdate.paymentStatus = 'paid';
        }
        if (
          order.orderStatus !== 'shipped' &&
          order.orderStatus !== 'out_for_delivery' &&
          shippedSOs.length > 0
        ) {
          orderUpdate.confirmedSellerOrderId = shippedSOs[0].id;
        }
        batch.update(doc(db, 'orders', order.id), orderUpdate);
      }

      if (shippedSOs.length > 0 || shouldUpdateParentOrder) {
        await batch.commit();
        for (const so of shippedSOs) {
          void recalculateSellerBadge(so.sellerId);
        }
      }
      showToast(
        isParentCod
          ? 'Order marked as Delivered & COD payment updated to Paid!'
          : 'Order marked as Delivered!',
        'success',
      );
    } catch {
      showToast('Could not confirm delivery right now. Please try again.', 'error');
    } finally {
      setConfirmingReceipt(false);
    }
  };

  useEffect(() => {
    if (!firebaseUser) {
      setOrders([]);
      setSellerOrders([]);
      return;
    }

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), where('buyerId', '==', firebaseUser.uid), limit(40)),
      (snap) => {
        setOrders(snap.docs.map((d) => d.data() as MarketplaceOrder));
      },
      () => setOrders([]),
    );

    const unsubSellerOrders = onSnapshot(
      query(collection(db, 'sellerOrders'), where('buyerId', '==', firebaseUser.uid), limit(80)),
      (snap) => {
        setSellerOrders(snap.docs.map((d) => d.data() as SellerOrder));
      },
      () => setSellerOrders([]),
    );

    return () => {
      unsubOrders();
      unsubSellerOrders();
    };
  }, [firebaseUser]);

  const displayedOrders = safeArray(mergeDisplayOrders(orders, demoOrders, demoSessionOrders, demoMode));
  const displayedSellerOrders = safeArray(mergeDisplaySellerOrders(sellerOrders, demoSellerOrders, demoMode));

  const trimmedQuery = orderId.trim().toLowerCase();
  const result = trimmedQuery
    ? displayedOrders.find((o) => o.id.toLowerCase() === trimmedQuery) || null
    : null;

  const relatedSOs = result ? displayedSellerOrders.filter((so) => so.orderId === result.id) : [];
  const effectiveStatus = result ? getEffectiveOrderStatus(result, relatedSOs) : '';
  const trackingSO = relatedSOs.find((so) => so.trackingNumber) || relatedSOs[0];

  const handleTrack = (e: React.FormEvent) => {
    e.preventDefault();
    setSearched(true);
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-5">
        <div className="text-center">
          <PackageSearch className="w-10 h-10 text-[#0B5ED7] mx-auto mb-2" />
          <h1 className="font-display font-extrabold text-2xl text-slate-900">Track Your Order</h1>
          <p className="text-sm text-slate-500 mt-1">
            Enter your ABBASIHUB Order ID (e.g. {demoMode ? 'ORD-DEMO-1001 or ORD-173...' : 'ORD-173...'})
          </p>
        </div>
        <form onSubmit={handleTrack} className="flex gap-2">
          <input
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            placeholder="Order ID"
            className="flex-1 h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
          />
          <button type="submit" className="h-10 px-5 rounded-lg bg-[#0B5ED7] text-white text-sm font-semibold cursor-pointer">
            Track
          </button>
        </form>

        {(firebaseUser || demoMode) && displayedOrders.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{demoMode ? 'Recent & Demo:' : 'Recent:'}</span>
            {displayedOrders.slice(0, 6).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => {
                  setOrderId(o.id);
                  setSearched(true);
                }}
                className="font-mono text-[#0B5ED7] hover:underline cursor-pointer"
              >
                {o.id}
              </button>
            ))}
          </div>
        )}

        {searched && !firebaseUser && !demoMode && (
          <div className="text-xs text-amber-700 bg-amber-50 p-3 rounded-lg">
            Please sign in with Google to view your private order tracking records.
          </div>
        )}
        {searched && (firebaseUser || demoMode) && !result && (
          <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg">
            No order found with that ID.
          </div>
        )}
        {result && (
          <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4 text-sm">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <div className="font-bold text-slate-900 font-mono flex items-center gap-2">
                  <span>{result.id}</span>
                  {isDemoOrderRecord(result) && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-black uppercase">
                      DEMO ORDER
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  {result.city}{result.country ? `, ${result.country}` : ''} · Total:{' '}
                  <strong className="tabular-nums text-slate-900">{formatPrice(result.grandTotal, currency)}</strong>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className="text-xs font-bold text-[#0B5ED7]">
                  {getOrderStatusLabel(effectiveStatus)}
                </span>
                {(() => {
                  const effPayStatus = getEffectivePaymentStatus(result, relatedSOs);
                  const pBadge = getOrderPaymentStatusBadge(effPayStatus, result.paymentMethod);
                  return (
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${pBadge.className}`}
                    >
                      Payment: {pBadge.label}
                    </span>
                  );
                })()}
              </div>
            </div>

            <OrderStatusTimeline
              status={effectiveStatus}
              courierName={trackingSO?.courierName}
              trackingNumber={trackingSO?.trackingNumber}
              easyReturn={result.easyReturn !== false}
            />

            {firebaseUser &&
              !isDemoOrderRecord(result) &&
              result.buyerId === firebaseUser.uid &&
              (effectiveStatus === 'shipped' || effectiveStatus === 'out_for_delivery') && (
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs text-slate-600">
                    Already received this parcel?
                  </span>
                  <button
                    type="button"
                    disabled={confirmingReceipt}
                    onClick={() => void handleTrackOrderReceived(result, relatedSOs)}
                    className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {confirmingReceipt ? 'Confirming...' : 'Order Received'}
                  </button>
                </div>
              )}
          </div>
        )}
      </div>
    </div>
  );
};

export const SupportPage: React.FC = () => {
  const { config } = useSiteConfig();
  const supportEmail = resolveSupportEmail(config.footer.email);
  const whatsappUrl = buildWhatsAppSupportUrl(config.footer.whatsapp || config.footer.phone);

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    const timer = window.setTimeout(() => {
      const target = document.getElementById(hash);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="bg-gradient-to-r from-[#0B1F3A] to-[#0B5ED7] rounded-2xl p-6 sm:p-8 text-white">
        <h1 className="font-display font-extrabold text-2xl sm:text-3xl mb-1.5">
          Help Center &amp; Customer Support
        </h1>
        <p className="text-sm text-blue-100 max-w-2xl">
          Contact ABBASIHUB support directly without logging in, or review buyer protection, returns, FAQs, and marketplace policies.
        </p>
      </div>

      {/* Quick Contact Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2 font-display font-bold text-slate-900">
            <Mail className="w-5 h-5 text-[#0B5ED7]" /> Email Support
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            For order confirmation, account inquiries, or marketplace assistance anywhere in Pakistan, email our official support inbox.
          </p>
          <a
            href={`mailto:${supportEmail}?subject=${encodeURIComponent('ABBASIHUB Marketplace Support')}`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold transition-colors break-all"
          >
            <Mail className="w-4 h-4 shrink-0" />
            {supportEmail}
          </a>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2 font-display font-bold text-slate-900">
            <MessageSquare className="w-5 h-5 text-emerald-600" /> WhatsApp Customer Support
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Prefer instant messaging? Chat with our customer support team on WhatsApp for quick help with delivery and orders.
          </p>
          {whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              Chat on WhatsApp
            </a>
          ) : (
            <span className="inline-flex text-xs text-slate-500">WhatsApp number not configured</span>
          )}
        </div>
      </div>

      {/* Direct Customer Support Form (No login required) */}
      <section id="contact-support" className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 scroll-mt-24 space-y-4">
        <div>
          <h2 className="font-display font-bold text-lg text-slate-900">Send Us a Message</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Messages are sent directly to{' '}
            <a href={`mailto:${supportEmail}`} className="text-[#0B5ED7] font-semibold hover:underline">
              {supportEmail}
            </a>{' '}
            with your email set as Reply-To. No account is required.
          </p>
        </div>
        <SupportContactForm variant="light" />
      </section>

      {/* Buyer Protection & Returns */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section id="buyer-protection" className="bg-white rounded-xl border border-slate-200 p-5 space-y-2 scroll-mt-24">
          <div className="flex items-center gap-2 font-display font-bold text-slate-900">
            <ShieldCheck className="w-5 h-5 text-[#0B5ED7]" /> Buyer Protection
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Shop confidently on ABBASIHUB. Orders are protected against damaged, defective, or incorrect items. Keep your order ID handy if you need assistance.
          </p>
        </section>

        <section id="returns" className="bg-white rounded-xl border border-slate-200 p-5 space-y-2 scroll-mt-24">
          <div className="flex items-center gap-2 font-display font-bold text-slate-900">
            <RotateCcw className="w-5 h-5 text-[#0B5ED7]" /> Returns &amp; Refunds
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Eligible products qualify for a 7-day return or replacement window if received damaged, defective, or different from the listing. Request returns from My Orders or contact support above.
          </p>
        </section>
      </div>

      {/* FAQs */}
      <section id="faqs" className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 scroll-mt-24 space-y-4">
        <h2 className="font-display font-bold text-lg text-slate-900">Frequently Asked Questions</h2>
        <div className="divide-y divide-slate-200 text-sm">
          <div className="py-3 first:pt-0">
            <h3 className="font-semibold text-slate-900">How do I track my order?</h3>
            <p className="text-slate-600 mt-1">Open Track Order from the footer or menu and enter your order number to check live fulfillment status.</p>
          </div>
          <div className="py-3">
            <h3 className="font-semibold text-slate-900">Do I need an account to contact customer support?</h3>
            <p className="text-slate-600 mt-1">No. Anyone can submit the support form above, email {supportEmail}, or message us on WhatsApp.</p>
          </div>
          <div className="py-3 last:pb-0">
            <h3 className="font-semibold text-slate-900">Which payment methods are supported?</h3>
            <p className="text-slate-600 mt-1">Depending on your region, ABBASIHUB supports Cash on Delivery, JazzCash, Easypaisa, Bank Transfer, and Wallet payments.</p>
          </div>
        </div>
      </section>

      {/* Policies */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section id="privacy-policy" className="bg-white rounded-xl border border-slate-200 p-5 space-y-1.5 scroll-mt-24">
          <h3 className="font-display font-bold text-slate-900">Privacy Policy</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            We collect only the details needed to process orders, communicate delivery updates, and respond to customer support inquiries. Contact emails are never sold to third parties.
          </p>
        </section>

        <section id="terms" className="bg-white rounded-xl border border-slate-200 p-5 space-y-1.5 scroll-mt-24">
          <h3 className="font-display font-bold text-slate-900">Terms &amp; Conditions</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Buyers and verified sellers agree to provide accurate contact, delivery, and product information. Fraudulent orders or policy violations may result in account suspension.
          </p>
        </section>

        <section id="shipping-policy" className="bg-white rounded-xl border border-slate-200 p-5 space-y-1.5 scroll-mt-24">
          <h3 className="font-display font-bold text-slate-900">Shipping Policy</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Orders are dispatched by individual sellers across Pakistan. Estimated delivery times and fees are shown at checkout based on your city and seller store.
          </p>
        </section>

        <section id="refund-policy" className="bg-white rounded-xl border border-slate-200 p-5 space-y-1.5 scroll-mt-24">
          <h3 className="font-display font-bold text-slate-900">Refund &amp; Return Policy</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Approved refunds are returned via original payment method or Buyer Wallet after inspection. Reach us within 7 days of delivery with clear photos of any issue.
          </p>
        </section>
      </div>
    </div>
  );
};
