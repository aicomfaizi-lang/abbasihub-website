import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, limit, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import {
  Check,
  ChevronDown,
  ChevronRight,
  GitCompareArrows,
  Heart,
  Lock,
  MapPin,
  MessageCircle,
  MessageSquare,
  Package,
  Play,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
  Star,
  Store,
  Truck,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { db } from '../lib/firebase';
import { discountPercent, formatPrice } from '../data/catalog';
import { getEffectiveOrderStatus } from '../lib/orderTracking';
import { MarketplaceOrder, ProductReview, SellerOrder } from '../types/marketplace';
import { AmazonProductGallery } from '../components/AmazonProductGallery';
import { getProductImages } from '../lib/productImages';
import { hasProductVideo } from '../lib/productVideos';
import { ProductVideoModal } from '../components/ProductVideoModal';
import { ProductCard } from '../components/ProductCard';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { SellerBadgePill } from '../components/SellerBadgePill';
import { SellerChatBox } from '../components/SellerChatBox';
import { GroupDealBox } from '../components/GroupDealBox';
import { buildSellerWhatsAppUrl } from '../lib/sellerBadges';
import { useSiteConfig } from '../context/SiteConfigContext';
import { isDemoProductRecord } from '../data/demoCatalog';
import { mergeCatalogReviews } from '../lib/demoModeHelpers';
import { getFulfillmentBadgeMeta } from '../lib/fulfillment';
import { COUNTRIES } from '../data/localization';
import { safeArray } from '../lib/safeArrays';

function extractBulletPoints(description: string): string[] {
  const clean = (description || '').trim();
  if (!clean) return ['Quality product listed on ABBASIHUB with buyer protection.'];
  const lines = clean
    .split(/\r?\n|•|▪|◦/)
    .map((line) => line.replace(/^[-*]\s*/, '').trim())
    .filter((line) => line.length > 2);
  if (lines.length >= 2) return lines.slice(0, 6);
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
  return sentences.length > 0 ? sentences.slice(0, 6) : [clean];
}

export const ProductDetailPage: React.FC = () => {
  const {
    products,
    sellers,
    selectedProductId,
    currency,
    country,
    navigate,
    addToCart,
    wishlist,
    toggleWishlist,
    compareList,
    toggleCompare,
    firebaseUser,
    userProfile,
    setPostLoginRedirect,
    showToast,
    t,
    translateCat,
    fbaEnabled,
    getSellerBadgeInfo,
    recalculateSellerBadge,
  } = useMarketplace();
  const { websiteName } = useSiteConfig();

  const safeProducts = safeArray(products);
  const safeSellers = safeArray(sellers);
  const product = safeProducts.find((p) => p.id === selectedProductId) || safeProducts[0];
  const seller = safeSellers.find((s) => s.sellerId === product?.sellerId);
  const isVerifiedSeller = seller?.status === 'approved' && !seller?.isBlocked;
  const sellerBadge = getSellerBadgeInfo(product?.sellerId, seller);
  const whatsappUrl =
    product && sellerBadge.canShowWhatsApp
      ? buildSellerWhatsAppUrl({
          phone: seller?.whatsappNumber,
          productTitle: product.title,
          formattedPrice: formatPrice(product.price, currency),
          websiteName,
        })
      : '';
  const fulfillmentBadge = getFulfillmentBadgeMeta(product?.fulfillmentMode, fbaEnabled);
  const related = safeProducts
    .filter((p) => p.id !== product?.id && p.categoryId === product?.categoryId)
    .slice(0, 4);

  const [selectedVariant, setSelectedVariant] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [liveReviewsState, setLiveReviewsState] = useState<ProductReview[]>([]);
  const reviews = useMemo(
    () => mergeCatalogReviews(liveReviewsState, [], false, product?.id),
    [liveReviewsState, product?.id],
  );
  const displayReviewCount = reviews.length;
  const displayRatingValue = useMemo(() => {
    if (reviews.length === 0) return 0;
    const sum = reviews.reduce((acc, rev) => acc + (Number(rev.rating) || 0), 0);
    return Number((sum / reviews.length).toFixed(1));
  }, [reviews]);
  const [buyerOrders, setBuyerOrders] = useState<MarketplaceOrder[]>([]);
  const [buyerSellerOrders, setBuyerSellerOrders] = useState<SellerOrder[]>([]);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [showReturnTerms, setShowReturnTerms] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  // Live subscription to Firestore reviews for this product
  useEffect(() => {
    setSelectedVariant(safeArray<string>(product?.variants)[0] || '');
    setQuantity(1);
    setLiveReviewsState([]);
    setVideoModalOpen(false);
    if (!product?.id) return;

    const unsub = onSnapshot(
      query(collection(db, 'reviews'), where('productId', '==', product.id), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as ProductReview), id: d.id }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setLiveReviewsState(list);
      },
      () => {
        setLiveReviewsState([]);
      },
    );

    return () => unsub();
  }, [product?.id]);

  // Live subscription to buyer's orders & seller sub-orders to check Delivered eligibility
  useEffect(() => {
    if (!firebaseUser) {
      setBuyerOrders([]);
      setBuyerSellerOrders([]);
      return;
    }

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), where('buyerId', '==', firebaseUser.uid), limit(40)),
      (snap) => {
        setBuyerOrders(snap.docs.map((d) => d.data() as MarketplaceOrder));
      },
      () => setBuyerOrders([]),
    );

    const unsubSellerOrders = onSnapshot(
      query(collection(db, 'sellerOrders'), where('buyerId', '==', firebaseUser.uid), limit(60)),
      (snap) => {
        setBuyerSellerOrders(snap.docs.map((d) => d.data() as SellerOrder));
      },
      () => setBuyerSellerOrders([]),
    );

    return () => {
      unsubOrders();
      unsubSellerOrders();
    };
  }, [firebaseUser]);

  const deliveredOrdersForProduct = useMemo(() => {
    if (!product) return [];
    return safeArray(buyerOrders).filter((o) => {
      const hasProduct = safeArray(o.items).some((item) => item.productId === product.id);
      if (!hasProduct) return false;
      const relatedSOs = safeArray(buyerSellerOrders).filter((so) => so.orderId === o.id);
      return getEffectiveOrderStatus(o, relatedSOs) === 'delivered';
    });
  }, [buyerOrders, buyerSellerOrders, product]);

  const hasInProgressOrderForProduct = useMemo(() => {
    if (!product) return false;
    return safeArray(buyerOrders).some((o) => {
      const hasProduct = safeArray(o.items).some((item) => item.productId === product.id);
      if (!hasProduct) return false;
      const relatedSOs = safeArray(buyerSellerOrders).filter((so) => so.orderId === o.id);
      const eff = getEffectiveOrderStatus(o, relatedSOs);
      return eff !== 'delivered' && eff !== 'cancelled' && eff !== 'refunded';
    });
  }, [buyerOrders, buyerSellerOrders, product]);

  const alreadyReviewedByUser = useMemo(() => {
    if (!firebaseUser) return false;
    return reviews.some((r) => r.buyerId === firebaseUser.uid);
  }, [firebaseUser, reviews]);

  const eligibleOrderForReview = useMemo(() => {
    if (!firebaseUser || deliveredOrdersForProduct.length === 0) return null;
    const unreviewedOrder = deliveredOrdersForProduct.find(
      (o) => !reviews.some((r) => r.buyerId === firebaseUser.uid && r.orderId === o.id),
    );
    return unreviewedOrder || null;
  }, [deliveredOrdersForProduct, firebaseUser, reviews]);

  if (!product) {
    return (
      <div className="min-h-[70vh] bg-gradient-to-br from-[#EEF4FF] via-[#F9FAFF] to-[#F3EEFF] px-4 py-16">
        <div className="max-w-[700px] mx-auto text-center bg-white rounded-2xl border border-slate-200/80 p-8 space-y-3 shadow-xs">
          <Package className="w-10 h-10 text-slate-400 mx-auto" />
          <h1 className="font-display font-bold text-xl text-slate-900">Product Not Available</h1>
          <p className="text-sm text-slate-500">
            This product could not be found or is currently inactive.
          </p>
          <button
            type="button"
            onClick={() => navigate('home')}
            className="h-10 px-5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-semibold cursor-pointer"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  const isSaved = wishlist.includes(product.id);
  const isCompared = compareList.includes(product.id);
  const disc = discountPercent(product.price, product.previousPrice);
  const stockCount = Math.max(0, Number(product.stock) || 0);
  const maxSelectableQty = Math.max(1, Math.min(stockCount || 10, 20));
  const ratingValue = displayRatingValue;
  const aboutBullets = extractBulletPoints(product.description);
  const buyerFirstName = (userProfile?.displayName || firebaseUser?.displayName || '').trim().split(' ')[0];
  const activeCountryName = COUNTRIES.find((c) => c.code === country)?.name || country;
  const deliverLocation =
    [userProfile?.city, userProfile?.postalCode].filter(Boolean).join(' ') ||
    activeCountryName ||
    'Select location';

  const productSpecs = safeArray(product.specifications);
  const productVariants = safeArray<string>(product.variants);
  const highlightItems =
    productSpecs.length >= 4
      ? productSpecs.slice(0, 4).map((spec, idx) => ({
          icon: [Package, ShieldCheck, Truck, RotateCcw][idx % 4],
          title: spec.label,
          subtitle: spec.value,
        }))
      : [
          {
            icon: Truck,
            title: product.shippingFee === 0 ? 'Free Delivery' : 'Fast Shipping',
            subtitle: product.deliveryEstimate || '2-4 business days',
          },
          {
            icon: RotateCcw,
            title: 'FREE Returns',
            subtitle: '7 Days Easy Return',
          },
          {
            icon: ShieldCheck,
            title: isVerifiedSeller ? 'Verified Store' : 'Buyer Protection',
            subtitle: '100% Authentic Listing',
          },
          {
            icon: Lock,
            title: 'Secure Pay',
            subtitle: 'COD, Card & Wallet',
          },
        ];

  const handleBuyNow = () => {
    addToCart(product, quantity, selectedVariant);
    if (!firebaseUser) {
      setPostLoginRedirect('checkout');
      showToast('Please login as Buyer to continue to checkout.', 'info');
      navigate('login', { authRole: 'buyer' });
      return;
    }
    navigate('checkout');
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoProductRecord(product)) {
      showToast('Reviews on demo products are for display only.', 'info');
      return;
    }
    if (!firebaseUser) {
      navigate('login');
      return;
    }
    if (!eligibleOrderForReview) {
      showToast('You can leave a review after your order for this product is delivered.', 'error');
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
        productId: product.id,
        sellerId: product.sellerId,
        buyerId: firebaseUser.uid,
        buyerName: (userProfile?.displayName || firebaseUser.displayName || 'Verified Buyer').slice(0, 120),
        orderId: eligibleOrderForReview.id,
        rating: reviewRating,
        comment: reviewComment.trim().slice(0, 1000),
        verifiedPurchase: true,
        createdAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'reviews', id), rev);
      void recalculateSellerBadge(product.sellerId);
      setReviewComment('');
      setReviewRating(5);
      showToast('Thank you! Your verified review has been published.', 'success');
    } catch {
      showToast('Could not submit review right now.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#EAF2FF] via-[#F7F9FF] to-[#F1ECFF] relative overflow-x-clip">
      {/* Subtle Ambient Blue + Purple Background Glow matching reference */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/4 w-[460px] h-[340px] rounded-full bg-blue-200/35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-16 right-1/5 w-[420px] h-[320px] rounded-full bg-purple-200/35 blur-3xl"
      />

      <div className="relative max-w-[1400px] mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-8">
        {/* Top Breadcrumb */}
        <nav aria-label="Breadcrumb" className="text-xs text-slate-600 flex items-center gap-1.5 flex-wrap">
          <button onClick={() => navigate('home')} className="hover:text-[#0B5ED7] hover:underline cursor-pointer">
            {t.home}
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <button
            onClick={() => navigate('category', { categoryId: product.categoryId })}
            className="hover:text-[#0B5ED7] hover:underline cursor-pointer"
          >
            {translateCat(product.categoryId, product.categoryName)}
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-slate-900 font-medium truncate max-w-[260px] sm:max-w-md">
            {product.title}
          </span>
        </nav>

        {/* Main 3-Column Amazon Layout: LEFT = Gallery, MIDDLE = Product Details, RIGHT = Buy Box */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(360px,430px)_1fr_300px] xl:grid-cols-[460px_1fr_310px] gap-6 items-start">
          {/* LEFT COLUMN: Gallery */}
          <div className="lg:sticky lg:top-20 space-y-3">
            <AmazonProductGallery
              images={getProductImages(product)}
              title={product.title}
              visualKey={product.visualKey}
              discountPct={disc}
            />
            {hasProductVideo(product) && (
              <button
                type="button"
                onClick={() => setVideoModalOpen(true)}
                className="w-full h-11 rounded-xl bg-[#0B1F3A] hover:bg-[#0B5ED7] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <span className="w-6 h-6 rounded-full bg-white/15 flex items-center justify-center">
                  <Play className="w-3.5 h-3.5 fill-white text-white ml-0.5" />
                </span>
                Watch Video
              </button>
            )}
          </div>

          {/* MIDDLE COLUMN: Product Details */}
          <div className="bg-white/85 backdrop-blur-xs rounded-xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-4">
            {/* Store Link + Title */}
            <div>
              <div className="flex items-center gap-1.5 flex-wrap mb-1">
                <button
                  type="button"
                  onClick={() => navigate('seller-store', { sellerId: product.sellerId })}
                  className="text-xs font-medium text-[#007185] hover:text-[#0B5ED7] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                >
                  Visit the {product.sellerName || 'ABBASIHUB'} Store
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                {isVerifiedSeller && <VerifiedBadge size="sm" />}
                <SellerBadgePill level={sellerBadge.level} config={sellerBadge.levelConfig} size="sm" />
              </div>

              <h1 className="font-display font-bold text-xl sm:text-2xl text-slate-900 leading-snug">
                {product.title}
              </h1>

              <div className="text-[11px] text-slate-500 mt-1">
                Brand: <span className="font-semibold text-slate-700">{product.brand}</span> · SKU:{' '}
                <span className="font-mono">{product.sku}</span>
              </div>
            </div>

            {/* Rating Row */}
            <div className="flex items-center flex-wrap gap-2 text-xs sm:text-sm pb-3 border-b border-slate-200/80">
              <span className="font-semibold text-slate-900 tabular-nums">
                {ratingValue.toFixed(1)}
              </span>
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Star
                    key={i}
                    className={`w-4 h-4 ${
                      i <= Math.round(ratingValue)
                        ? 'text-[#FFA41C] fill-[#FFA41C]'
                        : 'text-slate-300'
                    }`}
                  />
                ))}
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-300" aria-hidden="true">|</span>
              <a
                href="#customer-reviews"
                className="text-[#007185] hover:text-[#0B5ED7] hover:underline font-medium tabular-nums"
              >
                {displayReviewCount.toLocaleString()}{' '}
                {displayReviewCount === 1 ? 'rating' : 'ratings'}
              </a>
              <span className="text-slate-300" aria-hidden="true">|</span>
              <span className="text-emerald-700 font-semibold">
                {stockCount > 0 ? `${t.inStock} (${stockCount})` : 'Out of Stock'}
              </span>
              <span className="text-slate-300" aria-hidden="true">|</span>
              <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${fulfillmentBadge.className}`}>
                {fulfillmentBadge.label}
              </span>
            </div>

            {/* Price Row (-22%, Large Bold Price, Strikethrough List Price) */}
            <div className="space-y-1">
              <div className="flex items-center flex-wrap gap-2.5">
                {disc > 0 && (
                  <span className="px-2 py-0.5 rounded bg-[#CC0C39] text-white text-xs sm:text-sm font-bold tabular-nums">
                    -{disc}%
                  </span>
                )}
                <span className="font-display text-2xl sm:text-[28px] font-extrabold text-slate-900 tabular-nums leading-none">
                  {formatPrice(product.price, currency)}
                </span>
                {product.previousPrice && product.previousPrice > product.price && (
                  <span className="text-xs sm:text-sm text-slate-500 tabular-nums">
                    List Price:{' '}
                    <span className="line-through">{formatPrice(product.previousPrice, currency)}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center flex-wrap gap-2 text-xs pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowReturnTerms((v) => !v)}
                  className="text-[#007185] hover:text-[#0B5ED7] hover:underline font-medium cursor-pointer"
                >
                  FREE Returns
                </button>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600">Inclusive of all taxes</span>
              </div>
            </div>

            {/* Colour / Variant Boxes Selector (dynamic when variants exist) */}
            {productVariants.length > 0 && (
              <div className="pt-1 space-y-2">
                <div className="text-xs text-slate-700">
                  Option: <strong className="text-slate-900">{selectedVariant}</strong>
                </div>
                <div className="flex flex-wrap gap-2">
                  {productVariants.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setSelectedVariant(v)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold border-2 transition-all cursor-pointer ${
                        selectedVariant === v
                          ? 'border-[#0B5ED7] bg-blue-50/70 text-[#0B5ED7] shadow-2xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 4 Key Highlights Icon Strip matching Reference Image */}
            <div className="border-y border-slate-200/80 py-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              {highlightItems.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex flex-col items-center gap-1 px-1">
                    <Icon className="w-5 h-5 text-[#007185]" />
                    <div className="text-[11px] font-bold text-[#007185] leading-tight">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-500 leading-tight line-clamp-1">
                      {item.subtitle}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* About This Item Bullet List */}
            <div className="pt-1">
              <h2 className="font-display font-bold text-base text-slate-900 mb-2">
                About this item
              </h2>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700 leading-relaxed">
                {aboutBullets.map((bullet, i) => (
                  <li key={i}>{bullet}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* RIGHT COLUMN: Buy Box (White Card, Rounded 12px, Border, Shadow) */}
          <aside className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3.5 lg:sticky lg:top-20">
            {/* Top Price */}
            <div>
              <div className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                {formatPrice(product.price, currency)}
              </div>
              {product.previousPrice && product.previousPrice > product.price && (
                <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                  List Price:{' '}
                  <span className="line-through">{formatPrice(product.previousPrice, currency)}</span>
                  {disc > 0 && <span className="ml-1 text-[#CC0C39] font-semibold">(-{disc}%)</span>}
                </div>
              )}
            </div>

            {/* Delivery & Free Returns */}
            <div className="space-y-1 text-xs">
              <div>
                <button
                  type="button"
                  onClick={() => setShowReturnTerms((v) => !v)}
                  className="text-[#007185] hover:text-[#0B5ED7] hover:underline font-medium cursor-pointer"
                >
                  FREE Returns
                </button>
              </div>
              <div className="text-slate-900">
                <span className="font-bold">
                  {product.shippingFee === 0
                    ? 'FREE Delivery'
                    : `Delivery ${formatPrice(product.shippingFee, currency)}`}
                </span>{' '}
                <span className="text-slate-600">· Est. {product.deliveryEstimate || '2-4 business days'}</span>
              </div>
            </div>

            {/* Deliver To Location */}
            <div className="flex items-center gap-1.5 text-xs text-[#007185]">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-600" />
              <span className="truncate">
                Deliver to {buyerFirstName ? `${buyerFirstName} - ` : ''}
                {deliverLocation}
              </span>
            </div>

            {/* In Stock */}
            <div className={`text-base font-bold ${stockCount > 0 ? 'text-[#007600]' : 'text-red-600'}`}>
              {stockCount > 0 ? `${t.inStock} (${stockCount})` : 'Currently Out of Stock'}
            </div>

            {/* Quantity Dropdown Box */}
            <div>
              <label className="sr-only" htmlFor="pdp-quantity">Quantity</label>
              <div className="relative">
                <select
                  id="pdp-quantity"
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full h-9 pl-3 pr-8 rounded-lg border border-slate-300 bg-[#F0F2F2] hover:bg-[#E3E6E6] text-xs font-semibold text-slate-900 appearance-none cursor-pointer outline-none focus:border-[#0B5ED7]"
                >
                  {Array.from({ length: maxSelectableQty }, (_, idx) => idx + 1).map((qty) => (
                    <option key={qty} value={qty}>
                      Quantity: {qty}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-600 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Add to Cart + Buy Now */}
            <div className="space-y-2.5 pt-0.5">
              <button
                type="button"
                onClick={() => addToCart(product, quantity, selectedVariant)}
                className="w-full h-10 rounded-full bg-[#FFD814] hover:bg-[#F7CA00] active:bg-[#F0B800] border border-[#FCD200] text-slate-900 text-sm font-semibold flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
              >
                <ShoppingCart className="w-4 h-4" />
                {t.addToCart}
              </button>

              <button
                type="button"
                onClick={handleBuyNow}
                className="w-full h-10 rounded-full bg-[#FFA41C] hover:bg-[#FA8900] active:bg-[#E47911] border border-[#FF8F00] text-slate-900 text-sm font-semibold shadow-xs cursor-pointer transition-colors"
              >
                {t.buyNow}
              </button>
            </div>

            <GroupDealBox product={product} selectedVariant={selectedVariant} />

            {/* Fulfillment Meta Table (Ships from, Sold by, Returns, Secure transaction) */}
            <div className="grid grid-cols-[84px_1fr] gap-y-2 text-xs pt-3 border-t border-slate-100">
              <span className="text-slate-500">Ships from</span>
              <span className="text-slate-900 font-medium">
                {fulfillmentBadge.label}
              </span>

              <span className="text-slate-500">Sold by</span>
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <button
                  type="button"
                  onClick={() => navigate('seller-store', { sellerId: product.sellerId })}
                  className="text-[#007185] hover:text-[#0B5ED7] hover:underline font-medium truncate cursor-pointer"
                >
                  {product.sellerName || `${websiteName} Store`}
                </button>
                {isVerifiedSeller && <VerifiedBadge size="sm" />}
                <SellerBadgePill level={sellerBadge.level} config={sellerBadge.levelConfig} size="xs" />
              </div>

              <span className="text-slate-500">Returns</span>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setShowReturnTerms((v) => !v)}
                  className="text-[#007185] hover:text-[#0B5ED7] hover:underline font-medium text-left cursor-pointer"
                >
                  7 Days Easy Return
                </button>
              </div>

              <span className="text-slate-500">Payment</span>
              <span className="text-[#007185] font-medium inline-flex items-center gap-1">
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                Secure transaction
              </span>
            </div>

            {/* Badge-gated Seller Contact Actions: Website Chat (Level 2+) & WhatsApp (Level 3+ & toggle ON) */}
            {(sellerBadge.canChat || Boolean(whatsappUrl)) && (
              <div className="pt-2 border-t border-slate-100 space-y-2">
                {sellerBadge.canChat && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!firebaseUser) {
                        setPostLoginRedirect('product');
                        showToast('Please sign in first to chat with this seller.', 'info');
                        navigate('login', { authRole: 'buyer' });
                        return;
                      }
                      setChatOpen((v) => !v);
                    }}
                    className="w-full h-9 rounded-lg border border-[#0B5ED7] text-[#0B5ED7] bg-blue-50/50 hover:bg-blue-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <MessageSquare className="w-4 h-4" />
                    {chatOpen ? 'Close Seller Chat' : 'Chat with Seller'}
                  </button>
                )}

                {whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full h-9 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Chat on WhatsApp
                  </a>
                )}
              </div>
            )}

            {chatOpen && firebaseUser && seller && (
              <div className="pt-2">
                <SellerChatBox
                  chatId={`${seller.sellerId}_${firebaseUser.uid}`}
                  currentUserId={firebaseUser.uid}
                  currentUserName={userProfile?.displayName || firebaseUser.displayName || firebaseUser.email || 'Buyer'}
                  buyerId={firebaseUser.uid}
                  buyerName={userProfile?.displayName || firebaseUser.displayName || firebaseUser.email || 'Buyer'}
                  sellerId={seller.sellerId}
                  sellerOwnerId={seller.ownerId}
                  sellerName={seller.storeName}
                  title={`Chat with ${seller.storeName}`}
                  onClose={() => setChatOpen(false)}
                />
              </div>
            )}

            {showReturnTerms && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-600 space-y-1">
                <div className="font-semibold text-slate-800">7 Days Return Policy</div>
                <div>1. Keep original packaging &amp; tags intact.</div>
                <div>2. Request return from My Orders within 7 days of delivery.</div>
                <button
                  type="button"
                  onClick={() => navigate('account')}
                  className="text-[#0B5ED7] font-semibold hover:underline cursor-pointer"
                >
                  Open My Orders
                </button>
              </div>
            )}

            {/* Wishlist, Compare & Visit Storefront */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <button
                  type="button"
                  onClick={() => toggleWishlist(product.id)}
                  className={`flex items-center gap-1.5 hover:text-red-500 cursor-pointer ${
                    isSaved ? 'text-red-500 font-semibold' : ''
                  }`}
                >
                  <Heart className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
                  {isSaved ? 'Saved in Wishlist' : 'Add to Wishlist'}
                </button>
                <button
                  type="button"
                  onClick={() => toggleCompare(product.id)}
                  className={`flex items-center gap-1.5 hover:text-[#0B5ED7] cursor-pointer ${
                    isCompared ? 'text-[#0B5ED7] font-semibold' : ''
                  }`}
                >
                  <GitCompareArrows className="w-4 h-4" />
                  {isCompared ? 'In Compare' : 'Compare'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => navigate('seller-store', { sellerId: product.sellerId })}
                className="w-full h-8 rounded-lg border border-slate-200 hover:border-[#0B5ED7] hover:text-[#0B5ED7] text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Store className="w-3.5 h-3.5" />
                {t.visitStorefront}
              </button>
            </div>
          </aside>
        </div>

        {/* Specifications & Full Description */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white/95 rounded-2xl border border-slate-200/80 p-6 shadow-xs">
            <h2 className="font-display font-bold text-lg text-slate-900 mb-3">Product Description</h2>
            <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {product.description}
            </p>
          </div>

          <div className="bg-white/95 rounded-2xl border border-slate-200/80 p-6 shadow-xs">
            <h2 className="font-display font-bold text-lg text-slate-900 mb-3">Specifications</h2>
            {productSpecs.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {productSpecs.map((spec) => (
                  <div key={spec.label} className="py-2 flex items-center justify-between gap-4 text-sm">
                    <span className="text-slate-500">{spec.label}</span>
                    <span className="font-semibold text-slate-900 text-right">{spec.value}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 text-sm">
                <div className="py-2 flex items-center justify-between gap-4">
                  <span className="text-slate-500">Brand</span>
                  <span className="font-semibold text-slate-900">{product.brand}</span>
                </div>
                <div className="py-2 flex items-center justify-between gap-4">
                  <span className="text-slate-500">SKU</span>
                  <span className="font-semibold text-slate-900 font-mono">{product.sku}</span>
                </div>
                <div className="py-2 flex items-center justify-between gap-4">
                  <span className="text-slate-500">Category</span>
                  <span className="font-semibold text-slate-900">
                    {translateCat(product.categoryId, product.categoryName)}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between gap-4">
                  <span className="text-slate-500">Delivery Estimate</span>
                  <span className="font-semibold text-slate-900">
                    {product.deliveryEstimate || '2-4 business days'}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Customer Reviews */}
        <div id="customer-reviews" className="bg-white/95 rounded-2xl border border-slate-200/80 p-6 shadow-xs">
          <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
            <h2 className="font-display font-bold text-lg text-slate-900">
              Customer Reviews ({displayReviewCount})
            </h2>
            <div className="flex items-center gap-2 text-sm">
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`w-4 h-4 ${
                      s <= Math.round(ratingValue) ? 'text-[#FFA41C] fill-[#FFA41C]' : 'text-slate-200'
                    }`}
                  />
                ))}
              </div>
              <span className="font-bold text-slate-900 tabular-nums">
                {displayReviewCount > 0 ? `${ratingValue.toFixed(1)} out of 5` : 'No ratings yet'}
              </span>
            </div>
          </div>

          {!firebaseUser ? (
            <div className="mb-6 p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between flex-wrap gap-3">
              <div className="text-xs text-slate-600">
                Sign in with your account to review products after they are <strong className="text-slate-900">Delivered</strong>.
              </div>
              <button
                type="button"
                onClick={() => navigate('login')}
                className="h-9 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold hover:bg-[#094BB0] cursor-pointer"
              >
                Login to Review
              </button>
            </div>
          ) : eligibleOrderForReview ? (
            <form onSubmit={handleReviewSubmit} className="mb-6 p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <span className="text-sm font-semibold text-slate-800">Rate &amp; Review Your Delivered Order</span>
                  <div className="text-[11px] text-emerald-700 font-medium">
                    Verified Purchase · Order {eligibleOrderForReview.id}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className="cursor-pointer p-0.5"
                      aria-label={`Rate ${star} stars`}
                    >
                      <Star
                        className={`w-5 h-5 ${
                          star <= reviewRating ? 'text-[#FFA41C] fill-[#FFA41C]' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                maxLength={1000}
                rows={2}
                placeholder="Share how this product performed after delivery..."
                className="w-full p-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7] bg-white"
              />
              <button
                type="submit"
                disabled={submittingReview}
                className="px-4 py-2 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold hover:bg-[#094BB0] cursor-pointer disabled:opacity-60"
              >
                {submittingReview ? 'Submitting...' : 'Submit Verified Review'}
              </button>
            </form>
          ) : alreadyReviewedByUser ? (
            <div className="mb-6 p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-800 font-medium">
              Thank you! You have already submitted a verified purchase review for this product.
            </div>
          ) : (
            <div className="mb-6 p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between flex-wrap gap-3">
              <div className="text-xs text-slate-600">
                {hasInProgressOrderForProduct
                  ? 'Your order is on the way. You can rate & review this product as soon as its status becomes Delivered.'
                  : 'Verified reviews unlock automatically once you purchase and receive this product (Delivered status).'}
              </div>
              {hasInProgressOrderForProduct && (
                <button
                  type="button"
                  onClick={() => navigate('account')}
                  className="h-8 px-3.5 rounded-lg border border-[#0B5ED7] text-[#0B5ED7] text-xs font-semibold hover:bg-blue-50 cursor-pointer"
                >
                  Track in My Orders
                </button>
              )}
            </div>
          )}

          {reviews.length === 0 ? (
            <p className="text-sm text-slate-500">No verified customer reviews yet for this product.</p>
          ) : (
            <div className="space-y-4">
              {reviews.map((rev) => (
                <div key={rev.id} className="pb-4 border-b border-slate-100 last:border-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="font-semibold text-sm text-slate-900 flex items-center gap-2 flex-wrap">
                      <span>{rev.buyerName}</span>
                      {rev.verifiedPurchase && (
                        <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-0.5">
                          <Check className="w-3 h-3" /> Verified Purchase
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-3.5 h-3.5 ${
                            s <= rev.rating ? 'text-[#FFA41C] fill-[#FFA41C]' : 'text-slate-200'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-sm text-slate-600">{rev.comment}</p>
                  {rev.sellerReply && (
                    <div className="mt-2 ml-3 pl-3 border-l-2 border-[#0B5ED7]/40 text-xs text-slate-600 bg-slate-50/70 rounded-r-lg py-1.5 pr-2.5">
                      <span className="font-bold text-slate-800">Seller Reply:</span> {rev.sellerReply}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Related Products */}
        {related.length > 0 && (
          <section>
            <h2 className="font-display font-bold text-lg text-slate-900 mb-4">Related Products</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              {related.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
        )}
      </div>

      <ProductVideoModal
        product={product}
        isOpen={videoModalOpen}
        onClose={() => setVideoModalOpen(false)}
      />
    </div>
  );
};
