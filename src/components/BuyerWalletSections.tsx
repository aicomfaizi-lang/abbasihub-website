import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  Check,
  Gift,
  Heart,
  Image as ImageIcon,
  Loader2,
  Lock,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  ShoppingCart,
  Trash2,
  Upload,
  User as UserIcon,
  Wallet,
  X,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { db } from '../lib/firebase';
import { formatAppString } from '../i18n/appTranslations';
import { getMainProductImage } from '../lib/productImages';
import {
  formatQuickButtonAmount,
  getCurrencyDecimals,
  getMinInputForCurrency,
} from '../lib/currency';
import { cleanPlainString, compressImageToDataUrl } from '../lib/imageCompress';
import {
  compressPaymentScreenshot,
  getConfiguredManualMethods,
  getManualMethodLabel,
  MANUAL_DEPOSIT_MAX_PKR,
  MANUAL_QUICK_AMOUNTS,
  ManualPaymentMethodId,
  validateManualDepositAmount,
} from '../lib/manualPayments';
import {
  ManualWalletTransaction,
  UserAddress,
  WalletTopupRequest,
  WalletTransaction,
} from '../types/marketplace';
import {
  getBuyerHeldBalance,
  getBuyerWalletBalance,
} from '../lib/walletBalances';
import {
  formatPhoneForDisplay,
  shouldConfirmPhoneOverwrite,
  toInternationalPhone,
  validateAccountOrCheckoutPhone,
} from '../lib/phoneValidation';
import {
  callRequestWalletTopUp,
  generateIdempotencyKey,
  USE_CLOUD_FUNCTIONS,
} from '../lib/secureBackend';
import { ManualPaymentAccountBox } from './ManualPaymentAccountBox';
import { PaymentMethodLogo } from './PaymentMethodLogo';
import { PhoneNumberInput } from './PhoneNumberInput';
import { ProductVisual } from './VisualAssets';
import {
  PAYMENT_LOCKED_TOAST,
  isPaymentMethodLocked,
} from '../lib/paymentMethodRegistry';
import { InternationalLocationFields } from './InternationalLocationFields';
import {
  findCountryDataExact,
  formatLocationLine,
  getCountryAddressPlaceholder,
  getCountryPostalPlaceholder,
} from '../data/worldLocations';
import { COUNTRIES } from '../data/localization';

export const AccountModeSwitcher: React.FC<{ active: 'wallet' | 'seller' }> = () => {
  return null;
};

// =========================================================================
// Buyer Wallet Balance Card + Manual Deposit + Unified History
// =========================================================================
type UnifiedHistoryFilter = 'all' | 'topup' | 'order_payment' | 'refund';

interface UnifiedHistoryItem {
  key: string;
  walletType?: 'buyer' | 'seller';
  type: 'topup' | 'withdraw' | 'order_payment' | 'refund' | 'cashback' | 'seller_earning' | 'seller_payout' | 'seller_reversal';
  title: string;
  method: string;
  amount: number;
  positive: boolean;
  status: 'pending' | 'approved' | 'rejected' | 'completed' | 'failed';
  tid?: string;
  adminTid?: string;
  orderId?: string;
  relatedId?: string;
  previousBalance?: number;
  newBalance?: number;
  remarks?: string;
  note?: string;
  screenshotUrl?: string;
  createdAt: string;
}

export const BuyerWalletHeroAndLedger: React.FC<{
  ordersCount: number;
  addressesCount: number;
  wishlistCount: number;
  onJumpSection: (sec: 'orders' | 'addresses' | 'wishlist' | 'profile') => void;
}> = ({ ordersCount, addressesCount, wishlistCount, onJumpSection }) => {
  const {
    firebaseUser,
    userProfile,
    currency,
    currencyRates,
    formatCurrency,
    convertFromPKR,
    convertToPKR,
    paymentConfig,
    paymentMethodLocks,
    paymentMethodLogos,
    showToast,
    ap,
  } = useMarketplace();
  const [walletBalance, setWalletBalance] = useState(0);
  const [heldBalance, setHeldBalance] = useState(0);
  const [walletLoading, setWalletLoading] = useState(true);

  const [topups, setTopups] = useState<WalletTopupRequest[]>([]);
  const [manualTxs, setManualTxs] = useState<ManualWalletTransaction[]>([]);
  const [legacyTxs, setLegacyTxs] = useState<WalletTransaction[]>([]);
  const [txFilter, setTxFilter] = useState<UnifiedHistoryFilter>('all');
  const [previewImg, setPreviewImg] = useState<{ title: string; url: string } | null>(null);

  // Live configured manual methods from Admin Panel > Payment Settings (zero hardcoded numbers)
  const configuredMethods = useMemo(
    () => getConfiguredManualMethods(paymentConfig),
    [paymentConfig],
  );

  // Deposit (Add Money) modal state
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpMethod, setTopUpMethod] = useState<ManualPaymentMethodId | ''>('');
  const [topUpAmount, setTopUpAmount] = useState('');
  const [topUpTid, setTopUpTid] = useState('');
  const [topUpRemarks, setTopUpRemarks] = useState('');
  const [topUpScreenshot, setTopUpScreenshot] = useState('');
  const [uploadingShot, setUploadingShot] = useState(false);
  const [submittingTopUp, setSubmittingTopUp] = useState(false);

  // Keep selected method in sync with live Admin Payment Settings & Lock states
  useEffect(() => {
    const unlocked = configuredMethods.filter(
      (m) => !isPaymentMethodLocked(m.id, paymentMethodLocks),
    );
    if (unlocked.length === 0) {
      setTopUpMethod('');
      return;
    }
    if (!topUpMethod || !unlocked.some((m) => m.id === topUpMethod)) {
      setTopUpMethod(unlocked[0].id);
    }
  }, [configuredMethods, paymentMethodLocks, topUpMethod]);

  // Real-time listeners for user Buyer Wallet balance + topups + transactions
  useEffect(() => {
    if (!firebaseUser) {
      setWalletBalance(0);
      setHeldBalance(0);
      setTopups([]);
      setManualTxs([]);
      setLegacyTxs([]);
      setWalletLoading(false);
      return;
    }
    setWalletLoading(true);

    const unsubUser = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as {
            buyerWalletBalance?: number;
            walletBalance?: number;
            heldBalance?: number;
          };
          setWalletBalance(getBuyerWalletBalance(data));
          setHeldBalance(getBuyerHeldBalance(data));
        } else {
          setWalletBalance(0);
          setHeldBalance(0);
        }
        setWalletLoading(false);
      },
      () => {
        setWalletBalance(0);
        setHeldBalance(0);
        setWalletLoading(false);
      },
    );

    const unsubTopups = onSnapshot(
      query(
        collection(db, 'wallet_topups'),
        where('userId', '==', firebaseUser.uid),
        limit(60),
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as WalletTopupRequest), id: d.id }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setTopups(list);
      },
      () => setTopups([]),
    );

    const unsubManualTx = onSnapshot(
      query(
        collection(db, 'wallet_transactions'),
        where('userId', '==', firebaseUser.uid),
        limit(60),
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as ManualWalletTransaction), id: d.id }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setManualTxs(list);
      },
      () => setManualTxs([]),
    );

    const unsubLegacyTx = onSnapshot(
      query(
        collection(db, 'walletTransactions'),
        where('userId', '==', firebaseUser.uid),
        limit(40),
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as WalletTransaction), id: d.id }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setLegacyTxs(list);
      },
      () => setLegacyTxs([]),
    );

    return () => {
      unsubUser();
      unsubTopups();
      unsubManualTx();
      unsubLegacyTx();
    };
  }, [firebaseUser]);

  // Unified real-time Buyer Wallet history (deduplicated so approved topup doesn't duplicate row)
  const historyItems = useMemo<UnifiedHistoryItem[]>(() => {
    const items: UnifiedHistoryItem[] = [];
    const seenTids = new Set<string>();

    for (const r of topups) {
      if (r.tid) seenTids.add(`topup:${r.tid}`);
      items.push({
        key: `topup-${r.id}`,
        walletType: 'buyer',
        type: 'topup',
        title: `Buyer Wallet Top-up — ${r.status.charAt(0).toUpperCase() + r.status.slice(1)}`,
        method: getManualMethodLabel(r.method),
        amount: Number(r.amount) || 0,
        positive: true,
        status: r.status,
        tid: r.tid,
        remarks: r.remarks,
        note: r.adminNote,
        relatedId: r.id,
        screenshotUrl: r.screenshotUrl,
        createdAt: r.createdAt || '',
      });
    }

    for (const tx of manualTxs) {
      if (tx.type === 'topup' && tx.tid && seenTids.has(`topup:${tx.tid}`)) continue;
      if (
        tx.walletType === 'seller' ||
        tx.type === 'seller_earning' ||
        tx.type === 'seller_payout' ||
        tx.type === 'seller_reversal' ||
        tx.type === 'withdraw'
      ) {
        continue;
      }
      items.push({
        key: `mtx-${tx.id}`,
        walletType: 'buyer',
        type: tx.type,
        title:
          tx.type === 'topup'
            ? 'Buyer Wallet Top-up'
            : tx.type === 'refund'
            ? 'Refund Credited to Buyer Wallet'
            : 'Order Payment (Buyer Wallet)',
        method: getManualMethodLabel(tx.method),
        amount: Number(tx.amount) || 0,
        positive: tx.type === 'topup' || tx.type === 'refund',
        status: tx.status,
        tid: tx.tid,
        adminTid: tx.adminTid,
        orderId: tx.orderId,
        relatedId: tx.relatedId,
        previousBalance: tx.previousBalance,
        newBalance: tx.newBalance,
        remarks: tx.remarks,
        note: tx.note,
        createdAt: tx.createdAt || '',
      });
    }

    for (const lt of legacyTxs) {
      items.push({
        key: `ltx-${lt.id}`,
        type: lt.type,
        title: lt.title,
        method: getManualMethodLabel(lt.paymentMethod || lt.type),
        amount: Number(lt.amountPKR) || 0,
        positive: lt.type !== 'order_payment',
        status: lt.status,
        tid: lt.referenceId,
        createdAt: lt.createdAt || '',
      });
    }

    return items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [legacyTxs, manualTxs, topups]);

  const scopedHistory = historyItems;

  const filteredHistory = useMemo(() => {
    if (txFilter === 'all') return scopedHistory;
    return scopedHistory.filter((item) => item.type === txFilter);
  }, [scopedHistory, txFilter]);

  const totalApprovedTopups = useMemo(
    () =>
      topups
        .filter((t) => t.status === 'approved')
        .reduce((s, t) => s + (Number(t.amount) || 0), 0),
    [topups],
  );

  const selectedTopUpAccount = useMemo(
    () => configuredMethods.find((m) => m.id === topUpMethod) || null,
    [configuredMethods, topUpMethod],
  );

  const currencyDecimals = getCurrencyDecimals(currency);
  const minInputInCurrency = getMinInputForCurrency(currency, currencyRates);
  const maxDepositInCurrency = useMemo(
    () =>
      currency === 'PKR'
        ? MANUAL_DEPOSIT_MAX_PKR
        : Number(convertFromPKR(MANUAL_DEPOSIT_MAX_PKR).toFixed(currencyDecimals)),
    [convertFromPKR, currency, currencyDecimals],
  );

  const depositValidation = useMemo(() => {
    if (topUpAmount.trim() === '') return null;
    const raw = Number(topUpAmount);
    if (!Number.isFinite(raw) || raw <= 0) {
      return {
        valid: false,
        amount: 0,
        error: formatAppString(ap.errMinDeposit, { min: formatCurrency(1) }),
      };
    }
    const pkrAmount = convertToPKR(raw);
    const res = validateManualDepositAmount(pkrAmount);
    if (!res.valid) {
      const error =
        res.errorCode === 'max'
          ? formatAppString(ap.errMaxDeposit, { max: formatCurrency(MANUAL_DEPOSIT_MAX_PKR) })
          : formatAppString(ap.errMinDeposit, { min: formatCurrency(1) });
      return { valid: false, amount: pkrAmount, error };
    }
    return { valid: true, amount: res.amount, error: undefined };
  }, [ap.errMaxDeposit, ap.errMinDeposit, convertToPKR, formatCurrency, topUpAmount]);

  const canSubmitTopUp = Boolean(
    selectedTopUpAccount &&
      depositValidation?.valid &&
      topUpTid.trim().length > 0 &&
      topUpScreenshot.length > 0 &&
      !uploadingShot &&
      !submittingTopUp,
  );

  const localizeMethodLabel = (methodId: string) => {
    if (methodId === 'jazzcash') return ap.jazzcash;
    if (methodId === 'easypaisa') return ap.easypaisa;
    if (methodId === 'bank') return ap.bankTransfer;
    return getManualMethodLabel(methodId);
  };

  const localizeStatus = (status: UnifiedHistoryItem['status']) => {
    if (status === 'approved') return ap.approved;
    if (status === 'rejected') return ap.rejected;
    if (status === 'completed') return ap.completed;
    if (status === 'failed') return ap.failed;
    return ap.pending;
  };

  const handleScreenshotChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingShot(true);
    try {
      const compressed = await compressPaymentScreenshot(file);
      setTopUpScreenshot(compressed);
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

  const handleTopUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedTopUpAccount) return;
    if (isPaymentMethodLocked(selectedTopUpAccount.id, paymentMethodLocks)) {
      showToast(PAYMENT_LOCKED_TOAST, 'info');
      return;
    }

    if (!depositValidation || !depositValidation.valid) {
      showToast(
        depositValidation?.error || formatAppString(ap.errMinDeposit, { min: formatCurrency(1) }),
        'error',
      );
      return;
    }
    const cleanTid = cleanPlainString(topUpTid).slice(0, 128);
    if (!cleanTid) {
      showToast(ap.errTidRequired, 'error');
      return;
    }
    if (!topUpScreenshot) {
      showToast(ap.errScreenshotRequired, 'error');
      return;
    }

    const cleanRemarks = cleanPlainString(topUpRemarks).slice(0, 400);
    const dupLocal = topups.find(
      (r) =>
        r.status !== 'rejected' &&
        r.method === selectedTopUpAccount.id &&
        String(r.tid || '').trim().toUpperCase() === cleanTid.toUpperCase(),
    );
    if (dupLocal) {
      showToast('This Transaction ID (TID) has already been submitted for your wallet.', 'error');
      return;
    }

    setSubmittingTopUp(true);
    try {
      const enteredDisplay = Number(topUpAmount);
      if (USE_CLOUD_FUNCTIONS) {
        await callRequestWalletTopUp({
          amountPKR: depositValidation.amount,
          paymentMethod: selectedTopUpAccount.id,
          tid: cleanTid,
          referenceId: cleanTid,
          screenshotUrl: topUpScreenshot,
          ...(cleanRemarks ? { remarks: cleanRemarks } : {}),
          ...(currency !== 'PKR' && Number.isFinite(enteredDisplay) && enteredDisplay > 0
            ? { displayCurrency: currency, displayAmount: Number(enteredDisplay.toFixed(currencyDecimals)) }
            : {}),
          idempotencyKey: generateIdempotencyKey('topup'),
        });
      } else {
        const now = new Date().toISOString();
        const id = `TOPUP-${Date.now()}-${firebaseUser.uid.slice(-4)}`;
        const record: WalletTopupRequest = {
          id,
          userId: firebaseUser.uid,
          userName: (userProfile?.displayName || firebaseUser.displayName || 'Buyer').slice(0, 120),
          userEmail: (firebaseUser.email || userProfile?.email || '').slice(0, 180),
          amount: depositValidation.amount,
          ...(currency !== 'PKR' && Number.isFinite(enteredDisplay) && enteredDisplay > 0
            ? { displayCurrency: currency, displayAmount: Number(enteredDisplay.toFixed(currencyDecimals)) }
            : {}),
          method: selectedTopUpAccount.id,
          tid: cleanTid,
          screenshotUrl: topUpScreenshot,
          ...(cleanRemarks ? { remarks: cleanRemarks } : {}),
          status: 'pending',
          createdAt: now,
        };
        await setDoc(doc(db, 'wallet_topups', id), record);
      }

      setTopUpOpen(false);
      setTopUpAmount('');
      setTopUpTid('');
      setTopUpRemarks('');
      setTopUpScreenshot('');
      showToast(ap.msgDepositRequestSent, 'success');
    } catch (err) {
      console.warn('Wallet top-up request failed:', err);
      showToast(err instanceof Error ? err.message : ap.errSendDepositFailed, 'error');
    } finally {
      setSubmittingTopUp(false);
    }
  };

  const renderStatusBadge = (status: UnifiedHistoryItem['status']) => {
    switch (status) {
      case 'approved':
      case 'completed':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'rejected':
      case 'failed':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'pending':
      default:
        return 'bg-amber-50 text-amber-800 border-amber-200';
    }
  };

  const renderItemIcon = (type: UnifiedHistoryItem['type']) => {
    switch (type) {
      case 'topup':
      case 'seller_earning':
        return <ArrowDownLeft className="w-4 h-4 text-emerald-600" />;
      case 'withdraw':
      case 'seller_payout':
        return <ArrowUpRight className="w-4 h-4 text-rose-600" />;
      case 'refund':
        return <RotateCcw className="w-4 h-4 text-emerald-600" />;
      case 'cashback':
        return <Gift className="w-4 h-4 text-amber-600" />;
      case 'order_payment':
      default:
        return <ArrowUpRight className="w-4 h-4 text-slate-600" />;
    }
  };

  return (
    <div className="space-y-5">
      {/* BUYER WALLET CARD */}
      <div className="rounded-2xl bg-gradient-to-br from-[#0A3A82] via-[#0B5ED7] to-[#1D74F5] text-white p-5 sm:p-6 shadow-md relative overflow-hidden">
          <div className="absolute -right-8 -top-8 w-40 h-40 rounded-full bg-white/10 pointer-events-none" />
          <div className="relative space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black uppercase tracking-wider">
                  <Wallet className="w-3.5 h-3.5" />
                  BUYER WALLET
                </div>
                <p className="text-[11px] text-blue-100">
                  For Shopping Only — Add Money, Pay for Orders &amp; Refunds
                </p>
              </div>
            </div>

            {walletLoading ? (
              <div className="h-9 w-40 bg-white/20 rounded-lg animate-pulse" />
            ) : (
              <div>
                <div className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight tabular-nums" data-no-translate="true">
                  {formatCurrency(walletBalance)}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-blue-100 font-medium tabular-nums mt-1">
                  {heldBalance > 0 && <span>{ap.onHoldBalance}: {formatCurrency(heldBalance)}</span>}
                  {currency !== 'PKR' && (
                    <span dir="ltr">PKR {Math.round(walletBalance).toLocaleString('en-US')}</span>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTopUpOpen(true)}
                className="h-10 px-4 sm:px-5 rounded-xl bg-white text-[#0B5ED7] hover:bg-blue-50 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                {ap.addMoney}
              </button>
              <button
                type="button"
                onClick={() => onJumpSection('orders')}
                className="h-10 px-4 sm:px-5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <ShoppingCart className="w-4 h-4" />
                My Orders ({ordersCount})
              </button>
            </div>

            <div className="pt-3 border-t border-white/20 grid grid-cols-1 min-[380px]:grid-cols-3 gap-2 text-left">
              <div className="rounded-lg bg-white/10 px-2.5 py-1.5 min-w-0">
                <div className="text-[10px] text-blue-100 leading-tight">Approved Top-ups</div>
                <div className="font-display font-bold text-xs tabular-nums mt-0.5 break-words" data-no-translate="true">
                  {formatCurrency(totalApprovedTopups)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onJumpSection('addresses')}
                className="rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-left cursor-pointer min-w-0"
              >
                <div className="text-[10px] text-blue-100 leading-tight">Addresses</div>
                <div className="font-display font-bold text-xs tabular-nums mt-0.5">{addressesCount}</div>
              </button>
              <button
                type="button"
                onClick={() => onJumpSection('wishlist')}
                className="rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-left cursor-pointer min-w-0"
              >
                <div className="text-[10px] text-blue-100 leading-tight">Wishlist</div>
                <div className="font-display font-bold text-xs tabular-nums mt-0.5">{wishlistCount}</div>
              </button>
            </div>
          </div>
        </div>

      {/* Real-Time Buyer Wallet Transaction History */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {ap.transactionHistory} ({filteredHistory.length})
            </h2>
            <p className="text-xs text-slate-500">
              {ap.walletSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {([
              { id: 'all', label: 'All' },
              { id: 'topup', label: ap.addMoney },
              { id: 'order_payment', label: 'Order Payments' },
              { id: 'refund', label: ap.refunded },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTxFilter(item.id)}
                className={`h-7 px-3 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  txFilter === item.id
                    ? 'bg-[#0B5ED7] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="px-4 py-10 text-center space-y-2">
            <Wallet className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-700">{ap.noTransactionsYet}</div>
            <p className="text-xs text-slate-500">
              {ap.noTransactionsHint}
            </p>
            <button
              type="button"
              onClick={() => setTopUpOpen(true)}
              className="mt-2 h-8 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer"
            >
              {ap.addMoney}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredHistory.map((item) => (
              <div
                key={item.key}
                className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center shrink-0">
                    {renderItemIcon(item.type)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900">
                        {item.title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${renderStatusBadge(
                          item.status,
                        )}`}
                      >
                        {localizeStatus(item.status)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-semibold text-slate-600">{localizeMethodLabel(item.method.toLowerCase())}</span>
                      <span>{item.createdAt ? new Date(item.createdAt).toLocaleString() : '—'}</span>
                      {item.tid && <span className="font-mono" dir="ltr">TID: {item.tid}</span>}
                      {(item.orderId || item.relatedId) && (
                        <span className="font-mono text-slate-600" dir="ltr">
                          Ref: {item.orderId || item.relatedId}
                        </span>
                      )}
                      {item.adminTid && (
                        <span className="font-mono text-emerald-700 font-semibold" dir="ltr">
                          Admin TID: {item.adminTid}
                        </span>
                      )}
                      {item.screenshotUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewImg({
                              title: `${item.method} · ${formatCurrency(item.amount)}`,
                              url: item.screenshotUrl || '',
                            })
                          }
                          className="text-[#0B5ED7] hover:underline font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <ImageIcon className="w-3 h-3" /> {ap.proof}
                        </button>
                      )}
                    </div>
                    {(item.remarks || item.note) && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {item.remarks && <span>Note: {item.remarks}</span>}
                        {item.remarks && item.note && <span> · </span>}
                        {item.note && <span className="text-slate-600 font-medium">Admin: {item.note}</span>}
                      </div>
                    )}
                    {typeof item.previousBalance === 'number' && typeof item.newBalance === 'number' && (
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5 tabular-nums" dir="ltr">
                        Balance: {formatCurrency(item.previousBalance)} → {formatCurrency(item.newBalance)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div
                    data-no-translate="true"
                    dir="ltr"
                    className={`font-display font-extrabold text-sm tabular-nums ${
                      item.positive ? 'text-emerald-600' : 'text-slate-900'
                    }`}
                  >
                    {item.positive ? '+' : '-'}{formatCurrency(item.amount)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* PART 1: Manual Deposit (Add Money) Modal */}
      {topUpOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleTopUpSubmit}
            className="bg-white rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display font-extrabold text-lg text-slate-900">
                  {ap.addMoneyManualTitle}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {ap.addMoneyManualDesc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTopUpOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
                aria-label={ap.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {configuredMethods.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                {ap.noManualMethodsConfigured}
              </div>
            ) : (
              <>
                {/* Step 1: Select Method */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-800">
                    {ap.step1SelectMethod}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {configuredMethods.map((m) => {
                      const locked = isPaymentMethodLocked(m.id, paymentMethodLocks);
                      const selected = !locked && topUpMethod === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            if (locked) {
                              showToast(PAYMENT_LOCKED_TOAST, 'info');
                              return;
                            }
                            setTopUpMethod(m.id);
                          }}
                          className={`h-11 px-2.5 rounded-xl text-xs font-bold border transition-colors inline-flex items-center justify-center gap-2 cursor-pointer ${
                            locked
                              ? 'bg-slate-100 text-slate-500 border-slate-200 opacity-75'
                              : selected
                                ? 'bg-blue-50 text-[#0B5ED7] border-[#0B5ED7]'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <PaymentMethodLogo
                            method={m.id}
                            customLogos={paymentMethodLogos}
                            locked={locked}
                            size="sm"
                          />
                          <span className="truncate">{localizeMethodLabel(m.id)}</span>
                          {locked && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[9px] font-bold uppercase shrink-0">
                              <Lock className="w-2.5 h-2.5" /> Soon
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                    {ap.cardComingSoonLabel}: <strong>{ap.cardComingSoonValue}</strong>
                  </div>
                </div>

                {/* Step 2: Admin Account Box */}
                {selectedTopUpAccount && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-800">
                      {ap.step2SendToAdmin}
                    </label>
                    <ManualPaymentAccountBox
                      account={selectedTopUpAccount}
                      amountLabel={
                        depositValidation?.valid
                          ? formatCurrency(depositValidation.amount)
                          : undefined
                      }
                    />
                  </div>
                )}

                {/* Step 3: Amount */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-800">
                    {ap.step3Amount} · {formatAppString(ap.minMaxAmountLabel, {
                      min: formatCurrency(1),
                      max: formatCurrency(MANUAL_DEPOSIT_MAX_PKR),
                    })} *
                  </label>
                  <input
                    type="number"
                    required
                    step={currencyDecimals === 0 ? '1' : '0.01'}
                    min={minInputInCurrency}
                    max={maxDepositInCurrency}
                    value={topUpAmount}
                    onChange={(e) => setTopUpAmount(e.target.value)}
                    placeholder={formatAppString(ap.enterAmountPlaceholder, { min: formatCurrency(1) })}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-semibold outline-none focus:border-[#0B5ED7]"
                    dir="ltr"
                  />
                  {currency !== 'PKR' && (
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                      <span>{formatAppString(ap.amountInCurrencyHint, { currency })}</span>
                      {depositValidation?.valid && (
                        <span className="font-semibold text-[#0B5ED7]" dir="ltr">
                          {formatAppString(ap.storedAsPkrHint, {
                            amount: depositValidation.amount.toLocaleString('en-US'),
                          })}
                        </span>
                      )}
                    </div>
                  )}
                  {depositValidation && !depositValidation.valid && (
                    <div className="text-xs font-semibold text-red-600">{depositValidation.error}</div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {MANUAL_QUICK_AMOUNTS.map((amtPKR) => {
                      const valInCurr =
                        currency === 'PKR'
                          ? amtPKR
                          : Math.max(
                              minInputInCurrency,
                              Number(convertFromPKR(amtPKR).toFixed(currencyDecimals)),
                            );
                      const active = Number(topUpAmount) === valInCurr;
                      return (
                        <button
                          key={amtPKR}
                          type="button"
                          onClick={() => setTopUpAmount(String(valInCurr))}
                          data-no-translate="true"
                          dir="ltr"
                          className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {formatQuickButtonAmount(amtPKR, currency, currencyRates)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 4: TID + Screenshot REQUIRED */}
                <div className="space-y-3 pt-1 border-t border-slate-100">
                  <div className="text-xs font-bold text-slate-800">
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
                      value={topUpTid}
                      onChange={(e) => setTopUpTid(e.target.value)}
                      placeholder={ap.tidPlaceholder}
                      dir="ltr"
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono outline-none focus:border-[#0B5ED7]"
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
                          : topUpScreenshot
                          ? ap.changeScreenshotBtn
                          : ap.uploadScreenshotBtn}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingShot}
                          onChange={(e) => void handleScreenshotChange(e)}
                        />
                      </label>
                      {topUpScreenshot && (
                        <button
                          type="button"
                          onClick={() => setTopUpScreenshot('')}
                          className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                        >
                          {ap.remove}
                        </button>
                      )}
                    </div>
                    {topUpScreenshot && (
                      <img
                        src={topUpScreenshot}
                        alt={ap.proof}
                        className="mt-2.5 max-h-40 rounded-lg border border-slate-200 object-contain bg-slate-50"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Remarks (Optional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={400}
                      value={topUpRemarks}
                      onChange={(e) => setTopUpRemarks(e.target.value)}
                      placeholder="Sender name or any payment note for verification..."
                      className="w-full p-2.5 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={submittingTopUp}
                onClick={() => setTopUpOpen(false)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {ap.cancel}
              </button>
              <button
                type="submit"
                disabled={!canSubmitTopUp}
                className="h-9 px-5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submittingTopUp ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                {submittingTopUp ? ap.sending : ap.addMoney}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Screenshot Preview Modal */}
      {previewImg && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewImg(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-sm text-slate-900">{previewImg.title}</div>
              <button
                type="button"
                onClick={() => setPreviewImg(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewImg.url}
              alt={previewImg.title}
              className="w-full max-h-[75vh] object-contain rounded-xl bg-slate-50"
            />
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// Buyer My Addresses Section (CRUD + Default Toggle)
// =========================================================================
export const BuyerAddressesSection: React.FC<{ onCountChange?: (n: number) => void }> = ({
  onCountChange,
}) => {
  const { firebaseUser, userProfile, country: activeSiteCountry, showToast } = useMarketplace();
  const defaultCountryName =
    COUNTRIES.find((c) => c.code === activeSiteCountry)?.name || 'United States';
  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState('Home');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [province, setProvince] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState(defaultCountryName);
  const [postalCode, setPostalCode] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!firebaseUser) {
      setAddresses([]);
      onCountChange?.(0);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'users', firebaseUser.uid, 'addresses'), limit(20)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as UserAddress), id: d.id }))
          .sort((a, b) => Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault)));
        setAddresses(list);
        onCountChange?.(list.length);
      },
      () => {
        setAddresses([]);
        onCountChange?.(0);
      },
    );
    return unsub;
  }, [firebaseUser, onCountChange]);

  const openNewForm = () => {
    setEditingId(null);
    setLabel('Home');
    setFullName(userProfile?.displayName || firebaseUser?.displayName || '');
    setPhone(toInternationalPhone(userProfile?.phone) || '');
    setAddressLine(userProfile?.address || '');
    setProvince(userProfile?.province || '');
    setCity(userProfile?.city || '');
    setCountry(
      findCountryDataExact(userProfile?.country || '')?.name || defaultCountryName,
    );
    setPostalCode(userProfile?.postalCode || '');
    setIsDefault(addresses.length === 0);
    setFormOpen(true);
  };

  const openEditForm = (addr: UserAddress) => {
    setEditingId(addr.id);
    setLabel(addr.label || 'Home');
    setFullName(addr.fullName || '');
    setPhone(toInternationalPhone(addr.phone) || '');
    setAddressLine(addr.addressLine || '');
    setProvince(addr.province || '');
    setCity(addr.city || '');
    setCountry(addr.country || defaultCountryName);
    setPostalCode(addr.postalCode || '');
    setIsDefault(Boolean(addr.isDefault));
    setFormOpen(true);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!fullName.trim() || !phone.trim() || !addressLine.trim() || !city.trim()) {
      showToast('Please fill all required address fields.', 'error');
      return;
    }
    const addrPhoneCheck = validateAccountOrCheckoutPhone(phone, country, { required: true });
    if (!addrPhoneCheck.valid) {
      showToast(addrPhoneCheck.error || 'Please enter a valid phone number.', 'error');
      return;
    }
    setSaving(true);
    try {
      const id = editingId || `ADDR-${Date.now()}`;
      const now = new Date().toISOString();
      const record: UserAddress = {
        id,
        userId: firebaseUser.uid,
        label: cleanPlainString(label || 'Home').slice(0, 40),
        fullName: cleanPlainString(fullName).slice(0, 120),
        phone: addrPhoneCheck.normalized.slice(0, 32),
        addressLine: cleanPlainString(addressLine).slice(0, 300),
        city: cleanPlainString(city).slice(0, 80),
        ...(province.trim() ? { province: cleanPlainString(province).slice(0, 80) } : {}),
        country: cleanPlainString(country || defaultCountryName).slice(0, 60),
        postalCode: cleanPlainString(postalCode).slice(0, 20),
        isDefault,
        updatedAt: now,
      };
      if (isDefault && addresses.length > 0) {
        const batch = writeBatch(db);
        for (const existing of addresses) {
          if (existing.id !== id && existing.isDefault) {
            batch.update(doc(db, 'users', firebaseUser.uid, 'addresses', existing.id), {
              ...existing,
              isDefault: false,
              updatedAt: now,
            });
          }
        }
        batch.set(doc(db, 'users', firebaseUser.uid, 'addresses', id), record);
        await batch.commit();
      } else {
        await setDoc(doc(db, 'users', firebaseUser.uid, 'addresses', id), record);
      }
      setFormOpen(false);
      setEditingId(null);
      showToast(editingId ? 'Address updated!' : 'Address saved!', 'success');
    } catch {
      showToast('Could not save address. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (target: UserAddress) => {
    if (!firebaseUser || target.isDefault) return;
    try {
      const now = new Date().toISOString();
      const batch = writeBatch(db);
      for (const a of addresses) {
        batch.update(doc(db, 'users', firebaseUser.uid, 'addresses', a.id), {
          id: a.id,
          userId: firebaseUser.uid,
          label: a.label,
          fullName: a.fullName,
          phone: a.phone,
          addressLine: a.addressLine,
          city: a.city,
          ...(a.province ? { province: a.province } : {}),
          country: a.country || defaultCountryName,
          postalCode: a.postalCode || '',
          isDefault: a.id === target.id,
          updatedAt: now,
        });
      }
      await batch.commit();
      showToast('Default delivery address updated.', 'success');
    } catch {
      showToast('Could not update default address.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    if (!firebaseUser) return;
    try {
      await deleteDoc(doc(db, 'users', firebaseUser.uid, 'addresses', id));
      showToast('Address removed.', 'info');
    } catch {
      showToast('Could not delete address.', 'error');
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
      <div className="p-4 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2 font-display font-bold text-base text-slate-900">
          <MapPin className="w-4 h-4 text-[#0B5ED7]" />
          My Addresses ({addresses.length})
        </div>
        <button
          type="button"
          onClick={openNewForm}
          className="h-8 px-3.5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Address
        </button>
      </div>

      {formOpen && (
        <form onSubmit={handleSaveAddress} className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-100 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              {editingId ? 'Edit Address' : 'Add New Delivery Address'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Label *</label>
              <select
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm"
              >
                <option value="Home">Home</option>
                <option value="Office">Office</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Full Name *</label>
              <input
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Receiver name"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm"
              />
            </div>
            <div>
              <PhoneNumberInput
                id="addr-phone"
                label="Phone Number *"
                value={phone}
                onChange={setPhone}
                required
                compact
              />
            </div>
            <InternationalLocationFields
              compact
              required
              idPrefix="addr"
              country={country}
              province={province}
              city={city}
              onChange={(next) => {
                setCountry(next.country);
                setProvince(next.province);
                setCity(next.city);
              }}
            />
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Postal / ZIP Code</label>
              <input
                maxLength={20}
                dir="ltr"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                placeholder={getCountryPostalPlaceholder(country)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Street Address *</label>
              <input
                required
                maxLength={300}
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                placeholder={getCountryAddressPlaceholder(country)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="rounded border-slate-300 text-[#0B5ED7]"
            />
            Set as default shipping address
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Address'}
            </button>
          </div>
        </form>
      )}

      {addresses.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          No saved delivery addresses yet. Add your Home or Office address for faster checkout.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4">
          {addresses.map((addr) => (
            <div
              key={addr.id}
              className={`rounded-xl border p-4 space-y-2 ${
                addr.isDefault ? 'border-[#0B5ED7] bg-blue-50/40' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-extrabold uppercase text-[#0B5ED7]">{addr.label}</span>
                  {addr.isDefault && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                      <Check className="w-3 h-3" /> Default
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditForm(addr)}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                    aria-label="Edit address"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(addr.id)}
                    className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 cursor-pointer"
                    aria-label="Delete address"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="text-sm font-bold text-slate-900">{addr.fullName}</div>
              <div className="text-xs text-slate-600" dir="ltr">{formatPhoneForDisplay(addr.phone)}</div>
              <div className="text-xs text-slate-600 leading-relaxed">
                {formatLocationLine({
                  address: addr.addressLine,
                  city: addr.city,
                  province: addr.province,
                  postalCode: addr.postalCode,
                  country: addr.country,
                })}
              </div>
              {!addr.isDefault && (
                <button
                  type="button"
                  onClick={() => void handleSetDefault(addr)}
                  className="text-[11px] font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
                >
                  Set as Default
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// =========================================================================
// Buyer Wishlist / Saved Items Section (inline in Wallet)
// =========================================================================
export const BuyerWishlistSection: React.FC = () => {
  const { products, wishlist, toggleWishlist, addToCart, navigate, formatCurrency } = useMarketplace();
  const savedItems = useMemo(
    () => products.filter((p) => wishlist.includes(p.id)),
    [products, wishlist],
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
      <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-display font-bold text-base text-slate-900">
          <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
          Wishlist / Saved Items ({savedItems.length})
        </div>
        {savedItems.length > 0 && (
          <button
            type="button"
            onClick={() => navigate('wishlist')}
            className="text-xs font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
          >
            View All
          </button>
        )}
      </div>

      {savedItems.length === 0 ? (
        <div className="p-8 text-center space-y-2">
          <Heart className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="text-sm font-semibold text-slate-700">No saved items yet</div>
          <p className="text-xs text-slate-500">Tap the heart icon on any product to save it here.</p>
          <button
            type="button"
            onClick={() => navigate('home')}
            className="mt-2 h-8 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer"
          >
            Browse Products
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4">
          {savedItems.map((product) => (
            <div
              key={product.id}
              className="rounded-xl border border-slate-200/80 p-3 flex flex-col gap-2.5 bg-white"
            >
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate('product', { productId: product.id })}
                  className="w-16 h-16 rounded-lg border border-slate-100 bg-white p-1 shrink-0 cursor-pointer"
                >
                  <ProductVisual
                    imageUrl={getMainProductImage(product)}
                    visualKey={product.visualKey}
                    title={product.title}
                  />
                </button>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => navigate('product', { productId: product.id })}
                    className="text-xs font-bold text-slate-900 hover:text-[#0B5ED7] line-clamp-2 text-left cursor-pointer"
                  >
                    {product.title}
                  </button>
                  <div className="font-display font-extrabold text-sm text-[#0B5ED7] mt-1 tabular-nums" data-no-translate="true" dir="ltr">
                    {formatCurrency(product.price)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 mt-auto">
                <button
                  type="button"
                  onClick={() => addToCart(product, 1)}
                  className="flex-1 h-8 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  Add to Cart
                </button>
                <button
                  type="button"
                  onClick={() => toggleWishlist(product.id)}
                  className="h-8 w-8 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-500 flex items-center justify-center cursor-pointer"
                  aria-label="Remove from wishlist"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// =========================================================================
// Buyer Profile Settings Section (Name, Phone, Email read-only, City, Address, Photo)
// =========================================================================
export const BuyerProfileSettingsSection: React.FC = () => {
  const { firebaseUser, userProfile, country: activeSiteCountry, updateUserProfile, showToast } = useMarketplace();
  const defaultCountryName =
    COUNTRIES.find((c) => c.code === activeSiteCountry)?.name || 'United States';
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [countryName, setCountryName] = useState(defaultCountryName);
  const [province, setProvince] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [confirmPhoneChange, setConfirmPhoneChange] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDisplayName(userProfile?.displayName || firebaseUser?.displayName || '');
    setPhone(toInternationalPhone(userProfile?.phone) || '');
    setConfirmPhoneChange(false);
    const matchedCountry = findCountryDataExact(userProfile?.country || '');
    setCountryName(matchedCountry?.name || userProfile?.country || defaultCountryName);
    let cachedProv = '';
    if (firebaseUser) {
      try {
        cachedProv = localStorage.getItem(`abbasihub_profile_province_${firebaseUser.uid}`) || '';
      } catch {
        cachedProv = '';
      }
    }
    setProvince(userProfile?.province || cachedProv || '');
    setCity(userProfile?.city || '');
    setAddress(userProfile?.address || '');
    setPostalCode(userProfile?.postalCode || '');
    setPhotoURL(userProfile?.photoURL || firebaseUser?.photoURL || '');
  }, [defaultCountryName, firebaseUser, userProfile]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageToDataUrl(file);
      setPhotoURL(compressed);
      showToast('Photo ready — click Save Profile to apply.', 'info');
    } catch {
      showToast('Could not process image. Please try a smaller photo.', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      showToast('Display name is required.', 'error');
      return;
    }
    const trimmedPhone = phone.trim();
    const matchedCountryCode = findCountryDataExact(countryName)?.code || countryName;
    if (trimmedPhone) {
      const check = validateAccountOrCheckoutPhone(trimmedPhone, matchedCountryCode, { required: false });
      if (!check.valid) {
        showToast(check.error || 'Please enter a valid phone number.', 'error');
        return;
      }
      if (shouldConfirmPhoneOverwrite(userProfile?.phone, check.normalized) && !confirmPhoneChange) {
        showToast('Please confirm updating your existing saved phone number.', 'error');
        return;
      }
    } else if (userProfile?.phone && !confirmPhoneChange) {
      showToast('Please confirm removing your existing saved phone number.', 'error');
      return;
    }
    setSaving(true);
    try {
      await updateUserProfile({
        displayName,
        phone: trimmedPhone ? toInternationalPhone(trimmedPhone) : '',
        confirmPhoneChange,
        city,
        province,
        address,
        postalCode,
        ...(matchedCountryCode && COUNTRIES.some((c) => c.code === matchedCountryCode)
          ? { country: matchedCountryCode as typeof activeSiteCountry }
          : {}),
        photoURL,
      });
      setConfirmPhoneChange(false);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not save profile changes. Please try again.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const avatarSrc = photoURL || '';

  return (
    <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-5">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2 font-display font-bold text-base text-slate-900">
          <UserIcon className="w-4 h-4 text-[#0B5ED7]" />
          Profile Settings
        </div>
        <span className="text-xs text-slate-500">Keep your contact details up to date</span>
      </div>

      {/* Profile Photo Upload */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-blue-100 bg-blue-50 flex items-center justify-center shrink-0">
          {avatarSrc ? (
            <img src={avatarSrc} alt={displayName || 'Profile'} className="w-full h-full object-cover" />
          ) : (
            <UserIcon className="w-8 h-8 text-[#0B5ED7]" />
          )}
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label
              className={`h-9 px-3.5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                uploadingPhoto ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              {uploadingPhoto ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              {uploadingPhoto ? 'Processing...' : 'Upload Profile Photo'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploadingPhoto}
                onChange={(e) => void handlePhotoUpload(e)}
              />
            </label>
            {photoURL && (
              <button
                type="button"
                onClick={() => setPhotoURL('')}
                className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
              >
                Remove
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-500">JPG, PNG or WEBP — automatically compressed for fast loading.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
          <input
            required
            maxLength={120}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
          />
        </div>
        <div>
          <PhoneNumberInput
            id="profile-phone"
            label="Phone Number"
            value={phone}
            onChange={(val) => {
              setPhone(val);
              setConfirmPhoneChange(false);
            }}
            required={false}
          />
          {shouldConfirmPhoneOverwrite(userProfile?.phone, phone) && (
            <label className="mt-1.5 flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmPhoneChange}
                onChange={(e) => setConfirmPhoneChange(e.target.checked)}
                className="mt-0.5 accent-[#0B5ED7]"
              />
              <span>
                Confirm replacing your saved phone ({formatPhoneForDisplay(userProfile?.phone)}) with this new number.
              </span>
            </label>
          )}
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address (Read-only)</label>
          <input
            readOnly
            value={firebaseUser?.email || userProfile?.email || ''}
            className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-500 cursor-not-allowed"
          />
        </div>
        <InternationalLocationFields
          idPrefix="profile"
          country={countryName}
          province={province}
          city={city}
          onChange={(next) => {
            setCountryName(next.country);
            setProvince(next.province);
            setCity(next.city);
          }}
        />
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Postal / ZIP Code</label>
          <input
            maxLength={20}
            dir="ltr"
            value={postalCode}
            onChange={(e) => setPostalCode(e.target.value)}
            placeholder={getCountryPostalPlaceholder(countryName)}
            className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold text-slate-700 mb-1">Default Address</label>
          <input
            maxLength={300}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={getCountryAddressPlaceholder(countryName)}
            className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
          />
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="h-10 px-6 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </div>
    </form>
  );
};
