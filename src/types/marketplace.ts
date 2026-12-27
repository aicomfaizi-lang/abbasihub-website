import type { CountryCode, CurrencyCode, LanguageCode } from '../data/localization';
export type { CountryCode, CurrencyCode, LanguageCode };

export type UserRole = 'buyer' | 'pending_seller' | 'seller' | 'approved_seller' | 'admin' | 'super_admin';
export type AccountRole = 'buyer' | 'seller' | 'super_admin';
export type AppMode = 'buyer' | 'seller';
export type SellerStatus = 'none' | 'pending' | 'approved' | 'rejected';

export type AppView =
  | 'home'
  | 'category'
  | 'product'
  | 'seller-store'
  | 'cart'
  | 'checkout'
  | 'seller-onboarding'
  | 'seller-dashboard'
  | 'admin-dashboard'
  | 'account'
  | 'videos'
  | 'buyer-requests'
  | 'wishlist'
  | 'compare'
  | 'track-order'
  | 'support'
  | 'settings'
  | 'login'
  | 'signup'
  | 'forgot-password';

export type BuyerAccountSection =
  | 'menu'
  | 'orders'
  | 'wallet'
  | 'profile'
  | 'addresses'
  | 'payment-methods'
  | 'wishlist'
  | 'my-requests'
  | 'messages'
  | 'notifications';

export type SellerNavTab =
  | 'overview'
  | 'analytics'
  | 'reports'
  | 'health'
  | 'add-product'
  | 'products'
  | 'inventory'
  | 'orders'
  | 'shipping'
  | 'returns'
  | 'payouts'
  | 'wallet'
  | 'transactions'
  | 'payout-history'
  | 'sponsored'
  | 'campaigns'
  | 'coupons'
  | 'messages'
  | 'buyer-requests'
  | 'group-deals'
  | 'reviews'
  | 'feedback'
  | 'verification'
  | 'settings'
  | 'team'
  | 'support'
  | 'notifications'
  | 'account';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  role: UserRole;
  roles?: AccountRole[];
  isSeller?: boolean;
  sellerStatus?: SellerStatus;
  pendingSeller?: boolean;
  sellerId?: string;
  city?: string;
  province?: string;
  address?: string;
  postalCode?: string;
  photoURL?: string;
  accountStatus?: 'active' | 'deactivated' | 'blocked';
  /** @deprecated Legacy field kept only for backwards compatibility on old docs */
  walletBalance?: number;
  heldBalance?: number;
  /** Separate shopping-only balance (Add Money, Pay for Orders, Refund on Cancel) */
  buyerWalletBalance?: number;
  /** Separate earnings-only balance (Order Delivered credits here, Withdrawals only from here) */
  sellerWalletBalance?: number;
  /** Seller withdrawal amount temporarily held while payout is pending */
  sellerHeldBalance?: number;
  /** Lifetime seller earnings summary */
  totalEarnings?: number;
  language?: LanguageCode;
  currency?: CurrencyCode;
  country?: CountryCode;
  createdAt?: string;
  updatedAt?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  iconName: string;
  sortOrder: number;
  active: boolean;
  subcategories: string[];
}

export interface SellerStore {
  sellerId: string;
  ownerId: string;
  storeName: string;
  slug?: string;
  tagline: string;
  description: string;
  city: string;
  area?: string;
  province?: string;
  country: string;
  logoColor: string;
  bannerStyle: string;
  logo?: string;
  banner?: string;
  whatsappNumber?: string;
  showWhatsappToBuyers?: boolean;
  badgeLevel?: SellerBadgeLevel;
  badgeOverrideLevel?: SellerBadgeLevel | null;
  badgeStats?: SellerBadgeMetrics;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  isBlocked?: boolean;
  rating: number;
  reviewCount: number;
  totalProducts: number;
  totalSales: number;
  commissionRate: number;
  followersCount: number;
  policies: string;
  isSample?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type SellerBadgeLevel = 1 | 2 | 3 | 4;

export interface SellerBadgeMetrics {
  completedOrders: number;
  cancelledOrders: number;
  totalOrders: number;
  avgRating: number;
  reviewCount: number;
  cancelRate: number;
  updatedAt: string;
}

export interface SellerBadgeLevelConfig {
  level: SellerBadgeLevel;
  name: string;
  color: string;
  minCompletedOrders: number;
  minRating: number;
  maxCancelRate: number;
  benefitLabel: string;
}

export interface SellerBadgeConfig {
  levels: SellerBadgeLevelConfig[];
  whatsappStartLevel: SellerBadgeLevel;
  chatStartLevel: SellerBadgeLevel;
  updatedAt?: string;
  updatedBy?: string;
}

export interface SellerVerification {
  sellerId: string;
  ownerId: string;
  fullName: string;
  phone: string;
  email: string;
  businessName: string;
  businessAddress: string;
  cnicNumber: string;
  bankName: string;
  accountTitle: string;
  ibanOrAccount: string;
  payoutMethod?: 'jazzcash' | 'easypaisa' | 'bank';
  jazzcashTitle?: string;
  jazzcashNumber?: string;
  easypaisaTitle?: string;
  easypaisaNumber?: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string;
  submittedAt: string;
  updatedAt: string;
}

export interface ProductSpec {
  label: string;
  value: string;
}

export type FulfillmentMode = 'FBM' | 'FBA';

export type ProductVideoPlatform = 'youtube' | 'tiktok' | 'facebook' | 'instagram';

export interface Product {
  id: string;
  sellerId: string;
  sellerName: string;
  ownerId: string;
  title: string;
  sku: string;
  categoryId: string;
  categoryName: string;
  brand: string;
  price: number;
  previousPrice?: number;
  stock: number;
  status: 'active' | 'draft' | 'archived';
  moderationStatus?: 'pending' | 'approved' | 'rejected' | 'suspended' | 'correction_requested';
  moderationNote?: string;
  moderationHistory?: Array<{
    action: string;
    note?: string;
    adminEmail?: string;
    timestamp: string;
  }>;
  imageUrl?: string;
  images?: string[];
  visualKey?: string;
  videoLink?: string;
  videoPlatform?: ProductVideoPlatform | '';
  uploadedVideoUrl?: string;
  videoLinkedProductId?: string;
  yehiChahiyeTaps?: number;
  groupDealEnabled?: boolean;
  groupDealPrice?: number;
  groupDealRequiredPeople?: number;
  groupDealDurationDays?: number;
  description: string;
  specifications?: ProductSpec[];
  variants?: string[];
  rating: number;
  reviewCount: number;
  isDeal?: boolean;
  isTrending?: boolean;
  isBestSeller?: boolean;
  isNewArrival?: boolean;
  shippingFee: number;
  deliveryEstimate: string;
  fulfillmentMode?: FulfillmentMode;
  isSample?: boolean;
  isSponsored?: boolean;
  sponsoredCampaignId?: string;
  sponsoredUntil?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CartItem {
  productId: string;
  sellerId: string;
  sellerName: string;
  sellerOwnerId: string;
  title: string;
  price: number;
  previousPrice?: number;
  shippingFee: number;
  quantity: number;
  variant?: string;
  imageUrl?: string;
  visualKey?: string;
  commissionRate?: number;
  fulfillmentMode?: FulfillmentMode;
}

export type PaymentMethod =
  | 'cod'
  | 'buyer_wallet'
  | 'jazzcash'
  | 'easypaisa'
  | 'bank'
  | 'raast'
  | 'card'
  | 'paypal'
  | 'apple_pay'
  | 'google_pay';

export type CountryPaymentMethodsMap = Partial<Record<PaymentMethod, boolean>>;

export interface ManualAccountDetails {
  accountTitle: string;
  accountNumber: string;
  instructions?: string;
}

export interface BankTransferDetails {
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  iban: string;
  instructions?: string;
}

export interface PaymentGatewayPublicConfig {
  /** Per-country payment method overrides: countryCode (e.g. 'PK', 'US', or 'INTL_DEFAULT') -> method -> enabled */
  countryMethods: Record<string, CountryPaymentMethodsMap>;
  /** Manual JazzCash account configured in Admin / System Log (never hardcoded) */
  jazzcash: ManualAccountDetails;
  /** Manual Easypaisa account configured in Admin / System Log (never hardcoded) */
  easypaisa: ManualAccountDetails;
  /** Manual Bank Transfer details configured in Admin / System Log (never hardcoded) */
  bank: BankTransferDetails;
  /** Raast availability note & optional Raast ID */
  raastNote: string;
  /** Public Stripe Publishable Key (pk_live_... or pk_test_...) */
  stripePublishableKey: string;
  /** PayPal Merchant / Receiver Email */
  paypalEmail: string;
  /** Optional PayPal Client ID */
  paypalClientId: string;
  updatedAt?: string;
}

export interface PaymentGatewaySecretConfig {
  stripeSecretKey: string;
  paypalClientSecret?: string;
  updatedAt?: string;
}

export type PaymentSettingsSection =
  | 'countries'
  | 'jazzcash'
  | 'easypaisa'
  | 'bank'
  | 'gateway'
  | 'all';

export interface MarketplaceOrder {
  id: string;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  shippingAddress: string;
  city: string;
  province?: string;
  country?: string;
  postalCode?: string;
  paymentMethod: PaymentMethod;
  paymentStatus:
    | 'payment_pending'
    | 'payment_rejected'
    | 'pending_verification'
    | 'cod_pending'
    | 'paid'
    | 'failed'
    | 'refunded';
  tid?: string;
  paymentTid?: string;
  paymentScreenshotUrl?: string;
  screenshotUrl?: string;
  paymentApprovedAt?: string;
  paymentApprovedBy?: string;
  paymentApprovedByAdmin?: boolean;
  paymentRejectedAt?: string;
  paymentRejectedBy?: string;
  orderStatus:
    | 'pending'
    | 'placed'
    | 'confirmed'
    | 'packed'
    | 'shipped'
    | 'out_for_delivery'
    | 'delivered'
    | 'cancelled'
    | 'refund_requested'
    | 'refunded';
  easyReturn?: boolean;
  collectedByAdmin?: boolean;
  fulfillmentMode?: FulfillmentMode;
  subtotal: number;
  shippingTotal: number;
  grandTotal: number;
  currency: string;
  displayCurrency?: string;
  displayAmount?: number;
  items: CartItem[];
  statusHistory?: Array<{
    status: string;
    note?: string;
    updatedBy?: string;
    timestamp: string;
  }>;
  couponCode?: string;
  discountAmount?: number;
  buyerWalletRefunded?: boolean;
  refundedAmount?: number;
  codReconciled?: boolean;
  codReconciledBy?: string;
  codReconciledAt?: string;
  codCollectionNote?: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SellerOrder {
  id: string;
  orderId: string;
  sellerId: string;
  sellerOwnerId: string;
  sellerName: string;
  buyerId: string;
  buyerName: string;
  city: string;
  items: CartItem[];
  subtotal: number;
  shippingFee: number;
  commissionRate: number;
  commissionAmount: number;
  sellerNetAmount: number;
  paymentMethod?: PaymentMethod;
  paymentStatus?: MarketplaceOrder['paymentStatus'];
  collectedByAdmin?: boolean;
  fulfillmentMode?: FulfillmentMode;
  fulfillmentStatus:
    | 'pending'
    | 'placed'
    | 'confirmed'
    | 'packed'
    | 'shipped'
    | 'out_for_delivery'
    | 'delivered'
    | 'cancelled'
    | 'return_requested'
    | 'refunded';
  courierName?: string;
  trackingNumber?: string;
  sellerWalletCredited?: boolean;
  sellerWalletCreditedAt?: string;
  sellerWalletReversed?: boolean;
  sellerWalletReversedAt?: string;
  reversalShortfall?: number;
  settlementStatus?:
    | 'pending_payment'
    | 'pending_delivery'
    | 'pending_cod_reconciliation'
    | 'eligible'
    | 'credited'
    | 'reversed'
    | 'cancelled'
    | 'disputed';
  codReconciled?: boolean;
  codReconciledBy?: string;
  codReconciledAt?: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  sellerId?: string;
  buyerId: string;
  buyerName: string;
  orderId?: string;
  rating: number;
  comment: string;
  verifiedPurchase: boolean;
  sellerReply?: string;
  sellerRepliedAt?: string;
  isDemo?: boolean;
  updatedAt?: string;
  createdAt: string;
}

export interface PayoutRequest {
  id: string;
  sellerId: string;
  ownerId: string;
  sellerName: string;
  amount: number;
  bankName: string;
  accountTitle: string;
  ibanOrAccount: string;
  payoutMethod?: 'jazzcash' | 'easypaisa' | 'bank';
  jazzcashNumber?: string;
  easypaisaNumber?: string;
  status: 'pending' | 'approved' | 'paid' | 'rejected';
  paidVia?: string;
  paidAt?: string;
  adminTid?: string;
  proofUrl?: string;
  processedBy?: string;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DisputeRecord {
  id: string;
  orderId: string;
  sellerOrderId?: string;
  buyerId: string;
  sellerId?: string;
  sellerOwnerId?: string;
  type: 'return' | 'refund' | 'complaint';
  reason: string;
  status: 'open' | 'investigating' | 'resolved' | 'rejected' | 'escalated';
  resolutionNote?: string;
  sellerResponse?: string;
  adminNotes?: string;
  evidenceUrls?: string[];
  returnTrackingNumber?: string;
  returnStatus?: 'requested' | 'approved' | 'rejected' | 'received';
  refundAmount?: number;
  refundStatus?: 'pending' | 'approved' | 'confirmed_by_gateway' | 'rejected';
  refundReferenceId?: string;
  escalated?: boolean;
  history?: Array<{
    action: string;
    note?: string;
    actor?: string;
    timestamp: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface SellerRequest {
  id: string;
  uid: string;
  username: string;
  email: string;
  status: 'pending' | 'approved' | 'rejected';
  store: {
    storeName: string;
    slug: string;
    category: string;
    country?: string;
    province?: string;
    city: string;
    tagline: string;
    description: string;
    logo?: string;
    banner?: string;
    whatsappNumber?: string;
    logoUrl?: string;
    bannerUrl?: string;
  };
  verification: {
    fullName: string;
    phone: string;
    businessName: string;
    country?: string;
    province?: string;
    city?: string;
    businessAddress: string;
    cnicNumber: string;
    cnicFrontUrl?: string;
    cnicBackUrl?: string;
  };
  payout: {
    bankName: string;
    accountTitle: string;
    ibanOrAccount: string;
    jazzCashEasypaisa: string;
  };
  adminNote?: string;
  infoRequestNote?: string;
  createdAt?: unknown;
  updatedAt?: string;
}

export interface ChatThread {
  id: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerOwnerId: string;
  sellerName: string;
  lastMessage: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

export interface WalletAccount {
  userId: string;
  balancePKR: number;
  createdAt?: string;
  updatedAt: string;
}

export type WalletTransactionType = 'topup' | 'order_payment' | 'refund' | 'cashback';

export interface WalletTransaction {
  id: string;
  userId: string;
  type: WalletTransactionType;
  amountPKR: number;
  title: string;
  referenceId?: string;
  paymentMethod?: string;
  status: 'completed' | 'pending' | 'failed';
  createdAt: string;
}

export interface WalletTopupRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  amount: number;
  displayCurrency?: string;
  displayAmount?: number;
  method: 'jazzcash' | 'easypaisa' | 'bank';
  tid: string;
  screenshotUrl: string;
  remarks?: string;
  adminNote?: string;
  status: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  approvedAt?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  createdAt: string;
}

export interface WalletWithdrawalRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail?: string;
  amount: number;
  displayCurrency?: string;
  displayAmount?: number;
  method: 'jazzcash' | 'easypaisa' | 'bank';
  userAccountNumber: string;
  userAccountTitle: string;
  status: 'pending' | 'approved' | 'rejected';
  adminTid?: string;
  adminNote?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  createdAt: string;
}

export interface ManualWalletTransaction {
  id: string;
  userId: string;
  walletType?: 'buyer' | 'seller';
  type:
    | 'topup'
    | 'withdraw'
    | 'order_payment'
    | 'refund'
    | 'seller_earning'
    | 'seller_payout'
    | 'seller_reversal';
  amount: number;
  previousBalance?: number;
  newBalance?: number;
  orderId?: string;
  sellerOrderId?: string;
  relatedId?: string;
  adminId?: string;
  method: string;
  tid?: string;
  adminTid?: string;
  remarks?: string;
  note?: string;
  status: 'completed' | 'pending' | 'rejected';
  createdAt: string;
}

export interface UserAddress {
  id: string;
  userId: string;
  label: string;
  fullName: string;
  phone: string;
  addressLine: string;
  city: string;
  province?: string;
  country?: string;
  postalCode?: string;
  isDefault?: boolean;
  createdAt?: string;
  updatedAt: string;
}

export type AdminRoleKey =
  | 'super_admin'
  | 'operations_admin'
  | 'product_manager'
  | 'order_manager'
  | 'finance_manager'
  | 'support_manager';

export type AdminMenuId =
  | 'dashboard'
  | 'seller-requests'
  | 'sellers'
  | 'seller-badges'
  | 'buyer-requests'
  | 'group-deals'
  | 'customers'
  | 'products'
  | 'moderation'
  | 'categories'
  | 'orders'
  | 'returns'
  | 'disputes'
  | 'payments'
  | 'commission-payout'
  | 'sponsored-campaigns'
  | 'payment-settings'
  | 'shipping'
  | 'coupons'
  | 'analytics'
  | 'website'
  | 'appearance'
  | 'notifications'
  | 'support'
  | 'admins'
  | 'general-settings'
  | 'activity-logs';

export interface AdminAccount {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRoleKey;
  permissions: AdminMenuId[];
  active: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLog {
  id: string;
  adminId: string;
  adminEmail: string;
  adminRole?: string;
  action: string;
  module: string;
  targetType: string;
  targetId: string;
  details: string;
  timestamp: string;
}

export interface ShippingZone {
  id: string;
  name: string;
  region: string;
  cities: string[];
  method: string;
  flatFee: number;
  weightRatePerKg?: number;
  freeShippingAbove?: number;
  estimatedDays: string;
  sellerSpecific?: boolean;
  sellerId?: string;
  active: boolean;
  updatedAt: string;
}

export interface Coupon {
  id: string;
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  minOrderAmount: number;
  maxDiscount?: number;
  usageLimit?: number;
  perCustomerLimit?: number;
  usedCount: number;
  expiresAt: string;
  sellerId?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  audience: 'admin' | 'seller' | 'customer' | 'all';
  recipientId?: string;
  recipientEmail?: string;
  type:
    | 'order'
    | 'seller_registration'
    | 'product_moderation'
    | 'buyer_request_new'
    | 'buyer_request_offer'
    | 'buyer_request_accepted'
    | 'group_deal_succeeded'
    | 'group_deal_failed'
    | 'group_deal_cancelled'
    | 'payout'
    | 'refund'
    | 'complaint'
    | 'system';
  title: string;
  message: string;
  read: boolean;
  deliveryChannel: 'in_app' | 'email_pending' | 'sms_pending';
  createdAt: string;
}

export interface SupportTicketReply {
  id: string;
  senderRole: 'admin' | 'customer' | 'seller';
  senderName: string;
  message: string;
  attachmentUrl?: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  requesterRole: 'customer' | 'seller';
  subject: string;
  message: string;
  category: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  assignedAdminId?: string;
  assignedAdminEmail?: string;
  attachmentUrl?: string;
  replies: SupportTicketReply[];
  createdAt: string;
  updatedAt: string;
}

export interface BrandRecord {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string;
  active: boolean;
  updatedAt: string;
}

export interface ProductAttribute {
  id: string;
  name: string;
  type: 'select' | 'color' | 'size' | 'text';
  values: string[];
  active: boolean;
  updatedAt: string;
}

export interface BannerItem {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  linkUrl: string;
  placement: 'hero' | 'offer' | 'category';
  sortOrder: number;
  active: boolean;
  updatedAt: string;
}

export interface StaticPageDoc {
  slug: string;
  title: string;
  content: string;
  published: boolean;
  updatedAt: string;
}

export interface GeneralSettingsConfig {
  siteName: string;
  tagline: string;
  logoUrl: string;
  faviconUrl: string;
  defaultCurrency: string;
  timeZone: string;
  defaultLanguage: string;
  contactEmail: string;
  contactPhone: string;
  contactAddress: string;
  smtpHost?: string;
  smtpFromEmail?: string;
  taxRatePercent: number;
  defaultCommissionRate: number;
  commissionType: 'percentage' | 'fixed';
  fixedCommissionAmount?: number;
  allowSellerRegistration: boolean;
  allowCustomerRegistration: boolean;
  maintenanceMode: boolean;
  requireEmailVerification: boolean;
  maxLoginAttempts: number;
  featuredProductIds?: string[];
  featuredCategoryIds?: string[];
  featuredSellerIds?: string[];
  categoryCommissionRates?: Record<string, number>;
  fbaEnabled?: boolean;
  cloudinaryCloudName?: string;
  cloudinaryUploadPreset?: string;
  updatedAt: string;
}

export type SponsoredDurationDays = 7 | 15 | 30;

export type SponsoredPaymentMethod = 'easypaisa' | 'jazzcash' | 'bank';

export type SponsoredCampaignStatus =
  | 'pending_payment'
  | 'payment_submitted'
  | 'under_review'
  | 'approved'
  | 'active'
  | 'rejected'
  | 'expired'
  | 'cancelled';

export interface SponsoredAccountDetails {
  enabled: boolean;
  accountTitle: string;
  accountNumber: string;
  bankName?: string;
  iban?: string;
  instructions?: string;
}

export interface SponsoredSettingsConfig {
  fees: {
    days7: number;
    days15: number;
    days30: number;
  };
  accounts: {
    easypaisa: SponsoredAccountDetails;
    jazzcash: SponsoredAccountDetails;
    bank: SponsoredAccountDetails;
  };
  updatedAt?: string;
  updatedBy?: string;
}

export interface SponsoredCampaign {
  id: string;
  sellerId: string;
  sellerOwnerId: string;
  sellerName: string;
  sellerEmail?: string;
  productId: string;
  productTitle: string;
  productImageUrl?: string;
  productPrice?: number;
  durationDays: SponsoredDurationDays;
  feePKR: number;
  status: SponsoredCampaignStatus;
  paymentMethod?: SponsoredPaymentMethod;
  transactionId?: string;
  normalizedTxId?: string;
  txLockId?: string;
  proofUrl?: string;
  proofStoragePath?: string;
  proofStorageType?: 'firebase_storage' | 'private_subcollection';
  paymentSubmittedAt?: string;
  reviewedAt?: string;
  reviewedByEmail?: string;
  reviewedById?: string;
  rejectionReason?: string;
  adminNote?: string;
  startDate?: string;
  expiresAt?: string;
  serverReceipt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SponsoredAuditLog {
  id: string;
  campaignId: string;
  sellerId: string;
  sellerOwnerId: string;
  productId: string;
  action:
    | 'created'
    | 'payment_submitted'
    | 'under_review'
    | 'approved'
    | 'activated'
    | 'rejected'
    | 'dates_updated'
    | 'expired'
    | 'cancelled';
  fromStatus?: SponsoredCampaignStatus | '';
  toStatus: SponsoredCampaignStatus;
  actorId: string;
  actorEmail: string;
  actorRole: 'seller' | 'admin' | 'super_admin' | 'system';
  note?: string;
  timestamp: string;
}

export interface HeroBannerSlide {
  id: string;
  desktopImageUrl: string;
  imageUrl?: string;
  mobileImageUrl?: string;
  mainHeading: string;
  highlightedText?: string;
  description: string;
  primaryBtnText: string;
  primaryBtnLink: string;
  secondaryBtnText?: string;
  secondaryBtnLink?: string;
  altText: string;
  enabled: boolean;
  order: number;
  provider?: ExternalImageHostProvider;
  storageType?: 'external_url' | 'base64_firestore';
  desktopImageDocId?: string;
  mobileImageDocId?: string;
}

export interface HeroSliderConfig {
  slides: HeroBannerSlide[];
  autoSlideIntervalMs: number;
  transitionSpeedMs: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface DealBannerSlide {
  id: string;
  imageUrl: string;
  title: string;
  subtitle: string;
  discountPercent: string;
  startDateTime: string;
  endDateTime: string;
  showCountdown: boolean;
  buttonText: string;
  buttonLink: string;
  enabled: boolean;
  order: number;
  provider?: ExternalImageHostProvider;
  storageType?: 'external_url' | 'base64_firestore';
}

export interface DealsSliderConfig {
  deals: DealBannerSlide[];
  autoSlideIntervalMs: number;
  transitionSpeedMs: number;
  updatedAt?: string;
  updatedBy?: string;
}

export type ExternalImageHostProvider = 'imgbb' | 'cloudinary' | 'custom_url' | 'abbasihub_direct';

export interface ImageHostSettings {
  provider: ExternalImageHostProvider;
  heroBannerHostProvider?: ExternalImageHostProvider;
  cloudinaryCloudName: string;
  cloudinaryUploadPreset: string;
  updatedAt?: string;
}

export type BuyerRequestStatus = 'open' | 'offer_received' | 'closed' | 'expired';
export type RequestOfferStatus = 'pending' | 'accepted' | 'rejected';

export interface BuyerRequest {
  id: string;
  buyerId: string;
  buyerName: string;
  title: string;
  categoryId: string;
  categoryName: string;
  budget: number;
  city: string;
  details: string;
  photoUrl?: string;
  status: BuyerRequestStatus;
  offersCount: number;
  acceptedOfferId?: string;
  createdAt: string;
  expiresAt: string;
  updatedAt?: string;
}

export interface RequestOffer {
  id: string;
  requestId: string;
  buyerId: string;
  sellerId: string;
  sellerOwnerId: string;
  sellerName: string;
  sellerRating: number;
  sellerReviewCount: number;
  sellerBadgeLevel?: SellerBadgeLevel;
  price: number;
  message: string;
  productId?: string;
  productTitle?: string;
  status: RequestOfferStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface BuyerRequestSettings {
  expiryDays: number;
  maxRequestsPerDay: number;
  updatedAt?: string;
  updatedBy?: string;
}

export type GroupDealStatus = 'active' | 'succeeded' | 'failed' | 'cancelled';

export interface GroupDeal {
  id: string;
  productId: string;
  productTitle: string;
  productImage?: string;
  sellerId: string;
  sellerOwnerId: string;
  sellerName: string;
  normalPrice: number;
  groupPrice: number;
  requiredPeople: number;
  durationDays: number;
  joinedCount: number;
  status: GroupDealStatus;
  createdAt: string;
  endsAt: string;
  succeededAt?: string;
  orderValidUntil?: string;
  updatedAt?: string;
}

export interface GroupDealMember {
  id: string;
  dealId: string;
  productId: string;
  buyerId: string;
  buyerName: string;
  joinedAt: string;
}

export interface GroupDealSettings {
  enabled: boolean;
  defaultRequiredPeople: number;
  defaultDurationDays: number;
  updatedAt?: string;
  updatedBy?: string;
}



