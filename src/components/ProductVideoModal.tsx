import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { Product } from '../types/marketplace';
import { ProductVideoPlayer } from './ProductVideoPlayer';

interface ProductVideoModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
}

export const ProductVideoModal: React.FC<ProductVideoModalProps> = ({
  product,
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !product) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Product video for ${product.title}`}
      className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[420px] aspect-[9/16] max-h-[88dvh] bg-black rounded-2xl overflow-hidden shadow-2xl border border-white/15"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close video player"
          className="absolute top-3 left-3 z-30 w-9 h-9 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center border border-white/20 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <ProductVideoPlayer product={product} isActive={isOpen} />

        <div className="pointer-events-none absolute bottom-0 inset-x-0 z-20 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 pt-10">
          <div className="text-sm font-bold text-white line-clamp-2">{product.title}</div>
          <div className="text-xs text-white/80 mt-0.5 truncate">{product.sellerName}</div>
        </div>
      </div>
    </div>
  );
};
