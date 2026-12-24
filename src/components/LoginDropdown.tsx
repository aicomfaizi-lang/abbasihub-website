import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ShoppingBag, Store } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';

interface LoginDropdownProps {
  tone?: 'primary' | 'inverse';
  fullWidth?: boolean;
  onAfterSelect?: () => void;
}

export const LoginDropdown: React.FC<LoginDropdownProps> = ({
  tone = 'primary',
  fullWidth = false,
  onAfterSelect,
}) => {
  const { navigate } = useMarketplace();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSelect = (authRole: 'buyer' | 'seller') => {
    setOpen(false);
    onAfterSelect?.();
    navigate('login', { authRole });
  };

  const buttonClasses =
    tone === 'inverse'
      ? 'h-8 sm:h-9 px-3 sm:px-3.5 rounded-full bg-white hover:bg-blue-50 text-[#0964D8] text-xs font-bold shadow-xs'
      : 'h-8 sm:h-9 px-3 sm:px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold shadow-xs';

  return (
    <div
      ref={containerRef}
      className={`relative ${fullWidth ? 'w-full' : 'inline-flex shrink-0'}`}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5ED7]/40 ${
          fullWidth ? 'w-full h-10' : ''
        } ${buttonClasses}`}
      >
        <span>Login</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Login Options"
          className={`${
            fullWidth ? 'left-0 right-0 mt-1.5' : 'end-0 mt-2 w-48'
          } absolute top-full bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-50 text-slate-800`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelect('buyer')}
            className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-blue-50 hover:text-[#0B5ED7] flex items-center gap-2.5 text-start cursor-pointer transition-colors"
          >
            <ShoppingBag className="w-4 h-4 text-[#0B5ED7] shrink-0" />
            <span>Login as Buyer</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelect('seller')}
            className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-blue-50 hover:text-[#0B5ED7] flex items-center gap-2.5 text-start cursor-pointer transition-colors"
          >
            <Store className="w-4 h-4 text-[#0B1F3A] shrink-0" />
            <span>Login as Seller</span>
          </button>
        </div>
      )}
    </div>
  );
};
