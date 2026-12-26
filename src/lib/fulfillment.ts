import { FulfillmentMode } from '../types/marketplace';
import { resolveWebsiteName } from './websiteBranding';

export const FBA_STORAGE_KEY = 'abbasihub_fba_enabled';
export const FBA_DISABLED_MESSAGE = 'AbbasiHub Fulfilled is currently disabled by Admin';

export function getFbaDisabledMessage(siteName?: string | null): string {
  return `${resolveWebsiteName(siteName)} Fulfilled is currently disabled by Admin`;
}

export function normalizeFulfillmentMode(mode?: string | null): FulfillmentMode {
  return String(mode || '').toUpperCase() === 'FBA' ? 'FBA' : 'FBM';
}

/**
 * Resolves the active fulfillment mode while strictly respecting the global
 * Admin FBA lock control. When FBA is OFF (default), all products and orders
 * behave as Seller Fulfilled (FBM).
 */
export function resolveEffectiveFulfillmentMode(
  mode?: string | null,
  fbaEnabled = false,
): FulfillmentMode {
  if (!fbaEnabled) return 'FBM';
  return normalizeFulfillmentMode(mode);
}

export function getFulfillmentBadgeMeta(
  mode?: string | null,
  fbaEnabled = false,
  siteName?: string | null,
): {
  mode: FulfillmentMode;
  label: string;
  shortLabel: 'FBM' | 'FBA';
  className: string;
  isAbbasiHubFulfilled: boolean;
} {
  const effectiveMode = resolveEffectiveFulfillmentMode(mode, fbaEnabled);
  if (effectiveMode === 'FBA') {
    return {
      mode: 'FBA',
      label: `${resolveWebsiteName(siteName)} Fulfilled`,
      shortLabel: 'FBA',
      className: 'bg-blue-50 text-[#0B5ED7] border-blue-200',
      isAbbasiHubFulfilled: true,
    };
  }
  return {
    mode: 'FBM',
    label: 'Seller Fulfilled',
    shortLabel: 'FBM',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
    isAbbasiHubFulfilled: false,
  };
}

export interface FulfillmentWalletPolicy {
  effectiveMode: FulfillmentMode;
  collectedByAdmin: boolean;
  platformHandlesPayment: boolean;
  settlementSource: 'seller_cod' | 'admin_escrow' | 'abbasihub_fba_escrow';
  walletTransactionMethod: 'cod' | 'escrow' | 'fba_escrow';
  releaseAmountToSeller: number;
  releaseTrigger: 'delivered' | 'delivered_or_seller_marked_paid';
}

/**
 * Computes wallet settlement behavior for both FBM and FBA modes.
 * FBA wallet logic is ready here but ONLY activates when Admin enables FBA.
 */
export function getFulfillmentWalletPolicy(params: {
  fulfillmentMode?: string | null;
  fbaEnabled: boolean;
  paymentMethod?: string | null;
  sellerNetAmount: number;
}): FulfillmentWalletPolicy {
  const effectiveMode = resolveEffectiveFulfillmentMode(params.fulfillmentMode, params.fbaEnabled);
  const payment = String(params.paymentMethod || 'cod').toLowerCase();
  const isCod = payment === 'cod';
  const netAmt = Math.max(0, Math.round((Number(params.sellerNetAmount) || 0) * 100) / 100);

  if (effectiveMode === 'FBA') {
    return {
      effectiveMode: 'FBA',
      collectedByAdmin: true,
      platformHandlesPayment: true,
      settlementSource: 'abbasihub_fba_escrow',
      walletTransactionMethod: 'fba_escrow',
      releaseAmountToSeller: netAmt,
      releaseTrigger: 'delivered',
    };
  }

  return {
    effectiveMode: 'FBM',
    collectedByAdmin: !isCod,
    platformHandlesPayment: !isCod,
    settlementSource: isCod ? 'seller_cod' : 'admin_escrow',
    walletTransactionMethod: isCod ? 'cod' : 'escrow',
    releaseAmountToSeller: netAmt,
    releaseTrigger: isCod ? 'delivered_or_seller_marked_paid' : 'delivered',
  };
}
