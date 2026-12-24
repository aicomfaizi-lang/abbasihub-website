import React, { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  CheckCircle2,
  Globe,
  Loader2,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  ShoppingBag,
  Store,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { PAKISTAN_CITIES } from '../data/catalog';
import { COUNTRIES } from '../data/localization';
import {
  compressPaymentScreenshot,
  getConfiguredManualMethods,
  ManualPaymentMethodId,
} from '../lib/manualPayments';
import { resolveCountryPaymentMap } from '../lib/paymentConfig';
import { CartItem, CountryCode, MarketplaceOrder, PaymentMethod } from '../types/marketplace';
import { ManualPaymentAccountBox } from '../components/ManualPaymentAccountBox';
import { ProductVisual } from '../components/VisualAssets';
import { db } from '../lib/firebase';
import { getBuyerWalletBalance } from '../lib/walletBalances';
import { isDemoOrderRecord } from '../data/demoCatalog';
import { isDemoCartItem } from '../lib/demoModeHelpers';

interface Props {
  mode: 'cart' | 'checkout';
}

export const CartCheckoutPage: React.FC<Props> = ({ mode }) => {
  const {
    cart,
    cartSubtotal,
    cartShipping,
    country,
    setCountry,
    currency,
    formatCurrency,
    paymentConfig,
    navigate,
    updateCartQty,
    removeFromCart,
    firebaseUser,
    userProfile,
    placeOrder,
    showToast,
    isOffline,
    t,
    ap,
  } = useMarketplace();

  const [buyerName, setBuyerName] = useState(userProfile?.displayName || firebaseUser?.displayName || '');
  const [buyerPhone, setBuyerPhone] = useState(userProfile?.phone || '');
  const [shippingAddress, setShippingAddress] = useState(userProfile?.address || '');
  const [city, setCity] = useState(
    userProfile?.city || (country === 'PK' ? 'Islamabad' : ''),
  );
  const [postalCode, setPostalCode] = useState(userProfile?.postalCode || '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('jazzcash');
  const [manualTid, setManualTid] = useState('');
  const [manualScreenshot, setManualScreenshot] = useState('');
  const [uploadingShot, setUploadingShot] = useState(false);
  const [easyReturn, setEasyReturn] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<MarketplaceOrder | null>(null);
  const [buyerWalletBalance, setBuyerWalletBalance] = useState(0);

  // Live Buyer Wallet balance ONLY (never reads sellerWalletBalance)
  useEffect(() => {
    if (!firebaseUser) {
      setBuyerWalletBalance(0);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setBuyerWalletBalance(getBuyerWalletBalance(snap.data() as { buyerWalletBalance?: number; walletBalance?: number }));
        } else {
          setBuyerWalletBalance(0);
        }
      },
      () => setBuyerWalletBalance(0),
    );
    return () => unsub();
  }, [firebaseUser]);

  const currentCountryMeta = useMemo(
    () => COUNTRIES.find((c) => c.code === country) || COUNTRIES[0],
    [country],
  );

  const countryPaymentMap = useMemo(
    () => resolveCountryPaymentMap(country, paymentConfig),
    [country, paymentConfig],
  );
  const isCodEnabled = countryPaymentMap.cod;

  // Strictly show ONLY manual methods saved in Admin Panel > Payment Settings (zero hardcoded numbers)
  const configuredManualMethods = useMemo(
    () => getConfiguredManualMethods(paymentConfig),
    [paymentConfig],
  );

  const selectedManualAccount = useMemo(
    () => configuredManualMethods.find((m) => m.id === paymentMethod) || null,
    [configuredManualMethods, paymentMethod],
  );

  // Keep selected paymentMethod valid against live Payment Settings (allow buyer_wallet and COD when enabled)
  useEffect(() => {
    if (paymentMethod === 'buyer_wallet') return;
    if (paymentMethod === 'cod' && isCodEnabled) return;
    if (configuredManualMethods.some((m) => m.id === paymentMethod)) return;
    if (isCodEnabled) {
      setPaymentMethod('cod');
    } else if (configuredManualMethods.length > 0) {
      setPaymentMethod(configuredManualMethods[0].id as PaymentMethod);
    }
  }, [configuredManualMethods, isCodEnabled, paymentMethod]);

  // Adjust city when switching between Pakistan and international countries
  const handleCountryChange = (nextCountry: CountryCode) => {
    setCountry(nextCountry);
    if (nextCountry === 'PK') {
      if (!city || !PAKISTAN_CITIES.includes(city)) {
        setCity('Islamabad');
      }
    } else if (PAKISTAN_CITIES.includes(city)) {
      setCity('');
    }
  };

  useEffect(() => {
    if (userProfile) {
      setBuyerName((prev) => prev || userProfile.displayName || firebaseUser?.displayName || '');
      setBuyerPhone((prev) => prev || userProfile.phone || '');
      setShippingAddress((prev) => prev || userProfile.address || '');
      if (country === 'PK') {
        setCity((prev) => (prev === 'Islamabad' && userProfile.city ? userProfile.city : prev));
      }
      setPostalCode((prev) => prev || userProfile.postalCode || '');
    } else if (firebaseUser?.displayName) {
      setBuyerName((prev) => prev || firebaseUser.displayName || '');
    }
  }, [country, firebaseUser?.displayName, userProfile]);

  const groupedBySeller = useMemo(() => {
    const map = new Map<string, { sellerName: string; items: CartItem[]; shipping: number; subtotal: number }>();
    for (const item of cart) {
      const existing = map.get(item.sellerId) || {
        sellerName: item.sellerName,
        items: [],
        shipping: 0,
        subtotal: 0,
      };
      existing.items.push(item);
      existing.shipping = Math.max(existing.shipping, item.shippingFee || 0);
      existing.subtotal += item.price * item.quantity;
      map.set(item.sellerId, existing);
    }
    return Array.from(map.entries());
  }, [cart]);

  const grandTotal = cartSubtotal + cartShipping;
  const hasDemoCartItems = useMemo(() => cart.some((item) => isDemoCartItem(item)), [cart]);

  const isBuyerWalletSelected = paymentMethod === 'buyer_wallet';
  const isCodSelected = paymentMethod === 'cod' && isCodEnabled;
  const requiresManualProof = !isBuyerWalletSelected && !isCodSelected;
  const hasEnoughBuyerWallet = buyerWalletBalance >= grandTotal && grandTotal > 0;
  const hasEnabledPayment = isBuyerWalletSelected
    ? hasEnoughBuyerWallet
    : isCodSelected || configuredManualMethods.length > 0;
  const manualProofComplete = isBuyerWalletSelected
    ? hasEnoughBuyerWallet
    : isCodSelected
      ? true
      : Boolean(selectedManualAccount && manualTid.trim().length > 0 && manualScreenshot.length > 0);

  const localizeMethodLabel = (methodId: string) => {
    if (methodId === 'cod') return 'Cash on Delivery (COD)';
    if (methodId === 'jazzcash') return ap.jazzcash;
    if (methodId === 'easypaisa') return ap.easypaisa;
    if (methodId === 'bank') return ap.bankTransfer;
    return methodId.replace(/_/g, ' ').toUpperCase();
  };

  const handleManualScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingShot(true);
    try {
      const compressed = await compressPaymentScreenshot(file);
      setManualScreenshot(compressed);
      showToast(ap.screenshotAttached, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : ap.screenshotError,
        'error',
      );
    } finally {
      setUploadingShot(false);
    }
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOffline) {
      showToast(ap.errNetworkRequired, 'error');
      return;
    }
    if (!firebaseUser) {
      showToast('Please login to complete checkout.', 'info');
      navigate('login');
      return;
    }
    if (!buyerName.trim() || !buyerPhone.trim() || !city.trim() || !shippingAddress.trim()) {
      showToast(ap.errCompleteDeliveryFields, 'error');
      return;
    }
    if (isBuyerWalletSelected) {
      if (!hasEnoughBuyerWallet) {
        showToast(
          `Insufficient Buyer Wallet balance (Available: ${formatCurrency(buyerWalletBalance)}). Please Add Money first.`,
          'error',
        );
        return;
      }
    } else if (!isCodSelected) {
      if (!selectedManualAccount) {
        showToast(ap.errSelectPaymentMethod, 'error');
        return;
      }
      if (!manualTid.trim()) {
        showToast(ap.errTidRequired, 'error');
        return;
      }
      if (!manualScreenshot) {
        showToast(ap.errScreenshotRequired, 'error');
        return;
      }
    }
    setPlacing(true);
    try {
      const order = await placeOrder({
        buyerName: buyerName.trim(),
        buyerPhone: buyerPhone.trim(),
        shippingAddress: shippingAddress.trim(),
        city: city.trim(),
        country: currentCountryMeta.name,
        postalCode: postalCode.trim(),
        paymentMethod: isBuyerWalletSelected
          ? 'buyer_wallet'
          : isCodSelected
            ? 'cod'
            : (selectedManualAccount!.id as ManualPaymentMethodId),
        easyReturn,
        ...(isBuyerWalletSelected || isCodSelected
          ? {}
          : { tid: manualTid.trim(), paymentScreenshotUrl: manualScreenshot }),
      });
      setManualTid('');
      setManualScreenshot('');
      setConfirmedOrder(order);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to place order', 'error');
    } finally {
      setPlacing(false);
    }
  };

  if (confirmedOrder) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
          <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="font-display font-extrabold text-2xl text-slate-900 mb-2">
            {ap.orderSubmittedTitle}
          </h1>
          {isDemoOrderRecord(confirmedOrder) && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold mb-3">
              DEMO ORDER (Display Only — Not saved to real orders collection)
            </div>
          )}
          <p className="text-sm text-slate-600 mb-2">
            {ap.orderIdLabel}: <strong className="font-mono text-slate-900" dir="ltr">{confirmedOrder.id}</strong>
          </p>
          <p className="text-xs text-slate-500 mb-4">
            {ap.destinationLabel}: <strong>{confirmedOrder.country || currentCountryMeta.name}</strong> · {ap.methodLabel}:{' '}
            <strong>{localizeMethodLabel(confirmedOrder.paymentMethod)}</strong>
            {confirmedOrder.tid && (
              <>
                {' '}· TID: <strong className="font-mono" dir="ltr">{confirmedOrder.tid}</strong>
              </>
            )}
          </p>
          <p className="text-sm text-slate-600 mb-6">
            {ap.orderSubmittedDesc}{' '}
            <strong className="text-[#0B5ED7] tabular-nums" data-no-translate="true" dir="ltr">
              {formatCurrency(confirmedOrder.grandTotal)}
            </strong>
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => navigate('account')}
              className="h-10 px-5 rounded-lg bg-[#0B5ED7] text-white text-sm font-semibold hover:bg-[#094BB0] cursor-pointer"
            >
              {ap.viewMyOrders}
            </button>
            <button
              onClick={() => navigate('home')}
              className="h-10 px-5 rounded-lg border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
            >
              {ap.continueShopping}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="bg-white rounded-2xl border border-slate-200 p-10">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 text-[#0B5ED7] flex items-center justify-center mx-auto mb-4">
            <ShoppingBag className="w-7 h-7" />
          </div>
          <h1 className="font-display font-bold text-xl text-slate-900 mb-2">{t.emptyCart}</h1>
          <p className="text-sm text-slate-500 mb-6">{t.heroSubtitle}</p>
          <button
            onClick={() => navigate('home')}
            className="h-10 px-6 rounded-lg bg-[#0B5ED7] text-white text-sm font-semibold hover:bg-[#094BB0] cursor-pointer"
          >
            {t.startShopping}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-slate-900">
            {mode === 'checkout' ? 'Multi-Vendor Checkout' : 'Shopping Cart'}
          </h1>
          <p className="text-sm text-slate-500">
            Grouped by {groupedBySeller.length} independent {groupedBySeller.length === 1 ? 'seller' : 'sellers'}
          </p>
        </div>
        {mode === 'checkout' && (
          <button
            onClick={() => navigate('cart')}
            className="text-xs font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
          >
            ← Back to Cart
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6 items-start">
        {mode === 'cart' ? (
          <div className="space-y-4">
            {groupedBySeller.map(([sellerId, group]) => (
              <div key={sellerId} className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                  <button
                    onClick={() => navigate('seller-store', { sellerId })}
                    className="flex items-center gap-2 text-sm font-bold text-slate-900 hover:text-[#0B5ED7] cursor-pointer"
                  >
                    <Store className="w-4 h-4 text-[#0B5ED7]" />
                    {group.sellerName}
                  </button>
                  <span className="text-xs text-slate-500 tabular-nums" data-no-translate="true">
                    Seller Shipping: {group.shipping === 0 ? ap.free : formatCurrency(group.shipping)}
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {group.items.map((item) => (
                    <div key={`${item.productId}-${item.variant || ''}`} className="p-4 flex items-center gap-4">
                      <div className="w-20 h-20 rounded-xl border border-slate-100 bg-white p-1.5 shrink-0">
                        <ProductVisual imageUrl={item.imageUrl} visualKey={item.visualKey} title={item.title} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <button
                          onClick={() => navigate('product', { productId: item.productId })}
                          className="text-sm font-semibold text-slate-900 hover:text-[#0B5ED7] text-left line-clamp-2 cursor-pointer"
                        >
                          {item.title}
                        </button>
                        {item.variant && <div className="text-xs text-slate-500 mt-0.5">Option: {item.variant}</div>}
                        <div className="text-sm font-bold text-[#0B5ED7] mt-1 tabular-nums" data-no-translate="true" dir="ltr">
                          {formatCurrency(item.price)}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row items-end sm:items-center gap-3 shrink-0">
                        <div className="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden">
                          <button
                            onClick={() => updateCartQty(item.productId, item.variant, item.quantity - 1)}
                            className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center text-xs font-bold tabular-nums">{item.quantity}</span>
                          <button
                            onClick={() => updateCartQty(item.productId, item.variant, item.quantity + 1)}
                            className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          onClick={() => removeFromCart(item.productId, item.variant)}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <form id="checkout-form" onSubmit={handleCheckoutSubmit} className="bg-white rounded-2xl border border-slate-200/80 p-6 space-y-5">
            {hasDemoCartItems && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                <strong>Demo Checkout (Display Only):</strong> Your cart contains demo product(s). Submitting will simulate a display-only demo order and will <strong>not</strong> write to real orders or deduct your real Buyer Wallet balance.
              </div>
            )}
            {!firebaseUser && (
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-3 flex-wrap">
                <div className="text-sm text-slate-800">
                  Please login or sign up so we can save your order history and tracking.
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('login')}
                    className="h-9 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold hover:bg-[#094BB0] cursor-pointer"
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('signup')}
                    className="h-9 px-4 rounded-lg border border-[#0B5ED7] bg-white text-[#0B5ED7] text-xs font-semibold hover:bg-blue-50 cursor-pointer"
                  >
                    Sign Up
                  </button>
                </div>
              </div>
            )}

            <div>
              <h2 className="font-display font-bold text-base text-slate-900 mb-3">Delivery Details</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="checkout-country" className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-[#0B5ED7]" />
                      Country / Destination *
                    </label>
                    <span className="text-[11px] font-semibold text-[#0B5ED7]">
                      Auto Currency: {currency}
                    </span>
                  </div>
                  <select
                    id="checkout-country"
                    value={country}
                    onChange={(e) => handleCountryChange(e.target.value as CountryCode)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7] bg-white font-medium"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {c.name} ({c.currency})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input
                    required
                    maxLength={120}
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder={country === 'PK' ? 'e.g. Ali Hassan' : 'e.g. Alex Morgan'}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number *</label>
                  <input
                    required
                    maxLength={32}
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
                    placeholder={country === 'PK' ? '03XX-XXXXXXX' : '+1 555-019-2834'}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {country === 'PK' ? 'City *' : 'City / State *'}
                  </label>
                  {country === 'PK' ? (
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7] bg-white"
                    >
                      {city && !PAKISTAN_CITIES.includes(city) && (
                        <option value={city}>{city}</option>
                      )}
                      {PAKISTAN_CITIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      required
                      maxLength={80}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. New York / Dubai / London / Berlin"
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {country === 'PK' ? 'Postal Code' : 'Postal / ZIP Code'}
                  </label>
                  <input
                    maxLength={20}
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder={country === 'PK' ? '44000' : 'e.g. 10001 / SW1A 1AA'}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Complete Street Address *</label>
                  <textarea
                    required
                    maxLength={300}
                    rows={2}
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder={
                      country === 'PK'
                        ? 'House / Flat #, Street, Sector / Town, Landmark'
                        : 'Street Address, Apartment / Suite, District'
                    }
                    className="w-full p-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                  />
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-[#0B5ED7]" />
                  {ap.paymentMethodTitle} ({currentCountryMeta.flag} {currentCountryMeta.name})
                </h2>
                <span className="text-[11px] font-semibold text-slate-500">
                  {ap.manualPaymentVerification}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {ap.manualCheckoutSubtitle}
              </p>

              {/* Option 0: Pay Directly from BUYER WALLET (Shopping Only) */}
              {firebaseUser && (
                <label
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer ${
                    isBuyerWalletSelected
                      ? 'border-[#0B5ED7] bg-blue-50 ring-1 ring-[#0B5ED7]/30'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={isBuyerWalletSelected}
                      onChange={() => setPaymentMethod('buyer_wallet')}
                      className="accent-[#0B5ED7] shrink-0"
                    />
                    <span className="min-w-0">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Wallet className="w-3.5 h-3.5 text-[#0B5ED7]" />
                        Pay from Buyer Wallet
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        Available: <strong className={hasEnoughBuyerWallet ? 'text-emerald-700' : 'text-red-600'}>{formatCurrency(buyerWalletBalance)}</strong>
                        {!hasEnoughBuyerWallet && ' · Add money in Buyer Wallet to use this option'}
                      </span>
                    </span>
                  </span>
                  <span className="text-[10px] font-bold shrink-0 px-2 py-0.5 rounded bg-blue-100 text-[#0B5ED7]">
                    INSTANT
                  </span>
                </label>
              )}

              {/* Priority 1: Cash on Delivery (COD) when enabled for selected country */}
              {isCodEnabled && (
                <label
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer ${
                    isCodSelected
                      ? 'border-[#0B5ED7] bg-blue-50 ring-1 ring-[#0B5ED7]/30'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={isCodSelected}
                      onChange={() => setPaymentMethod('cod')}
                      className="accent-[#0B5ED7] shrink-0"
                    />
                    <span className="min-w-0">
                      <span className="font-bold text-slate-900">Cash on Delivery (COD)</span>
                      <span className="block text-[11px] text-slate-500 mt-0.5">
                        Pay in cash when your parcel arrives at your doorstep.
                      </span>
                    </span>
                  </span>
                  <span className="text-[10px] font-bold shrink-0 px-2 py-0.5 rounded bg-emerald-100 text-emerald-700">
                    ACTIVE
                  </span>
                </label>
              )}

              {configuredManualMethods.length === 0 && !firebaseUser && !isCodEnabled ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  {ap.noManualMethodsConfigured}
                </div>
              ) : (
                <>
                  {configuredManualMethods.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {configuredManualMethods.map((m) => (
                        <label
                          key={m.id}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                            paymentMethod === m.id
                              ? 'border-[#0B5ED7] bg-blue-50'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <span className="flex items-center gap-2 font-semibold text-slate-900 min-w-0">
                            <input
                              type="radio"
                              name="paymentMethod"
                              checked={paymentMethod === m.id}
                              onChange={() => setPaymentMethod(m.id)}
                              className="accent-[#0B5ED7] shrink-0"
                            />
                            <span className="truncate">{localizeMethodLabel(m.id)}</span>
                          </span>
                          <span className="text-[10px] font-bold shrink-0 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                            {ap.manualBadge}
                          </span>
                        </label>
                      ))}
                    </div>
                  )}

                  {requiresManualProof && (
                    <>
                      <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                        {ap.cardComingSoonLabel}: <strong>{ap.cardComingSoonValue}</strong>
                      </div>

                      {/* Reusable Admin Account Box */}
                      {selectedManualAccount && (
                        <ManualPaymentAccountBox
                          account={selectedManualAccount}
                          amountLabel={formatCurrency(grandTotal)}
                        />
                      )}

                      {/* Required TID + Screenshot Upload */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                        <div className="text-xs font-bold text-slate-900">
                          {ap.step4PaymentProof}
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {ap.tidLabel} *
                          </label>
                      <input
                        type="text"
                        required
                        maxLength={128}
                        value={manualTid}
                        onChange={(e) => setManualTid(e.target.value)}
                        placeholder={ap.tidPlaceholder}
                        dir="ltr"
                        className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm font-mono outline-none focus:border-[#0B5ED7]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {ap.uploadScreenshotLabel} *
                      </label>
                      <div className="flex flex-wrap items-center gap-3">
                        <label
                          className={`h-10 px-4 rounded-lg border border-dashed border-[#0B5ED7] bg-blue-50/70 hover:bg-blue-50 text-[#0B5ED7] text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
                            uploadingShot ? 'opacity-60 pointer-events-none' : ''
                          }`}
                        >
                          {uploadingShot ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Upload className="w-4 h-4" />
                          )}
                          {uploadingShot
                            ? ap.compressing
                            : manualScreenshot
                            ? ap.changeScreenshotBtn
                            : ap.uploadScreenshotBtn}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={uploadingShot}
                            onChange={(e) => void handleManualScreenshotUpload(e)}
                          />
                        </label>
                        {manualScreenshot && (
                          <button
                            type="button"
                            onClick={() => setManualScreenshot('')}
                            className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                          >
                            {ap.remove}
                          </button>
                        )}
                      </div>
                      {manualScreenshot && (
                        <img
                          src={manualScreenshot}
                          alt={ap.proof}
                          className="mt-2.5 max-h-40 rounded-lg border border-slate-200 object-contain bg-white"
                        />
                      )}
                      </div>
                      </div>
                    </>
                  )}
                </>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600">
                <strong className="text-slate-900">{ap.checkoutEscrowTitle}:</strong> {ap.checkoutEscrowDesc}
              </div>
            </div>

            {/* 7 Days Easy Return Buyer Protection Option */}
            <div className="pt-4 border-t border-slate-100">
              <label className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/60 flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={easyReturn}
                  onChange={(e) => setEasyReturn(e.target.checked)}
                  className="mt-0.5 accent-[#0B5ED7] w-4 h-4 shrink-0"
                />
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    {ap.easyReturnTitle}
                  </div>
                  <div className="text-slate-600">
                    {ap.easyReturnDesc}
                  </div>
                </div>
              </label>
            </div>
          </form>
        )}

        {/* Order Summary */}
        <aside className="bg-white rounded-2xl border border-slate-200/80 p-5 sticky top-36 space-y-4">
          <h2 className="font-display font-bold text-base text-slate-900">{t.orderSummary}</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>{t.subtotal}</span>
              <span className="font-semibold text-slate-900 tabular-nums" data-no-translate="true" dir="ltr">{formatCurrency(cartSubtotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>{t.shipping}</span>
              <span className="font-semibold text-slate-900 tabular-nums" data-no-translate="true" dir="ltr">
                {cartShipping === 0 ? ap.free : formatCurrency(cartShipping)}
              </span>
            </div>
            <div className="flex justify-between text-emerald-700 text-xs">
              <span>{ap.easyReturnTitle}</span>
              <span className="font-semibold">{easyReturn ? ap.free : '—'}</span>
            </div>
            <div className="pt-2 border-t border-slate-100 flex justify-between text-base font-extrabold text-slate-900">
              <span>{t.grandTotal}</span>
              <span className="text-[#0B5ED7] tabular-nums" data-no-translate="true" dir="ltr">{formatCurrency(grandTotal)}</span>
            </div>
          </div>

          {mode === 'cart' ? (
            <button
              onClick={() => navigate('checkout')}
              className="w-full h-11 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-semibold cursor-pointer"
            >
              {t.proceedToCheckout}
            </button>
          ) : (
            <div className="space-y-2">
              {isOffline && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-medium text-amber-800">
                  Checkout requires an internet connection. Your cart is saved locally and will be ready when you reconnect.
                </div>
              )}
              <button
                type="submit"
                form="checkout-form"
                disabled={placing || isOffline || !hasEnabledPayment || !manualProofComplete || uploadingShot}
                className="w-full h-11 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Lock className="w-4 h-4" />
                {isOffline ? 'Reconnect to Place Order' : placing ? 'Placing Order...' : t.placeOrder}
              </button>
              {!isOffline && isBuyerWalletSelected && !hasEnoughBuyerWallet && (
                <p className="text-[11px] text-amber-700 text-center">
                  Insufficient Buyer Wallet balance. Add money to Buyer Wallet or choose another payment method.
                </p>
              )}
              {!isOffline && requiresManualProof && hasEnabledPayment && !manualProofComplete && (
                <p className="text-[11px] text-amber-700 text-center">
                  Enter TID and upload payment screenshot to enable Place Order.
                </p>
              )}
            </div>
          )}

          <p className="text-[11px] text-slate-500 text-center">
            Each seller ships independently and earns net payout after marketplace commission deduction.
          </p>
        </aside>
      </div>
    </div>
  );
};
