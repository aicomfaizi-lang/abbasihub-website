import { resolveWebsiteName } from './websiteBranding';

export const OFFICIAL_SUPPORT_EMAIL = 'abbaskaghulam04@gmail.com';
export const DEFAULT_SUPPORT_PHONE = '03168703692';

const LEGACY_PLACEHOLDER_EMAILS = new Set([
  'support@abbasihub.pk',
  'support@abbasihub.com',
]);

/**
 * Returns the configured support email, automatically replacing legacy placeholder
 * defaults with the official Gmail support inbox.
 */
export function resolveSupportEmail(raw?: string | null): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned || LEGACY_PLACEHOLDER_EMAILS.has(cleaned.toLowerCase())) {
    return OFFICIAL_SUPPORT_EMAIL;
  }
  return cleaned;
}

/**
 * Normalizes a local Pakistani or international phone number into a safe wa.me URL.
 * Returns null if the number does not contain enough digits.
 */
export function buildWhatsAppSupportUrl(
  rawPhone?: string | null,
  message?: string,
  siteName?: string | null,
): string | null {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return null;

  let normalized = digits;
  if (digits.startsWith('00')) {
    normalized = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('03')) {
    normalized = `92${digits.slice(1)}`;
  } else if (digits.length === 10 && digits.startsWith('3')) {
    normalized = `92${digits}`;
  }

  const finalMessage =
    message && message.trim()
      ? message
      : `Hello ${resolveWebsiteName(siteName)} Support, I need help with my order.`;

  return `https://wa.me/${normalized}?text=${encodeURIComponent(finalMessage)}`;
}
