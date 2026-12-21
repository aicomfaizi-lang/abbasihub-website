import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  Clock,
  GitCompareArrows,
  Heart,
  Loader2,
  LogOut,
  MessageCircle,
  MessageSquare,
  PackageSearch,
  RotateCcw,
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
import { db, WHATSAPP_ORDER_NUMBER } from '../lib/firebase';
import { buildWhatsAppOrderUrl, formatPrice } from '../data/catalog';
import { getMainProductImage } from '../lib/productImages';
import {
  getEffectiveOrderStatus,
  getOrderStatusLabel,
  isWithinSevenDays,
} from '../lib/orderTracking';
import {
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
import { OrderStatusTimeline } from '../components/OrderStatusTimeline';
import { ModeSwitcherToggle } from '../components/ModeSwitcherToggle';
import {
  BuyerAddressesSection,
  BuyerProfileSettingsSection,
  BuyerWalletHeroAndLedger,
  BuyerWishlistSection,
} from '../components/BuyerWalletSections';
import { getOrderPaymentStatusBadge } from '../lib/manualPayments';

type WalletSection = 'menu' | 'profile' | 'wallet' | 'wishlist' | 'orders' | 'messages';

export const AccountPage: React.FC = () => {
  const { firebaseUser, userProfile, isAdmin, isDualRole, hasSellerRole, sellerStatus, switchMode, wishlist, loginWithGoogle, logout, deleteMyAccount, navigate, currency, showToast } = useMarketplace();
  const { config } = useSiteConfig();
  const [activeSection, setActiveSection] = useState<WalletSection>('menu');
  const [addressesCount, setAddressesCount] = useState(0);
  const [orders, setOrders] = useState<MarketplaceOrder[]>([]);
  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [myReviews, setMyReviews] = useState<ProductReview[]>([]);
  const [chats, setChats] = useState<ChatThread[]>([]);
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

  useEffect(() => {
    if (!firebaseUser) {
      setOrders([]);
      setSellerOrders([]);
      setMyReviews([]);
      setChats([]);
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

    return () => {
      unsubOrders();
      unsubSellerOrders();
      unsubReviews();
      unsubChats();
      unsubAddresses();
    };
  }, [firebaseUser]);

  if (!firebaseUser) {
    return (
      <div className="max-w-lg mx-auto px-4 py-14 text-center">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10">
          {config.header.logoImage ? (
            <img
              src={config.header.logoImage}
              alt={config.header.logoText || 'ABBASIHUB'}
              className="w-14 h-14 rounded-2xl object-cover border border-slate-200 mx-auto mb-4 shadow-xs"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-[#0B5ED7] text-white flex items-center justify-center mx-auto mb-4 shadow-xs">
              <Wallet className="w-6 h-6" />
            </div>
          )}
          <h1 className="font-display font-extrabold text-xl text-slate-900 mb-2">
            Please Login to View Your Wallet
          </h1>
          <p className="text-sm text-slate-500 mb-6">
            Login or create an account to view your Wallet balance, add money, track orders, and manage saved addresses &amp; wishlist.
          </p>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <button
              type="button"
              onClick={() => navigate('login')}
              className="h-10 px-4 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-bold cursor-pointer transition-colors"
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => navigate('signup')}
              className="h-10 px-4 rounded-xl border border-[#0B5ED7] text-[#0B5ED7] hover:bg-blue-50 text-sm font-bold cursor-pointer transition-colors"
            >
              Sign Up
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loginWithGoogle()}
            className="text-xs font-semibold text-slate-500 hover:text-[#0B5ED7] hover:underline cursor-pointer"
          >
            Or Continue with Google
          </button>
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
    if (!disputeOrderId || disputeReason.trim().length < 5) {
      showToast('Please select an order and describe your return reason (at least 5 characters).', 'error');
      return;
    }
    const id = `DSP-${Date.now()}`;
    const now = new Date().toISOString();
    const record: DisputeRecord = {
      id,
      orderId: disputeOrderId,
      buyerId: firebaseUser.uid,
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
  const showBecomeSellerItem =
    !hasSellerRole && !isAdmin && userProfile?.role !== 'seller' && !userProfile?.isSeller;

  const openSubSection = (sec: WalletSection) => {
    setActiveSection(sec);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const sectionLabels: Record<Exclude<WalletSection, 'menu'>, string> = {
    profile: 'Profile Settings',
    wallet: 'Wallet Balance & Transactions',
    wishlist: 'Wishlist',
    orders: 'My Orders',
    messages: 'Messages',
  };

  const menuItems: Array<{
    id: 'profile' | 'wallet' | 'wishlist' | 'orders' | 'messages' | 'become_seller';
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
    onClick: () => void;
  }> = [
    {
      id: 'profile',
      title: 'Profile',
      subtitle: 'Keep your contact details up to date',
      icon: UserIcon,
      onClick: () => openSubSection('profile'),
    },
    {
      id: 'wallet',
      title: 'Wallet',
      subtitle: 'Balance, Add Money, Transactions',
      icon: Wallet,
      onClick: () => openSubSection('wallet'),
    },
    {
      id: 'wishlist',
      title: 'Wishlist',
      subtitle: 'Your saved items',
      icon: Heart,
      count: wishlist.length,
      onClick: () => openSubSection('wishlist'),
    },
    {
      id: 'orders',
      title: 'My Orders',
      subtitle: 'Track your orders',
      icon: ShoppingBag,
      count: orders.length,
      onClick: () => openSubSection('orders'),
    },
    {
      id: 'messages',
      title: 'Messages',
      subtitle: 'Chat with sellers / Support',
      icon: MessageSquare,
      count: chats.length,
      onClick: () => openSubSection('messages'),
    },
    ...(showBecomeSellerItem
      ? [
          {
            id: 'become_seller' as const,
            title: 'Become a Seller',
            subtitle:
              sellerStatus === 'pending'
                ? 'Seller request pending admin approval'
                : 'Start selling on AbbasiHub',
            icon: Store,
            onClick: () => navigate('seller-onboarding'),
          },
        ]
      : []),
  ];

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {isDualRole && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200/80 px-4 py-3">
          <div className="text-xs font-semibold text-slate-600">
            You have <strong className="text-slate-900">Buyer + Seller</strong> roles. Buyer Wallet and Seller Wallet are kept strictly separate.
          </div>
          <ModeSwitcherToggle active="buyer" tone="light" />
        </div>
      )}

      {/* Main Wallet Page: Header Card + Clean Vertical List Menu */}
      {activeSection === 'menu' ? (
        <div className="space-y-4">
          {/* Top Header Card (NO Logout button here) */}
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
                  BUYER WALLET
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 truncate mt-0.5">{firebaseUser.email}</p>
            </div>
          </div>

          {/* Vertical List Menu — Exact Order 1 to 8 */}
          <div className="space-y-2.5" role="menu" aria-label="Buyer Wallet Menu">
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
                      <span className="text-xs font-bold text-slate-500 tabular-nums">
                        {item.count}
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                </button>
              );
            })}

            {/* 7. Logout — Red Text + Red Outline Button Style */}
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

            {/* 8. Permanently Delete Account — Last Item at Very End */}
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
            <span>Back to Wallet Menu</span>
          </button>
          <span className="text-xs sm:text-sm font-bold text-slate-700 truncate">
            {sectionLabels[activeSection]}
          </span>
        </div>
      )}

      {/* SECTION 2: Wallet Balance + Add Money + Transaction History */}
      {activeSection === 'wallet' && (
        <BuyerWalletHeroAndLedger
          ordersCount={orders.length}
          addressesCount={addressesCount}
          wishlistCount={wishlist.length}
          onJumpSection={(sec) => {
            if (sec === 'addresses') {
              openSubSection('profile');
              setTimeout(() => {
                document.getElementById('profile-addresses')?.scrollIntoView({ behavior: 'smooth' });
              }, 80);
            } else {
              openSubSection(sec);
            }
          }}
        />
      )}

      {/* SECTION 4: My Orders with Live 6-Stage Tracking, Delivered Item Reviews & 7-Day Returns */}
      {activeSection === 'orders' && (
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
          <div className="font-display font-bold text-base text-slate-900">
            My Orders &amp; Live Tracking ({orders.length})
          </div>
          <span className="text-xs text-slate-500">
            Live updates from sellers &amp; courier partners
          </span>
        </div>

        {orders.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500">
            You have not placed any orders yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {orders.map((o) => {
              const relatedSOs = sellerOrders.filter((so) => so.orderId === o.id);
              const effectiveStatus = getEffectiveOrderStatus(o, relatedSOs);
              const trackingSO = relatedSOs.find((so) => so.trackingNumber) || relatedSOs[0];
              const isDelivered = effectiveStatus === 'delivered';
              const canEasyReturn =
                isDelivered &&
                o.easyReturn !== false &&
                isWithinSevenDays(trackingSO?.updatedAt || o.updatedAt || o.createdAt);

              return (
                <div key={o.id} className="p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-slate-900">{o.id}</span>
                        <span className="text-xs font-bold text-[#0B5ED7]">
                          {getOrderStatusLabel(effectiveStatus)}
                        </span>
                        {(() => {
                          const pBadge = getOrderPaymentStatusBadge(o.paymentStatus);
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
                        <span className="uppercase">{o.paymentMethod.replace(/_/g, ' ')}</span>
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
                  {o.items && o.items.length > 0 && (
                    <div className="space-y-2">
                      {o.items.map((item) => {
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

                            {isDelivered && (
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
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.id} — {formatPrice(o.grandTotal, currency)} ({getOrderStatusLabel(getEffectiveOrderStatus(o, sellerOrders.filter((so) => so.orderId === o.id)))})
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

      {/* SECTION 5: Buyer Chat History */}
      {activeSection === 'messages' && (
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="p-4 border-b border-slate-100 font-display font-bold text-base text-slate-900 flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#0B5ED7]" />
          My Messages ({chats.length})
        </div>
        {chats.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            No conversations yet. Visit any seller store and click &quot;Chat Here&quot; to start chatting.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {chats.map((c) => (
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

      {/* SECTION 1: Profile Settings (with Addresses strictly INSIDE Profile) */}
      {activeSection === 'profile' && (
        <div className="space-y-5">
          <BuyerProfileSettingsSection />

          <div id="profile-addresses">
            <BuyerAddressesSection onCountChange={setAddressesCount} />
          </div>

          {!hasSellerRole && sellerStatus === 'pending' && (
            <div className="bg-amber-50 rounded-2xl border border-amber-200 p-5 flex items-center gap-3">
              <Clock className="w-5 h-5 text-amber-600 shrink-0" />
              <div className="text-xs sm:text-sm font-semibold text-amber-900">
                Your Seller Request is Pending - Waiting for Admin Approval
              </div>
            </div>
          )}

          {hasSellerRole && isDualRole && (
            <div className="bg-emerald-50 rounded-2xl border border-emerald-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-display font-bold text-sm text-emerald-900">
                  <Store className="w-4 h-4 text-emerald-600 shrink-0" />
                  Approved Seller Account
                </div>
                <p className="text-xs text-emerald-800 leading-relaxed max-w-2xl">
                  Your store is approved. Switch to Seller Mode to manage products, orders, and your separate Seller Wallet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => switchMode('seller')}
                className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <Store className="w-3.5 h-3.5" />
                Open Seller Mode
              </button>
            </div>
          )}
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

                {!firebaseUser.providerData.some((p) => p.providerId === 'google.com') &&
                  firebaseUser.providerData.some((p) => p.providerId === 'password') && (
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
                        !firebaseUser.providerData.some((p) => p.providerId === 'google.com') &&
                        firebaseUser.providerData.some((p) => p.providerId === 'password');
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
  const saved = products.filter((p) => wishlist.includes(p.id));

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
  const items = products.filter((p) => compareList.includes(p.id));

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
  const { firebaseUser, currency } = useMarketplace();
  const [orderId, setOrderId] = useState('');
  const [orders, setOrders] = useState<MarketplaceOrder[]>([]);
  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [searched, setSearched] = useState(false);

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

  const trimmedQuery = orderId.trim().toLowerCase();
  const result = trimmedQuery
    ? orders.find((o) => o.id.toLowerCase() === trimmedQuery) || null
    : null;

  const relatedSOs = result ? sellerOrders.filter((so) => so.orderId === result.id) : [];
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
          <p className="text-sm text-slate-500 mt-1">Enter your ABBASIHUB Order ID (e.g. ORD-173...)</p>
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

        {firebaseUser && orders.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Recent:</span>
            {orders.slice(0, 4).map((o) => (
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

        {searched && !firebaseUser && (
          <div className="text-xs text-amber-700 bg-amber-50 p-3 rounded-lg">
            Please sign in with Google to view your private order tracking records.
          </div>
        )}
        {searched && firebaseUser && !result && (
          <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg">
            No order found with that ID under your account.
          </div>
        )}
        {result && (
          <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4 text-sm">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <div className="font-bold text-slate-900 font-mono">{result.id}</div>
                <div className="text-xs text-slate-500">
                  {result.city}{result.country ? `, ${result.country}` : ''} · Total:{' '}
                  <strong className="tabular-nums text-slate-900">{formatPrice(result.grandTotal, currency)}</strong>
                </div>
              </div>
              <span className="text-xs font-bold text-[#0B5ED7]">
                {getOrderStatusLabel(effectiveStatus)}
              </span>
            </div>

            <OrderStatusTimeline
              status={effectiveStatus}
              courierName={trackingSO?.courierName}
              trackingNumber={trackingSO?.trackingNumber}
              easyReturn={result.easyReturn !== false}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export const SupportPage: React.FC = () => (
  <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
    <div className="bg-gradient-to-r from-[#0A3A82] to-[#0B5ED7] rounded-2xl p-6 text-white">
      <h1 className="font-display font-extrabold text-2xl mb-1">Help Center &amp; Buyer Protection</h1>
      <p className="text-sm text-blue-100">Support, shipping policies, returns, privacy, and WhatsApp order assistance.</p>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2">
        <div className="flex items-center gap-2 font-display font-bold text-slate-900">
          <MessageCircle className="w-5 h-5 text-[#16A34A]" /> WhatsApp Support
        </div>
        <p className="text-sm text-slate-600">For fast order confirmation or assistance anywhere in Pakistan, message us on WhatsApp.</p>
        <a
          href={buildWhatsAppOrderUrl('Assalam-o-Alaikum ABBASIHUB Support!')}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#16A34A] text-white text-xs font-semibold"
        >
          Chat on {WHATSAPP_ORDER_NUMBER}
        </a>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2">
        <div className="flex items-center gap-2 font-display font-bold text-slate-900">
          <ShieldCheck className="w-5 h-5 text-[#0B5ED7]" /> Buyer Protection &amp; Returns
        </div>
        <p className="text-sm text-slate-600">Eligible items include a 7-day return/replacement policy for damaged, defective, or wrong items received. Submit return requests directly from My Orders.</p>
      </div>
    </div>
  </div>
);
