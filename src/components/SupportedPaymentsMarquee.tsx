import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, X } from 'lucide-react';
import type { FooterPaymentLogosConfig } from '../lib/footerSettings';

export type FooterPaymentMethodKey =
  | 'visa'
  | 'mastercard'
  | 'stripe'
  | 'paypal'
  | 'apple-pay'
  | 'google-pay'
  | 'jazzcash'
  | 'easypaisa'
  | 'cod'
  | 'upaisa'
  | 'payoneer';

interface PaymentMethodBrand {
  id: FooterPaymentMethodKey;
  visibilityKey?: keyof FooterPaymentLogosConfig;
  name: string;
  renderLogo: () => React.ReactNode;
}

const FOOTER_PAYMENT_BRANDS: PaymentMethodBrand[] = [
  {
    id: 'visa',
    visibilityKey: 'visa',
    name: 'Visa',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1" aria-hidden="true">
        <span className="font-display font-black italic text-[14px] tracking-tight text-[#1A1F71]">
          VISA
        </span>
      </span>
    ),
  },
  {
    id: 'mastercard',
    visibilityKey: 'mastercard',
    name: 'Mastercard',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1.5" aria-hidden="true">
        <svg viewBox="0 0 28 18" className="w-6 h-4 shrink-0" fill="none">
          <circle cx="10" cy="9" r="7" fill="#EB001B" />
          <circle cx="18" cy="9" r="7" fill="#F79E1B" fillOpacity="0.92" />
        </svg>
        <span className="font-display font-bold text-[11.5px] tracking-tight text-slate-900">
          Mastercard
        </span>
      </span>
    ),
  },
  {
    id: 'stripe',
    visibilityKey: 'stripe',
    name: 'Stripe / Bank Card',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1.5" aria-hidden="true">
        <svg viewBox="0 0 28 20" className="w-6 h-4 shrink-0" fill="none">
          <rect width="28" height="20" rx="3.5" fill="#1E293B" />
          <rect y="4.5" width="28" height="3.5" fill="#635BFF" />
          <rect x="3" y="12.5" width="8" height="2.5" rx="1" fill="#CBD5E1" />
          <circle cx="22.5" cy="14" r="2.3" fill="#EB001B" />
          <circle cx="24.5" cy="14" r="2.3" fill="#F79E1B" fillOpacity="0.9" />
        </svg>
        <span className="font-display font-extrabold text-[13px] tracking-tight text-[#635BFF]">
          stripe
        </span>
      </span>
    ),
  },
  {
    id: 'paypal',
    visibilityKey: 'paypal',
    name: 'PayPal',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1" aria-hidden="true">
        <svg viewBox="0 0 20 22" className="w-4 h-4 shrink-0" fill="none">
          <path
            d="M6.4 1.5h6.1c2.8 0 4.6 1.4 4.1 4.3-.6 3.5-2.8 5.2-6.1 5.2H8.4l-1 6.3H4L6.4 1.5Z"
            fill="#003087"
          />
          <path
            d="M8.8 5.8h5.3c2.4 0 3.9 1.2 3.4 3.7-.5 3-2.4 4.5-5.2 4.5h-1.8l-.9 5.5H6.8l2-13.7Z"
            fill="#0079C1"
          />
        </svg>
        <span className="font-display font-extrabold text-[13px] tracking-tight">
          <span className="text-[#003087]">Pay</span>
          <span className="text-[#0079C1]">Pal</span>
        </span>
      </span>
    ),
  },
  {
    id: 'apple-pay',
    visibilityKey: 'applePay',
    name: 'Apple Pay',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1 text-slate-950" aria-hidden="true">
        <svg viewBox="0 0 18 22" className="w-3.5 h-4 shrink-0 fill-current">
          <path d="M14.7 11.6c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.7-1.3-.1-2.5.8-3.1.8-.7 0-1.7-.7-2.8-.7-1.4 0-2.8.8-3.5 2.1-1.5 2.6-.4 6.5 1 8.6.7 1 1.5 2.2 2.6 2.1 1 0 1.4-.7 2.7-.7s1.6.7 2.7.7c1.1 0 1.9-1 2.6-2.1.8-1.2 1.1-2.3 1.2-2.4-.1 0-2.2-.8-2.2-3.4ZM12.6 5.1c.6-.7 1-1.7.9-2.7-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6 1 .1 2-.5 2.5-1.2Z" />
        </svg>
        <span className="font-display font-bold text-[13px] tracking-tight">Pay</span>
      </span>
    ),
  },
  {
    id: 'google-pay',
    visibilityKey: 'googlePay',
    name: 'Google Pay',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0">
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62Z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z"
          />
        </svg>
        <span className="font-display font-semibold text-[13px] text-slate-700 tracking-tight">
          Pay
        </span>
      </span>
    ),
  },
  {
    id: 'jazzcash',
    visibilityKey: 'jazzcash',
    name: 'JazzCash',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1.5" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0">
          <circle cx="12" cy="12" r="11" fill="#C8102E" />
          <path d="M7.5 13.5c2.2 2.4 6.8 2.4 9 0l-1.5 3.6h-6L7.5 13.5Z" fill="#F5B800" />
          <text
            x="12"
            y="12.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="8.5"
            fontWeight="800"
            fontFamily="system-ui, sans-serif"
          >
            JC
          </text>
        </svg>
        <span className="font-display font-extrabold text-[12.5px] tracking-tight">
          <span className="text-[#C8102E]">Jazz</span>
          <span className="text-slate-900">Cash</span>
        </span>
      </span>
    ),
  },
  {
    id: 'easypaisa',
    visibilityKey: 'easypaisa',
    name: 'Easypaisa',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1.5" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0">
          <circle cx="12" cy="12" r="11" fill="#00A859" />
          <path
            d="M8 12.2c0-2.4 1.8-4.2 4.2-4.2 2 0 3.5 1.2 3.8 3H11.5v1.6h4.4c-.3 1.9-1.8 3.2-3.7 3.2-2.4 0-4.2-1.6-4.2-3.6Z"
            fill="#FFFFFF"
          />
        </svg>
        <span className="font-display font-extrabold text-[12.5px] tracking-tight">
          <span className="text-[#00A859]">easy</span>
          <span className="text-slate-900">paisa</span>
        </span>
      </span>
    ),
  },
  {
    id: 'cod',
    visibilityKey: 'cod',
    name: 'Cash on Delivery (COD)',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1.5" aria-hidden="true">
        <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-extrabold leading-none">
          COD
        </span>
        <span className="font-display font-bold text-[11.5px] tracking-tight text-slate-900">
          Cash on Delivery
        </span>
      </span>
    ),
  },
  {
    id: 'upaisa',
    name: 'UPaisa',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1.5" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0">
          <rect width="24" height="24" rx="6" fill="#F97316" />
          <path
            d="M7.5 7.5v5.3c0 2.5 2 4.2 4.5 4.2s4.5-1.7 4.5-4.2V7.5h-2.5v5.1c0 1.2-.8 2-2 2s-2-.8-2-2V7.5H7.5Z"
            fill="#FFFFFF"
          />
        </svg>
        <span className="font-display font-extrabold text-[12.5px] tracking-tight">
          <span className="text-[#EA580C]">U</span>
          <span className="text-slate-900">Paisa</span>
        </span>
      </span>
    ),
  },
  {
    id: 'payoneer',
    name: 'Payoneer',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1.5" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 shrink-0" fill="none">
          <defs>
            <linearGradient id="payoneerRingGrad" x1="0" y1="0" x2="24" y2="24">
              <stop offset="0%" stopColor="#FF4800" />
              <stop offset="50%" stopColor="#8B5CF6" />
              <stop offset="100%" stopColor="#06B6D4" />
            </linearGradient>
          </defs>
          <circle cx="12" cy="12" r="8.5" stroke="url(#payoneerRingGrad)" strokeWidth="4" />
        </svg>
        <span className="font-display font-bold text-[12.5px] tracking-tight text-slate-900">
          Payoneer
        </span>
      </span>
    ),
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

  const openPaymentForm = useCallback((method: FooterPaymentMethodKey) => {
    const matched = FOOTER_PAYMENT_BRANDS.find((item) => item.id === method);
    if (!matched) return;
    setActiveMethod(matched);
    setStatusMessage('');
  }, []);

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

  return (
    <>
      <div className="payment-marquee-viewport" dir="ltr" aria-label="Supported Payment Methods">
        <div className="payment-marquee-track">
          {[...visibleBrands, ...visibleBrands].map((brand, idx) => (
            <button
              key={`${brand.id}-${idx}`}
              type="button"
              data-method={brand.id}
              onClick={() => openPaymentForm(brand.id)}
              title={`Pay with ${brand.name}`}
              aria-label={`Pay with ${brand.name}`}
              className="payment-logo-card h-10 px-3.5 rounded-lg border border-white/20 shadow-xs inline-flex items-center justify-center shrink-0 cursor-pointer hover:scale-[1.03] hover:shadow-md transition-transform focus:outline-none focus:ring-2 focus:ring-blue-400"
            >
              {brand.renderLogo()}
            </button>
          ))}
        </div>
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
                <span className="payment-logo-card h-8 px-2.5 rounded-md border border-slate-200 inline-flex items-center justify-center shrink-0">
                  {activeMethod.renderLogo()}
                </span>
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
                  placeholder="name@example.com or 03XX-XXXXXXX"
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
