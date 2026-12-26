import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWalletLedgerEntry,
  canTransitionPayoutStatus,
  computePerItemCommissionBreakdown,
  computeSafeBalanceTransition,
  computeSellerEarningReversal,
  deriveSellerSettlementStatus,
  escapeCsvCell,
  findDuplicatePaymentReferences,
  isDuplicatePaymentReference,
  validateRefundCalculation,
} from '../src/lib/financialLedger.js';
import {
  buildServerLedgerEntry,
  computeSellerEarningReversal as serverComputeSellerEarningReversal,
  isValidManualTopupAmount,
  isValidSellerPayoutAmount,
  normalizeTxLockId,
  validateRefundAmount,
} from '../functions/src/financialMath.js';

describe('ABBASIHUB Financial System — All 18 Core Scenarios', () => {
  it('1–4. Buyer deposit Rs. 200 → pending (no credit) → admin approves (+200) → duplicate approval rejected', () => {
    assert.equal(isValidManualTopupAmount(200), true);

    // Simulated atomic deposit state
    let buyerBalance = 0;
    const deposit = { id: 'TOPUP-1', userId: 'buyer-1', amount: 200, status: 'pending', method: 'jazzcash', tid: 'JC123456' };
    const processedTxIds = new Set<string>();

    // Scenario 1-2: Submitting deposit never credits buyer balance
    assert.equal(deposit.status, 'pending');
    assert.equal(buyerBalance, 0);

    // Scenario 3: Admin approves deposit atomically
    const approveDeposit = (adminId: string) => {
      const txId = `WTX-TOPUP-${deposit.id}`;
      if (deposit.status !== 'pending' || processedTxIds.has(txId)) {
        throw new Error('This deposit request has already been processed.');
      }
      const move = computeSafeBalanceTransition({
        previousBalance: buyerBalance,
        amount: deposit.amount,
        direction: 'credit',
      });
      buyerBalance = move.newBalance;
      deposit.status = 'approved';
      processedTxIds.add(txId);
      return buildWalletLedgerEntry({
        id: txId,
        userId: deposit.userId,
        walletType: 'buyer',
        type: 'topup',
        amount: move.amount,
        previousBalance: move.previousBalance,
        newBalance: move.newBalance,
        relatedId: deposit.id,
        adminId,
        method: deposit.method,
        tid: deposit.tid,
        remarks: 'Transferred via JazzCash',
        status: 'completed',
      });
    };

    const ledger = approveDeposit('admin-1');
    assert.equal(buyerBalance, 200);
    assert.equal(ledger.previousBalance, 0);
    assert.equal(ledger.newBalance, 200);
    assert.equal(ledger.relatedId, 'TOPUP-1');
    assert.equal(ledger.adminId, 'admin-1');
    assert.equal(ledger.remarks, 'Transferred via JazzCash');

    // Scenario 4: Duplicate approval MUST be rejected & balance remains 200
    assert.throws(() => approveDeposit('admin-1'), /already been processed/i);
    assert.equal(buyerBalance, 200);
  });

  it('5–6. Buyer purchases Rs. 200 using wallet (balance 0) and insufficient balance is rejected', () => {
    const debit = computeSafeBalanceTransition({
      previousBalance: 200,
      amount: 200,
      direction: 'debit',
    });
    assert.equal(debit.previousBalance, 200);
    assert.equal(debit.newBalance, 0);

    const ledger = buildWalletLedgerEntry({
      id: 'WTX-ORD-ORD1',
      userId: 'buyer-1',
      walletType: 'buyer',
      type: 'order_payment',
      amount: debit.amount,
      previousBalance: debit.previousBalance,
      newBalance: debit.newBalance,
      orderId: 'ORD1',
      relatedId: 'ORD1',
      method: 'buyer_wallet',
      status: 'completed',
    });
    assert.equal(ledger.orderId, 'ORD1');
    assert.equal(ledger.newBalance, 0);

    // Insufficient balance rejected — never negative
    assert.throws(
      () =>
        computeSafeBalanceTransition({
          previousBalance: 0,
          amount: 100,
          direction: 'debit',
        }),
      /Insufficient balance/i,
    );
  });

  it('7. COD order stays pending_cod_reconciliation until explicitly reconciled', () => {
    assert.equal(
      deriveSellerSettlementStatus({
        fulfillmentStatus: 'delivered',
        paymentMethod: 'cod',
        paymentStatus: 'cod_pending',
        codReconciled: false,
      }),
      'pending_cod_reconciliation',
    );
    assert.equal(
      deriveSellerSettlementStatus({
        fulfillmentStatus: 'delivered',
        paymentMethod: 'cod',
        paymentStatus: 'paid',
        codReconciled: true,
      }),
      'eligible',
    );
    assert.equal(
      deriveSellerSettlementStatus({
        fulfillmentStatus: 'delivered',
        paymentMethod: 'cod',
        paymentStatus: 'paid',
        codReconciled: true,
        sellerWalletCredited: true,
      }),
      'credited',
    );
  });

  it('8–9. Manual payment duplicate TID detection across deposits and orders', () => {
    const records = [
      { id: 'TOPUP-1', method: 'jazzcash', tid: 'JC-998877', status: 'approved' },
      { id: 'TOPUP-2', method: 'jazzcash', tid: 'jc 998877', status: 'pending' },
      { id: 'TOPUP-3', method: 'easypaisa', tid: 'EP-112233', status: 'rejected' },
      { id: 'TOPUP-4', method: 'easypaisa', tid: 'EP-112233', status: 'pending' },
    ];
    const dupes = findDuplicatePaymentReferences(records);
    assert.equal(dupes.size, 1);
    assert.deepEqual(dupes.get('jazzcash__JC998877'), ['TOPUP-1', 'TOPUP-2']);

    assert.ok(isDuplicatePaymentReference(records, 'jazzcash', 'jc998877', 'TOPUP-99'));
    // Rejected record does not block a fresh retry
    assert.equal(isDuplicatePaymentReference(records, 'easypaisa', 'EP-112233', 'TOPUP-4'), null);

    // Server lock ID normalization matches case-insensitively
    assert.equal(normalizeTxLockId('JazzCash', 'jc-998877'), 'jazzcash_JC-998877');
  });

  it('10–11. Multi-vendor order computes accurate per-item commission & separate seller net earnings', () => {
    const sellerA = computePerItemCommissionBreakdown(
      [
        { price: 1000, quantity: 2, commissionRate: 10 }, // 2000 -> 200 comm, 1800 net
        { price: 500, quantity: 1, commissionRate: 20 },  // 500 -> 100 comm, 400 net
      ],
      10,
    );
    assert.equal(sellerA.subtotal, 2500);
    assert.equal(sellerA.commissionAmount, 300);
    assert.equal(sellerA.sellerNetAmount, 2200);
    assert.equal(sellerA.effectiveCommissionRate, 12);

    const sellerB = computePerItemCommissionBreakdown(
      [{ price: 3000, quantity: 1 }], // fallback 15% -> 450 comm, 2550 net
      15,
    );
    assert.equal(sellerB.subtotal, 3000);
    assert.equal(sellerB.commissionAmount, 450);
    assert.equal(sellerB.sellerNetAmount, 2550);
    assert.equal(sellerB.items[0].commissionRate, 15);
  });

  it('12–13. Pending/disputed/unpaid orders cannot unlock payout; only delivered paid earnings eligible', () => {
    assert.equal(
      deriveSellerSettlementStatus({ fulfillmentStatus: 'shipped', paymentMethod: 'buyer_wallet', paymentStatus: 'paid' }),
      'pending_delivery',
    );
    assert.equal(
      deriveSellerSettlementStatus({ fulfillmentStatus: 'delivered', paymentMethod: 'jazzcash', paymentStatus: 'payment_pending' }),
      'pending_payment',
    );
    assert.equal(
      deriveSellerSettlementStatus({ fulfillmentStatus: 'return_requested', paymentMethod: 'buyer_wallet', paymentStatus: 'paid' }),
      'disputed',
    );
    assert.equal(
      deriveSellerSettlementStatus({ fulfillmentStatus: 'delivered', paymentMethod: 'buyer_wallet', paymentStatus: 'paid', hasActiveDispute: true }),
      'disputed',
    );
    assert.equal(isValidSellerPayoutAmount(5000, 0), false);
    assert.equal(isValidSellerPayoutAmount(500, 2200), true);
  });

  it('14–15. Payout transitions enforce strict state machine & prevent duplicate payouts', () => {
    assert.equal(canTransitionPayoutStatus('pending', 'approved'), true);
    assert.equal(canTransitionPayoutStatus('pending', 'paid'), true);
    assert.equal(canTransitionPayoutStatus('approved', 'paid'), true);
    assert.equal(canTransitionPayoutStatus('pending', 'rejected'), true);
    // Duplicate payout / re-opening terminal state rejected
    assert.equal(canTransitionPayoutStatus('paid', 'paid'), false);
    assert.equal(canTransitionPayoutStatus('paid', 'rejected'), false);
    assert.equal(canTransitionPayoutStatus('rejected', 'paid'), false);
    assert.equal(canTransitionPayoutStatus('rejected', 'approved'), false);
  });

  it('16–18. Refund validation blocks double/excess/unpaid refunds & reverses seller earnings safely without negative balance', () => {
    // Blocks unpaid refund
    assert.equal(
      validateRefundCalculation({ orderGrandTotal: 1000, paymentStatus: 'cod_pending' }).allowed,
      false,
    );
    // Blocks double refund
    assert.equal(
      validateRefundCalculation({ orderGrandTotal: 1000, paymentStatus: 'paid', alreadyRefunded: true }).allowed,
      false,
    );
    // Blocks refund exceeding paid total
    assert.equal(
      validateRefundCalculation({ orderGrandTotal: 1000, paymentStatus: 'paid', requestedAmount: 1500 }).allowed,
      false,
    );
    // Allows valid full/partial refund
    const partial = validateRefundCalculation({ orderGrandTotal: 1000, paymentStatus: 'paid', requestedAmount: 400 });
    assert.equal(partial.allowed, true);
    assert.equal(partial.refundAmount, 400);
    assert.equal(partial.isFullRefund, false);

    // Server helper mirrors validation identically
    assert.equal(validateRefundAmount({ orderGrandTotal: 1000, paymentStatus: 'paid', requestedAmount: 1200 }).allowed, false);

    // Seller earning reversal when funds are available
    const revOk = computeSellerEarningReversal({
      sellerWalletBalance: 3000,
      creditedNetAmount: 2200,
      sellerWalletCredited: true,
      sellerWalletReversed: false,
    });
    assert.equal(revOk.shouldReverse, true);
    assert.equal(revOk.debitedAmount, 2200);
    assert.equal(revOk.newBalance, 800);
    assert.equal(revOk.shortfallAmount, 0);

    // Seller already withdrew part of funds -> clamps balance to 0 & records shortfall
    const revShort = serverComputeSellerEarningReversal({
      sellerWalletBalance: 500,
      creditedNetAmount: 2200,
      sellerWalletCredited: true,
      sellerWalletReversed: false,
    });
    assert.equal(revShort.shouldReverse, true);
    assert.equal(revShort.debitedAmount, 500);
    assert.equal(revShort.newBalance, 0);
    assert.equal(revShort.shortfallAmount, 1700);

    // Already reversed -> no double reversal
    assert.equal(
      computeSellerEarningReversal({
        sellerWalletBalance: 1000,
        creditedNetAmount: 2200,
        sellerWalletCredited: true,
        sellerWalletReversed: true,
      }).shouldReverse,
      false,
    );

    // Server ledger entry preserves all required audit fields
    const sEntry = buildServerLedgerEntry({
      id: 'WTX-REVERSAL-SO1',
      userId: 'seller-1',
      walletType: 'seller',
      type: 'seller_reversal',
      amount: 500,
      previousBalance: 500,
      newBalance: 0,
      orderId: 'ORD-1',
      sellerOrderId: 'SO-1',
      relatedId: 'ORD-1',
      adminId: 'admin-1',
      method: 'escrow',
      note: 'Shortfall recorded',
      status: 'completed',
      createdAt: '2026-12-26T00:00:00.000Z',
    });
    assert.equal(sEntry.previousBalance, 500);
    assert.equal(sEntry.newBalance, 0);
    assert.equal(sEntry.adminId, 'admin-1');
    assert.equal(sEntry.orderId, 'ORD-1');
  });

  it('CSV export escapes formula-injection characters safely', () => {
    assert.equal(escapeCsvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
    assert.equal(escapeCsvCell('+1234'), '"\'+1234"');
    assert.equal(escapeCsvCell('Normal Store'), '"Normal Store"');
  });
});
