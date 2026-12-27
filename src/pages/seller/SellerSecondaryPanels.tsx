import React, { useState } from 'react';
import { addDoc, collection, doc, setDoc, updateDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  Download,
  HelpCircle,
  MessageSquare,
  Package,
  RotateCcw,
  Send,
  ShieldCheck,
  Star,
  Tag,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useSiteConfig } from '../../context/SiteConfigContext';
import { exportToCsv } from '../../lib/adminPermissions';
import { getOrderStatusLabel } from '../../lib/orderTracking';
import { getMainProductImage } from '../../lib/productImages';
import { formatPrice } from '../../data/catalog';
import { toInternationalPhone, validateAccountOrCheckoutPhone } from '../../lib/phoneValidation';
import { PhoneNumberInput } from '../../components/PhoneNumberInput';
import {
  ChatThread,
  Coupon,
  CurrencyCode,
  ManualWalletTransaction,
  PayoutRequest,
  Product,
  ProductReview,
  SellerOrder,
  SellerRequest,
  SellerStore,
  SellerVerification,
  SupportTicket,
} from '../../types/marketplace';
import { SellerTab } from './sellerUtils';
import { safeArray } from '../../lib/safeArrays';

interface SecondaryPanelsProps {
  mode:
    | 'shipping'
    | 'returns'
    | 'wallet'
    | 'transactions'
    | 'payout-history'
    | 'coupons'
    | 'reviews'
    | 'feedback'
    | 'verification'
    | 'team'
    | 'support';
  uid: string;
  userEmail: string;
  userName: string;
  effectiveSellerId: string;
  effectiveStoreName: string;
  currency: CurrencyCode;
  sellerStore: SellerStore | null;
  sellerRequest: SellerRequest | null;
  sellerVerification: SellerVerification | null;
  orders: SellerOrder[];
  products: Product[];
  payouts: PayoutRequest[];
  walletTransactions: ManualWalletTransaction[];
  reviews: ProductReview[];
  coupons: Coupon[];
  chats: ChatThread[];
  supportTickets: SupportTicket[];
  sellerWalletBalance: number;
  sellerHeldBalance: number;
  pendingDeliveryEarnings: number;
  deliveredNetEarnings: number;
  paidPayoutAmount: number;
  onNavigateTab: (tab: SellerTab) => void;
  onOpenTrackingModal: (order: SellerOrder, status?: SellerOrder['fulfillmentStatus']) => void;
  onOpenOrderDetail: (order: SellerOrder) => void;
  onSaveProductDeal: (product: Product, nextDeal: boolean) => Promise<void>;
  onRefreshVerification: (next: SellerVerification) => void;
  onRefreshTickets: () => void;
  showToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

export const SellerSecondaryPanels: React.FC<SecondaryPanelsProps> = ({
  mode,
  uid,
  userEmail,
  userName,
  effectiveSellerId,
  effectiveStoreName,
  currency,
  sellerStore,
  sellerRequest,
  sellerVerification,
  orders,
  products,
  payouts,
  walletTransactions,
  reviews,
  coupons,
  chats,
  supportTickets,
  sellerWalletBalance,
  sellerHeldBalance,
  pendingDeliveryEarnings,
  deliveredNetEarnings,
  paidPayoutAmount,
  onNavigateTab,
  onOpenTrackingModal,
  onOpenOrderDetail,
  onSaveProductDeal,
  onRefreshVerification,
  onRefreshTickets,
  showToast,
}) => {
  const { websiteName } = useSiteConfig();
  // Support Ticket form
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState('Orders & Fulfillment');
  const [ticketPriority, setTicketPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [ticketMessage, setTicketMessage] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Team access request form
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState('Catalog & Inventory Manager');
  const [submittingStaffReq, setSubmittingStaffReq] = useState(false);

  // Payout filter
  const [payoutStatusFilter, setPayoutStatusFilter] = useState<
    'all' | 'pending' | 'approved' | 'paid' | 'rejected'
  >('all');

  // Verification editable fields
  const [verPhone, setVerPhone] = useState(
    () => toInternationalPhone(sellerVerification?.phone || sellerRequest?.verification?.phone) || '',
  );
  const [verAddress, setVerAddress] = useState(
    sellerVerification?.businessAddress || sellerRequest?.verification?.businessAddress || '',
  );
  const [savingVer, setSavingVer] = useState(false);

  // 1. SHIPPING & DELIVERY
  if (mode === 'shipping') {
    const dispatchQueue = safeArray(orders).filter((o) =>
      ['pending', 'placed', 'confirmed', 'packed', 'shipped', 'out_for_delivery'].includes(
        o.fulfillmentStatus,
      ),
    );
    const awaitingDispatch = dispatchQueue.filter((o) =>
      ['pending', 'placed', 'confirmed', 'packed'].includes(o.fulfillmentStatus),
    );
    const inTransit = dispatchQueue.filter((o) =>
      ['shipped', 'out_for_delivery'].includes(o.fulfillmentStatus),
    );

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="font-display font-extrabold text-xl text-[#17233B]">
              Shipping &amp; Delivery ({dispatchQueue.length})
            </h1>
            <p className="text-xs text-[#758197] mt-0.5">
              Assign courier partners, update consignment tracking numbers, and monitor active shipments.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('settings')}
            className="h-9 px-3.5 rounded-xl border border-[#E5EAF2] bg-white hover:bg-slate-50 text-xs font-semibold text-[#0964D8] cursor-pointer"
          >
            Edit Shipping Policies
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-4">
            <div className="text-xs text-[#758197]">Awaiting Dispatch</div>
            <div className="font-display font-extrabold text-2xl text-[#F59E0B] tabular-nums mt-1">
              {awaitingDispatch.length}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-4">
            <div className="text-xs text-[#758197]">In Transit</div>
            <div className="font-display font-extrabold text-2xl text-[#0964D8] tabular-nums mt-1">
              {inTransit.length}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-4">
            <div className="text-xs text-[#758197]">Active Policy</div>
            <div className="text-xs font-semibold text-[#17233B] mt-1.5 line-clamp-2">
              {sellerStore?.policies || 'Standard global dispatch within 24–48 hours.'}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[#758197] text-left border-b border-[#E5EAF2]">
              <tr>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Destination</th>
                <th className="px-4 py-3">Courier &amp; Tracking</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Dispatch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF2]">
              {dispatchQueue.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#758197]">
                    No active shipments awaiting dispatch right now.
                  </td>
                </tr>
              ) : (
                dispatchQueue.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#17233B]">
                      {o.orderId}
                    </td>
                    <td className="px-4 py-3 text-[#17233B]">
                      <div className="font-semibold">{o.buyerName}</div>
                      <div className="text-[#758197]">{o.city}</div>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {o.trackingNumber ? (
                        <span className="text-[#0964D8]">
                          {o.courierName || 'Courier'} · {o.trackingNumber}
                        </span>
                      ) : (
                        <span className="text-amber-600">Not assigned yet</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#17233B]">
                      {getOrderStatusLabel(o.fulfillmentStatus)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      {o.fulfillmentStatus === 'packed' ||
                      o.fulfillmentStatus === 'shipped' ||
                      o.fulfillmentStatus === 'out_for_delivery' ? (
                        <button
                          type="button"
                          onClick={() => onOpenTrackingModal(o, 'shipped')}
                          className="h-8 px-3 rounded-lg bg-[#0964D8] hover:bg-[#0756BE] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          {o.fulfillmentStatus === 'packed' ? 'Enter Tracking #' : 'Update Tracking'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onNavigateTab('orders')}
                          className="h-8 px-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          Mark Packed First
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenOrderDetail(o)}
                        className="h-8 px-2.5 rounded-lg border border-[#E5EAF2] text-[#17233B] font-semibold cursor-pointer"
                      >
                        Items
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 2. RETURNS & REFUNDS
  if (mode === 'returns') {
    const returnOrders = safeArray(orders).filter(
      (o) => o.fulfillmentStatus === 'return_requested' || o.fulfillmentStatus === 'refunded',
    );
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="font-display font-extrabold text-xl text-[#17233B]">
              Returns &amp; Refunds ({returnOrders.length})
            </h1>
            <p className="text-xs text-[#758197] mt-0.5">
              Orders flagged for buyer return or Admin-approved refund settlement.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('support')}
            className="h-9 px-3.5 rounded-xl border border-[#E5EAF2] bg-white text-xs font-semibold text-[#0964D8] cursor-pointer"
          >
            Contact Support on a Return
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[#758197] text-left border-b border-[#E5EAF2]">
              <tr>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Buyer &amp; City</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF2]">
              {returnOrders.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-[#758197]">
                    <RotateCcw className="w-7 h-7 mx-auto mb-2 text-slate-300" />
                    No return or refund requests on your orders. Keep up the great fulfillment!
                  </td>
                </tr>
              ) : (
                returnOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#17233B]">{o.orderId}</td>
                    <td className="px-4 py-3">
                      {o.buyerName} · {o.city}
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums">
                      {formatPrice(o.subtotal, currency)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full bg-red-50 text-[#EF4444] border border-red-200 font-bold">
                        {getOrderStatusLabel(o.fulfillmentStatus)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenOrderDetail(o)}
                        className="h-8 px-3 rounded-lg border border-[#E5EAF2] text-[#0964D8] font-semibold cursor-pointer"
                      >
                        View Items
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 3. SELLER WALLET
  if (mode === 'wallet') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="font-display font-extrabold text-xl text-[#17233B]">
              Seller Wallet
            </h1>
            <p className="text-xs text-[#758197] mt-0.5">
              Earnings-only wallet strictly separated from Buyer shopping funds.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('transactions')}
              className="h-9 px-3.5 rounded-xl border border-[#E5EAF2] bg-white text-xs font-semibold text-[#17233B] cursor-pointer"
            >
              View Transactions
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('payouts')}
              className="h-9 px-4 rounded-xl bg-[#0964D8] text-white text-xs font-semibold cursor-pointer"
            >
              Request Withdrawal
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-200 p-5">
            <div className="flex items-center justify-between text-xs text-[#758197]">
              <span>Available to Withdraw</span>
              <Wallet className="w-4 h-4 text-[#12B981]" />
            </div>
            <div className="font-display font-extrabold text-3xl text-[#12B981] tabular-nums mt-2">
              {formatPrice(sellerWalletBalance, currency)}
            </div>
            <p className="text-[11px] text-[#758197] mt-1">
              Credited automatically once orders are delivered.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5">
            <div className="flex items-center justify-between text-xs text-[#758197]">
              <span>Delivery Escrow Hold</span>
              <Clock className="w-4 h-4 text-[#F59E0B]" />
            </div>
            <div className="font-display font-extrabold text-3xl text-[#F59E0B] tabular-nums mt-2">
              {formatPrice(pendingDeliveryEarnings, currency)}
            </div>
            <p className="text-[11px] text-[#758197] mt-1">
              Pending delivery completion across active orders.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5">
            <div className="flex items-center justify-between text-xs text-[#758197]">
              <span>Payout Hold / Paid Total</span>
              <CheckCircle2 className="w-4 h-4 text-[#0964D8]" />
            </div>
            <div className="font-display font-extrabold text-2xl text-[#17233B] tabular-nums mt-2">
              {formatPrice(paidPayoutAmount, currency)} Paid
            </div>
            <p className="text-[11px] text-[#758197] mt-1">
              Currently in payout hold: {formatPrice(sellerHeldBalance, currency)}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5 flex items-center justify-between flex-wrap gap-3">
          <div className="text-xs text-[#758197]">
            Lifetime Delivered Net Earnings:{' '}
            <strong className="text-[#17233B] tabular-nums">
              {formatPrice(deliveredNetEarnings, currency)}
            </strong>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('settings')}
            className="text-xs font-semibold text-[#0964D8] hover:underline cursor-pointer"
          >
            Manage JazzCash / Easypaisa / Bank Account →
          </button>
        </div>
      </div>
    );
  }

  // 4. TRANSACTIONS LEDGER
  if (mode === 'transactions') {
    const ledger = [
      ...safeArray(walletTransactions)
        .filter((tx) => tx.walletType === 'seller' || tx.type === 'seller_earning' || tx.type === 'seller_payout')
        .map((tx) => ({
          id: tx.id,
          type: tx.type === 'seller_payout' ? 'Payout' : 'Wallet Credit',
          title: tx.note || tx.method || 'Seller Wallet Entry',
          amount: tx.amount,
          positive: tx.type !== 'seller_payout',
          status: tx.status,
          date: tx.createdAt,
        })),
      ...safeArray(orders)
        .filter((o) => o.fulfillmentStatus === 'delivered')
        .map((o) => ({
          id: `ord-${o.id}`,
          type: 'Order Earning',
          title: `Order #${o.orderId} (${o.buyerName})`,
          amount: o.sellerNetAmount,
          positive: true,
          status: 'completed',
          date: o.sellerWalletCreditedAt || o.updatedAt || o.createdAt,
        })),
      ...safeArray(payouts).map((po) => ({
        id: `po-${po.id}`,
        type: 'Withdrawal',
        title: `${po.bankName} · ${po.accountTitle}`,
        amount: po.amount,
        positive: false,
        status: po.status,
        date: po.createdAt,
      })),
    ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="font-display font-extrabold text-xl text-[#17233B]">
              Financial Transactions ({ledger.length})
            </h1>
            <p className="text-xs text-[#758197] mt-0.5">
              Verified ledger of delivered order earnings and seller withdrawal entries.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (ledger.length === 0) {
                showToast('No transactions to export.', 'info');
                return;
              }
              exportToCsv(`abbasihub-transactions-${new Date().toISOString().slice(0, 10)}.csv`, [
                ['ID', 'Type', 'Description', 'Amount', 'Status', 'Date'],
                ...ledger.map((l) => [l.id, l.type, l.title, l.positive ? l.amount : -l.amount, l.status, l.date]),
              ]);
              showToast('Transactions exported to CSV.', 'success');
            }}
            className="h-9 px-3.5 rounded-xl border border-[#E5EAF2] bg-white text-xs font-semibold text-[#17233B] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[#758197] text-left border-b border-[#E5EAF2]">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF2]">
              {ledger.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#758197]">
                    No financial transactions yet. Delivered orders and payouts appear here.
                  </td>
                </tr>
              ) : (
                ledger.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-4 py-3 tabular-nums text-[#758197]">
                      {entry.date ? new Date(entry.date).toLocaleDateString() : '-'}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#17233B]">{entry.type}</td>
                    <td className="px-4 py-3 text-[#17233B]">{entry.title}</td>
                    <td className="px-4 py-3 uppercase font-bold text-[#0964D8]">{entry.status}</td>
                    <td
                      className={`px-4 py-3 text-right font-bold tabular-nums ${
                        entry.positive ? 'text-[#12B981]' : 'text-[#EF4444]'
                      }`}
                    >
                      {entry.positive ? '+' : '-'}
                      {formatPrice(entry.amount, currency)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 5. PAYOUT HISTORY
  if (mode === 'payout-history') {
    const filteredPayouts = safeArray(payouts).filter((po) =>
      payoutStatusFilter === 'all' ? true : po.status === payoutStatusFilter,
    );
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="font-display font-extrabold text-xl text-[#17233B]">
              Payout History ({filteredPayouts.length})
            </h1>
            <p className="text-xs text-[#758197] mt-0.5">
              Track withdrawal approvals and Admin transfer confirmations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('payouts')}
            className="h-9 px-4 rounded-xl bg-[#0964D8] text-white text-xs font-semibold cursor-pointer"
          >
            New Payout Request
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['all', 'pending', 'approved', 'paid', 'rejected'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setPayoutStatusFilter(s)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold border capitalize cursor-pointer ${
                payoutStatusFilter === s
                  ? 'bg-[#0964D8] text-white border-[#0964D8]'
                  : 'bg-white text-[#758197] border-[#E5EAF2]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[#758197] text-left border-b border-[#E5EAF2]">
              <tr>
                <th className="px-4 py-3">Payout ID</th>
                <th className="px-4 py-3">Channel &amp; Account</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Requested</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF2]">
              {filteredPayouts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#758197]">
                    No payout requests matching this status.
                  </td>
                </tr>
              ) : (
                filteredPayouts.map((po) => (
                  <tr key={po.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-[#17233B]">{po.id}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#17233B]">{po.bankName}</div>
                      <div className="text-[#758197] font-mono">
                        {po.accountTitle} · {po.ibanOrAccount}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums">
                      {formatPrice(po.amount, currency)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                          po.status === 'paid'
                            ? 'bg-emerald-50 text-[#12B981]'
                            : po.status === 'rejected'
                              ? 'bg-red-50 text-[#EF4444]'
                              : 'bg-amber-50 text-[#F59E0B]'
                        }`}
                      >
                        {po.status}
                      </span>
                      {po.paidVia && (
                        <div className="text-[11px] text-[#12B981] mt-0.5">via {po.paidVia}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#758197] tabular-nums">
                      {po.createdAt ? new Date(po.createdAt).toLocaleDateString() : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 6. COUPONS & DISCOUNTS
  if (mode === 'coupons') {
    const dealProducts = safeArray(products).filter((p) => p.isDeal);
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="font-display font-extrabold text-xl text-[#17233B]">
              Coupons &amp; Product Discounts
            </h1>
            <p className="text-xs text-[#758197] mt-0.5">
              Highlight Flash Deal products across the marketplace and view active promo codes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('sponsored')}
            className="h-9 px-4 rounded-xl bg-[#0964D8] text-white text-xs font-semibold cursor-pointer"
          >
            Run Sponsored Campaign
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-sm text-[#17233B] flex items-center gap-2">
              <Tag className="w-4 h-4 text-[#0964D8]" />
              Store Flash Deal Toggles ({dealProducts.length} active deals)
            </h2>
          </div>

          {safeArray(products).length === 0 ? (
            <div className="py-6 text-center text-xs text-[#758197]">
              Add products first to enable Flash Deal badges and discount pricing.
            </div>
          ) : (
            <div className="divide-y divide-[#E5EAF2]">
              {safeArray(products).map((p) => (
                <div
                  key={p.id}
                  className="py-3 flex items-center justify-between gap-3 flex-wrap"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {getMainProductImage(p) ? (
                      <img
                        src={getMainProductImage(p)}
                        alt={p.title}
                        className="w-10 h-10 rounded-lg object-cover border border-[#E5EAF2] shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                        <Package className="w-4 h-4 text-[#758197]" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#17233B] truncate max-w-[280px]">
                        {p.title}
                      </div>
                      <div className="text-[11px] text-[#758197] tabular-nums">
                        {formatPrice(p.price, currency)}
                        {p.previousPrice && p.previousPrice > p.price
                          ? ` (List: ${formatPrice(p.previousPrice, currency)})`
                          : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onSaveProductDeal(p, !p.isDeal)}
                    className={`h-8 px-3.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                      p.isDeal
                        ? 'bg-emerald-50 text-[#12B981] border-emerald-200'
                        : 'bg-white text-[#758197] border-[#E5EAF2] hover:text-[#17233B]'
                    }`}
                  >
                    {p.isDeal ? 'Flash Deal Active' : 'Enable Deal Badge'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5 space-y-3">
          <h2 className="font-display font-bold text-sm text-[#17233B]">
            Active Marketplace Coupons ({coupons.length})
          </h2>
          {safeArray(coupons).length === 0 ? (
            <p className="text-xs text-[#758197]">
              No active marketplace coupon codes published right now.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {safeArray(coupons).map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-[#E5EAF2] p-3.5 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-extrabold text-sm text-[#0964D8]">
                      {c.code}
                    </span>
                    <span className="text-xs font-bold text-[#12B981]">
                      {c.type === 'percentage' ? `${c.value}% OFF` : formatPrice(c.value, currency)}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#758197]">
                    Min Order: {formatPrice(c.minOrderAmount, currency)} · Used: {c.usedCount}
                  </div>
                  <div className="text-[11px] text-[#758197]">
                    Expires: {c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : 'N/A'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 7. REVIEWS & RATINGS / CUSTOMER FEEDBACK
  if (mode === 'reviews' || mode === 'feedback') {
    const avg =
      reviews.length > 0
        ? (reviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / reviews.length).toFixed(1)
        : sellerStore?.rating
          ? sellerStore.rating.toFixed(1)
          : '0.0';

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="font-display font-extrabold text-xl text-[#17233B]">
              {mode === 'reviews' ? 'Reviews & Ratings' : 'Customer Feedback'} ({reviews.length})
            </h1>
            <p className="text-xs text-[#758197] mt-0.5">
              Verified buyer reviews and conversation activity across your storefront listings.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('messages')}
            className="h-9 px-4 rounded-xl bg-[#0964D8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Open Customer Messages ({chats.length})
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-4">
            <div className="text-xs text-[#758197]">Average Store Rating</div>
            <div className="font-display font-extrabold text-2xl text-[#17233B] flex items-center gap-1.5 mt-1">
              <Star className="w-5 h-5 text-[#F59E0B] fill-[#F59E0B]" />
              <span>{avg} / 5</span>
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-4">
            <div className="text-xs text-[#758197]">Total Reviews</div>
            <div className="font-display font-extrabold text-2xl text-[#17233B] tabular-nums mt-1">
              {reviews.length}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-4">
            <div className="text-xs text-[#758197]">Active Buyer Chats</div>
            <div className="font-display font-extrabold text-2xl text-[#0964D8] tabular-nums mt-1">
              {chats.length}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] divide-y divide-[#E5EAF2]">
          {safeArray(reviews).length === 0 ? (
            <div className="p-10 text-center text-xs text-[#758197]">
              No buyer reviews submitted yet. Reviews from product pages will appear here automatically.
            </div>
          ) : (
            safeArray(reviews).map((r) => (
              <div key={r.id} className="p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs text-[#17233B]">{r.buyerName}</span>
                    {r.verifiedPurchase && (
                      <span className="text-[11px] font-semibold text-[#12B981]">
                        Verified Purchase
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-xs font-bold text-[#F59E0B]">
                    <Star className="w-3.5 h-3.5 fill-[#F59E0B]" />
                    <span>{r.rating}/5</span>
                  </div>
                </div>
                <p className="text-xs text-[#17233B] leading-relaxed">{r.comment}</p>
                <div className="text-[11px] text-[#758197]">
                  {r.createdAt ? new Date(r.createdAt).toLocaleString() : ''}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // 8. SELLER VERIFICATION
  if (mode === 'verification') {
    const status = sellerStore?.status === 'approved' ? 'approved' : sellerVerification?.status || 'pending';
    const handleSaveVerification = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!effectiveSellerId) return;
      const phoneCheck = validateAccountOrCheckoutPhone(verPhone, sellerStore?.country || 'PK', { required: false });
      if (verPhone.trim() && !phoneCheck.valid) {
        showToast(phoneCheck.error || 'Please enter a valid business phone number.', 'error');
        return;
      }
      setSavingVer(true);
      const now = new Date().toISOString();
      const savedPhone = (verPhone.trim() ? phoneCheck.normalized : '').slice(0, 32);
      try {
        const ref = doc(db, 'sellerVerifications', effectiveSellerId);
        if (sellerVerification) {
          await updateDoc(ref, {
            phone: savedPhone,
            businessAddress: verAddress.trim().slice(0, 300),
            updatedAt: now,
          });
          onRefreshVerification({
            ...sellerVerification,
            phone: savedPhone,
            businessAddress: verAddress.trim(),
            updatedAt: now,
          });
        } else {
          const payload: SellerVerification = {
            sellerId: effectiveSellerId,
            ownerId: uid,
            fullName: sellerRequest?.verification?.fullName || userName || effectiveStoreName,
            phone: verPhone.trim().slice(0, 32),
            email: userEmail,
            businessName: effectiveStoreName,
            businessAddress: verAddress.trim().slice(0, 300),
            cnicNumber: sellerRequest?.verification?.cnicNumber || '',
            bankName: sellerRequest?.payout?.bankName || '',
            accountTitle: sellerRequest?.payout?.accountTitle || '',
            ibanOrAccount: sellerRequest?.payout?.ibanOrAccount || '',
            status: 'pending',
            submittedAt: now,
            updatedAt: now,
          };
          await setDoc(ref, payload);
          onRefreshVerification(payload);
        }
        showToast('Verification contact info updated.', 'success');
      } catch {
        showToast('Could not update verification details.', 'error');
      } finally {
        setSavingVer(false);
      }
    };

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="font-display font-extrabold text-xl text-[#17233B]">
              Seller Verification &amp; KYC
            </h1>
            <p className="text-xs text-[#758197] mt-0.5">
              Verified business identity, store credentials, and contact record.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#12B981]">
            <ShieldCheck className="w-4 h-4" />
            {status === 'approved' ? 'Verified Seller' : 'Verification On File'}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <div className="text-[#758197]">Registered Owner</div>
            <div className="font-bold text-[#17233B] mt-0.5">
              {sellerVerification?.fullName || sellerRequest?.verification?.fullName || userName}
            </div>
          </div>
          <div>
            <div className="text-[#758197]">Business / Store Name</div>
            <div className="font-bold text-[#17233B] mt-0.5">{effectiveStoreName}</div>
          </div>
          <div>
            <div className="text-[#758197]">Government ID / Passport / CNIC</div>
            <div className="font-mono font-bold text-[#17233B] mt-0.5">
              {sellerVerification?.cnicNumber || sellerRequest?.verification?.cnicNumber || 'Verified by Admin'}
            </div>
          </div>
          <div>
            <div className="text-[#758197]">Location</div>
            <div className="font-bold text-[#17233B] mt-0.5">
              {[sellerStore?.city, sellerStore?.province, sellerStore?.country].filter(Boolean).join(', ') ||
                'Not specified'}
            </div>
          </div>
        </div>

        <form
          onSubmit={handleSaveVerification}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5 space-y-4"
        >
          <h2 className="font-display font-bold text-sm text-[#17233B]">
            Update Business Contact Details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <PhoneNumberInput
                id="seller-ver-phone"
                label="Verified Business Phone"
                value={verPhone}
                onChange={setVerPhone}
                required={false}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#17233B] mb-1">
                Business / Warehouse Address
              </label>
              <input
                value={verAddress}
                onChange={(e) => setVerAddress(e.target.value)}
                placeholder="Full street & warehouse address"
                className="w-full h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingVer}
            className="h-10 px-5 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {savingVer ? 'Saving...' : 'Save Contact Info'}
          </button>
        </form>
      </div>
    );
  }

  // 9. TEAM MANAGEMENT
  if (mode === 'team') {
    const handleRequestTeamInvite = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!staffName.trim() || !staffEmail.trim()) {
        showToast('Enter staff name and email address.', 'error');
        return;
      }
      setSubmittingStaffReq(true);
      const now = new Date().toISOString();
      try {
        await addDoc(collection(db, 'supportTickets'), {
          requesterId: uid,
          requesterName: effectiveStoreName,
          requesterEmail: userEmail,
          requesterRole: 'seller',
          subject: `Team Staff Access Request: ${staffName.trim()} (${staffRole})`,
          message: `Store "${effectiveStoreName}" (${effectiveSellerId}) requests role assignment for ${staffName.trim()} <${staffEmail.trim()}> as "${staffRole}".`,
          category: 'Team & Permissions',
          priority: 'medium',
          status: 'open',
          replies: [],
          createdAt: now,
          updatedAt: now,
        });
        setStaffName('');
        setStaffEmail('');
        onRefreshTickets();
        showToast('Team access request sent to Admin Support.', 'success');
      } catch {
        showToast('Could not submit team access request.', 'error');
      } finally {
        setSubmittingStaffReq(false);
      }
    };

    return (
      <div className="space-y-4">
        <div>
          <h1 className="font-display font-extrabold text-xl text-[#17233B]">
            Team Management
          </h1>
          <p className="text-xs text-[#758197] mt-0.5">
            Primary store owner permissions and verified staff role requests.
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#0964D8] text-white font-bold flex items-center justify-center">
                {effectiveStoreName.charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="text-sm font-bold text-[#17233B]">
                  {userName || effectiveStoreName}
                </div>
                <div className="text-xs text-[#758197]">{userEmail}</div>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#12B981]">
              Store Owner · Full Access
            </span>
          </div>
        </div>

        <form
          onSubmit={handleRequestTeamInvite}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5 space-y-4"
        >
          <h2 className="font-display font-bold text-sm text-[#17233B] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#0964D8]" />
            Request Sub-Account / Staff Member Access
          </h2>
          <p className="text-xs text-[#758197]">
            For security compliance, staff logins are provisioned by Super Admin verification. Submit a team request below.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Staff full name"
              className="h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
            />
            <input
              required
              type="email"
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              placeholder="Staff email address"
              className="h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
            />
            <select
              value={staffRole}
              onChange={(e) => setStaffRole(e.target.value)}
              className="h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm bg-white outline-none focus:border-[#0964D8]"
            >
              <option value="Catalog & Inventory Manager">Catalog &amp; Inventory Manager</option>
              <option value="Orders & Dispatch Staff">Orders &amp; Dispatch Staff</option>
              <option value="Customer Support Agent">Customer Support Agent</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={submittingStaffReq}
            className="h-10 px-5 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {submittingStaffReq ? 'Submitting...' : 'Submit Staff Access Request'}
          </button>
        </form>
      </div>
    );
  }

  // 10. HELP & SUPPORT
  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ticketSubject.trim().length < 3 || ticketMessage.trim().length < 5) {
      showToast('Please enter a subject (min 3 chars) and message (min 5 chars).', 'error');
      return;
    }
    setSubmittingTicket(true);
    const now = new Date().toISOString();
    try {
      await addDoc(collection(db, 'supportTickets'), {
        requesterId: uid,
        requesterName: effectiveStoreName,
        requesterEmail: userEmail,
        requesterRole: 'seller',
        subject: ticketSubject.trim().slice(0, 160),
        message: ticketMessage.trim().slice(0, 2000),
        category: ticketCategory,
        priority: ticketPriority,
        status: 'open',
        replies: [],
        createdAt: now,
        updatedAt: now,
      });
      setTicketSubject('');
      setTicketMessage('');
      onRefreshTickets();
      showToast(`Support ticket submitted to ${websiteName} Admin Support.`, 'success');
    } catch {
      showToast('Failed to submit support ticket.', 'error');
    } finally {
      setSubmittingTicket(false);
    }
  };

  const handleSendReply = async (ticket: SupportTicket) => {
    const text = (replyDrafts[ticket.id] || '').trim();
    if (!text) return;
    const now = new Date().toISOString();
    const nextReplies = [
      ...safeArray(ticket.replies),
      {
        id: `rep-${Date.now()}`,
        senderRole: 'seller' as const,
        senderName: effectiveStoreName,
        message: text.slice(0, 1000),
        createdAt: now,
      },
    ];
    try {
      await updateDoc(doc(db, 'supportTickets', ticket.id), {
        replies: nextReplies,
        updatedAt: now,
      });
      setReplyDrafts((prev) => ({ ...prev, [ticket.id]: '' }));
      onRefreshTickets();
      showToast('Reply added to ticket.', 'success');
    } catch {
      showToast('Could not send reply.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display font-extrabold text-xl text-[#17233B]">
          Seller Help &amp; Support ({supportTickets.length})
        </h1>
        <p className="text-xs text-[#758197] mt-0.5">
          Open a direct ticket with Admin Support for payouts, moderation, or order disputes.
        </p>
      </div>

      <form
        onSubmit={handleCreateTicket}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5 space-y-4"
      >
        <h2 className="font-display font-bold text-sm text-[#17233B] flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-[#0964D8]" />
          Create New Support Ticket
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            required
            value={ticketSubject}
            onChange={(e) => setTicketSubject(e.target.value)}
            placeholder="Subject (e.g. Payout inquiry)"
            maxLength={160}
            className="sm:col-span-2 h-10 px-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={ticketCategory}
              onChange={(e) => setTicketCategory(e.target.value)}
              className="h-10 px-2.5 rounded-xl border border-[#E5EAF2] text-xs bg-white outline-none"
            >
              <option value="Orders & Fulfillment">Orders</option>
              <option value="Payouts & Wallet">Payouts</option>
              <option value="Product Moderation">Moderation</option>
              <option value="Account & Store">Account</option>
            </select>
            <select
              value={ticketPriority}
              onChange={(e) => setTicketPriority(e.target.value as 'low' | 'medium' | 'high')}
              className="h-10 px-2.5 rounded-xl border border-[#E5EAF2] text-xs bg-white outline-none"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>
        </div>
        <textarea
          required
          rows={3}
          value={ticketMessage}
          onChange={(e) => setTicketMessage(e.target.value)}
          placeholder="Describe your question or issue with order/product IDs..."
          maxLength={2000}
          className="w-full p-3 rounded-xl border border-[#E5EAF2] text-sm outline-none focus:border-[#0964D8]"
        />
        <button
          type="submit"
          disabled={submittingTicket}
          className="h-10 px-5 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5" />
          {submittingTicket ? 'Submitting...' : 'Submit Ticket'}
        </button>
      </form>

      <div className="space-y-3">
        {safeArray(supportTickets).length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-8 text-center text-xs text-[#758197]">
            No support tickets submitted yet.
          </div>
        ) : (
          safeArray(supportTickets).map((t) => (
            <div
              key={t.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <div className="font-bold text-sm text-[#17233B]">{t.subject}</div>
                  <div className="text-[11px] text-[#758197] mt-0.5">
                    {t.category} · Priority: {t.priority} ·{' '}
                    {t.createdAt ? new Date(t.createdAt).toLocaleString() : ''}
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#0964D8] text-[11px] font-bold uppercase">
                  {String(t.status || 'open').replace('_', ' ')}
                </span>
              </div>
              <p className="text-xs text-[#17233B]">{t.message}</p>

              {safeArray(t.replies).length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[#E5EAF2]">
                  {safeArray(t.replies).map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-xl bg-slate-50 px-3 py-2 text-xs space-y-0.5"
                    >
                      <div className="font-bold text-[#17233B]">
                        {rep.senderName}{' '}
                        <span className="text-[10px] font-semibold uppercase text-[#0964D8]">
                          ({rep.senderRole})
                        </span>
                      </div>
                      <div className="text-[#17233B]">{rep.message}</div>
                    </div>
                  ))}
                </div>
              )}

              {t.status !== 'closed' && (
                <div className="flex gap-2 pt-1">
                  <input
                    value={replyDrafts[t.id] || ''}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                    }
                    placeholder="Write a follow-up reply..."
                    className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-[#E5EAF2] text-xs outline-none focus:border-[#0964D8]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSendReply(t)}
                    className="h-9 px-3.5 rounded-xl bg-[#0964D8] text-white text-xs font-semibold cursor-pointer"
                  >
                    Reply
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
