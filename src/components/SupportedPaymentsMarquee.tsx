import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, X } from 'lucide-react';
import type { FooterPaymentLogosConfig } from '../lib/footerSettings';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  PAYMENT_LOCKED_TOAST,
  PaymentControlKey,
  isPaymentMethodLocked,
} from '../lib/paymentMethodRegistry';
import { PaymentMethodLogo } from './PaymentMethodLogo';

export type FooterPaymentMethodKey =
  | 'visa'
  | 'mastercard'
  | 'stripe'
  | 'paypal'
  | 'apple-pay'
  | 'google-pay'
  | 'jazzcash'
  | 'easypaisa'
  | 'bank'
  | 'wallet'
  | 'cod'
  | 'upaisa'
  | 'payoneer';

interface PaymentMethodBrand {
  id: FooterPaymentMethodKey;
  controlKey: PaymentControlKey;
  visibilityKey?: keyof FooterPaymentLogosConfig;
  name: string;
  shortName: string;
}

const FOOTER_PAYMENT_BRANDS: PaymentMethodBrand[] = [
  {
    id: 'jazzcash',
    controlKey: 'jazzcash',
    visibilityKey: 'jazzcash',
    name: 'JazzCash',
    shortName: 'JazzCash',
  },
  {
    id: 'easypaisa',
    controlKey: 'easypaisa',
    visibilityKey: 'easypaisa',
    name: 'Easypaisa',
    shortName: 'Easypaisa',
  },
  {
    id: 'bank',
    controlKey: 'bank',
    name: 'Bank Transfer',
    shortName: 'Bank',
  },
  {
    id: 'cod',
    controlKey: 'cod',
    visibilityKey: 'cod',
    name: 'Cash on Delivery (COD)',
    shortName: 'COD',
  },
  {
    id: 'wallet',
    controlKey: 'wallet',
    name: 'Buyer Wallet',
    shortName: 'Wallet',
  },
  {
    id: 'visa',
    controlKey: 'visa',
    visibilityKey: 'visa',
    name: 'Visa',
    shortName: 'Visa',
  },
  {
    id: 'mastercard',
    controlKey: 'mastercard',
    visibilityKey: 'mastercard',
    name: 'Mastercard',
    shortName: 'Mastercard',
  },
  {
    id: 'stripe',
    controlKey: 'stripe',
    visibilityKey: 'stripe',
    name: 'Stripe',
    shortName: 'Stripe',
  },
  {
    id: 'paypal',
    controlKey: 'paypal',
    visibilityKey: 'paypal',
    name: 'PayPal',
    shortName: 'PayPal',
  },
  {
    id: 'apple-pay',
    controlKey: 'apple_pay',
    visibilityKey: 'applePay',
    name: 'Apple Pay',
    shortName: 'Apple Pay',
  },
  {
    id: 'google-pay',
    controlKey: 'google_pay',
    visibilityKey: 'googlePay',
    name: 'Google Pay',
    shortName: 'Google Pay',
  },
  {
    id: 'upaisa',
    controlKey: 'upaisa',
    name: 'UPaisa',
    shortName: 'UPaisa',
  },
  {
    id: 'payoneer',
    controlKey: 'payoneer',
    name: 'Payoneer',
    shortName: 'Payoneer',
  },
];

declare global {
  interface Window {
    openPaymentForm?: (method: FooterPaymentMethodKey) => void;
    handlePayment?: (method: FooterPaymentMethodKey) => void;
  }
}

export const SupportedPaymentsMarquee: React.FC<{
  visibility?: FooterPaymentLogosConfig;
}> = ({ visibility }) => {
  const { paymentMethodLocks, paymentMethodLogos, showToast } = useMarketplace();
  const [activeMethod, setActiveMethod] = useState<PaymentMethodBrand | null>(null);
  const [payerName, setPayerName] = useState('');
  const [payerContact, setPayerContact] = useState('');
  const [amount, setAmount] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const visibleBrands = useMemo(() => {
    if (!visibility) return FOOTER_PAYMENT_BRANDS;
    return FOOTER_PAYMENT_BRANDS.filter((brand) => {
      if (!brand.visibilityKey) return true;
      return visibility[brand.visibilityKey] !== false;
    });
  }, [visibility]);

  const openPaymentForm = useCallback(
    (method: FooterPaymentMethodKey) => {
      const matched = FOOTER_PAYMENT_BRANDS.find((item) => item.id === method);
      if (!matched) return;
      if (isPaymentMethodLocked(matched.controlKey, paymentMethodLocks)) {
        showToast(PAYMENT_LOCKED_TOAST, 'info');
        return;
      }
      setActiveMethod(matched);
      setStatusMessage('');
    },
    [paymentMethodLocks, showToast],
  );

  const closeModal = useCallback(() => {
    setActiveMethod(null);
    setStatusMessage('');
  }, []);

  const handlePayment = useCallback((method: FooterPaymentMethodKey) => {
    const matched = FOOTER_PAYMENT_BRANDS.find((item) => item.id === method);
    if (!matched) return;
    setStatusMessage('Payment gateway will be connected soon.');
  }, []);

  useEffect(() => {
    window.openPaymentForm = openPaymentForm;
    window.handlePayment = handlePayment;
    return () => {
      delete window.openPaymentForm;
      delete window.handlePayment;
    };
  }, [openPaymentForm, handlePayment]);

  useEffect(() => {
    if (!activeMethod) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMethod, closeModal]);

  const onFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMethod) return;
    handlePayment(activeMethod.id);
  };

  if (visibleBrands.length === 0) return null;

  const renderBadge = (brand: PaymentMethodBrand, keyProp: string) => {
    const locked = isPaymentMethodLocked(brand.controlKey, paymentMethodLocks);
    return (
      <button
        key={keyProp}
        type="button"
        data-method={brand.id}
        data-locked={locked ? 'true' : 'false'}
        onClick={() => openPaymentForm(brand.id)}
        title={locked ? `${brand.name} — Coming Soon` : `Pay with ${brand.name}`}
        aria-label={locked ? `${brand.name} (locked, coming soon)` : `Pay with ${brand.name}`}
        className={`h-10 px-2.5 rounded-lg border inline-flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer transition-all focus:outline-none focus:ring-2 focus:ring-blue-400 ${
          locked
            ? 'bg-slate-200/90 border-slate-300 text-slate-600 opacity-80 hover:opacity-95'
            : 'payment-logo-card border-white/25 shadow-xs hover:scale-[1.03] hover:shadow-md'
        }`}
      >
        <PaymentMethodLogo
          method={brand.controlKey}
          customLogos={paymentMethodLogos}
          locked={locked}
          size="sm"
        />
        <span
          className={`font-display font-bold text-[12px] tracking-tight ${
            locked ? 'text-slate-600' : 'text-slate-900'
          }`}
        >
          {brand.shortName}
        </span>
        {locked && (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-300/90 text-slate-700 text-[9px] font-extrabold uppercase leading-none">
            <Lock className="w-2.5 h-2.5 shrink-0" />
            Soon
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      {/* Mobile: preserve existing scrolling marquee */}
      <div className="payment-marquee-viewport md:hidden" dir="ltr" aria-label="Supported Payment Methods">
        <div className="payment-marquee-track">
          {[...visibleBrands, ...visibleBrands].map((brand, idx) =>
            renderBadge(brand, `${brand.id}-${idx}`),
          )}
        </div>
      </div>

      {/* Desktop / Laptop: all payment badges fully visible with clean wrapping */}
      <div
        className="hidden md:flex md:flex-wrap md:items-center md:gap-2.5 w-full min-w-0"
        dir="ltr"
        aria-label="Supported Payment Methods"
      >
        {visibleBrands.map((brand) => renderBadge(brand, brand.id))}
      </div>

      {activeMethod && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="footer-payment-modal-title"
          onClick={closeModal}
        >
          <div
            className="w-full max-w-md bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <PaymentMethodLogo
                  method={activeMethod.controlKey}
                  customLogos={paymentMethodLogos}
                  size="md"
                />
                <h3
                  id="footer-payment-modal-title"
                  className="font-display font-bold text-base text-slate-900 truncate"
                >
                  Pay with {activeMethod.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close payment modal"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={onFormSubmit} className="p-5 space-y-4">
              <div>
                <label
                  htmlFor="footer-pay-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Name
                </label>
                <input
                  id="footer-pay-name"
                  type="text"
                  required
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 outline-none focus:border-[#0B5ED7]"
                />
              </div>

              <div>
                <label
                  htmlFor="footer-pay-contact"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Email / Phone
                </label>
                <input
                  id="footer-pay-contact"
                  type="text"
                  required
                  value={payerContact}
                  onChange={(e) => setPayerContact(e.target.value)}
                  placeholder="name@example.com or 0300-1234567"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 outline-none focus:border-[#0B5ED7]"
                />
              </div>

              <div>
                <label
                  htmlFor="footer-pay-amount"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Amount
                </label>
                <input
                  id="footer-pay-amount"
                  type="number"
                  min={1}
                  step="any"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g. 1500"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 outline-none focus:border-[#0B5ED7]"
                />
              </div>

              {statusMessage && (
                <div
                  role="status"
                  className="rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-xs font-semibold text-[#0B5ED7]"
                >
                  {statusMessage}
                </div>
              )}

              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                Proceed to Pay
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
