import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDocs, limit, onSnapshot, query } from 'firebase/firestore';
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
import { COUNTRIES } from '../data/localization';
import {
  findCountryDataExact,
  formatLocationLine,
  getCitiesForCountryAndProvince,
  getCountryAddressPlaceholder,
  getCountryPostalPlaceholder,
  getProvincesForCountry,
} from '../data/worldLocations';
import { InternationalLocationFields } from '../components/InternationalLocationFields';
import { PhoneNumberInput } from '../components/PhoneNumberInput';
import {
  compressPaymentScreenshot,
  getConfiguredManualMethods,
  ManualPaymentMethodId,
} from '../lib/manualPayments';
import { resolveCountryPaymentMap } from '../lib/paymentConfig';
import { CartItem, CountryCode, MarketplaceOrder, PaymentMethod, UserAddress } from '../types/marketplace';
import { ManualPaymentAccountBox } from '../components/ManualPaymentAccountBox';
import { PaymentMethodLogo } from '../components/PaymentMethodLogo';
import { ProductVisual } from '../components/VisualAssets';
import {
  PAYMENT_LOCKED_TOAST,
  PAYMENT_METHOD_REGISTRY,
  isPaymentMethodLocked,
} from '../lib/paymentMethodRegistry';
import { db } from '../lib/firebase';
import { getBuyerWalletBalance } from '../lib/walletBalances';
import { isDemoOrderRecord } from '../data/demoCatalog';
import { isDemoCartItem } from '../lib/demoModeHelpers';
import { toInternationalPhone, validateAccountOrCheckoutPhone } from '../lib/phoneValidation';
import { safeArray } from '../lib/safeArrays';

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
    paymentMethodLocks,
    paymentMethodLogos,
    navigate,
    updateCartQty,
    removeFromCart,
    firebaseUser,
    userProfile,
    setPostLoginRedirect,
    placeOrder,
    showToast,
    isOffline,
    t,
    ap,
  } = useMarketplace();

  const [buyerName, setBuyerName] = useState(userProfile?.displayName || firebaseUser?.displayName || '');
  const [buyerEmail, setBuyerEmail] = useState(userProfile?.email || firebaseUser?.email || '');
  const [buyerPhone, setBuyerPhone] = useState(() => toInternationalPhone(userProfile?.phone) || '');
  const [shippingAddress, setShippingAddress] = useState(userProfile?.address || '');
  const [province, setProvince] = useState(() => {
    if (userProfile?.province) return userProfile.province;
    if (firebaseUser) {
      try {
        return localStorage.getItem(`abbasihub_profile_province_${firebaseUser.uid}`) || '';
      } catch {
        return '';
      }
    }
    return '';
  });
  const [city, setCity] = useState(userProfile?.city || '');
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
  const isWalletLocked = isPaymentMethodLocked('wallet', paymentMethodLocks);
  const isCodLocked = isPaymentMethodLocked('cod', paymentMethodLocks);
  const isCodEnabled = countryPaymentMap.cod && !isCodLocked;

  // Strictly show ONLY manual methods saved in Admin Panel > Payment Settings (zero hardcoded numbers)
  const configuredManualMethods = useMemo(
    () => getConfiguredManualMethods(paymentConfig),
    [paymentConfig],
  );
  const unlockedManualMethods = useMemo(
    () => configuredManualMethods.filter((m) => !isPaymentMethodLocked(m.id, paymentMethodLocks)),
    [configuredManualMethods, paymentMethodLocks],
  );

  // Additional gateways locked by Admin (PayPal, Apple Pay, Google Pay, Stripe, Raast, etc.)
  const lockedGatewayMethods = useMemo(
    () =>
      PAYMENT_METHOD_REGISTRY.filter((entry) => {
        if (['wallet', 'cod', 'jazzcash', 'easypaisa', 'bank'].includes(entry.key)) return false;
        return isPaymentMethodLocked(entry.key, paymentMethodLocks);
      }),
    [paymentMethodLocks],
  );

  const selectedManualAccount = useMemo(
    () => unlockedManualMethods.find((m) => m.id === paymentMethod) || null,
    [unlockedManualMethods, paymentMethod],
  );

  // Keep selected paymentMethod valid against live Payment Settings & Admin Lock states
  useEffect(() => {
    if (paymentMethod === 'buyer_wallet' && !isWalletLocked) return;
    if (paymentMethod === 'cod' && isCodEnabled) return;
    if (unlockedManualMethods.some((m) => m.id === paymentMethod)) return;
    if (isCodEnabled) {
      setPaymentMethod('cod');
    } else if (unlockedManualMethods.length > 0) {
      setPaymentMethod(unlockedManualMethods[0].id as PaymentMethod);
    } else if (firebaseUser && !isWalletLocked) {
      setPaymentMethod('buyer_wallet');
    }
  }, [firebaseUser, isCodEnabled, isWalletLocked, paymentMethod, unlockedManualMethods]);

  // Keep province & city cleanly aligned when switching between countries
  const handleCountryChange = (nextCountry: CountryCode) => {
    setCountry(nextCountry);
    const meta = COUNTRIES.find((c) => c.code === nextCountry);
    const countryKey = meta?.name || nextCountry;
    const provs = getProvincesForCountry(countryKey);
    if (provs.length > 0) {
      const matchedProv = provs.find((p) => p.name === province) || provs[0];
      setProvince(matchedProv.name);
      if (!matchedProv.cities.includes(city)) {
        setCity(matchedProv.cities[0] || '');
      }
    } else {
      setProvince('');
      const directCities = getCitiesForCountryAndProvince(countryKey, '');
      if (directCities.length > 0 && !directCities.includes(city)) {
        setCity(directCities[0]);
      } else if (directCities.length === 0) {
        setCity('');
      }
    }
  };

  useEffect(() => {
    const cachedProv = (() => {
      if (!firebaseUser) return '';
      try {
        return localStorage.getItem(`abbasihub_profile_province_${firebaseUser.uid}`) || '';
      } catch {
        return '';
      }
    })();
    if (userProfile) {
      setBuyerName((prev) => prev || userProfile.displayName || firebaseUser?.displayName || '');
      setBuyerEmail((prev) => prev || userProfile.email || firebaseUser?.email || '');
      setBuyerPhone((prev) => prev || toInternationalPhone(userProfile.phone) || '');
      setShippingAddress((prev) => prev || userProfile.address || '');
      setProvince((prev) => prev || userProfile.province || cachedProv || '');
      setCity((prev) => prev || userProfile.city || '');
      setPostalCode((prev) => prev || userProfile.postalCode || '');
    } else if (firebaseUser) {
      setBuyerName((prev) => prev || firebaseUser.displayName || '');
      setBuyerEmail((prev) => prev || firebaseUser.email || '');
      if (cachedProv) setProvince((prev) => prev || cachedProv);
    }
  }, [firebaseUser, userProfile]);

  // Fall back to the user's saved default address book entry if profile address is empty
  useEffect(() => {
    if (!firebaseUser || mode !== 'checkout') return;
    if (userProfile?.address && userProfile.address.trim().length > 0) return;
    let active = true;
    void getDocs(query(collection(db, 'users', firebaseUser.uid, 'addresses'), limit(10)))
      .then((snap) => {
        if (!active || snap.empty) return;
        const list = snap.docs.map((d) => d.data() as UserAddress);
        const preferred = list.find((a) => a.isDefault) || list[0];
        if (!preferred) return;
        setBuyerName((prev) => prev || preferred.fullName || '');
        setBuyerPhone((prev) => prev || toInternationalPhone(preferred.phone) || '');
        setShippingAddress((prev) => prev || preferred.addressLine || '');
        if (preferred.country) {
          const matchedCountry = COUNTRIES.find(
            (c) => c.name.toLowerCase() === preferred.country!.trim().toLowerCase() || c.code.toLowerCase() === preferred.country!.trim().toLowerCase(),
          );
          if (matchedCountry) setCountry(matchedCountry.code);
        }
        setProvince((prev) => prev || preferred.province || '');
        setCity((prev) => prev || preferred.city || '');
        setPostalCode((prev) => prev || preferred.postalCode || '');
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [firebaseUser, mode, setCountry, userProfile?.address]);

  const safeCart = useMemo(() => safeArray(cart), [cart]);

  const groupedBySeller = useMemo(() => {
    const map = new Map<string, { sellerName: string; items: CartItem[]; shipping: number; subtotal: number }>();
    for (const item of safeCart) {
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
  }, [safeCart]);

  const grandTotal = cartSubtotal + cartShipping;
  const hasDemoCartItems = useMemo(() => safeCart.some((item) => isDemoCartItem(item)), [safeCart]);

  const isBuyerWalletSelected = paymentMethod === 'buyer_wallet' && !isWalletLocked;
  const isCodSelected = paymentMethod === 'cod' && isCodEnabled;
  const requiresManualProof = !isBuyerWalletSelected && !isCodSelected;
  const hasEnoughBuyerWallet = buyerWalletBalance >= grandTotal && grandTotal > 0;
  const hasEnabledPayment = isBuyerWalletSelected
    ? hasEnoughBuyerWallet
    : isCodSelected || unlockedManualMethods.length > 0;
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
    if (placing) return;
    if (isOffline) {
      showToast(ap.errNetworkRequired, 'error');
      return;
    }
    if (!firebaseUser) {
      setPostLoginRedirect('checkout');
      showToast('Please login as Buyer to complete checkout.', 'info');
      navigate('login', { authRole: 'buyer' });
      return;
    }
    if (!buyerName.trim() || !buyerPhone.trim() || !city.trim() || !shippingAddress.trim()) {
      showToast(ap.errCompleteDeliveryFields, 'error');
      return;
    }
    const checkoutPhoneCheck = validateAccountOrCheckoutPhone(buyerPhone, country, { required: true });
    if (!checkoutPhoneCheck.valid) {
      showToast(
        checkoutPhoneCheck.error || 'Please enter a valid phone number.',
        'error',
      );
      return;
    }
    if (isPaymentMethodLocked(paymentMethod, paymentMethodLocks)) {
      showToast(PAYMENT_LOCKED_TOAST, 'info');
      return;
    }
    if (isBuyerWalletSelected) {
      if (!hasEnoughBuyerWallet) {
        const shortfall = Math.max(0, grandTotal - buyerWalletBalance);
        showToast(
          `Insufficient Buyer Wallet balance (Available: ${formatCurrency(buyerWalletBalance)}, Needed: ${formatCurrency(grandTotal)}, Shortfall: ${formatCurrency(shortfall)}). Please Add Money first.`,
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
        buyerEmail: buyerEmail.trim(),
        buyerPhone: checkoutPhoneCheck.normalized,
        shippingAddress: shippingAddress.trim(),
        city: city.trim(),
        ...(province.trim() ? { province: province.trim() } : {}),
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
            {ap.destinationLabel}: <strong>{formatLocationLine({ city: confirmedOrder.city, province: confirmedOrder.province, country: confirmedOrder.country || currentCountryMeta.name })}</strong> · {ap.methodLabel}:{' '}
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
                  {safeArray(group.items).map((item) => (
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
                    onClick={() => {
                      setPostLoginRedirect('checkout');
                      navigate('login', { authRole: 'buyer' });
                    }}
                    className="h-9 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold hover:bg-[#094BB0] cursor-pointer"
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPostLoginRedirect('checkout');
                      navigate('signup', { authRole: 'buyer' });
                    }}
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
                    placeholder="e.g. Alex Morgan / Ali Hassan"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                  />
                </div>
                <div>
                  <PhoneNumberInput
                    id="checkout-phone"
                    label="Phone Number *"
                    value={buyerPhone}
                    onChange={setBuyerPhone}
                    required
                    compact
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    maxLength={180}
                    dir="ltr"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
                  />
                </div>
                <InternationalLocationFields
                  hideCountry
                  required
                  idPrefix="checkout"
                  country={findCountryDataExact(currentCountryMeta.name)?.name || currentCountryMeta.name}
                  province={province}
                  city={city}
                  onChange={(next) => {
                    setProvince(next.province);
                    setCity(next.city);
                  }}
                />
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Postal / ZIP Code
                  </label>
                  <input
                    maxLength={20}
                    dir="ltr"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder={getCountryPostalPlaceholder(country)}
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
                    placeholder={getCountryAddressPlaceholder(country)}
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
                  onClick={() => {
                    if (isWalletLocked) showToast(PAYMENT_LOCKED_TOAST, 'info');
                  }}
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs transition-colors ${
                    isWalletLocked
                      ? 'border-slate-200 bg-slate-100 text-slate-500 opacity-75 cursor-not-allowed'
                      : isBuyerWalletSelected
                        ? 'border-[#0B5ED7] bg-blue-50 ring-1 ring-[#0B5ED7]/30 cursor-pointer'
                        : 'border-slate-200 hover:border-slate-300 bg-white cursor-pointer'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="radio"
                      name="paymentMethod"
                      disabled={isWalletLocked}
                      checked={isBuyerWalletSelected}
                      onChange={() => {
                        if (!isWalletLocked) setPaymentMethod('buyer_wallet');
                      }}
                      className="accent-[#0B5ED7] shrink-0"
                    />
                    <PaymentMethodLogo
                      method="wallet"
                      customLogos={paymentMethodLogos}
                      locked={isWalletLocked}
                      size="md"
                    />
                    <span className="min-w-0">
                      <span className={`font-bold flex items-center gap-1.5 ${isWalletLocked ? 'text-slate-600' : 'text-slate-900'}`}>
                        Pay from Buyer Wallet
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {isWalletLocked ? (
                          PAYMENT_LOCKED_TOAST
                        ) : (
                          <>
                            Available: <strong className={hasEnoughBuyerWallet ? 'text-emerald-700' : 'text-red-600'}>{formatCurrency(buyerWalletBalance)}</strong>
                            {!hasEnoughBuyerWallet && ' · Add money in Buyer Wallet to use this option'}
                          </>
                        )}
                      </span>
                    </span>
                  </span>
                  {isWalletLocked ? (
                    <span className="text-[10px] font-bold shrink-0 px-2 py-0.5 rounded bg-slate-200 text-slate-600 inline-flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Soon
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold shrink-0 px-2 py-0.5 rounded bg-blue-100 text-[#0B5ED7]">
                      INSTANT
                    </span>
                  )}
                </label>
              )}

              {/* Priority 1: Cash on Delivery (COD) when enabled for selected country (or locked preview) */}
              {(countryPaymentMap.cod || isCodLocked) && (
                <label
                  onClick={() => {
                    if (isCodLocked) showToast(PAYMENT_LOCKED_TOAST, 'info');
                  }}
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs transition-colors ${
                    isCodLocked
                      ? 'border-slate-200 bg-slate-100 text-slate-500 opacity-75 cursor-not-allowed'
                      : isCodSelected
                        ? 'border-[#0B5ED7] bg-blue-50 ring-1 ring-[#0B5ED7]/30 cursor-pointer'
                        : 'border-slate-200 hover:border-slate-300 bg-white cursor-pointer'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="radio"
                      name="paymentMethod"
                      disabled={isCodLocked}
                      checked={isCodSelected}
                      onChange={() => {
                        if (!isCodLocked) setPaymentMethod('cod');
                      }}
                      className="accent-[#0B5ED7] shrink-0"
                    />
                    <PaymentMethodLogo
                      method="cod"
                      customLogos={paymentMethodLogos}
                      locked={isCodLocked}
                      size="md"
                    />
                    <span className="min-w-0">
                      <span className={`font-bold ${isCodLocked ? 'text-slate-600' : 'text-slate-900'}`}>
                        Cash on Delivery (COD)
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5">
                        {isCodLocked
                          ? PAYMENT_LOCKED_TOAST
                          : 'Pay in cash when your parcel arrives at your doorstep.'}
                      </span>
                    </span>
                  </span>
                  {isCodLocked ? (
                    <span className="text-[10px] font-bold shrink-0 px-2 py-0.5 rounded bg-slate-200 text-slate-600 inline-flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Soon
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold shrink-0 px-2 py-0.5 rounded bg-emerald-100 text-emerald-700">
                      ACTIVE
                    </span>
                  )}
                </label>
              )}

              {unlockedManualMethods.length === 0 && !firebaseUser && !isCodEnabled ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  {ap.noManualMethodsConfigured}
                </div>
              ) : (
                <>
                  {configuredManualMethods.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {configuredManualMethods.map((m) => {
                        const locked = isPaymentMethodLocked(m.id, paymentMethodLocks);
                        const selected = !locked && paymentMethod === m.id;
                        return (
                          <label
                            key={m.id}
                            onClick={() => {
                              if (locked) showToast(PAYMENT_LOCKED_TOAST, 'info');
                            }}
                            className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs transition-colors ${
                              locked
                                ? 'border-slate-200 bg-slate-100 text-slate-500 opacity-75 cursor-not-allowed'
                                : selected
                                  ? 'border-[#0B5ED7] bg-blue-50 cursor-pointer'
                                  : 'border-slate-200 hover:border-slate-300 bg-white cursor-pointer'
                            }`}
                          >
                            <span className="flex items-center gap-2 font-semibold min-w-0">
                              <input
                                type="radio"
                                name="paymentMethod"
                                disabled={locked}
                                checked={selected}
                                onChange={() => {
                                  if (!locked) setPaymentMethod(m.id);
                                }}
                                className="accent-[#0B5ED7] shrink-0"
                              />
                              <PaymentMethodLogo
                                method={m.id}
                                customLogos={paymentMethodLogos}
                                locked={locked}
                                size="sm"
                              />
                              <span className={`truncate ${locked ? 'text-slate-600' : 'text-slate-900'}`}>
                                {localizeMethodLabel(m.id)}
                              </span>
                            </span>
                            {locked ? (
                              <span className="text-[10px] font-bold shrink-0 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 inline-flex items-center gap-0.5">
                                <Lock className="w-2.5 h-2.5" /> Soon
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold shrink-0 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                                {ap.manualBadge}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {lockedGatewayMethods.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-semibold text-slate-500">
                        Coming Soon / Currently Unavailable
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {lockedGatewayMethods.map((gm) => (
                          <button
                            key={gm.key}
                            type="button"
                            onClick={() => showToast(PAYMENT_LOCKED_TOAST, 'info')}
                            aria-disabled="true"
                            className="p-2.5 rounded-xl border border-slate-200 bg-slate-100/90 text-slate-500 opacity-80 flex items-center justify-between gap-1.5 text-[11px] font-semibold cursor-not-allowed"
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              <PaymentMethodLogo
                                method={gm.key}
                                customLogos={paymentMethodLogos}
                                locked
                                size="xs"
                              />
                              <span className="truncate">{gm.shortName}</span>
                            </span>
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[9px] font-bold uppercase shrink-0">
                              <Lock className="w-2.5 h-2.5" /> Soon
                            </span>
                          </button>
                        ))}
                      </div>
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
              onClick={() => {
                if (!firebaseUser) {
                  setPostLoginRedirect('checkout');
                  showToast('Please login as Buyer to continue to checkout.', 'info');
                  navigate('login', { authRole: 'buyer' });
                  return;
                }
                navigate('checkout');
              }}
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
