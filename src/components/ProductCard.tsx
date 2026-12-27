import React from 'react';
import { Eye, Heart, MapPin, ShoppingCart, Star } from 'lucide-react';
import { Product } from '../types/marketplace';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { discountPercent, formatPrice } from '../data/catalog';
import { ProductVisual } from './VisualAssets';
import { VerifiedBadge } from './VerifiedBadge';
import { SellerBadgePill } from './SellerBadgePill';
import { isProductSponsoredActive } from '../lib/sponsored';
import { getMainProductImage } from '../lib/productImages';
import { getFulfillmentBadgeMeta } from '../lib/fulfillment';

interface ProductCardProps {
  product: Product;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const { currency, sellers, navigate, addToCart, wishlist, toggleWishlist, setQuickViewProduct, t, fbaEnabled, getSellerBadgeInfo } =
    useMarketplace();
  const { websiteName } = useSiteConfig();

  const isSaved = wishlist.includes(product.id);
  const disc = discountPercent(product.price, product.previousPrice);
  const sellerObj = sellers.find((s) => s.sellerId === product.sellerId);
  const isVerifiedSeller = sellerObj?.status === 'approved' && !sellerObj?.isBlocked;
  const sellerBadge = getSellerBadgeInfo(product.sellerId, sellerObj);
  const isSponsored = isProductSponsoredActive(product);
  const fulfillmentBadge = getFulfillmentBadgeMeta(product.fulfillmentMode, fbaEnabled, websiteName);

  return (
    <div className="group bg-white rounded-xl border border-slate-200/80 hover:border-[#0B5ED7]/40 hover:shadow-md transition-all duration-200 flex flex-col overflow-hidden">
      {/* Image area */}
      <div className="relative aspect-square bg-white p-4 overflow-hidden">
        <button
          onClick={() => navigate('product', { productId: product.id })}
          className="w-full h-full block cursor-pointer"
          aria-label={`View ${product.title}`}
        >
          <ProductVisual
            imageUrl={getMainProductImage(product)}
            visualKey={product.visualKey}
            title={product.title}
            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
          />
        </button>

        {/* Wishlist & Quick View */}
        <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5">
          <button
            onClick={() => toggleWishlist(product.id)}
            aria-label={isSaved ? 'Remove from wishlist' : 'Add to wishlist'}
            className={`w-8 h-8 rounded-full bg-white shadow-sm border border-slate-100 flex items-center justify-center transition-colors cursor-pointer ${
              isSaved ? 'text-red-500' : 'text-slate-400 hover:text-red-500'
            }`}
          >
            <Heart className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
          </button>
          <button
            onClick={() => setQuickViewProduct(product)}
            aria-label="Quick view"
            className="w-8 h-8 rounded-full bg-white shadow-sm border border-slate-100 flex items-center justify-center text-slate-400 hover:text-[#0B5ED7] opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
          >
            <Eye className="w-4 h-4" />
          </button>
        </div>

        <div className="absolute top-2.5 left-2.5 flex flex-col items-start gap-1">
          {disc > 0 && (
            <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-bold tabular-nums">
              -{disc}%
            </span>
          )}
          {isSponsored && (
            <span className="px-2 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold uppercase tracking-wide shadow-2xs">
              Sponsored
            </span>
          )}
        </div>
      </div>

      {/* Details */}
      <div className="p-3.5 pt-1 flex-1 flex flex-col">
        <div className="flex items-center gap-1 flex-wrap mb-1 min-w-0">
          <button
            onClick={() => navigate('seller-store', { sellerId: product.sellerId })}
            className="text-[11px] text-slate-500 hover:text-[#0B5ED7] text-left flex items-center gap-1 min-w-0 cursor-pointer"
          >
            <span className="truncate">{product.sellerName || `${websiteName} Store`}</span>
            {isVerifiedSeller && <VerifiedBadge size="sm" />}
          </button>
          <SellerBadgePill level={sellerBadge.level} config={sellerBadge.levelConfig} size="xs" />
        </div>

        <button
          onClick={() => navigate('product', { productId: product.id })}
          className="text-sm font-semibold text-slate-900 hover:text-[#0B5ED7] text-left line-clamp-2 min-h-[2.5rem] leading-snug mb-1.5 cursor-pointer"
        >
          {product.title}
        </button>

        <div className="flex items-baseline gap-2 flex-wrap mb-1">
          <span className="text-[15px] font-bold text-slate-900 tabular-nums">
            {formatPrice(product.price, currency)}
          </span>
          {product.previousPrice && product.previousPrice > product.price && (
            <span className="text-xs text-slate-400 line-through tabular-nums">
              {formatPrice(product.previousPrice, currency)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 text-xs text-slate-500 mb-3">
          <Star
            className={`w-3.5 h-3.5 ${
              (product.reviewCount ?? 0) > 0 ? 'text-amber-400 fill-amber-400' : 'text-slate-300'
            }`}
          />
          <span className="font-semibold text-slate-700 tabular-nums">
            {(product.reviewCount ?? 0) > 0 ? (Number(product.rating) || 0).toFixed(1) : '0.0'}
          </span>
          <span className="tabular-nums">
            ({product.reviewCount ?? 0} {(product.reviewCount ?? 0) === 1 ? 'review' : 'reviews'})
          </span>
          {product.isSample && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[10px] text-slate-400">{t.sampleLabel}</span>
            </>
          )}
        </div>

        <div className="mb-2.5 flex items-center gap-1.5 flex-wrap">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-bold ${fulfillmentBadge.className}`}
          >
            {fulfillmentBadge.label}
          </span>
          {(sellerObj?.city || sellerObj?.country) && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
              <MapPin className="w-2.5 h-2.5 text-[#0B5ED7] shrink-0" />
              <span className="truncate max-w-[110px]">
                {sellerObj?.city
                  ? sellerObj.country && sellerObj.country !== 'Pakistan'
                    ? `${sellerObj.city}, ${sellerObj.country}`
                    : sellerObj.city
                  : sellerObj?.country}
              </span>
            </span>
          )}
        </div>

        <button
          onClick={() => addToCart(product, 1)}
          className="mt-auto w-full h-9 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <ShoppingCart className="w-3.5 h-3.5" />
          <span className="truncate">{t.addToCart}</span>
        </button>
      </div>
    </div>
  );
};
