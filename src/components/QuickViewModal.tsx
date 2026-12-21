import React, { useEffect, useState } from 'react';
import { Check, MessageCircle, ShoppingCart, Star, X } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { buildWhatsAppOrderUrl, discountPercent, formatPrice } from '../data/catalog';
import { ProductVisual } from './VisualAssets';
import { VerifiedBadge } from './VerifiedBadge';
import { getMainProductImage } from '../lib/productImages';

export const QuickViewModal: React.FC = () => {
  const { quickViewProduct, sellers, setQuickViewProduct, currency, addToCart, navigate, t } = useMarketplace();
  const [selectedVariant, setSelectedVariant] = useState<string>('');

  useEffect(() => {
    setSelectedVariant('');
  }, [quickViewProduct?.id]);

  if (!quickViewProduct) return null;

  const activeVariant = selectedVariant || quickViewProduct.variants?.[0] || '';
  const disc = discountPercent(quickViewProduct.price, quickViewProduct.previousPrice);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setQuickViewProduct(null);
          setSelectedVariant('');
        }
      }}
    >
      <div className="relative bg-white rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-2">
        <button
          onClick={() => { setQuickViewProduct(null); setSelectedVariant(''); }}
          aria-label="Close quick view"
          className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-white shadow border border-slate-200 flex items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="bg-slate-50 p-6 flex items-center justify-center aspect-square md:aspect-auto">
          <ProductVisual
            imageUrl={getMainProductImage(quickViewProduct)}
            visualKey={quickViewProduct.visualKey}
            title={quickViewProduct.title}
            className="w-full h-full max-h-72 object-contain"
          />
        </div>

        <div className="p-6 flex flex-col">
          <div className="text-xs font-medium text-[#0B5ED7] mb-1 flex items-center gap-1 flex-wrap">
            <span>{quickViewProduct.categoryName || 'Products'} · {quickViewProduct.sellerName || 'ABBASIHUB Store'}</span>
            {sellers.find((s) => s.sellerId === quickViewProduct.sellerId)?.status === 'approved' && (
              <VerifiedBadge size="sm" />
            )}
          </div>
          <h3 className="font-display font-bold text-lg text-slate-900 leading-snug mb-2">
            {quickViewProduct.title}
          </h3>

          <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-3">
            <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
            <span className="font-semibold text-slate-800 tabular-nums">
              {(Number(quickViewProduct.rating) || 0).toFixed(1)}
            </span>
            <span>({quickViewProduct.reviewCount ?? 0} reviews)</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 font-medium flex items-center gap-0.5">
              <Check className="w-3 h-3" /> {t.inStock} ({quickViewProduct.stock ?? 0})
            </span>
          </div>

          <div className="flex items-baseline gap-2 mb-3">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatPrice(quickViewProduct.price, currency)}
            </span>
            {quickViewProduct.previousPrice && quickViewProduct.previousPrice > quickViewProduct.price && (
              <>
                <span className="text-sm text-slate-400 line-through tabular-nums">
                  {formatPrice(quickViewProduct.previousPrice, currency)}
                </span>
                {disc > 0 && <span className="text-xs font-bold text-red-600">-{disc}%</span>}
              </>
            )}
          </div>

          <p className="text-sm text-slate-600 line-clamp-3 mb-4">{quickViewProduct.description}</p>

          {quickViewProduct.variants && quickViewProduct.variants.length > 0 && (
            <div className="mb-4">
              <div className="text-xs font-semibold text-slate-700 mb-1.5">Options</div>
              <div className="flex flex-wrap gap-1.5">
                {quickViewProduct.variants.map((v) => (
                  <button
                    key={v}
                    onClick={() => setSelectedVariant(v)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                      activeVariant === v
                        ? 'border-[#0B5ED7] bg-blue-50 text-[#0B5ED7]'
                        : 'border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-auto space-y-2">
            <button
              onClick={() => {
                addToCart(quickViewProduct, 1, activeVariant);
                setQuickViewProduct(null);
              }}
              className="w-full h-10 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" />
              {t.addToCart}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  const id = quickViewProduct.id;
                  setQuickViewProduct(null);
                  navigate('product', { productId: id });
                }}
                className="h-9 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Full Details
              </button>
              <a
                href={buildWhatsAppOrderUrl(
                  `Assalam-o-Alaikum ABBASIHUB! I want to order: ${quickViewProduct.title} (${activeVariant || 'Standard'}) - ${formatPrice(quickViewProduct.price, 'PKR')}`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 rounded-lg bg-[#16A34A] text-white text-xs font-semibold flex items-center justify-center gap-1 hover:bg-[#15803D]"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
