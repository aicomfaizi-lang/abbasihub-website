import React, { useState } from 'react';
import { Check, MapPin, MessageCircle, MessageSquare, RotateCcw, Star, Store } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { ProductCard } from '../components/ProductCard';
import { SellerChatBox } from '../components/SellerChatBox';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { SellerBadgePill } from '../components/SellerBadgePill';
import { buildSellerWhatsAppUrl } from '../lib/sellerBadges';
import { safeArray } from '../lib/safeArrays';

export const SellerStorefrontPage: React.FC = () => {
  const { sellers, products, selectedSellerId, firebaseUser, userProfile, navigate, showToast, getSellerBadgeInfo } =
    useMarketplace();
  const { websiteName } = useSiteConfig();
  const [following, setFollowing] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const safeSellers = safeArray(sellers);
  const safeProducts = safeArray(products);
  const seller = safeSellers.find((s) => s.sellerId === selectedSellerId) || safeSellers[0];
  const storeProducts = safeProducts.filter((p) => p.sellerId === seller?.sellerId);

  if (!seller) {
    return (
      <div className="max-w-[700px] mx-auto px-4 py-16 text-center">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-8 space-y-3">
          <Store className="w-10 h-10 text-slate-400 mx-auto" />
          <h1 className="font-display font-bold text-xl text-slate-900">Store Not Available</h1>
          <p className="text-sm text-slate-500">
            No active seller storefront matched your selection right now.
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

  const chatId = firebaseUser ? `${seller.sellerId}_${firebaseUser.uid}` : '';
  const sellerBadge = getSellerBadgeInfo(seller.sellerId, seller);
  const whatsappUrl = sellerBadge.canShowWhatsApp
    ? buildSellerWhatsAppUrl({
        phone: seller.whatsappNumber,
        productTitle: `${seller.storeName} products`,
        formattedPrice: 'Store Inquiry',
        websiteName,
      })
    : '';

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Storefront Hero Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className={`h-36 sm:h-48 bg-gradient-to-r ${seller.bannerStyle} relative overflow-hidden`}>
          {seller.banner && (
            <img
              src={seller.banner}
              alt={`${seller.storeName} banner`}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-black/15" />
        </div>

        <div className="px-4 sm:px-6 pb-6 pt-0 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4 min-w-0 flex-1">
            <div className={`w-20 h-20 sm:w-24 sm:h-24 -mt-10 sm:-mt-12 relative z-10 rounded-full ${seller.logoColor || 'bg-[#0B5ED7]'} text-white font-display font-extrabold text-3xl flex items-center justify-center ring-4 ring-white shadow-md overflow-hidden shrink-0`}>
              {seller.logo ? (
                <img
                  src={seller.logo}
                  alt={seller.storeName || 'Store'}
                  className="w-full h-full object-cover"
                />
              ) : (
                (seller.storeName || 'S').charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0 flex-1 pt-1 sm:pt-3">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 break-words">
                  {seller.storeName || 'ABBASIHUB Store'}
                </h1>
                {seller.status === 'approved' && !seller.isBlocked && (
                  <VerifiedBadge size="md" showLabel />
                )}
                <SellerBadgePill level={sellerBadge.level} config={sellerBadge.levelConfig} size="sm" />
              </div>
              <p className="text-sm text-slate-600 mt-0.5 break-words">{seller.tagline}</p>
              <div className="flex items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-1.5 flex-wrap">
                <span className="flex items-center gap-1">
                  <Star
                    className={`w-3.5 h-3.5 ${
                      (seller.reviewCount ?? 0) > 0
                        ? 'text-amber-400 fill-amber-400'
                        : 'text-slate-300'
                    }`}
                  />
                  <strong className="text-slate-800">
                    {(seller.reviewCount ?? 0) > 0 ? (Number(seller.rating) || 0).toFixed(1) : '0.0'}
                  </strong>{' '}
                  ({seller.reviewCount ?? 0} {(seller.reviewCount ?? 0) === 1 ? 'review' : 'reviews'})
                </span>
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#0B5ED7]" /> {[seller.area, seller.city, seller.country].filter(Boolean).join(', ') || 'Global Store'}
                </span>
                <span className="tabular-nums">{storeProducts.length} Products</span>
                <span className="tabular-nums">{(seller.followersCount ?? 0) + (following ? 1 : 0)} Followers</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0 pt-1 lg:pt-3">
            <button
              onClick={() => {
                setFollowing((f) => !f);
                showToast(following ? `Unfollowed ${seller.storeName}` : `Following ${seller.storeName}`, 'info');
              }}
              className={`h-10 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                following
                  ? 'bg-blue-50 text-[#0B5ED7] border border-[#0B5ED7]/40'
                  : 'bg-[#0B5ED7] text-white hover:bg-[#094BB0]'
              }`}
            >
              {following ? <Check className="w-4 h-4" /> : <Store className="w-4 h-4" />}
              {following ? 'Following' : 'Follow Store'}
            </button>

            {sellerBadge.canChat && (
              <button
                type="button"
                onClick={() => {
                  if (!firebaseUser) {
                    showToast('Please sign in first to chat with this seller.', 'info');
                    navigate('account');
                    return;
                  }
                  setChatOpen((v) => !v);
                }}
                className="h-10 px-4 rounded-lg border border-[#0B5ED7] text-[#0B5ED7] bg-blue-50/50 hover:bg-blue-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" />
                Chat Here
              </button>
            )}

            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 px-4 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                WhatsApp
              </a>
            )}
          </div>
        </div>
      </div>

      {/* In-App Live Chat Box */}
      {chatOpen && sellerBadge.canChat && firebaseUser && (
        <SellerChatBox
          chatId={chatId}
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
      )}

      {/* Store Info & Policies */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-5">
          <h2 className="font-display font-bold text-sm text-slate-900 mb-1.5">About this Store</h2>
          <p className="text-sm text-slate-600 leading-relaxed">{seller.description}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 space-y-2">
          <h2 className="font-display font-bold text-sm text-slate-900">Shipping &amp; Return Policies</h2>
          <p className="text-sm text-slate-600 leading-relaxed">{seller.policies}</p>
          <div className="pt-1.5 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>7 Days Easy Return &amp; Buyer Protection Supported</span>
          </div>
        </div>
      </div>

      {/* Store Catalog */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display font-bold text-lg text-slate-900">
            Products from {seller.storeName}
          </h2>
          <button
            onClick={() => navigate('category', { categoryId: 'all' })}
            className="text-xs font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
          >
            Browse All Stores
          </button>
        </div>
        {storeProducts.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            This store has not published any active products yet.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
            {storeProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
