/**
 * Strict dual-wallet balance readers.
 * Buyer Wallet and Seller Wallet are ALWAYS kept separate and NEVER summed or transferred.
 */
export interface DualWalletUserFields {
  buyerWalletBalance?: number;
  walletBalance?: number;
  heldBalance?: number;
  sellerWalletBalance?: number;
  sellerHeldBalance?: number;
}

export function getBuyerWalletBalance(data?: DualWalletUserFields | null): number {
  if (!data) return 0;
  // Prefer dedicated buyerWalletBalance; only read legacy walletBalance if buyerWalletBalance has never been initialized.
  const raw =
    data.buyerWalletBalance !== undefined ? Number(data.buyerWalletBalance) : Number(data.walletBalance);
  return Number.isFinite(raw) ? Math.max(0, raw) : 0;
}

export function getBuyerHeldBalance(data?: DualWalletUserFields | null): number {
  if (!data) return 0;
  const raw = Number(data.heldBalance);
  return Number.isFinite(raw) ? Math.max(0, raw) : 0;
}

export function getSellerWalletBalance(data?: DualWalletUserFields | null): number {
  if (!data) return 0;
  const raw = Number(data.sellerWalletBalance);
  return Number.isFinite(raw) ? Math.max(0, raw) : 0;
}

export function getSellerHeldBalance(data?: DualWalletUserFields | null): number {
  if (!data) return 0;
  const raw = Number(data.sellerHeldBalance);
  return Number.isFinite(raw) ? Math.max(0, raw) : 0;
}
