export const DEFAULT_WEBSITE_NAME = 'ABBASIHUB';
export const DEFAULT_WEBSITE_TAGLINE = 'Everything You Need, All in One Place';

export const WEBSITE_BRAND_STORAGE_KEY = 'abbasihub_website_name_v1';
export const WEBSITE_TAGLINE_STORAGE_KEY = 'abbasihub_website_tagline_v1';

/**
 * Resolves a dynamic website display name, always falling back to "ABBASIHUB"
 * when settings have not loaded yet or when the stored value is empty.
 */
export function resolveWebsiteName(raw?: string | null): string {
  const cleaned = String(raw ?? '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned || DEFAULT_WEBSITE_NAME;
}

/**
 * Resolves an optional website tagline (returns empty string if explicitly cleared,
 * or default tagline when undefined/null).
 */
export function resolveWebsiteTagline(raw?: string | null): string {
  if (raw === undefined || raw === null) return DEFAULT_WEBSITE_TAGLINE;
  return String(raw)
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

/**
 * Extracts the first visible alphanumeric initial of the website name
 * (e.g. "FAIZI Mart" -> "F", "ABBASIHUB" -> "A").
 */
export function getWebsiteInitial(rawName?: string | null): string {
  const resolved = resolveWebsiteName(rawName);
  const match = resolved.match(/[A-Za-z0-9]/);
  return (match ? match[0] : resolved.charAt(0) || 'A').toUpperCase();
}

/**
 * Replaces user-visible occurrences of "ABBASIHUB", "AbbasiHub", and "Abbasi Hub"
 * with the live website name while preserving domains (abbasihub.pk), emails,
 * URLs, and internal identifiers (e.g. abbasihub_direct).
 */
export function replaceBrandDisplayName(text: string, rawSiteName?: string | null): string {
  if (!text) return text;
  const siteName = resolveWebsiteName(rawSiteName);
  if (siteName === DEFAULT_WEBSITE_NAME) {
    return text.replace(
      /(?<![A-Za-z0-9._@/-])(?:ABBASIHUB|ABBASI\s+HUB)(?![A-Za-z0-9._@-])/gi,
      (match) => (match === 'AbbasiHub' ? siteName : match === 'ABBASIHUB' ? siteName : siteName),
    );
  }
  return text.replace(
    /(?<![A-Za-z0-9._@/-])(?:ABBASIHUB|ABBASI\s+HUB)(?![A-Za-z0-9._@-])/gi,
    siteName,
  );
}

/**
 * Generates an inline SVG data URL for the browser favicon displaying
 * the dynamic initial letter of the active Website Name.
 */
export function buildInitialFaviconDataUrl(
  rawName?: string | null,
  mainColor = '#0B5ED7',
): string {
  const initial = getWebsiteInitial(rawName);
  const safeColor = /^#[0-9A-Fa-f]{3,8}$/.test(mainColor) ? mainColor : '#0B5ED7';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${safeColor}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="36" font-weight="800">${initial}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
