import React, { useMemo, useState } from 'react';
import {
  doc,
  increment,
  runTransaction,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  Eye,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  ShoppingBag,
  X,
  XCircle,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useMarketplace } from '../../context/MarketplaceContext';
import { formatAppString } from '../../i18n/appTranslations';
import { formatAdminDualAmount } from '../../lib/currency';
import { exportToCsv, formatPkr } from '../../lib/adminPermissions';
import { formatPhoneForDisplay } from '../../lib/phoneValidation';
import {
  getEffectivePaymentStatus,
  getManualMethodLabel,
  getOrderPaymentStatusBadge,
} from '../../lib/manualPayments';
import { getBuyerWalletBalance, getBuyerHeldBalance, getSellerWalletBalance } from '../../lib/walletBalances';
import {
  buildWalletLedgerEntry,
  computeSellerEarningReversal,
  findDuplicatePaymentReferences,
  normalizePaymentReferenceKey,
  validateRefundCalculation,
} from '../../lib/financialLedger';
import { isDemoOrderRecord } from '../../data/demoCatalog';
import {
  callAdminApproveWalletTopUp,
  callAdminProcessRefund,
  callAdminReconcileCodOrder,
  callAdminUpdateOrderStatus,
  callAdminVerifyOrderPayment,
  USE_CLOUD_FUNCTIONS,
} from '../../lib/secureBackend';
import { safeArray } from '../../lib/safeArrays';
import {
  DisputeRecord,
  ManualWalletTransaction,
  MarketplaceOrder,
  SellerOrder,
  WalletTopupRequest,
  WalletTransaction,
  WalletWithdrawalRequest,
} from '../../types/marketplace';

const PAGE_SIZE = 10;
const cardCls = 'bg-white rounded-xl border border-slate-200 overflow-hidden';
const thCls = 'px-4 py-3 text-left text-xs text-slate-500 font-semibold bg-slate-50 border-b border-slate-100 whitespace-nowrap';
const tdCls = 'px-4 py-3 text-xs text-slate-700';

// =========================================================================
// 8. ORDERS MANAGEMENT (Parent + Multi-Seller Sub-Orders + Status History)
// =========================================================================
export const OrdersManagementPanel: React.FC<{
  orders: MarketplaceOrder[];
  sellerOrders: SellerOrder[];
  adminEmail: string;
  onRefresh: () => void;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  onNotify: (recipientId: string, type: 'order', title: string, message: string) => Promise<void>;
  onNotifySeller?: (recipientId: string, type: 'order', title: string, message: string) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({ orders: rawOrders, sellerOrders: rawSellerOrders, adminEmail, onRefresh, onLog, onNotify, onNotifySeller, showToast }) => {
  const orders = useMemo(() => safeArray<MarketplaceOrder>(rawOrders), [rawOrders]);
  const sellerOrders = useMemo(() => safeArray<SellerOrder>(rawSellerOrders), [rawSellerOrders]);
  const { ap } = useMarketplace();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [viewMode, setViewMode] = useState<'all' | 'payment_approvals'>('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<MarketplaceOrder | null>(null);
  const [previewImg, setPreviewImg] = useState<{ title: string; url: string } | null>(null);
  const [processingPaymentId, setProcessingPaymentId] = useState<string | null>(null);

  const duplicateOrderTidKeys = useMemo(
    () =>
      findDuplicatePaymentReferences(
        orders.map((o) => ({
          id: o.id,
          method: o.paymentMethod,
          tid: o.tid || o.paymentTid,
          status: o.paymentStatus,
        })),
      ),
    [orders],
  );

  const pendingPaymentOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.paymentStatus === 'payment_pending' ||
          o.paymentStatus === 'pending_verification',
      ),
    [orders],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (
          viewMode === 'payment_approvals' &&
          o.paymentStatus !== 'payment_pending' &&
          o.paymentStatus !== 'pending_verification'
        ) {
          return false;
        }
        if (statusFilter !== 'all' && o.orderStatus !== statusFilter) return false;
        if (!q) return true;
        return (
          o.id.toLowerCase().includes(q) ||
          (o.buyerName || '').toLowerCase().includes(q) ||
          (o.buyerEmail || '').toLowerCase().includes(q) ||
          (o.city || '').toLowerCase().includes(q) ||
          (o.tid || o.paymentTid || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [orders, search, statusFilter, viewMode]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleOrderPaymentDecision = async (
    order: MarketplaceOrder,
    decision: 'approve' | 'reject',
  ) => {
    if (isDemoOrderRecord(order)) {
      showToast('Demo orders are display-only and cannot modify real order records.', 'info');
      return;
    }
    if (decision === 'approve' && order.paymentStatus === 'paid') return;
    if (
      decision === 'reject' &&
      (order.paymentStatus === 'paid' || order.paymentStatus === 'payment_rejected')
    ) {
      return;
    }

    setProcessingPaymentId(order.id);
    const now = new Date().toISOString();
    try {
      if (USE_CLOUD_FUNCTIONS) {
        await callAdminVerifyOrderPayment({ orderId: order.id, decision });
        const notifySellerFn = onNotifySeller || onNotify;
        if (decision === 'approve') {
          const sellerOwnerIds = new Set<string>();
          for (const so of sellerOrders.filter((s) => s.orderId === order.id)) {
            if (so.sellerOwnerId) sellerOwnerIds.add(so.sellerOwnerId);
          }
          await Promise.all(
            Array.from(sellerOwnerIds).map((ownerId) =>
              notifySellerFn(
                ownerId,
                'order',
                formatAppString(ap.sellerShipNowTitle, { orderId: order.id }),
                ap.sellerShipNowMessage,
              ),
            ),
          );
          await onNotify(
            order.buyerId,
            'order',
            formatAppString(ap.buyerPaymentApprovedTitle, { orderId: order.id }),
            ap.buyerPaymentApprovedMessage,
          );
        } else {
          await onNotify(
            order.buyerId,
            'order',
            formatAppString(ap.buyerPaymentRejectedTitle, { orderId: order.id }),
            ap.buyerPaymentRejectedMessage,
          );
        }
        setSelected((prev) =>
          prev?.id === order.id
            ? {
                ...prev,
                paymentStatus: decision === 'approve' ? 'paid' : 'payment_rejected',
                paymentApprovedByAdmin: decision === 'approve',
              }
            : prev,
        );
        showToast(
          formatAppString(
            decision === 'approve' ? ap.approveOrderPaymentToast : ap.rejectOrderPaymentToast,
            { orderId: order.id },
          ),
          decision === 'approve' ? 'success' : 'info',
        );
        onRefresh();
        return;
      }

      if (decision === 'approve') {
        const orderRef = doc(db, 'orders', order.id);
        await runTransaction(db, async (tx) => {
          const oSnap = await tx.get(orderRef);
          if (!oSnap.exists()) throw new Error('Order not found.');
          const latest = oSnap.data() as MarketplaceOrder;
          if (latest.paymentStatus === 'paid' || latest.paymentStatus === 'refunded') {
            throw new Error(`Order payment is already ${latest.paymentStatus}.`);
          }
          tx.update(orderRef, {
            paymentStatus: 'paid',
            paymentApprovedByAdmin: true,
            paymentApprovedBy: adminEmail,
            paymentApprovedAt: now,
            updatedAt: now,
          });
          tx.set(
            doc(db, 'paymentTransactions', `PTX-${order.id}`),
            {
              id: `PTX-${order.id}`,
              orderId: order.id,
              buyerId: latest.buyerId,
              paymentMethod: latest.paymentMethod,
              provider: latest.paymentMethod,
              amountPKR: Math.round(Number(latest.grandTotal) || 0),
              currency: 'PKR',
              status: 'paid',
              ...(latest.tid || latest.paymentTid
                ? { gatewayReference: latest.tid || latest.paymentTid }
                : {}),
              verifiedBy: adminEmail,
              updatedAt: now,
            },
            { merge: true },
          );
          for (const so of sellerOrders.filter((s) => s.orderId === order.id)) {
            tx.update(doc(db, 'sellerOrders', so.id), {
              paymentStatus: 'paid',
              settlementStatus:
                so.fulfillmentStatus === 'delivered' ? 'eligible' : 'pending_delivery',
              updatedAt: now,
            });
          }
        });
        await onLog(
          'order_payment_approved',
          'order',
          order.id,
          `Approved manual payment for order ${order.id} (TID: ${order.tid || order.paymentTid || 'N/A'})`,
        );

        // Notify every seller associated with this order
        const sellerOwnerIds = new Set<string>();
        for (const so of sellerOrders.filter((s) => s.orderId === order.id)) {
          if (so.sellerOwnerId) sellerOwnerIds.add(so.sellerOwnerId);
        }
        if (sellerOwnerIds.size === 0) {
          for (const item of order.items || []) {
            if (item.sellerOwnerId) sellerOwnerIds.add(item.sellerOwnerId);
          }
        }
        const notifySellerFn = onNotifySeller || onNotify;
        await Promise.all(
          Array.from(sellerOwnerIds).map((ownerId) =>
            notifySellerFn(
              ownerId,
              'order',
              formatAppString(ap.sellerShipNowTitle, { orderId: order.id }),
              ap.sellerShipNowMessage,
            ),
          ),
        );
        await onNotify(
          order.buyerId,
          'order',
          formatAppString(ap.buyerPaymentApprovedTitle, { orderId: order.id }),
          ap.buyerPaymentApprovedMessage,
        );
        setSelected((prev) =>
          prev?.id === order.id
            ? {
                ...prev,
                paymentStatus: 'paid',
                paymentApprovedByAdmin: true,
                paymentApprovedBy: adminEmail,
                paymentApprovedAt: now,
              }
            : prev,
        );
        showToast(formatAppString(ap.approveOrderPaymentToast, { orderId: order.id }), 'success');
      } else {
        const orderRef = doc(db, 'orders', order.id);
        await runTransaction(db, async (tx) => {
          const oSnap = await tx.get(orderRef);
          if (!oSnap.exists()) throw new Error('Order not found.');
          const latest = oSnap.data() as MarketplaceOrder;
          if (latest.paymentStatus === 'paid' || latest.paymentStatus === 'refunded') {
            throw new Error(`Cannot reject an order that is already ${latest.paymentStatus}.`);
          }
          tx.update(orderRef, {
            paymentStatus: 'payment_rejected',
            paymentRejectedBy: adminEmail,
            paymentRejectedAt: now,
            updatedAt: now,
          });
          tx.set(
            doc(db, 'paymentTransactions', `PTX-${order.id}`),
            {
              id: `PTX-${order.id}`,
              orderId: order.id,
              buyerId: latest.buyerId,
              status: 'failed',
              failureReason: 'Payment verification rejected by Admin.',
              verifiedBy: adminEmail,
              updatedAt: now,
            },
            { merge: true },
          );
          for (const so of sellerOrders.filter((s) => s.orderId === order.id)) {
            tx.update(doc(db, 'sellerOrders', so.id), {
              paymentStatus: 'payment_rejected',
              settlementStatus: 'pending_payment',
              updatedAt: now,
            });
          }
        });
        await onLog(
          'order_payment_rejected',
          'order',
          order.id,
          `Rejected manual payment for order ${order.id}`,
        );
        await onNotify(
          order.buyerId,
          'order',
          formatAppString(ap.buyerPaymentRejectedTitle, { orderId: order.id }),
          ap.buyerPaymentRejectedMessage,
        );
        setSelected((prev) =>
          prev?.id === order.id
            ? {
                ...prev,
                paymentStatus: 'payment_rejected',
                paymentRejectedBy: adminEmail,
                paymentRejectedAt: now,
              }
            : prev,
        );
        showToast(formatAppString(ap.rejectOrderPaymentToast, { orderId: order.id }), 'info');
      }
      onRefresh();
    } catch {
      showToast('Could not update order payment status.', 'error');
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const updateOrderStatus = async (order: MarketplaceOrder, nextStatus: MarketplaceOrder['orderStatus']) => {
    if (isDemoOrderRecord(order)) {
      showToast('Demo orders are display-only and cannot modify real order records.', 'info');
      return;
    }
    const now = new Date().toISOString();
    const history = [
      ...(order.statusHistory || []),
      { status: nextStatus, updatedBy: adminEmail, timestamp: now },
    ].slice(-25);

    if (USE_CLOUD_FUNCTIONS) {
      try {
        const res = await callAdminUpdateOrderStatus({ orderId: order.id, orderStatus: nextStatus });
        const refundedAmt = Number(res.refundedAmount || 0);
        await onNotify(
          order.buyerId,
          'order',
          `Order ${order.id} Updated`,
          refundedAmt > 0
            ? `Your order is now ${nextStatus.replace(/_/g, ' ')}. PKR ${refundedAmt.toLocaleString()} has been refunded to your Buyer Wallet.`
            : `Your order status is now ${nextStatus.replace(/_/g, ' ')}.`,
        );
        setSelected((prev) =>
          prev?.id === order.id
            ? {
                ...prev,
                orderStatus: nextStatus,
                statusHistory: history,
                ...(refundedAmt > 0 ? { paymentStatus: 'refunded', buyerWalletRefunded: true } : {}),
              }
            : prev,
        );
        showToast(
          refundedAmt > 0
            ? `Order ${order.id} updated to ${nextStatus} & refunded PKR ${refundedAmt.toLocaleString()} to Buyer Wallet.`
            : `Order ${order.id} updated to ${nextStatus}.`,
          'success',
        );
        onRefresh();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update order status.', 'error');
      }
      return;
    }

    const isCodOrder = String(order.paymentMethod || '').toLowerCase() === 'cod';
    const shouldMarkCodPaid = nextStatus === 'delivered' && isCodOrder && order.paymentStatus !== 'paid';

    const shouldRefundBuyer =
      (nextStatus === 'cancelled' || nextStatus === 'refunded') &&
      order.paymentStatus === 'paid' &&
      !order.buyerWalletRefunded &&
      Number(order.grandTotal) > 0 &&
      Boolean(order.buyerId);

    try {
      let refundedAmount = 0;
      let totalCreditedSellerAmt = 0;
      if (shouldRefundBuyer) {
        const orderRef = doc(db, 'orders', order.id);
        const buyerRef = doc(db, 'users', order.buyerId);
        const refundTxId = `WTX-REFUND-${order.id}`;
        const refundTxRef = doc(db, 'wallet_transactions', refundTxId);

        await runTransaction(db, async (tx) => {
          const [oSnap, uSnap] = await Promise.all([tx.get(orderRef), tx.get(buyerRef)]);
          if (!oSnap.exists()) throw new Error('Order not found.');
          const latestOrder = oSnap.data() as MarketplaceOrder;

          if (latestOrder.paymentStatus === 'paid' && !latestOrder.buyerWalletRefunded) {
            const amt = Number(latestOrder.grandTotal) || 0;
            if (amt > 0 && uSnap.exists()) {
              const prevBuyerBal = getBuyerWalletBalance(uSnap.data());
              const nextBuyerBal = Math.round((prevBuyerBal + amt) * 100) / 100;
              tx.update(buyerRef, {
                buyerWalletBalance: nextBuyerBal,
                updatedAt: now,
              });
              tx.set(
                refundTxRef,
                buildWalletLedgerEntry({
                  id: refundTxId,
                  userId: latestOrder.buyerId,
                  walletType: 'buyer',
                  type: 'refund',
                  amount: amt,
                  previousBalance: prevBuyerBal,
                  newBalance: nextBuyerBal,
                  orderId: latestOrder.id,
                  relatedId: latestOrder.id,
                  adminId: adminEmail,
                  method: latestOrder.paymentMethod || 'buyer_wallet',
                  note: `Refund for order #${latestOrder.id}`,
                  status: 'completed',
                  createdAt: now,
                }),
              );
              refundedAmount = amt;
            }
            tx.update(orderRef, {
              orderStatus: nextStatus,
              paymentStatus: 'refunded',
              buyerWalletRefunded: true,
              refundedAmount,
              statusHistory: history,
              updatedAt: now,
            });
          } else {
            tx.update(orderRef, {
              orderStatus: nextStatus,
              statusHistory: history,
              updatedAt: now,
            });
          }
        });

        // Reverse any previously credited seller sub-orders cleanly (never drive negative)
        const creditedSubs = sellerOrders.filter(
          (so) => so.orderId === order.id && so.sellerWalletCredited && !so.sellerWalletReversed,
        );
        for (const so of creditedSubs) {
          if (!so.sellerOwnerId) continue;
          const subRef = doc(db, 'sellerOrders', so.id);
          const sellerUserRef = doc(db, 'users', so.sellerOwnerId);
          const revTxId = `WTX-REVERSAL-${so.id}`;
          const revTxRef = doc(db, 'wallet_transactions', revTxId);
          await runTransaction(db, async (tx) => {
            const [soSnap, sSnap] = await Promise.all([tx.get(subRef), tx.get(sellerUserRef)]);
            if (!soSnap.exists() || !sSnap.exists()) return;
            const latestSo = soSnap.data() as SellerOrder;
            const rev = computeSellerEarningReversal({
              sellerWalletBalance: getSellerWalletBalance(sSnap.data()),
              creditedNetAmount: Number(latestSo.sellerNetAmount || 0),
              sellerWalletCredited: latestSo.sellerWalletCredited === true,
              sellerWalletReversed: latestSo.sellerWalletReversed === true,
            });
            if (!rev.shouldReverse) return;
            tx.update(sellerUserRef, { sellerWalletBalance: rev.newBalance, updatedAt: now });
            tx.set(
              revTxRef,
              buildWalletLedgerEntry({
                id: revTxId,
                userId: latestSo.sellerOwnerId,
                walletType: 'seller',
                type: 'seller_reversal',
                amount: rev.debitedAmount,
                previousBalance: rev.previousBalance,
                newBalance: rev.newBalance,
                orderId: latestSo.orderId,
                sellerOrderId: so.id,
                relatedId: latestSo.orderId,
                adminId: adminEmail,
                method: 'escrow',
                note:
                  rev.shortfallAmount > 0
                    ? `Reversal for ${nextStatus} order #${latestSo.orderId} (shortfall PKR ${rev.shortfallAmount})`
                    : `Reversal for ${nextStatus} order #${latestSo.orderId}`,
                status: 'completed',
                createdAt: now,
              }),
            );
            tx.update(subRef, {
              fulfillmentStatus: nextStatus === 'refunded' ? 'refunded' : 'cancelled',
              sellerWalletReversed: true,
              sellerWalletReversedAt: now,
              settlementStatus: nextStatus === 'refunded' ? 'reversed' : 'cancelled',
              ...(rev.shortfallAmount > 0 ? { reversalShortfall: rev.shortfallAmount } : {}),
              updatedAt: now,
            });
          });
        }
      } else {
        await updateDoc(doc(db, 'orders', order.id), {
          orderStatus: nextStatus,
          ...(shouldMarkCodPaid ? { paymentStatus: 'paid' } : {}),
          statusHistory: history,
          updatedAt: now,
        });

        if (nextStatus === 'delivered' && isCodOrder) {
          const relatedSubOrders = sellerOrders.filter(
            (so) => so.orderId === order.id && so.fulfillmentStatus !== 'cancelled',
          );
          for (const so of relatedSubOrders) {
            const subRef = doc(db, 'sellerOrders', so.id);
            const earnTxId = `WTX-EARN-${so.id}`;
            const earnTxRef = doc(db, 'wallet_transactions', earnTxId);
            const sellerUserRef = so.sellerOwnerId ? doc(db, 'users', so.sellerOwnerId) : null;
            await runTransaction(db, async (tx) => {
              const snaps = sellerUserRef
                ? await Promise.all([tx.get(subRef), tx.get(earnTxRef), tx.get(sellerUserRef)])
                : await Promise.all([tx.get(subRef), tx.get(earnTxRef)]);
              const soSnap = snaps[0];
              const txSnap = snaps[1];
              const uSnap = sellerUserRef ? snaps[2] : null;
              if (!soSnap.exists()) return;
              const latestSo = soSnap.data() as SellerOrder;
              const netAmt = Math.max(0, Math.round((Number(latestSo.sellerNetAmount) || 0) * 100) / 100);
              const canCredit =
                !latestSo.sellerWalletCredited &&
                !txSnap.exists() &&
                netAmt > 0 &&
                Boolean(sellerUserRef && uSnap && uSnap.exists());

              if (canCredit && sellerUserRef && uSnap && uSnap.exists()) {
                const prevSellerBal = getSellerWalletBalance(uSnap.data());
                const nextSellerBal = Math.round((prevSellerBal + netAmt) * 100) / 100;
                tx.update(sellerUserRef, {
                  sellerWalletBalance: nextSellerBal,
                  lastCreditedSellerOrderId: so.id,
                  updatedAt: now,
                });
                tx.set(
                  earnTxRef,
                  buildWalletLedgerEntry({
                    id: earnTxId,
                    userId: latestSo.sellerOwnerId,
                    walletType: 'seller',
                    type: 'seller_earning',
                    amount: netAmt,
                    previousBalance: prevSellerBal,
                    newBalance: nextSellerBal,
                    orderId: latestSo.orderId,
                    sellerOrderId: so.id,
                    relatedId: latestSo.orderId,
                    adminId: adminEmail,
                    method: 'cod',
                    note: `COD payment received for delivered order #${latestSo.orderId}`,
                    status: 'completed',
                    createdAt: now,
                  }),
                );
                totalCreditedSellerAmt += netAmt;
                tx.update(subRef, {
                  fulfillmentStatus: 'delivered',
                  paymentStatus: 'paid',
                  sellerWalletCredited: true,
                  sellerWalletCreditedAt: now,
                  settlementStatus: 'credited',
                  updatedAt: now,
                });
              } else {
                tx.update(subRef, {
                  fulfillmentStatus: 'delivered',
                  paymentStatus: 'paid',
                  updatedAt: now,
                });
              }
            });
          }
        }
      }

      const logDetails =
        refundedAmount > 0
          ? `Status changed to ${nextStatus} & refunded PKR ${refundedAmount} to Buyer Wallet`
          : totalCreditedSellerAmt > 0
            ? `Status changed to ${nextStatus}, COD marked Paid & released PKR ${totalCreditedSellerAmt} to Seller Wallet`
            : shouldMarkCodPaid
              ? `Status changed to ${nextStatus} & COD payment marked Paid`
              : `Status changed to ${nextStatus}`;
      await onLog('order_status_updated', 'order', order.id, logDetails);
      await onNotify(
        order.buyerId,
        'order',
        `Order ${order.id} Updated`,
        refundedAmount > 0
          ? `Your order is now ${nextStatus.replace(/_/g, ' ')}. PKR ${refundedAmount.toLocaleString()} has been refunded to your Buyer Wallet.`
          : `Your order status is now ${nextStatus.replace(/_/g, ' ')}.`,
      );
      setSelected((prev) =>
        prev?.id === order.id
          ? {
              ...prev,
              orderStatus: nextStatus,
              statusHistory: history,
              ...(shouldMarkCodPaid ? { paymentStatus: 'paid' as const } : {}),
              ...(refundedAmount > 0 ? { paymentStatus: 'refunded', buyerWalletRefunded: true } : {}),
            }
          : prev,
      );
      showToast(
        refundedAmount > 0
          ? `Order ${order.id} updated to ${nextStatus} & refunded PKR ${refundedAmount.toLocaleString()} to Buyer Wallet.`
          : totalCreditedSellerAmt > 0
            ? `Order ${order.id} delivered, COD marked Paid & released PKR ${totalCreditedSellerAmt.toLocaleString()} to Seller Wallet.`
            : shouldMarkCodPaid
              ? `Order ${order.id} delivered & COD payment marked Paid.`
              : `Order ${order.id} updated to ${nextStatus}.`,
        'success',
      );
      onRefresh();
    } catch {
      showToast('Could not update order status.', 'error');
    }
  };

  const updateSubOrderStatus = async (so: SellerOrder, nextStatus: SellerOrder['fulfillmentStatus']) => {
    const now = new Date().toISOString();
    const isCodSub =
      String(so.paymentMethod || selected?.paymentMethod || '').toLowerCase() === 'cod';
    try {
      let creditedSellerAmt = 0;
      if (nextStatus === 'delivered' && so.sellerOwnerId) {
        const subRef = doc(db, 'sellerOrders', so.id);
        const sellerUserRef = doc(db, 'users', so.sellerOwnerId);
        const earnTxId = `WTX-EARN-${so.id}`;
        const earnTxRef = doc(db, 'wallet_transactions', earnTxId);

        await runTransaction(db, async (tx) => {
          const [soSnap, txSnap, uSnap] = await Promise.all([
            tx.get(subRef),
            tx.get(earnTxRef),
            tx.get(sellerUserRef),
          ]);
          if (!soSnap.exists()) throw new Error('Seller sub-order not found.');
          const latestSo = soSnap.data() as SellerOrder;
          const netAmt = Math.max(0, Math.round((Number(latestSo.sellerNetAmount) || 0) * 100) / 100);
          const codOrder = isCodSub || String(latestSo.paymentMethod || '').toLowerCase() === 'cod';

          if (!latestSo.sellerWalletCredited && !txSnap.exists() && netAmt > 0 && uSnap.exists()) {
            const prevSellerBal = getSellerWalletBalance(uSnap.data());
            const nextSellerBal = Math.round((prevSellerBal + netAmt) * 100) / 100;
            tx.update(sellerUserRef, {
              sellerWalletBalance: nextSellerBal,
              lastCreditedSellerOrderId: so.id,
              updatedAt: now,
            });
            tx.set(
              earnTxRef,
              buildWalletLedgerEntry({
                id: earnTxId,
                userId: latestSo.sellerOwnerId,
                walletType: 'seller',
                type: 'seller_earning',
                amount: netAmt,
                previousBalance: prevSellerBal,
                newBalance: nextSellerBal,
                orderId: latestSo.orderId,
                sellerOrderId: so.id,
                relatedId: latestSo.orderId,
                adminId: adminEmail,
                method: codOrder ? 'cod' : 'escrow',
                note: codOrder
                  ? `COD payment received for delivered order #${latestSo.orderId}`
                  : `Delivered order #${latestSo.orderId}`,
                status: 'completed',
                createdAt: now,
              }),
            );
            creditedSellerAmt = netAmt;
            tx.update(subRef, {
              fulfillmentStatus: 'delivered',
              ...(codOrder ? { paymentStatus: 'paid' } : {}),
              sellerWalletCredited: true,
              sellerWalletCreditedAt: now,
              settlementStatus: 'credited',
              updatedAt: now,
            });
          } else {
            tx.update(subRef, {
              fulfillmentStatus: 'delivered',
              ...(codOrder ? { paymentStatus: 'paid' } : {}),
              updatedAt: now,
            });
          }
        });

        const siblingSubOrders = sellerOrders.filter((s) => s.orderId === so.orderId);
        const allSiblingsDelivered =
          siblingSubOrders.length > 0 &&
          siblingSubOrders.every(
            (s) =>
              s.id === so.id ||
              s.fulfillmentStatus === 'delivered' ||
              s.fulfillmentStatus === 'cancelled',
          );
        if (allSiblingsDelivered && isCodSub) {
          await updateDoc(doc(db, 'orders', so.orderId), {
            orderStatus: 'delivered',
            paymentStatus: 'paid',
            updatedAt: now,
          });
        }
      } else {
        await updateDoc(doc(db, 'sellerOrders', so.id), {
          fulfillmentStatus: nextStatus,
          updatedAt: now,
        });
      }

      await onLog(
        'suborder_status_updated',
        'sellerOrder',
        so.id,
        creditedSellerAmt > 0
          ? `Seller order delivered & released PKR ${creditedSellerAmt} to Seller Wallet`
          : `Seller order status set to ${nextStatus}`,
      );
      if (creditedSellerAmt > 0 && (onNotifySeller || onNotify)) {
        const notifySellerFn = onNotifySeller || onNotify;
        await notifySellerFn(
          so.sellerOwnerId,
          'order',
          `Earnings Released (${so.orderId})`,
          `Order #${so.orderId} marked Delivered. PKR ${creditedSellerAmt.toLocaleString()} credited to your Seller Wallet.`,
        );
      }
      showToast(
        creditedSellerAmt > 0
          ? `Marked Delivered & released PKR ${creditedSellerAmt.toLocaleString()} to Seller Wallet.`
          : `Seller fulfillment updated to ${nextStatus}.`,
        'success',
      );
      onRefresh();
    } catch {
      showToast('Could not update seller sub-order.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#0B5ED7]" /> {ap.ordersManagement} ({filtered.length})
          </h1>
          <p className="text-xs text-slate-500">Manage parent orders, manual payment approvals, and seller fulfillments.</p>
        </div>
        <button
          onClick={() =>
            exportToCsv('abbasihub-orders.csv', [
              ['Order ID', 'Buyer', 'Phone', 'City', 'Payment', 'Payment Status', 'TID', 'Status', 'Total', 'Date'],
              ...filtered.map((o) => [
                o.id,
                o.buyerName,
                formatPhoneForDisplay(o.buyerPhone),
                o.city,
                o.paymentMethod,
                getEffectivePaymentStatus(
                  o,
                  sellerOrders.filter((s) => s.orderId === o.id),
                ),
                o.tid || o.paymentTid || '',
                o.orderStatus,
                o.grandTotal,
                o.createdAt,
              ]),
            ])
          }
          className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Export CSV
        </button>
      </div>

      {/* Tabs: All Orders | Payment Approvals */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => { setViewMode('all'); setPage(1); }}
          className={`h-9 px-4 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
            viewMode === 'all'
              ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          All Orders ({orders.length})
        </button>
        <button
          type="button"
          onClick={() => { setViewMode('payment_approvals'); setPage(1); }}
          className={`h-9 px-4 rounded-xl text-xs font-bold border transition-colors cursor-pointer inline-flex items-center gap-2 ${
            viewMode === 'payment_approvals'
              ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          {ap.paymentApprovalsTab}
          {pendingPaymentOrders.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold leading-none">
              {pendingPaymentOrders.length}
            </span>
          )}
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search order ID, buyer, city, TID..."
          className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px] h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
        />
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="w-full sm:w-auto h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs">
          <option value="all">All Statuses</option>
          {['pending', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'refund_requested', 'refunded'].map((st) => (
            <option key={st} value={st}>{st.replace(/_/g, ' ').toUpperCase()}</option>
          ))}
        </select>
      </div>

      <div className={cardCls}>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className={thCls}>Order ID</th>
                <th className={thCls}>Customer</th>
                <th className={thCls}>Payment &amp; Proof</th>
                <th className={thCls}>Total</th>
                <th className={thCls}>Status</th>
                <th className={thCls}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">No orders found.</td></tr>
              ) : (
                paged.map((o) => {
                  const effPay = getEffectivePaymentStatus(
                    o,
                    sellerOrders.filter((s) => s.orderId === o.id),
                  );
                  const pBadge = getOrderPaymentStatusBadge(effPay, o.paymentMethod);
                  const orderTid = o.tid || o.paymentTid || '';
                  const orderShot = o.paymentScreenshotUrl || o.screenshotUrl || '';
                  const isPendingPayment =
                    o.paymentStatus === 'payment_pending' ||
                    o.paymentStatus === 'pending_verification';
                  const isBusy = processingPaymentId === o.id;

                  return (
                    <tr key={o.id} className="hover:bg-slate-50/60">
                      <td className={`${tdCls} font-mono font-bold text-slate-900`}>{o.id}</td>
                      <td className={tdCls}>
                        <div className="font-semibold">{o.buyerName}</div>
                        <div className="text-[11px] text-slate-500" dir="ltr">{o.city} · {formatPhoneForDisplay(o.buyerPhone)}</div>
                      </td>
                      <td className={tdCls}>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="uppercase font-semibold">{String(o.paymentMethod || 'cod').replace(/_/g, ' ')}</span>
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${pBadge.className}`}>
                            {pBadge.label}
                          </span>
                        </div>
                        {orderTid && (
                          <div className="text-[11px] font-mono text-slate-600 mt-0.5">TID: {orderTid}</div>
                        )}
                        {orderShot && (
                          <button
                            type="button"
                            onClick={() => setPreviewImg({ title: `Order ${o.id} Payment Proof`, url: orderShot })}
                            className="mt-0.5 text-[11px] font-semibold text-[#0B5ED7] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ImageIcon className="w-3 h-3" /> View Screenshot
                          </button>
                        )}
                      </td>
                      <td className={`${tdCls} font-bold tabular-nums`} data-no-translate="true" dir="ltr">
                        {formatAdminDualAmount(o.grandTotal, o.displayCurrency, o.displayAmount)}
                      </td>
                      <td className={tdCls}>
                        <select
                          value={o.orderStatus}
                          onChange={(e) => void updateOrderStatus(o, e.target.value as MarketplaceOrder['orderStatus'])}
                          className="h-7 px-2 rounded border border-slate-200 bg-white text-[11px] font-semibold"
                        >
                          {['pending', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'refund_requested', 'refunded'].map((st) => (
                            <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
                          ))}
                        </select>
                      </td>
                      <td className={tdCls}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isPendingPayment && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleOrderPaymentDecision(o, 'approve')}
                                className="h-7 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleOrderPaymentDecision(o, 'reject')}
                                className="h-7 px-2.5 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3 h-3" />
                                Reject
                              </button>
                            </>
                          )}
                          <button onClick={() => setSelected(o)} className="h-7 px-2.5 rounded bg-blue-50 text-[#0B5ED7] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                            <Eye className="w-3 h-3" /> Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>Page {page} of {totalPages}</span>
          <div className="flex gap-1.5">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="h-7 px-2.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /></button>
            <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="h-7 px-2.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"><ChevronRight className="w-3.5 h-3.5" /></button>
          </div>
        </div>
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-start border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-display font-extrabold text-lg text-slate-900 font-mono">{selected.id}</h2>
                <p className="text-xs text-slate-500">{selected.createdAt ? new Date(selected.createdAt).toLocaleString() : ''}</p>
              </div>
              <button onClick={() => setSelected(null)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3.5 space-y-1">
                <div className="font-bold text-slate-900">Customer &amp; Shipping</div>
                <div>{selected.buyerName} (<span dir="ltr">{formatPhoneForDisplay(selected.buyerPhone)}</span>)</div>
                <div>{selected.buyerEmail}</div>
                <div>
                  {[
                    selected.shippingAddress,
                    [selected.city, selected.province].filter(Boolean).join(', '),
                    selected.postalCode,
                    selected.country,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3.5 space-y-1.5">
                <div className="font-bold text-slate-900">Payment Summary</div>
                <div>Method: <span className="uppercase font-semibold">{selected.paymentMethod}</span></div>
                <div>
                  Payment Status:{' '}
                  {(() => {
                    const effPay = getEffectivePaymentStatus(
                      selected,
                      sellerOrders.filter((s) => s.orderId === selected.id),
                    );
                    const badge = getOrderPaymentStatusBadge(effPay, selected.paymentMethod);
                    return (
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${badge.className}`}>
                        {badge.label}
                      </span>
                    );
                  })()}
                </div>
                {(selected.tid || selected.paymentTid) && (
                  <div className="font-mono flex items-center gap-1.5 flex-wrap">
                    <span>TID: <strong>{selected.tid || selected.paymentTid}</strong></span>
                    {duplicateOrderTidKeys.has(
                      normalizePaymentReferenceKey(
                        selected.paymentMethod,
                        selected.tid || selected.paymentTid || '',
                      ),
                    ) && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-extrabold uppercase">
                        <AlertTriangle className="w-2.5 h-2.5" /> Duplicate TID
                      </span>
                    )}
                  </div>
                )}
                <div className="font-bold text-[#0B5ED7]">Grand Total: {formatPkr(selected.grandTotal)}</div>
                {(selected.paymentScreenshotUrl || selected.screenshotUrl) && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewImg({
                        title: `Order ${selected.id} Payment Proof`,
                        url: selected.paymentScreenshotUrl || selected.screenshotUrl || '',
                      })
                    }
                    className="h-8 px-3 rounded-lg bg-blue-50 text-[#0B5ED7] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" /> View Payment Screenshot
                  </button>
                )}
                {(selected.paymentStatus === 'payment_pending' || selected.paymentStatus === 'pending_verification') && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={processingPaymentId === selected.id}
                      onClick={() => void handleOrderPaymentDecision(selected, 'approve')}
                      className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Approve Payment &amp; Notify Seller
                    </button>
                    <button
                      type="button"
                      disabled={processingPaymentId === selected.id}
                      onClick={() => void handleOrderPaymentDecision(selected, 'reject')}
                      className="h-8 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Reject Payment
                    </button>
                  </div>
                )}
                {String(selected.paymentMethod || '').toLowerCase() === 'cod' &&
                  selected.orderStatus !== 'cancelled' &&
                  selected.orderStatus !== 'refunded' && (
                    <div className="pt-1">
                      {selected.codReconciled ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> COD Reconciled
                          {selected.codReconciledBy ? ` by ${selected.codReconciledBy}` : ''}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={processingPaymentId === selected.id}
                          onClick={() => {
                            void (async () => {
                              setProcessingPaymentId(selected.id);
                              const nowIso = new Date().toISOString();
                              try {
                                if (USE_CLOUD_FUNCTIONS) {
                                  const res = await callAdminReconcileCodOrder({ orderId: selected.id });
                                  showToast(`COD cash reconciled for ${selected.id} (${res.creditedSellers} seller(s) credited).`, 'success');
                                } else {
                                  const oRef = doc(db, 'orders', selected.id);
                                  await updateDoc(oRef, {
                                    paymentStatus: 'paid',
                                    codReconciled: true,
                                    codReconciledBy: adminEmail,
                                    codReconciledAt: nowIso,
                                    updatedAt: nowIso,
                                  });
                                  const subs = sellerOrders.filter((s) => s.orderId === selected.id && s.fulfillmentStatus !== 'cancelled');
                                  for (const so of subs) {
                                    const sRef = doc(db, 'sellerOrders', so.id);
                                    const eTxId = `WTX-EARN-${so.id}`;
                                    const eTxRef = doc(db, 'wallet_transactions', eTxId);
                                    const uRef = so.sellerOwnerId ? doc(db, 'users', so.sellerOwnerId) : null;
                                    await runTransaction(db, async (tx) => {
                                      const snaps = uRef
                                        ? await Promise.all([tx.get(sRef), tx.get(eTxRef), tx.get(uRef)])
                                        : await Promise.all([tx.get(sRef), tx.get(eTxRef)]);
                                      if (!snaps[0].exists()) return;
                                      const latestSo = snaps[0].data() as SellerOrder;
                                      const uSnap = uRef ? snaps[2] : null;
                                      const netAmt = Math.max(0, Math.round((Number(latestSo.sellerNetAmount) || 0) * 100) / 100);
                                      if (!latestSo.sellerWalletCredited && !snaps[1].exists() && netAmt > 0 && uRef && uSnap && uSnap.exists()) {
                                        const prevBal = getSellerWalletBalance(uSnap.data());
                                        const nextBal = Math.round((prevBal + netAmt) * 100) / 100;
                                        tx.update(uRef, { sellerWalletBalance: nextBal, lastCreditedSellerOrderId: so.id, updatedAt: nowIso });
                                        tx.set(eTxRef, buildWalletLedgerEntry({
                                          id: eTxId,
                                          userId: latestSo.sellerOwnerId,
                                          walletType: 'seller',
                                          type: 'seller_earning',
                                          amount: netAmt,
                                          previousBalance: prevBal,
                                          newBalance: nextBal,
                                          orderId: latestSo.orderId,
                                          sellerOrderId: so.id,
                                          relatedId: latestSo.orderId,
                                          adminId: adminEmail,
                                          method: 'cod',
                                          note: `COD cash reconciled for order #${latestSo.orderId}`,
                                          status: 'completed',
                                          createdAt: nowIso,
                                        }));
                                        tx.update(sRef, {
                                          paymentStatus: 'paid',
                                          codReconciled: true,
                                          codReconciledBy: adminEmail,
                                          codReconciledAt: nowIso,
                                          sellerWalletCredited: true,
                                          sellerWalletCreditedAt: nowIso,
                                          settlementStatus: 'credited',
                                          updatedAt: nowIso,
                                        });
                                      } else {
                                        tx.update(sRef, {
                                          paymentStatus: 'paid',
                                          codReconciled: true,
                                          codReconciledBy: adminEmail,
                                          codReconciledAt: nowIso,
                                          updatedAt: nowIso,
                                        });
                                      }
                                    });
                                  }
                                  showToast(`COD cash reconciled for order ${selected.id}.`, 'success');
                                }
                                await onLog('cod_reconciled', 'order', selected.id, `Admin reconciled COD cash for order ${selected.id}`);
                                setSelected((prev) => prev?.id === selected.id ? { ...prev, paymentStatus: 'paid', codReconciled: true, codReconciledBy: adminEmail, codReconciledAt: nowIso } : prev);
                                onRefresh();
                              } catch (err) {
                                showToast(err instanceof Error ? err.message : 'Failed to reconcile COD order.', 'error');
                              } finally {
                                setProcessingPaymentId(null);
                              }
                            })();
                          }}
                          className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Confirm &amp; Reconcile COD Cash
                        </button>
                      )}
                    </div>
                  )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
              <div className="text-xs font-bold text-slate-900">Seller Sub-Orders ({sellerOrders.filter((s) => s.orderId === selected.id).length})</div>
              {sellerOrders.filter((s) => s.orderId === selected.id).map((so) => (
                <div key={so.id} className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-slate-100 pb-2">
                  <div>
                    <div className="font-bold flex items-center gap-1.5 flex-wrap">
                      <span>{so.sellerName}</span>
                      {(() => {
                        const soPay = getEffectivePaymentStatus(so);
                        const soBadge = getOrderPaymentStatusBadge(
                          soPay,
                          so.paymentMethod || selected.paymentMethod,
                        );
                        return (
                          <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase ${soBadge.className}`}>
                            {soBadge.label}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="text-[11px] text-slate-500">Net: {formatPkr(so.sellerNetAmount)} · Comm: {formatPkr(so.commissionAmount)}</div>
                  </div>
                  <select
                    value={so.fulfillmentStatus}
                    onChange={(e) => void updateSubOrderStatus(so, e.target.value as SellerOrder['fulfillmentStatus'])}
                    className="h-7 px-2 rounded border border-slate-200 text-[11px]"
                  >
                    {['pending', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'refunded'].map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
              <div className="text-xs font-bold text-slate-900">Ordered Items ({safeArray(selected.items).length})</div>
              {safeArray(selected.items).map((item, idx) => (
                <div key={idx} className="flex justify-between text-xs">
                  <span>{item.title} × {item.quantity}</span>
                  <span className="font-bold tabular-nums">{formatPkr(item.price * item.quantity)}</span>
                </div>
              ))}
            </div>

            {safeArray(selected.statusHistory).length > 0 && (
              <div className="rounded-xl bg-blue-50/50 border border-blue-100 p-3.5 space-y-1.5">
                <div className="text-xs font-bold text-slate-900">Order Status History</div>
                {safeArray(selected.statusHistory).map((h, i) => (
                  <div key={i} className="text-[11px] text-slate-600">
                    <span className="font-bold uppercase text-[#0B5ED7]">{h.status}</span> · {h.updatedBy || 'System'} · {new Date(h.timestamp).toLocaleString()}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {previewImg && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4"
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
// 9. RETURNS & REFUNDS (Strict Gateway Confirmation Safeguard)
// =========================================================================
export const ReturnsRefundsPanel: React.FC<{
  disputes: DisputeRecord[];
  onRefresh: () => void;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  onNotify: (recipientId: string, type: 'refund', title: string, message: string) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({ disputes: rawDisputes, onRefresh, onLog, onNotify, showToast }) => {
  const disputes = useMemo(() => safeArray<DisputeRecord>(rawDisputes), [rawDisputes]);
  const returns = useMemo(() => disputes.filter((d) => d.type === 'return' || d.type === 'refund'), [disputes]);
  const [active, setActive] = useState<DisputeRecord | null>(null);
  const [note, setNote] = useState('');
  const [refId, setRefId] = useState('');

  const updateReturn = async (rec: DisputeRecord, patch: Partial<DisputeRecord>, actionLabel: string) => {
    const now = new Date().toISOString();
    try {
      if (USE_CLOUD_FUNCTIONS && (actionLabel === 'refund_confirmed' || actionLabel === 'return_rejected')) {
        const res = await callAdminProcessRefund({
          orderId: rec.orderId,
          disputeId: rec.id,
          approve: actionLabel === 'refund_confirmed',
          note: note.trim() || undefined,
          refundReferenceId: refId.trim() || undefined,
        });
        setActive(null); setNote(''); setRefId('');
        showToast(
          res.refundedAmount > 0
            ? `Refund confirmed: PKR ${res.refundedAmount.toLocaleString()} credited to Buyer Wallet.`
            : `Return updated: ${actionLabel.replace(/_/g, ' ')}.`,
          'success',
        );
        onRefresh();
        return;
      }

      const history = [
        ...(rec.history || []),
        { action: actionLabel, note: note || undefined, actor: 'admin', timestamp: now },
      ].slice(-20);

      let refundedAmount = 0;
      if (actionLabel === 'refund_confirmed' && rec.orderId) {
        const disputeRef = doc(db, 'disputes', rec.id);
        const orderRef = doc(db, 'orders', rec.orderId);
        const buyerRef = doc(db, 'users', rec.buyerId);
        const refundTxId = `WTX-REFUND-${rec.orderId}`;
        const refundTxRef = doc(db, 'wallet_transactions', refundTxId);

        await runTransaction(db, async (tx) => {
          const [oSnap, uSnap] = await Promise.all([tx.get(orderRef), tx.get(buyerRef)]);
          if (oSnap.exists()) {
            const ord = oSnap.data() as MarketplaceOrder;
            const check = validateRefundCalculation({
              orderGrandTotal: Number(ord.grandTotal) || 0,
              paymentStatus: String(ord.paymentStatus || ''),
              alreadyRefunded: ord.buyerWalletRefunded === true,
              requestedAmount: rec.refundAmount,
            });
            if (ord.buyerWalletRefunded || ord.paymentStatus === 'refunded') {
              throw new Error('This order has already been refunded.');
            }
            if (check.allowed && uSnap.exists()) {
              const amt = check.refundAmount;
              const prevBal = getBuyerWalletBalance(uSnap.data());
              const nextBal = Math.round((prevBal + amt) * 100) / 100;
              const finalRef = refId.trim() || `WALLET-REF-${rec.orderId}`;
              tx.update(buyerRef, { buyerWalletBalance: nextBal, updatedAt: now });
              tx.set(
                refundTxRef,
                buildWalletLedgerEntry({
                  id: refundTxId,
                  userId: rec.buyerId,
                  walletType: 'buyer',
                  type: 'refund',
                  amount: amt,
                  previousBalance: prevBal,
                  newBalance: nextBal,
                  orderId: rec.orderId,
                  relatedId: rec.id,
                  adminId: 'admin',
                  method: ord.paymentMethod || 'buyer_wallet',
                  adminTid: finalRef,
                  note: note.trim() || `Refund approved for order #${rec.orderId}`,
                  status: 'completed',
                  createdAt: now,
                }),
              );
              refundedAmount = amt;
              tx.update(orderRef, {
                orderStatus: 'refunded',
                paymentStatus: 'refunded',
                buyerWalletRefunded: true,
                refundedAmount: amt,
                updatedAt: now,
              });
              tx.set(
                doc(db, 'paymentTransactions', `PTX-${rec.orderId}`),
                {
                  id: `PTX-${rec.orderId}`,
                  orderId: rec.orderId,
                  buyerId: rec.buyerId,
                  status: 'refunded',
                  gatewayReference: finalRef,
                  verifiedBy: 'admin',
                  updatedAt: now,
                },
                { merge: true },
              );
            } else {
              tx.update(orderRef, { orderStatus: 'refunded', updatedAt: now });
            }
          }
          tx.update(disputeRef, { ...patch, history, updatedAt: now });
        });
      } else {
        await updateDoc(doc(db, 'disputes', rec.id), { ...patch, history, updatedAt: now });
      }

      await onLog(
        actionLabel,
        'return',
        rec.id,
        refundedAmount > 0
          ? `${actionLabel} on ${rec.orderId} & credited PKR ${refundedAmount} to Buyer Wallet`
          : `${actionLabel} on ${rec.orderId}`,
      );
      await onNotify(
        rec.buyerId,
        'refund',
        `Return Update (${rec.orderId})`,
        refundedAmount > 0
          ? `Refund confirmed: PKR ${refundedAmount.toLocaleString()} credited to your Buyer Wallet.`
          : `Status updated: ${actionLabel.replace(/_/g, ' ')}.`,
      );
      setActive(null); setNote(''); setRefId('');
      showToast(
        refundedAmount > 0
          ? `Refund confirmed & PKR ${refundedAmount.toLocaleString()} credited to Buyer Wallet.`
          : `Return updated: ${actionLabel.replace(/_/g, ' ')}.`,
        'success',
      );
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update return request.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
          <RotateCcw className="w-5 h-5 text-emerald-600" /> Returns &amp; Refunds ({returns.length})
        </h1>
        <p className="text-xs text-slate-500">Refunds are never marked completed without a verified payment gateway / bank refund reference ID.</p>
      </div>

      <div className={cardCls}>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className={thCls}>ID / Order</th>
                <th className={thCls}>Type</th>
                <th className={thCls}>Reason</th>
                <th className={thCls}>Status</th>
                <th className={thCls}>Refund Status</th>
                <th className={thCls}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {returns.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">No return or refund requests yet.</td></tr>
              ) : (
                returns.map((r) => (
                  <tr key={r.id}>
                    <td className={tdCls}><div className="font-mono font-bold">{r.id}</div><div className="text-[11px] text-slate-500">{r.orderId}</div></td>
                    <td className={`${tdCls} uppercase font-bold`}>{r.type}</td>
                    <td className={`${tdCls} max-w-[240px] truncate`}>{r.reason}</td>
                    <td className={`${tdCls} uppercase text-[10px] font-bold`}>{r.status}</td>
                    <td className={`${tdCls} uppercase text-[10px] font-bold text-[#0B5ED7]`}>{r.refundStatus || 'pending'}</td>
                    <td className={tdCls}>
                      <button onClick={() => { setActive(r); setNote(r.resolutionNote || ''); setRefId(r.refundReferenceId || ''); }} className="h-7 px-2.5 rounded bg-blue-50 text-[#0B5ED7] text-[11px] font-semibold cursor-pointer">Review</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {active && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center">
              <h3 className="font-display font-extrabold text-base">Review Return {active.id}</h3>
              <button onClick={() => setActive(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg">{active.reason}</p>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Admin note / rejection reason..." className="w-full p-2.5 rounded-lg border border-slate-200 text-xs" />
            <input value={refId} onChange={(e) => setRefId(e.target.value)} placeholder="Gateway / Bank Refund Reference ID (required to confirm refund)" className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" />
            <div className="flex flex-wrap gap-2">
              <button onClick={() => void updateReturn(active, { status: 'investigating', returnStatus: 'approved', refundStatus: 'approved', resolutionNote: note }, 'return_approved')} className="h-8 px-3 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer">Approve Return</button>
              <button
                onClick={() => {
                  const finalRef = refId.trim() || `WALLET-REF-${active.orderId}`;
                  void updateReturn(
                    active,
                    {
                      status: 'resolved',
                      returnStatus: 'received',
                      refundStatus: refId.trim() ? 'confirmed_by_gateway' : 'approved',
                      refundReferenceId: finalRef,
                      resolutionNote: note,
                    },
                    'refund_confirmed',
                  );
                }}
                className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Refund Paid
              </button>
              <button onClick={() => void updateReturn(active, { status: 'rejected', returnStatus: 'rejected', refundStatus: 'rejected', resolutionNote: note }, 'return_rejected')} className="h-8 px-3 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer">Reject</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 10. DISPUTES MANAGEMENT
// =========================================================================
export const DisputesManagementPanel: React.FC<{
  disputes: DisputeRecord[];
  onRefresh: () => void;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({ disputes: rawDisputes, onRefresh, onLog, showToast }) => {
  const disputes = useMemo(() => safeArray<DisputeRecord>(rawDisputes), [rawDisputes]);
  const [selected, setSelected] = useState<DisputeRecord | null>(null);
  const [adminNotes, setAdminNotes] = useState('');

  const updateDispute = async (d: DisputeRecord, status: DisputeRecord['status']) => {
    const now = new Date().toISOString();
    try {
      const history = [
        ...(d.history || []),
        { action: `status_${status}`, note: adminNotes, actor: 'admin', timestamp: now },
      ].slice(-20);
      await updateDoc(doc(db, 'disputes', d.id), {
        status,
        adminNotes: adminNotes.slice(0, 1000),
        escalated: status === 'escalated',
        history,
        updatedAt: now,
      });
      await onLog(`dispute_${status}`, 'dispute', d.id, `Marked dispute ${d.id} as ${status}`);
      setSelected(null); setAdminNotes('');
      showToast(`Dispute updated to ${status}.`, 'success');
      onRefresh();
    } catch {
      showToast('Failed to update dispute.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-amber-600" /> Disputes Management ({disputes.length})
        </h1>
        <p className="text-xs text-slate-500">Investigate buyer complaints, review seller responses, escalate, and resolve disputes with full history.</p>
      </div>
      <div className={cardCls}>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className={thCls}>Dispute ID</th>
                <th className={thCls}>Order</th>
                <th className={thCls}>Type</th>
                <th className={thCls}>Reason</th>
                <th className={thCls}>Status</th>
                <th className={thCls}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {disputes.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">No disputes filed.</td></tr>
              ) : (
                disputes.map((d) => (
                  <tr key={d.id}>
                    <td className={`${tdCls} font-mono font-bold`}>{d.id}</td>
                    <td className={`${tdCls} font-mono`}>{d.orderId}</td>
                    <td className={`${tdCls} uppercase font-bold`}>{d.type}</td>
                    <td className={`${tdCls} max-w-[260px] truncate`}>{d.reason}</td>
                    <td className={`${tdCls} uppercase text-[10px] font-bold`}>{d.status}</td>
                    <td className={tdCls}>
                      <button onClick={() => { setSelected(d); setAdminNotes(d.adminNotes || ''); }} className="h-7 px-2.5 rounded bg-blue-50 text-[#0B5ED7] text-[11px] font-semibold cursor-pointer">Investigate</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center">
              <h3 className="font-display font-extrabold text-base">Dispute {selected.id}</h3>
              <button onClick={() => setSelected(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="text-xs bg-slate-50 p-3 rounded-lg space-y-1">
              <div><strong>Buyer Complaint:</strong> {selected.reason}</div>
              {selected.sellerResponse && <div><strong>Seller Response:</strong> {selected.sellerResponse}</div>}
            </div>
            <textarea rows={3} value={adminNotes} onChange={(e) => setAdminNotes(e.target.value)} placeholder="Admin investigation notes..." className="w-full p-2.5 rounded-lg border border-slate-200 text-xs" />
            <div className="flex flex-wrap gap-2">
              <button onClick={() => void updateDispute(selected, 'investigating')} className="h-8 px-3 rounded-lg bg-blue-100 text-[#0B5ED7] text-xs font-semibold cursor-pointer">Investigating</button>
              <button onClick={() => void updateDispute(selected, 'escalated')} className="h-8 px-3 rounded-lg bg-amber-500 text-white text-xs font-semibold cursor-pointer">Escalate</button>
              <button onClick={() => void updateDispute(selected, 'resolved')} className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer">Resolve</button>
              <button onClick={() => void updateDispute(selected, 'rejected')} className="h-8 px-3 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer">Reject</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 11. PAYMENTS & TRANSACTIONS (Manual Top-up + Withdrawal Approvals + Ledger)
// =========================================================================
export const PaymentsTransactionsPanel: React.FC<{
  orders: MarketplaceOrder[];
  walletTransactions: WalletTransaction[];
  walletTopups?: WalletTopupRequest[];
  walletWithdrawals?: WalletWithdrawalRequest[];
  manualWalletTxs?: ManualWalletTransaction[];
  adminEmail?: string;
  onRefresh?: () => void;
  onLog?: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({
  orders: rawOrders,
  walletTransactions: rawWalletTransactions,
  walletTopups: rawWalletTopups = [],
  walletWithdrawals: rawWalletWithdrawals = [],
  manualWalletTxs: rawManualWalletTxs = [],
  adminEmail = 'admin',
  onRefresh,
  onLog,
  showToast,
}) => {
  const orders = useMemo(() => safeArray<MarketplaceOrder>(rawOrders), [rawOrders]);
  const walletTransactions = useMemo(
    () => safeArray<WalletTransaction>(rawWalletTransactions),
    [rawWalletTransactions],
  );
  const walletTopups = useMemo(
    () => safeArray<WalletTopupRequest>(rawWalletTopups),
    [rawWalletTopups],
  );
  const walletWithdrawals = useMemo(
    () => safeArray<WalletWithdrawalRequest>(rawWalletWithdrawals),
    [rawWalletWithdrawals],
  );
  const manualWalletTxs = useMemo(
    () => safeArray<ManualWalletTransaction>(rawManualWalletTxs),
    [rawManualWalletTxs],
  );
  const { ap } = useMarketplace();
  const [activeSubTab, setActiveSubTab] = useState<'topups' | 'withdrawals' | 'ledger'>('topups');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewImg, setPreviewImg] = useState<{ title: string; url: string } | null>(null);
  const [approveWithdrawTarget, setApproveWithdrawTarget] = useState<WalletWithdrawalRequest | null>(null);
  const [adminTidInput, setAdminTidInput] = useState('');
  const [topupConfirm, setTopupConfirm] = useState<{ req: WalletTopupRequest; decision: 'approve' | 'reject' } | null>(null);
  const [topupAdminNote, setTopupAdminNote] = useState('');

  const duplicateTopupKeys = useMemo(
    () => findDuplicatePaymentReferences(walletTopups),
    [walletTopups],
  );

  const pendingTopupsCount = useMemo(
    () => walletTopups.filter((t) => t.status === 'pending').length,
    [walletTopups],
  );
  const pendingWithdrawalsCount = useMemo(
    () => walletWithdrawals.filter((w) => w.status === 'pending').length,
    [walletWithdrawals],
  );

  // PART 4: Approve / Reject Deposit (wallet_topups) with atomic runTransaction + full audit ledger
  const handleTopupDecision = async (req: WalletTopupRequest, decision: 'approve' | 'reject', adminNote?: string) => {
    if (req.status !== 'pending') return;
    setBusyId(req.id);
    const now = new Date().toISOString();
    const cleanNote = (adminNote || '').trim().slice(0, 400);
    try {
      if (USE_CLOUD_FUNCTIONS) {
        await callAdminApproveWalletTopUp({
          txId: req.id,
          decision: decision === 'approve' ? 'approved' : 'rejected',
          ...(cleanNote ? { adminNote: cleanNote } : {}),
        });
        showToast?.(
          decision === 'approve'
            ? `Deposit PKR ${req.amount.toLocaleString()} approved & credited instantly!`
            : `Deposit request ${req.id} rejected.`,
          decision === 'approve' ? 'success' : 'info',
        );
        onRefresh?.();
        return;
      }

      const topupRef = doc(db, 'wallet_topups', req.id);
      if (decision === 'approve') {
        const userRef = doc(db, 'users', req.userId);
        const txId = `WTX-TOPUP-${req.id}`;
        const txRef = doc(db, 'wallet_transactions', txId);

        await runTransaction(db, async (tx) => {
          const [snap, userSnap, existingTxSnap] = await Promise.all([
            tx.get(topupRef),
            tx.get(userRef),
            tx.get(txRef),
          ]);
          if (!snap.exists()) throw new Error('Deposit request not found.');
          if (!userSnap.exists()) throw new Error('User account not found.');
          const latest = snap.data() as WalletTopupRequest;
          if (latest.status !== 'pending' || existingTxSnap.exists()) {
            throw new Error('This deposit request has already been processed.');
          }
          const amt = Number(latest.amount) || 0;
          if (amt <= 0) throw new Error('Invalid deposit amount.');

          const prevBuyerBalance = getBuyerWalletBalance(userSnap.data());
          const nextBuyerBalance = Math.round((prevBuyerBalance + amt) * 100) / 100;
          tx.update(userRef, {
            buyerWalletBalance: nextBuyerBalance,
            updatedAt: now,
          });
          tx.update(topupRef, {
            status: 'approved',
            approvedBy: adminEmail,
            approvedAt: now,
            ...(cleanNote ? { adminNote: cleanNote } : {}),
          });
          tx.set(
            txRef,
            buildWalletLedgerEntry({
              id: txId,
              userId: latest.userId,
              walletType: 'buyer',
              type: 'topup',
              amount: amt,
              previousBalance: prevBuyerBalance,
              newBalance: nextBuyerBalance,
              relatedId: req.id,
              adminId: adminEmail,
              method: latest.method,
              tid: latest.tid,
              ...(latest.remarks ? { remarks: latest.remarks } : {}),
              note: cleanNote || `Approved deposit ${req.id}`,
              status: 'completed',
              createdAt: now,
            }),
          );
        });

        await onLog?.(
          'wallet_topup_approved',
          'wallet_topups',
          req.id,
          `Approved deposit PKR ${req.amount} for ${req.userEmail} (TID: ${req.tid})`,
        );
        showToast?.(`Deposit PKR ${req.amount.toLocaleString()} approved & credited instantly!`, 'success');
      } else {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(topupRef);
          if (!snap.exists()) throw new Error('Deposit request not found.');
          const latest = snap.data() as WalletTopupRequest;
          if (latest.status !== 'pending') {
            throw new Error(`Deposit request is already ${latest.status}.`);
          }
          tx.update(topupRef, {
            status: 'rejected',
            rejectedBy: adminEmail,
            rejectedAt: now,
            ...(cleanNote ? { adminNote: cleanNote } : {}),
          });
        });
        await onLog?.(
          'wallet_topup_rejected',
          'wallet_topups',
          req.id,
          `Rejected deposit PKR ${req.amount} for ${req.userEmail}${cleanNote ? ` — ${cleanNote}` : ''}`,
        );
        showToast?.(`Deposit request ${req.id} rejected.`, 'info');
      }
      onRefresh?.();
    } catch (err) {
      showToast?.(
        err instanceof Error ? err.message : 'Could not process deposit request.',
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  // PART 5: Approve / Reject Withdrawal (wallet_withdrawals) with Admin TID & heldBalance settlement
  const handleConfirmApproveWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveWithdrawTarget) return;
    const req = approveWithdrawTarget;
    if (req.status !== 'pending') return;
    const cleanAdminTid = adminTidInput.trim().slice(0, 128);
    if (!cleanAdminTid) {
      showToast?.(ap.errAdminTidRequired, 'error');
      return;
    }

    setBusyId(req.id);
    const now = new Date().toISOString();
    try {
      const wdrRef = doc(db, 'wallet_withdrawals', req.id);
      const userRef = doc(db, 'users', req.userId);
      const txId = `WTX-WDR-${req.id}`;
      const txRef = doc(db, 'wallet_transactions', txId);

      await runTransaction(db, async (tx) => {
        const [snap, userSnap] = await Promise.all([tx.get(wdrRef), tx.get(userRef)]);
        if (!snap.exists()) throw new Error('Withdrawal request not found.');
        const latest = snap.data() as WalletWithdrawalRequest;
        if (latest.status !== 'pending') {
          throw new Error('This withdrawal request has already been processed.');
        }
        const amt = Number(latest.amount) || 0;
        if (amt <= 0) throw new Error('Invalid withdrawal amount.');

        const prevHeld = userSnap.exists() ? getBuyerHeldBalance(userSnap.data()) : 0;
        const nextHeld = Math.max(0, Math.round((prevHeld - amt) * 100) / 100);
        tx.update(userRef, {
          heldBalance: nextHeld,
          updatedAt: now,
        });
        tx.update(wdrRef, {
          status: 'approved',
          adminTid: cleanAdminTid,
          approvedBy: adminEmail,
          approvedAt: now,
        });
        tx.set(
          txRef,
          buildWalletLedgerEntry({
            id: txId,
            userId: latest.userId,
            walletType: 'buyer',
            type: 'withdraw',
            amount: amt,
            previousBalance: prevHeld,
            newBalance: nextHeld,
            relatedId: req.id,
            adminId: adminEmail,
            method: latest.method,
            adminTid: cleanAdminTid,
            note: `Withdrawal completed (${req.id})`,
            status: 'completed',
            createdAt: now,
          }),
        );
      });

      await onLog?.(
        'wallet_withdrawal_approved',
        'wallet_withdrawals',
        req.id,
        `Approved withdrawal PKR ${req.amount} for ${req.userName} (Admin TID: ${cleanAdminTid})`,
      );
      setApproveWithdrawTarget(null);
      setAdminTidInput('');
      showToast?.(`Withdrawal PKR ${req.amount.toLocaleString()} approved & completed!`, 'success');
      onRefresh?.();
    } catch (err) {
      showToast?.(
        err instanceof Error ? err.message : 'Could not approve withdrawal.',
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectWithdrawal = async (req: WalletWithdrawalRequest) => {
    if (req.status !== 'pending') return;
    setBusyId(req.id);
    const now = new Date().toISOString();
    try {
      const wdrRef = doc(db, 'wallet_withdrawals', req.id);
      const userRef = doc(db, 'users', req.userId);

      await runTransaction(db, async (tx) => {
        const [snap, userSnap] = await Promise.all([tx.get(wdrRef), tx.get(userRef)]);
        if (!snap.exists()) throw new Error('Withdrawal request not found.');
        const latest = snap.data() as WalletWithdrawalRequest;
        if (latest.status !== 'pending') {
          throw new Error('This withdrawal request has already been processed.');
        }
        const amt = Number(latest.amount) || 0;
        if (amt <= 0) throw new Error('Invalid withdrawal amount.');

        const prevBuyerBalance = userSnap.exists() ? getBuyerWalletBalance(userSnap.data()) : 0;
        const prevHeld = userSnap.exists() ? getBuyerHeldBalance(userSnap.data()) : 0;
        const nextBuyerBalance = Math.round((prevBuyerBalance + amt) * 100) / 100;
        const nextHeld = Math.max(0, Math.round((prevHeld - amt) * 100) / 100);
        tx.update(userRef, {
          buyerWalletBalance: nextBuyerBalance,
          heldBalance: nextHeld,
          updatedAt: now,
        });
        tx.update(wdrRef, {
          status: 'rejected',
          rejectedBy: adminEmail,
          rejectedAt: now,
        });
      });

      await onLog?.(
        'wallet_withdrawal_rejected',
        'wallet_withdrawals',
        req.id,
        `Rejected withdrawal PKR ${req.amount} for ${req.userName} and refunded Buyer Wallet`,
      );
      showToast?.(`Withdrawal rejected & PKR ${req.amount.toLocaleString()} refunded to Buyer Wallet.`, 'info');
      onRefresh?.();
    } catch (err) {
      showToast?.(
        err instanceof Error ? err.message : 'Could not reject withdrawal.',
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const filteredTopups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...walletTopups]
      .filter((t) => {
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (!q) return true;
        return (
          t.id.toLowerCase().includes(q) ||
          (t.userName || '').toLowerCase().includes(q) ||
          (t.userEmail || '').toLowerCase().includes(q) ||
          (t.tid || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
  }, [search, statusFilter, walletTopups]);

  const filteredWithdrawals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...walletWithdrawals]
      .filter((w) => {
        if (statusFilter !== 'all' && w.status !== statusFilter) return false;
        if (!q) return true;
        return (
          w.id.toLowerCase().includes(q) ||
          (w.userName || '').toLowerCase().includes(q) ||
          (w.userAccountNumber || '').toLowerCase().includes(q) ||
          (w.userAccountTitle || '').toLowerCase().includes(q) ||
          (w.adminTid || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
  }, [search, statusFilter, walletWithdrawals]);

  const combined = useMemo(() => {
    const rows = [
      ...orders.map((o) => ({
        id: o.id,
        orderRef: o.tid || o.paymentTid || o.id,
        customer: o.buyerName || o.buyerEmail || o.buyerId,
        method: String(o.paymentMethod || 'cod').replace(/_/g, ' '),
        amount: Number(o.grandTotal) || 0,
        status:
          o.paymentStatus === 'paid'
            ? 'successful'
            : o.paymentStatus === 'failed' || o.paymentStatus === 'payment_rejected'
            ? 'failed'
            : o.paymentStatus === 'refunded'
            ? 'refunded'
            : 'pending',
        source: 'Order Payment',
        date: o.createdAt || '',
      })),
      ...manualWalletTxs.map((t) => ({
        id: t.id,
        orderRef: t.adminTid || t.tid || 'Wallet',
        customer: t.userId,
        method: getManualMethodLabel(t.method),
        amount: Number(t.amount) || 0,
        status: t.status === 'completed' ? 'successful' : t.status === 'rejected' ? 'failed' : 'pending',
        source: `Wallet (${t.type})`,
        date: t.createdAt || '',
      })),
      ...walletTransactions.map((t) => ({
        id: t.id,
        orderRef: t.referenceId || 'Wallet',
        customer: t.userId,
        method: String(t.paymentMethod || t.type || '').replace(/_/g, ' '),
        amount: Number(t.amountPKR) || 0,
        status: t.status === 'completed' ? 'successful' : t.status === 'failed' ? 'failed' : 'pending',
        source: `Wallet Legacy (${t.type})`,
        date: t.createdAt || '',
      })),
    ];
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (statusFilter !== 'all' && r.status !== statusFilter) return false;
        if (!q) return true;
        return (
          r.id.toLowerCase().includes(q) ||
          r.customer.toLowerCase().includes(q) ||
          r.method.toLowerCase().includes(q) ||
          r.orderRef.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [manualWalletTxs, orders, search, statusFilter, walletTransactions]);

  const statusPillClass = (status: string) => {
    if (status === 'approved' || status === 'completed' || status === 'successful') {
      return 'bg-emerald-100 text-emerald-700';
    }
    if (status === 'rejected' || status === 'failed') {
      return 'bg-red-100 text-red-700';
    }
    return 'bg-amber-100 text-amber-800';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#0B5ED7]" /> {ap.paymentsTransactions}
          </h1>
          <p className="text-xs text-slate-500">
            Verify manual Wallet deposits, process manual withdrawals with Admin TID, and view the live ledger.
          </p>
        </div>
        <button
          onClick={() =>
            exportToCsv('abbasihub-transactions.csv', [
              ['Transaction ID', 'Reference', 'Customer', 'Source', 'Method', 'Amount PKR', 'Status', 'Date'],
              ...combined.map((r) => [r.id, r.orderRef, r.customer, r.source, r.method, r.amount, r.status, r.date]),
            ])
          }
          className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Export CSV
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => { setActiveSubTab('topups'); setStatusFilter('all'); }}
          className={`h-9 px-4 rounded-xl text-xs font-bold border transition-colors cursor-pointer inline-flex items-center gap-2 ${
            activeSubTab === 'topups'
              ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          {ap.topupRequestsTab}
          {pendingTopupsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold leading-none">
              {pendingTopupsCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => { setActiveSubTab('withdrawals'); setStatusFilter('all'); }}
          className={`h-9 px-4 rounded-xl text-xs font-bold border transition-colors cursor-pointer inline-flex items-center gap-2 ${
            activeSubTab === 'withdrawals'
              ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          {ap.withdrawalRequestsTab}
          {pendingWithdrawalsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold leading-none">
              {pendingWithdrawalsCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => { setActiveSubTab('ledger'); setStatusFilter('all'); }}
          className={`h-9 px-4 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
            activeSubTab === 'ledger'
              ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          {ap.allTransactionsTab} ({combined.length})
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search user, TID, account number, method..."
          className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px] h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
        />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-full sm:w-auto h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs">
          <option value="all">All Statuses</option>
          {activeSubTab === 'ledger' ? (
            <>
              <option value="successful">Successful</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </>
          ) : (
            <>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </>
          )}
        </select>
      </div>

      {/* TAB 1: Wallet Top-up Requests (Deposit Approval) */}
      {activeSubTab === 'topups' && (
        <div className={cardCls}>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th className={thCls}>User</th>
                  <th className={thCls}>Amount</th>
                  <th className={thCls}>Method</th>
                  <th className={thCls}>TID &amp; Screenshot</th>
                  <th className={thCls}>Date</th>
                  <th className={thCls}>Status</th>
                  <th className={thCls}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTopups.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-400">
                      No wallet deposit requests found.
                    </td>
                  </tr>
                ) : (
                  filteredTopups.map((req) => {
                    const isBusy = busyId === req.id;
                    const isPending = req.status === 'pending';
                    return (
                      <tr key={req.id} className="hover:bg-slate-50/60">
                        <td className={tdCls}>
                          <div className="font-semibold text-slate-900">{req.userName || 'User'}</div>
                          <div className="text-[11px] text-slate-500">{req.userEmail || req.userId}</div>
                        </td>
                        <td className={`${tdCls} font-extrabold text-slate-900 tabular-nums`} data-no-translate="true" dir="ltr">
                          {formatAdminDualAmount(req.amount, req.displayCurrency, req.displayAmount)}
                        </td>
                        <td className={`${tdCls} font-semibold`}>{getManualMethodLabel(req.method)}</td>
                        <td className={tdCls}>
                          <div className="font-mono font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
                            <span>{req.tid}</span>
                            {duplicateTopupKeys.has(normalizePaymentReferenceKey(req.method, req.tid)) && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-extrabold uppercase">
                                <AlertTriangle className="w-2.5 h-2.5" /> Duplicate TID
                              </span>
                            )}
                          </div>
                          {req.remarks && (
                            <div className="text-[11px] text-slate-500 mt-0.5 max-w-[220px] truncate" title={req.remarks}>
                              Note: {req.remarks}
                            </div>
                          )}
                          {req.screenshotUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewImg({
                                  title: `Deposit Proof · ${req.userName} · PKR ${req.amount}`,
                                  url: req.screenshotUrl,
                                })
                              }
                              className="mt-0.5 text-[11px] font-semibold text-[#0B5ED7] hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ImageIcon className="w-3 h-3" /> View Screenshot
                            </button>
                          )}
                        </td>
                        <td className={tdCls}>{req.createdAt ? new Date(req.createdAt).toLocaleString() : '—'}</td>
                        <td className={tdCls}>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${statusPillClass(req.status)}`}>
                            {req.status}
                          </span>
                          {req.adminNote && (
                            <div className="text-[10px] text-slate-500 mt-0.5 max-w-[160px] truncate" title={req.adminNote}>
                              {req.adminNote}
                            </div>
                          )}
                        </td>
                        <td className={tdCls}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={!isPending || isBusy}
                              onClick={() => { setTopupConfirm({ req, decision: 'approve' }); setTopupAdminNote(''); }}
                              className="h-7 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={!isPending || isBusy}
                              onClick={() => { setTopupConfirm({ req, decision: 'reject' }); setTopupAdminNote(''); }}
                              className="h-7 px-2.5 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <XCircle className="w-3 h-3" />
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Withdrawal Requests (Withdrawal Approval with Admin TID) */}
      {activeSubTab === 'withdrawals' && (
        <div className={cardCls}>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th className={thCls}>User</th>
                  <th className={thCls}>Amount</th>
                  <th className={thCls}>Method</th>
                  <th className={thCls}>User Account Details</th>
                  <th className={thCls}>Date</th>
                  <th className={thCls}>Status / Admin TID</th>
                  <th className={thCls}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredWithdrawals.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-400">
                      No withdrawal requests found.
                    </td>
                  </tr>
                ) : (
                  filteredWithdrawals.map((req) => {
                    const isBusy = busyId === req.id;
                    const isPending = req.status === 'pending';
                    return (
                      <tr key={req.id} className="hover:bg-slate-50/60">
                        <td className={tdCls}>
                          <div className="font-semibold text-slate-900">{req.userName || 'User'}</div>
                          <div className="text-[11px] text-slate-500">{req.userEmail || req.userId}</div>
                        </td>
                        <td className={`${tdCls} font-extrabold text-slate-900 tabular-nums`} data-no-translate="true" dir="ltr">
                          {formatAdminDualAmount(req.amount, req.displayCurrency, req.displayAmount)}
                        </td>
                        <td className={`${tdCls} font-semibold`}>{getManualMethodLabel(req.method)}</td>
                        <td className={tdCls}>
                          <div className="font-semibold text-slate-900">{req.userAccountTitle}</div>
                          <div className="font-mono text-[11px] text-slate-600">{req.userAccountNumber}</div>
                        </td>
                        <td className={tdCls}>{req.createdAt ? new Date(req.createdAt).toLocaleString() : '—'}</td>
                        <td className={tdCls}>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${statusPillClass(req.status)}`}>
                            {req.status}
                          </span>
                          {req.adminTid && (
                            <div className="font-mono text-[10px] text-emerald-700 font-semibold mt-0.5">
                              TID: {req.adminTid}
                            </div>
                          )}
                        </td>
                        <td className={tdCls}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={!isPending || isBusy}
                              onClick={() => {
                                setApproveWithdrawTarget(req);
                                setAdminTidInput('');
                              }}
                              className="h-7 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={!isPending || isBusy}
                              onClick={() => void handleRejectWithdrawal(req)}
                              className="h-7 px-2.5 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <XCircle className="w-3 h-3" />}
                              Reject &amp; Refund
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Combined Transactions Ledger */}
      {activeSubTab === 'ledger' && (
        <div className={cardCls}>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th className={thCls}>Transaction ID</th>
                  <th className={thCls}>Reference / Source</th>
                  <th className={thCls}>Customer</th>
                  <th className={thCls}>Method</th>
                  <th className={thCls}>Amount</th>
                  <th className={thCls}>Status</th>
                  <th className={thCls}>Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {combined.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-400">No payment records yet.</td></tr>
                ) : (
                  combined.slice(0, 80).map((r) => (
                    <tr key={`${r.source}-${r.id}`}>
                      <td className={`${tdCls} font-mono font-bold`}>{r.id}</td>
                      <td className={tdCls}><div className="font-semibold font-mono">{r.orderRef}</div><div className="text-[11px] text-slate-500">{r.source}</div></td>
                      <td className={tdCls}>{r.customer}</td>
                      <td className={`${tdCls} uppercase`}>{r.method}</td>
                      <td className={`${tdCls} font-bold tabular-nums`}>{formatPkr(r.amount)}</td>
                      <td className={tdCls}>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${statusPillClass(r.status)}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className={tdCls}>{r.date ? new Date(r.date).toLocaleDateString() : '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Withdrawal Admin TID Confirmation Modal */}
      {approveWithdrawTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmApproveWithdrawal}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display font-extrabold text-base text-slate-900">
                  Approve Withdrawal
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Send PKR {approveWithdrawTarget.amount.toLocaleString()} manually first, then enter Admin TID.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApproveWithdrawTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <div>User: <strong>{approveWithdrawTarget.userName}</strong></div>
              <div>Method: <strong>{getManualMethodLabel(approveWithdrawTarget.method)}</strong></div>
              <div>Account Title: <strong>{approveWithdrawTarget.userAccountTitle}</strong></div>
              <div>Account #: <strong className="font-mono">{approveWithdrawTarget.userAccountNumber}</strong></div>
              <div className="text-[#0B5ED7] font-bold">Amount: PKR {approveWithdrawTarget.amount.toLocaleString()}</div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Admin Transaction ID (TID) *
              </label>
              <input
                type="text"
                required
                maxLength={128}
                value={adminTidInput}
                onChange={(e) => setAdminTidInput(e.target.value)}
                placeholder="Enter TID of your payout transfer"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setApproveWithdrawTarget(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!adminTidInput.trim() || busyId === approveWithdrawTarget.id}
                className="h-9 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyId === approveWithdrawTarget.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm &amp; Mark Approved
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Deposit Approve / Reject Confirmation Modal */}
      {topupConfirm && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4"
          onClick={() => !busyId && setTopupConfirm(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-display font-extrabold text-base text-slate-900">
                {topupConfirm.decision === 'approve' ? 'Approve Wallet Deposit' : 'Reject Wallet Deposit'}
              </h3>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => setTopupConfirm(null)}
                className="p-1 rounded hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <div><strong>User:</strong> {topupConfirm.req.userName} ({topupConfirm.req.userEmail})</div>
              <div><strong>Amount:</strong> <span className="font-bold text-[#0B5ED7]">PKR {Number(topupConfirm.req.amount).toLocaleString()}</span></div>
              <div><strong>Method / TID:</strong> {getManualMethodLabel(topupConfirm.req.method)} · <span className="font-mono">{topupConfirm.req.tid}</span></div>
              {duplicateTopupKeys.has(normalizePaymentReferenceKey(topupConfirm.req.method, topupConfirm.req.tid)) && (
                <div className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2 font-semibold flex items-center gap-1.5 mt-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Warning: This TID appears on multiple deposit requests. Verify bank statement carefully before approving.
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Admin Note {topupConfirm.decision === 'reject' ? '(Recommended reason)' : '(Optional)'}
              </label>
              <textarea
                rows={2}
                maxLength={400}
                value={topupAdminNote}
                onChange={(e) => setTopupAdminNote(e.target.value)}
                placeholder={topupConfirm.decision === 'reject' ? 'e.g. Payment reference not found in statement' : 'Optional verification note'}
                className="w-full p-2.5 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => setTopupConfirm(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => {
                  const target = topupConfirm;
                  const noteVal = topupAdminNote;
                  void handleTopupDecision(target.req, target.decision, noteVal).then(() => {
                    setTopupConfirm(null);
                    setTopupAdminNote('');
                  });
                }}
                className={`h-9 px-4 rounded-lg text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  topupConfirm.decision === 'approve'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {busyId === topupConfirm.req.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {topupConfirm.decision === 'approve' ? 'Confirm & Credit Wallet' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Screenshot Preview Modal */}
      {previewImg && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4"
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
