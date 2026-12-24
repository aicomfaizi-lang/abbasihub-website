import { compressImageToDataUrl } from './imageCompress';
import { PaymentGatewayPublicConfig } from '../types/marketplace';

export type ManualPaymentMethodId = 'jazzcash' | 'easypaisa' | 'bank';

export interface ConfiguredManualMethod {
  id: ManualPaymentMethodId;
  label: string;
  accountTitle: string;
  accountNumber: string;
  bankName?: string;
  iban?: string;
  instructions?: string;
}

export const MANUAL_QUICK_AMOUNTS = [1, 10, 50, 100, 200, 500, 1000] as const;
export const MANUAL_DEPOSIT_MIN_PKR = 1;
export const MANUAL_DEPOSIT_MAX_PKR = 100000;

export function getManualMethodLabel(method: string): string {
  switch (String(method || '').toLowerCase()) {
    case 'jazzcash':
      return 'JazzCash';
    case 'easypaisa':
      return 'Easypaisa';
    case 'bank':
    case 'bank_transfer':
    case 'raast':
      return 'Bank Transfer';
    default:
      return String(method || '').replace(/_/g, ' ').trim() || 'Manual Payment';
  }
}

/**
 * Returns ONLY the manual payment methods configured by Admin in Payment Settings.
 * If Admin leaves a method's account number (and IBAN for bank) blank, it is omitted.
 */
export function getConfiguredManualMethods(
  config: PaymentGatewayPublicConfig,
): ConfiguredManualMethod[] {
  const methods: ConfiguredManualMethod[] = [];

  const jcNumber = (config.jazzcash?.accountNumber || '').trim();
  if (jcNumber) {
    methods.push({
      id: 'jazzcash',
      label: 'JazzCash',
      accountTitle: (config.jazzcash?.accountTitle || '').trim(),
      accountNumber: jcNumber,
      instructions: (config.jazzcash?.instructions || '').trim(),
    });
  }

  const epNumber = (config.easypaisa?.accountNumber || '').trim();
  if (epNumber) {
    methods.push({
      id: 'easypaisa',
      label: 'Easypaisa',
      accountTitle: (config.easypaisa?.accountTitle || '').trim(),
      accountNumber: epNumber,
      instructions: (config.easypaisa?.instructions || '').trim(),
    });
  }

  const bankNum = (config.bank?.accountNumber || '').trim();
  const bankIban = (config.bank?.iban || '').trim();
  if (bankNum || bankIban) {
    methods.push({
      id: 'bank',
      label: 'Bank Transfer',
      bankName: (config.bank?.bankName || '').trim(),
      accountTitle: (config.bank?.accountTitle || '').trim(),
      accountNumber: bankNum || bankIban,
      iban: bankIban,
      instructions: (config.bank?.instructions || '').trim(),
    });
  }

  return methods;
}

export function getManualMethodDetails(
  config: PaymentGatewayPublicConfig,
  method: ManualPaymentMethodId,
): ConfiguredManualMethod | null {
  return getConfiguredManualMethods(config).find((m) => m.id === method) || null;
}

export function validateManualDepositAmount(raw: string | number): {
  valid: boolean;
  amount: number;
  error?: string;
  errorCode?: 'min' | 'max';
} {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < MANUAL_DEPOSIT_MIN_PKR) {
    return {
      valid: false,
      amount: 0,
      error: `Minimum deposit is PKR ${MANUAL_DEPOSIT_MIN_PKR}.`,
      errorCode: 'min',
    };
  }
  const rounded = Math.round(num);
  if (rounded < MANUAL_DEPOSIT_MIN_PKR) {
    return {
      valid: false,
      amount: 0,
      error: `Minimum deposit is PKR ${MANUAL_DEPOSIT_MIN_PKR}.`,
      errorCode: 'min',
    };
  }
  if (rounded > MANUAL_DEPOSIT_MAX_PKR) {
    return {
      valid: false,
      amount: rounded,
      error: `Maximum deposit is PKR ${MANUAL_DEPOSIT_MAX_PKR.toLocaleString()}.`,
      errorCode: 'max',
    };
  }
  return { valid: true, amount: rounded };
}

export function validateManualWithdrawalAmount(
  raw: string | number,
  availableBalance: number,
): {
  valid: boolean;
  amount: number;
  error?: string;
  errorCode?: 'min' | 'insufficient';
} {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < MANUAL_DEPOSIT_MIN_PKR) {
    return {
      valid: false,
      amount: 0,
      error: `Minimum withdrawal is PKR ${MANUAL_DEPOSIT_MIN_PKR}.`,
      errorCode: 'min',
    };
  }
  const rounded = Math.round(num);
  if (rounded < MANUAL_DEPOSIT_MIN_PKR) {
    return {
      valid: false,
      amount: 0,
      error: `Minimum withdrawal is PKR ${MANUAL_DEPOSIT_MIN_PKR}.`,
      errorCode: 'min',
    };
  }
  if (rounded > availableBalance) {
    return {
      valid: false,
      amount: rounded,
      error: 'Insufficient wallet balance.',
      errorCode: 'insufficient',
    };
  }
  return { valid: true, amount: rounded };
}

export async function compressPaymentScreenshot(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload an image screenshot (JPG, PNG, or WEBP).');
  }
  // Keep well under Firestore 1MB document limit while staying readable in Admin preview modal
  return compressImageToDataUrl(file, 145 * 1024);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy copy
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function getEffectivePaymentStatus(
  order: {
    paymentMethod?: string;
    paymentStatus?: string;
    orderStatus?: string;
    fulfillmentStatus?: string;
  },
  relatedSellerOrders?: Array<{
    paymentMethod?: string;
    paymentStatus?: string;
    fulfillmentStatus?: string;
  }>,
): string {
  const raw = String(order.paymentStatus || '').toLowerCase();
  const isCod =
    String(order.paymentMethod || '').toLowerCase() === 'cod' ||
    Boolean(relatedSellerOrders?.some((so) => String(so.paymentMethod || '').toLowerCase() === 'cod'));

  if (raw === 'paid' || raw === 'refunded' || raw === 'payment_rejected' || raw === 'failed') {
    return raw;
  }

  if (isCod) {
    const anySoPaid = Boolean(relatedSellerOrders?.some((so) => so.paymentStatus === 'paid'));
    const allSosDelivered =
      Boolean(relatedSellerOrders && relatedSellerOrders.length > 0) &&
      relatedSellerOrders!.every(
        (so) => so.fulfillmentStatus === 'delivered' || so.fulfillmentStatus === 'cancelled',
      ) &&
      relatedSellerOrders!.some((so) => so.fulfillmentStatus === 'delivered');
    const isDelivered =
      order.orderStatus === 'delivered' ||
      order.fulfillmentStatus === 'delivered' ||
      allSosDelivered;
    if (anySoPaid || isDelivered) {
      return 'paid';
    }
    return 'cod_pending';
  }

  return raw || 'payment_pending';
}

export function getOrderPaymentStatusBadge(
  status?: string,
  paymentMethod?: string,
): {
  label: string;
  className: string;
} {
  const isCod = String(paymentMethod || '').toLowerCase() === 'cod';
  switch (String(status || '').toLowerCase()) {
    case 'paid':
      return {
        label: isCod ? 'COD Received / Paid' : 'Paid',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'payment_rejected':
    case 'failed':
      return {
        label: 'Rejected',
        className: 'bg-red-50 text-red-700 border-red-200',
      };
    case 'refunded':
      return {
        label: 'Refunded',
        className: 'bg-slate-100 text-slate-700 border-slate-200',
      };
    case 'cod_pending':
      return {
        label: 'COD Pending',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'payment_pending':
    case 'pending_verification':
    default:
      return {
        label: 'Pending',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
  }
}
