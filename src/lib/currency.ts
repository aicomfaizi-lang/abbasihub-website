import { COUNTRIES, CURRENCIES, CountryCode, CurrencyCode } from '../data/localization';

/**
 * Exchange rates map: how many PKR equal 1 unit of the given currency.
 * Example: USD: 278 means 1 USD = 278 PKR.
 * Conversion formula: Display Price = Base Price in PKR / Rate.
 * Always store canonical financial amounts in PKR in Firestore.
 */
export type CurrencyRatesMap = Record<string, number>;

export const DEFAULT_CURRENCY_RATES: CurrencyRatesMap = {
  PKR: 1,
  USD: 278,
  AED: 75,
  EUR: 300,
  GBP: 350,
  SAR: 74,
  INR: 3.35,
  CNY: 38.5,
  JPY: 1.85,
  KRW: 0.2,
  TRY: 8,
  CAD: 200,
  AUD: 182,
  NZD: 167,
  CHF: 312,
  BRL: 49,
  RUB: 2.86,
  IDR: 0.0175,
  MYR: 62.5,
  THB: 8,
  VND: 0.011,
  BDT: 2.33,
  PHP: 4.76,
  SEK: 26.3,
  NOK: 25.6,
  DKK: 40,
  PLN: 69,
  RON: 60.6,
  UAH: 6.75,
  QAR: 76.3,
};

/** Major currencies surfaced prominently in Admin Currency Rates editor */
export const EDITABLE_CURRENCY_CODES: CurrencyCode[] = [
  'USD',
  'AED',
  'EUR',
  'GBP',
  'SAR',
  'INR',
  'QAR',
  'TRY',
  'CNY',
  'CAD',
  'AUD',
  'MYR',
  'BDT',
];

let liveRates: CurrencyRatesMap = { ...DEFAULT_CURRENCY_RATES };

export function sanitizeCurrencyRates(raw?: Partial<CurrencyRatesMap> | null): CurrencyRatesMap {
  const merged: CurrencyRatesMap = { ...DEFAULT_CURRENCY_RATES };
  if (raw && typeof raw === 'object') {
    for (const [key, val] of Object.entries(raw)) {
      const code = key.toUpperCase();
      if (code === 'PKR') continue;
      const num = Number(val);
      if (Number.isFinite(num) && num > 0 && num < 1000000) {
        merged[code] = num;
      }
    }
  }
  merged.PKR = 1;
  return merged;
}

export function setLiveCurrencyRates(next: CurrencyRatesMap): void {
  liveRates = sanitizeCurrencyRates(next);
}

export function getLiveCurrencyRates(): CurrencyRatesMap {
  return liveRates;
}

export function getRateForCurrency(
  currency: CurrencyCode,
  rates: CurrencyRatesMap = liveRates,
): number {
  if (currency === 'PKR') return 1;
  const r = Number(rates[currency]);
  if (Number.isFinite(r) && r > 0) return r;
  const def = Number(DEFAULT_CURRENCY_RATES[currency]);
  if (Number.isFinite(def) && def > 0) return def;
  const meta = CURRENCIES[currency];
  if (meta && meta.rateFromPKR > 0) return 1 / meta.rateFromPKR;
  return 1;
}

/** Formula: Display Price = Base Price in PKR / Rate */
export function convertFromPKR(
  amountPKR: number,
  currency: CurrencyCode = 'PKR',
  rates: CurrencyRatesMap = liveRates,
): number {
  const base = Number(amountPKR);
  if (!Number.isFinite(base)) return 0;
  if (currency === 'PKR') return base;
  const rate = getRateForCurrency(currency, rates);
  return base / rate;
}

/** Convert user-entered amount in selected currency back to canonical PKR integer. */
export function convertToPKR(
  displayAmount: number,
  currency: CurrencyCode = 'PKR',
  rates: CurrencyRatesMap = liveRates,
): number {
  const val = Number(displayAmount);
  if (!Number.isFinite(val) || val <= 0) return 0;
  if (currency === 'PKR') return Math.round(val);
  const rate = getRateForCurrency(currency, rates);
  return Math.max(1, Math.round(val * rate));
}

export function getCurrencyDecimals(currency: CurrencyCode): number {
  if (currency === 'PKR') return 0;
  const meta = CURRENCIES[currency];
  return meta ? meta.decimals : 2;
}

export function formatMoneyValue(
  displayAmount: number,
  currency: CurrencyCode = 'PKR',
  forceDecimals?: number,
): string {
  const meta = CURRENCIES[currency] || CURRENCIES.PKR;
  const decimals = forceDecimals !== undefined ? forceDecimals : meta.decimals;
  const safeVal = Number.isFinite(displayAmount) ? displayAmount : 0;
  const formatted = safeVal.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  // Tight formatting for single-char symbols ($0.72, €0.65, £0.57, ₹10.00), spaced for code symbols (PKR 200, AED 2.65)
  if (['$', '€', '£', '₹', '¥', '₩', '₺', '₽', '฿', '₫', '৳', '₱', '₴'].includes(meta.symbol)) {
    return `${meta.symbol}${formatted}`;
  }
  return `${meta.symbol} ${formatted}`;
}

/** Primary live money formatter: converts PKR base price to selected currency using live rates. */
export function formatMoney(
  amountPKR: number,
  currency: CurrencyCode = 'PKR',
  rates: CurrencyRatesMap = liveRates,
): string {
  const converted = convertFromPKR(amountPKR, currency, rates);
  return formatMoneyValue(converted, currency);
}

/**
 * Formats quick deposit/withdraw buttons cleanly from canonical PKR amounts.
 * Ensures tiny amounts like 1 PKR in USD show at least $0.01 instead of $0.00.
 */
export function formatQuickButtonAmount(
  amountPKR: number,
  currency: CurrencyCode = 'PKR',
  rates: CurrencyRatesMap = liveRates,
): string {
  if (currency === 'PKR') {
    return `PKR ${amountPKR.toLocaleString('en-US')}`;
  }
  const raw = convertFromPKR(amountPKR, currency, rates);
  const decimals = getCurrencyDecimals(currency);
  const floored = decimals === 2 && raw > 0 && raw < 0.01 ? 0.01 : raw;
  return formatMoneyValue(floored, currency, decimals);
}

/** Returns minimum valid user input value in selected currency corresponding to 1 PKR. */
export function getMinInputForCurrency(
  currency: CurrencyCode = 'PKR',
  rates: CurrencyRatesMap = liveRates,
): number {
  if (currency === 'PKR') return 1;
  const raw = convertFromPKR(1, currency, rates);
  const decimals = getCurrencyDecimals(currency);
  const minUnit = decimals === 0 ? 1 : 0.01;
  return Math.max(minUnit, Number(raw.toFixed(decimals)));
}

/** Admin helper: e.g. "PKR 278 (User paid $1.00)" when paid in a non-PKR currency. */
export function formatAdminDualAmount(
  amountPKR: number,
  displayCurrency?: string,
  displayAmount?: number,
): string {
  const pkrLabel = `PKR ${Math.round(Number(amountPKR) || 0).toLocaleString('en-US')}`;
  if (
    displayCurrency &&
    displayCurrency.toUpperCase() !== 'PKR' &&
    typeof displayAmount === 'number' &&
    Number.isFinite(displayAmount) &&
    displayAmount > 0 &&
    displayCurrency.toUpperCase() in CURRENCIES
  ) {
    const code = displayCurrency.toUpperCase() as CurrencyCode;
    return `${pkrLabel} (User paid ${formatMoneyValue(displayAmount, code)})`;
  }
  return pkrLabel;
}

/**
 * Non-blocking country & currency auto-detection for first-time visitors.
 * 1) Checks timezone & browser region immediately (0ms).
 * 2) Optional lightweight IP lookup in background to refine country/currency.
 */
export function detectLocaleSync(): {
  country: CountryCode;
  currency: CurrencyCode;
  source: string;
} {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz) {
      const tzMatch = COUNTRIES.find((c) =>
        c.timezones.some((t) => {
          if (tz === t) return true;
          const parts = t.split('/');
          return parts.length >= 2 && tz.startsWith(`${parts[0]}/${parts[1]}`);
        }),
      );
      if (tzMatch) {
        return { country: tzMatch.code, currency: tzMatch.currency, source: tz };
      }
    }
  } catch {
    // ignore Intl error
  }

  try {
    const navLangs = typeof navigator !== 'undefined' ? navigator.languages || [navigator.language] : [];
    for (const raw of navLangs) {
      const region = raw.split('-')[1]?.toUpperCase();
      if (region) {
        const match = COUNTRIES.find((c) => c.code === region);
        if (match) {
          return { country: match.code, currency: match.currency, source: raw };
        }
      }
    }
  } catch {
    // ignore navigator error
  }

  return { country: 'PK', currency: 'PKR', source: 'default' };
}

export async function detectCountryByIP(): Promise<{
  country: CountryCode;
  currency: CurrencyCode;
  countryName?: string;
} | null> {
  if (typeof fetch === 'undefined') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const resp = await fetch('https://ipapi.co/json/', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    const data = (await resp.json().catch(() => null)) as {
      country_code?: string;
      currency?: string;
      country_name?: string;
    } | null;
    const countryCode = (data?.country_code || '').toUpperCase() as CountryCode;
    const rawCurrency = (data?.currency || '').toUpperCase() as CurrencyCode;

    const matchedCountry = COUNTRIES.find((c) => c.code === countryCode);
    if (matchedCountry) {
      return {
        country: matchedCountry.code,
        currency: matchedCountry.currency,
        countryName: data?.country_name || matchedCountry.name,
      };
    }
    if (rawCurrency && rawCurrency in CURRENCIES) {
      return {
        country: 'US',
        currency: rawCurrency,
        countryName: data?.country_name,
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
