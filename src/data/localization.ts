export type CurrencyCode =
  | 'PKR' | 'USD' | 'EUR' | 'GBP' | 'AED'
  | 'SAR' | 'INR' | 'CNY' | 'JPY' | 'KRW'
  | 'TRY' | 'CAD' | 'AUD' | 'NZD' | 'CHF'
  | 'BRL' | 'RUB' | 'IDR' | 'MYR' | 'THB'
  | 'VND' | 'BDT' | 'PHP' | 'SEK' | 'NOK'
  | 'DKK' | 'PLN' | 'RON' | 'UAH' | 'QAR';

export type LanguageCode =
  | 'EN' | 'UR' | 'SD' | 'BAL' | 'PA' | 'SKR' | 'AR' | 'ZH' | 'HI'
  | 'ES' | 'FR' | 'DE' | 'PT' | 'RU'
  | 'JA' | 'KO' | 'TR' | 'IT' | 'NL'
  | 'PL' | 'ID' | 'MS' | 'TH' | 'VI'
  | 'BN' | 'FA' | 'SV' | 'NO' | 'DA'
  | 'FI' | 'EL' | 'RO' | 'UK' | 'FIL';

export type CountryCode =
  | 'PK' | 'US' | 'GB' | 'AE' | 'EU' | 'SA'
  | 'IN' | 'CN' | 'JP' | 'KR' | 'TR'
  | 'DE' | 'FR' | 'ES' | 'IT' | 'NL'
  | 'CA' | 'AU' | 'NZ' | 'CH' | 'BR'
  | 'RU' | 'ID' | 'MY' | 'TH' | 'VN'
  | 'BD' | 'PH' | 'SE' | 'NO' | 'QA';

export interface LanguageMeta {
  code: LanguageCode;
  name: string;
  nativeName: string;
  flag: string;
  rtl?: boolean;
  defaultCurrency: CurrencyCode;
  defaultCountry: CountryCode;
}

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  name: string;
  flag: string;
  rateFromPKR: number;
  decimals: number;
}

export interface CountryMeta {
  code: CountryCode;
  name: string;
  flag: string;
  currency: CurrencyCode;
  language: LanguageCode;
  timezones: string[];
}

export const LANGUAGES: LanguageMeta[] = [
  { code: 'EN', name: 'English', nativeName: 'English', flag: '🇺🇸', defaultCurrency: 'USD', defaultCountry: 'US' },
  { code: 'UR', name: 'Urdu', nativeName: 'اردو', flag: '🇵🇰', rtl: true, defaultCurrency: 'PKR', defaultCountry: 'PK' },
  { code: 'SD', name: 'Sindhi', nativeName: 'سنڌي', flag: '🇵🇰', rtl: true, defaultCurrency: 'PKR', defaultCountry: 'PK' },
  { code: 'BAL', name: 'Balochi', nativeName: 'بلوچی', flag: '🇵🇰', rtl: true, defaultCurrency: 'PKR', defaultCountry: 'PK' },
  { code: 'PA', name: 'Punjabi', nativeName: 'پنجابی', flag: '🇵🇰', rtl: true, defaultCurrency: 'PKR', defaultCountry: 'PK' },
  { code: 'SKR', name: 'Saraiki', nativeName: 'سرائیکی', flag: '🇵🇰', rtl: true, defaultCurrency: 'PKR', defaultCountry: 'PK' },
  { code: 'AR', name: 'Arabic', nativeName: 'العربية', flag: '🇸🇦', rtl: true, defaultCurrency: 'SAR', defaultCountry: 'SA' },
  { code: 'ZH', name: 'Chinese', nativeName: '中文', flag: '🇨🇳', defaultCurrency: 'CNY', defaultCountry: 'CN' },
  { code: 'HI', name: 'Hindi', nativeName: 'हिन्दी', flag: '🇮🇳', defaultCurrency: 'INR', defaultCountry: 'IN' },
  { code: 'ES', name: 'Spanish', nativeName: 'Español', flag: '🇪🇸', defaultCurrency: 'EUR', defaultCountry: 'ES' },
  { code: 'FR', name: 'French', nativeName: 'Français', flag: '🇫🇷', defaultCurrency: 'EUR', defaultCountry: 'FR' },
  { code: 'DE', name: 'German', nativeName: 'Deutsch', flag: '🇩🇪', defaultCurrency: 'EUR', defaultCountry: 'DE' },
  { code: 'PT', name: 'Portuguese', nativeName: 'Português', flag: '🇧🇷', defaultCurrency: 'BRL', defaultCountry: 'BR' },
  { code: 'RU', name: 'Russian', nativeName: 'Русский', flag: '🇷🇺', defaultCurrency: 'RUB', defaultCountry: 'RU' },
  { code: 'JA', name: 'Japanese', nativeName: '日本語', flag: '🇯🇵', defaultCurrency: 'JPY', defaultCountry: 'JP' },
  { code: 'KO', name: 'Korean', nativeName: '한국어', flag: '🇰🇷', defaultCurrency: 'KRW', defaultCountry: 'KR' },
  { code: 'TR', name: 'Turkish', nativeName: 'Türkçe', flag: '🇹🇷', defaultCurrency: 'TRY', defaultCountry: 'TR' },
  { code: 'IT', name: 'Italian', nativeName: 'Italiano', flag: '🇮🇹', defaultCurrency: 'EUR', defaultCountry: 'IT' },
  { code: 'NL', name: 'Dutch', nativeName: 'Nederlands', flag: '🇳🇱', defaultCurrency: 'EUR', defaultCountry: 'NL' },
  { code: 'PL', name: 'Polish', nativeName: 'Polski', flag: '🇵🇱', defaultCurrency: 'PLN', defaultCountry: 'DE' },
  { code: 'ID', name: 'Indonesian', nativeName: 'Bahasa Indonesia', flag: '🇮🇩', defaultCurrency: 'IDR', defaultCountry: 'ID' },
  { code: 'MS', name: 'Malay', nativeName: 'Bahasa Melayu', flag: '🇲🇾', defaultCurrency: 'MYR', defaultCountry: 'MY' },
  { code: 'TH', name: 'Thai', nativeName: 'ไทย', flag: '🇹🇭', defaultCurrency: 'THB', defaultCountry: 'TH' },
  { code: 'VI', name: 'Vietnamese', nativeName: 'Tiếng Việt', flag: '🇻🇳', defaultCurrency: 'VND', defaultCountry: 'VN' },
  { code: 'BN', name: 'Bengali', nativeName: 'বাংলা', flag: '🇧🇩', defaultCurrency: 'BDT', defaultCountry: 'BD' },
  { code: 'FA', name: 'Persian', nativeName: 'فارسی', flag: '🇮🇷', rtl: true, defaultCurrency: 'USD', defaultCountry: 'AE' },
  { code: 'SV', name: 'Swedish', nativeName: 'Svenska', flag: '🇸🇪', defaultCurrency: 'SEK', defaultCountry: 'SE' },
  { code: 'NO', name: 'Norwegian', nativeName: 'Norsk', flag: '🇳🇴', defaultCurrency: 'NOK', defaultCountry: 'NO' },
  { code: 'DA', name: 'Danish', nativeName: 'Dansk', flag: '🇩🇰', defaultCurrency: 'DKK', defaultCountry: 'DE' },
  { code: 'FI', name: 'Finnish', nativeName: 'Suomi', flag: '🇫🇮', defaultCurrency: 'EUR', defaultCountry: 'SE' },
  { code: 'EL', name: 'Greek', nativeName: 'Ελληνικά', flag: '🇬🇷', defaultCurrency: 'EUR', defaultCountry: 'IT' },
  { code: 'RO', name: 'Romanian', nativeName: 'Română', flag: '🇷🇴', defaultCurrency: 'RON', defaultCountry: 'DE' },
  { code: 'UK', name: 'Ukrainian', nativeName: 'Українська', flag: '🇺🇦', defaultCurrency: 'UAH', defaultCountry: 'RU' },
  { code: 'FIL', name: 'Filipino', nativeName: 'Filipino', flag: '🇵🇭', defaultCurrency: 'PHP', defaultCountry: 'PH' },
];

export const CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  PKR: { code: 'PKR', symbol: 'PKR', name: 'Pakistani Rupee', flag: '🇵🇰', rateFromPKR: 1, decimals: 0 },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', flag: '🇺🇸', rateFromPKR: 0.0036, decimals: 2 },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', flag: '🇪🇺', rateFromPKR: 0.0033, decimals: 2 },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', flag: '🇬🇧', rateFromPKR: 0.0028, decimals: 2 },
  AED: { code: 'AED', symbol: 'AED', name: 'UAE Dirham', flag: '🇦🇪', rateFromPKR: 0.0132, decimals: 2 },
  SAR: { code: 'SAR', symbol: 'SAR', name: 'Saudi Riyal', flag: '🇸🇦', rateFromPKR: 0.0135, decimals: 2 },
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee', flag: '🇮🇳', rateFromPKR: 0.30, decimals: 2 },
  CNY: { code: 'CNY', symbol: '¥', name: 'Chinese Yuan', flag: '🇨🇳', rateFromPKR: 0.026, decimals: 2 },
  JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen', flag: '🇯🇵', rateFromPKR: 0.54, decimals: 0 },
  KRW: { code: 'KRW', symbol: '₩', name: 'South Korean Won', flag: '🇰🇷', rateFromPKR: 4.95, decimals: 0 },
  TRY: { code: 'TRY', symbol: '₺', name: 'Turkish Lira', flag: '🇹🇷', rateFromPKR: 0.125, decimals: 2 },
  CAD: { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar', flag: '🇨🇦', rateFromPKR: 0.0050, decimals: 2 },
  AUD: { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', flag: '🇦🇺', rateFromPKR: 0.0055, decimals: 2 },
  NZD: { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar', flag: '🇳🇿', rateFromPKR: 0.0060, decimals: 2 },
  CHF: { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', flag: '🇨🇭', rateFromPKR: 0.0032, decimals: 2 },
  BRL: { code: 'BRL', symbol: 'R$', name: 'Brazilian Real', flag: '🇧🇷', rateFromPKR: 0.0205, decimals: 2 },
  RUB: { code: 'RUB', symbol: '₽', name: 'Russian Ruble', flag: '🇷🇺', rateFromPKR: 0.35, decimals: 0 },
  IDR: { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah', flag: '🇮🇩', rateFromPKR: 57, decimals: 0 },
  MYR: { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', flag: '🇲🇾', rateFromPKR: 0.016, decimals: 2 },
  THB: { code: 'THB', symbol: '฿', name: 'Thai Baht', flag: '🇹🇭', rateFromPKR: 0.125, decimals: 2 },
  VND: { code: 'VND', symbol: '₫', name: 'Vietnamese Dong', flag: '🇻🇳', rateFromPKR: 91, decimals: 0 },
  BDT: { code: 'BDT', symbol: '৳', name: 'Bangladeshi Taka', flag: '🇧🇩', rateFromPKR: 0.43, decimals: 0 },
  PHP: { code: 'PHP', symbol: '₱', name: 'Philippine Peso', flag: '🇵🇭', rateFromPKR: 0.21, decimals: 2 },
  SEK: { code: 'SEK', symbol: 'kr', name: 'Swedish Krona', flag: '🇸🇪', rateFromPKR: 0.038, decimals: 2 },
  NOK: { code: 'NOK', symbol: 'kr', name: 'Norwegian Krone', flag: '🇳🇴', rateFromPKR: 0.039, decimals: 2 },
  DKK: { code: 'DKK', symbol: 'kr', name: 'Danish Krone', flag: '🇩🇰', rateFromPKR: 0.025, decimals: 2 },
  PLN: { code: 'PLN', symbol: 'zł', name: 'Polish Złoty', flag: '🇵🇱', rateFromPKR: 0.0145, decimals: 2 },
  RON: { code: 'RON', symbol: 'lei', name: 'Romanian Leu', flag: '🇷🇴', rateFromPKR: 0.0165, decimals: 2 },
  UAH: { code: 'UAH', symbol: '₴', name: 'Ukrainian Hryvnia', flag: '🇺🇦', rateFromPKR: 0.148, decimals: 2 },
  QAR: { code: 'QAR', symbol: 'QAR', name: 'Qatari Riyal', flag: '🇶🇦', rateFromPKR: 0.0131, decimals: 2 },
};

export const CURRENCY_LIST: CurrencyMeta[] = Object.values(CURRENCIES);

export const COUNTRIES: CountryMeta[] = [
  { code: 'PK', name: 'Pakistan', flag: '🇵🇰', currency: 'PKR', language: 'UR', timezones: ['Asia/Karachi'] },
  { code: 'US', name: 'United States', flag: '🇺🇸', currency: 'USD', language: 'EN', timezones: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Phoenix'] },
  { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪', currency: 'AED', language: 'AR', timezones: ['Asia/Dubai'] },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧', currency: 'GBP', language: 'EN', timezones: ['Europe/London'] },
  { code: 'EU', name: 'Europe (Eurozone)', flag: '🇪🇺', currency: 'EUR', language: 'EN', timezones: ['Europe/Brussels', 'Europe/Vienna', 'Europe/Dublin', 'Europe/Lisbon'] },
  { code: 'SA', name: 'Saudi Arabia', flag: '🇸🇦', currency: 'SAR', language: 'AR', timezones: ['Asia/Riyadh'] },
  { code: 'QA', name: 'Qatar', flag: '🇶🇦', currency: 'QAR', language: 'AR', timezones: ['Asia/Qatar'] },
  { code: 'IN', name: 'India', flag: '🇮🇳', currency: 'INR', language: 'HI', timezones: ['Asia/Kolkata', 'Asia/Calcutta'] },
  { code: 'CN', name: 'China', flag: '🇨🇳', currency: 'CNY', language: 'ZH', timezones: ['Asia/Shanghai', 'Asia/Chongqing'] },
  { code: 'JP', name: 'Japan', flag: '🇯🇵', currency: 'JPY', language: 'JA', timezones: ['Asia/Tokyo'] },
  { code: 'KR', name: 'South Korea', flag: '🇰🇷', currency: 'KRW', language: 'KO', timezones: ['Asia/Seoul'] },
  { code: 'TR', name: 'Turkey', flag: '🇹🇷', currency: 'TRY', language: 'TR', timezones: ['Europe/Istanbul'] },
  { code: 'DE', name: 'Germany', flag: '🇩🇪', currency: 'EUR', language: 'DE', timezones: ['Europe/Berlin'] },
  { code: 'FR', name: 'France', flag: '🇫🇷', currency: 'EUR', language: 'FR', timezones: ['Europe/Paris'] },
  { code: 'ES', name: 'Spain', flag: '🇪🇸', currency: 'EUR', language: 'ES', timezones: ['Europe/Madrid'] },
  { code: 'IT', name: 'Italy', flag: '🇮🇹', currency: 'EUR', language: 'IT', timezones: ['Europe/Rome'] },
  { code: 'NL', name: 'Netherlands', flag: '🇳🇱', currency: 'EUR', language: 'NL', timezones: ['Europe/Amsterdam'] },
  { code: 'CA', name: 'Canada', flag: '🇨🇦', currency: 'CAD', language: 'EN', timezones: ['America/Toronto', 'America/Vancouver', 'America/Edmonton'] },
  { code: 'AU', name: 'Australia', flag: '🇦🇺', currency: 'AUD', language: 'EN', timezones: ['Australia/Sydney', 'Australia/Melbourne', 'Australia/Perth', 'Australia/Brisbane'] },
  { code: 'NZ', name: 'New Zealand', flag: '🇳🇿', currency: 'NZD', language: 'EN', timezones: ['Pacific/Auckland'] },
  { code: 'CH', name: 'Switzerland', flag: '🇨🇭', currency: 'CHF', language: 'DE', timezones: ['Europe/Zurich'] },
  { code: 'BR', name: 'Brazil', flag: '🇧🇷', currency: 'BRL', language: 'PT', timezones: ['America/Sao_Paulo', 'America/Rio_Branco'] },
  { code: 'RU', name: 'Russia', flag: '🇷🇺', currency: 'RUB', language: 'RU', timezones: ['Europe/Moscow', 'Asia/Novosibirsk'] },
  { code: 'ID', name: 'Indonesia', flag: '🇮🇩', currency: 'IDR', language: 'ID', timezones: ['Asia/Jakarta', 'Asia/Makassar'] },
  { code: 'MY', name: 'Malaysia', flag: '🇲🇾', currency: 'MYR', language: 'MS', timezones: ['Asia/Kuala_Lumpur'] },
  { code: 'TH', name: 'Thailand', flag: '🇹🇭', currency: 'THB', language: 'TH', timezones: ['Asia/Bangkok'] },
  { code: 'VN', name: 'Vietnam', flag: '🇻🇳', currency: 'VND', language: 'VI', timezones: ['Asia/Ho_Chi_Minh'] },
  { code: 'BD', name: 'Bangladesh', flag: '🇧🇩', currency: 'BDT', language: 'BN', timezones: ['Asia/Dhaka'] },
  { code: 'PH', name: 'Philippines', flag: '🇵🇭', currency: 'PHP', language: 'FIL', timezones: ['Asia/Manila'] },
  { code: 'SE', name: 'Sweden', flag: '🇸🇪', currency: 'SEK', language: 'SV', timezones: ['Europe/Stockholm'] },
  { code: 'NO', name: 'Norway', flag: '🇳🇴', currency: 'NOK', language: 'NO', timezones: ['Europe/Oslo'] },
];

export function formatLocalizedPrice(amountPKR: number, currency: CurrencyCode = 'PKR'): string {
  const cfg = CURRENCIES[currency] || CURRENCIES.PKR;
  const converted = currency === 'PKR' ? amountPKR : amountPKR * cfg.rateFromPKR;
  const formatted = converted.toLocaleString('en-US', {
    minimumFractionDigits: cfg.decimals,
    maximumFractionDigits: cfg.decimals,
  });
  if (['$', '€', '£', '₹', '¥', '₩', '₺', '₽', '฿', '₫', '৳', '₱', '₴'].includes(cfg.symbol)) {
    return `${cfg.symbol}${formatted}`;
  }
  return `${cfg.symbol} ${formatted}`;
}

export function detectVisitorLocale(): {
  country: CountryCode;
  currency: CurrencyCode;
  language: LanguageCode;
  detectedBy: string;
} {
  // 1. Check timezone first (most reliable for physical country)
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz) {
      const match = COUNTRIES.find((c) => c.timezones.some((t) => tz === t || tz.startsWith(t.split('/')[0] + '/' + t.split('/')[1])));
      if (match) {
        return {
          country: match.code,
          currency: match.currency,
          language: match.code === 'PK' ? 'EN' : match.language,
          detectedBy: tz,
        };
      }
    }
  } catch {
    // ignore Intl error
  }

  // 2. Fallback to browser language region subtag
  try {
    const navLangs = navigator.languages || [navigator.language];
    for (const raw of navLangs) {
      const parts = raw.split('-');
      const region = parts[1]?.toUpperCase() as CountryCode | undefined;
      if (region) {
        const match = COUNTRIES.find((c) => c.code === region);
        if (match) {
          return {
            country: match.code,
            currency: match.currency,
            language: match.code === 'PK' ? 'EN' : match.language,
            detectedBy: raw,
          };
        }
      }
    }
  } catch {
    // ignore navigator error
  }

  // 3. Default to Pakistan / PKR / EN
  return { country: 'PK', currency: 'PKR', language: 'EN', detectedBy: 'default' };
}

export function isRtlLanguage(lang: LanguageCode): boolean {
  return Boolean(LANGUAGES.find((l) => l.code === lang)?.rtl);
}
