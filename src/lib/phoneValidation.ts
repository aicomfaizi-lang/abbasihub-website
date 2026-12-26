export interface PhoneCountryRule {
  iso: string;
  name: string;
  flag: string;
  dialCode: string;
  dialDigits: string;
  minLength: number;
  maxLength: number;
  mustStartWith?: string;
  placeholder: string;
}

export const DEFAULT_PHONE_COUNTRY_ISO = 'PK';

export const PHONE_COUNTRIES: PhoneCountryRule[] = [
  { iso: 'PK', name: 'Pakistan', flag: '🇵🇰', dialCode: '+92', dialDigits: '92', minLength: 10, maxLength: 10, mustStartWith: '3', placeholder: '3161234567' },
  { iso: 'IN', name: 'India', flag: '🇮🇳', dialCode: '+91', dialDigits: '91', minLength: 10, maxLength: 10, placeholder: '9876543210' },
  { iso: 'BD', name: 'Bangladesh', flag: '🇧🇩', dialCode: '+880', dialDigits: '880', minLength: 10, maxLength: 10, placeholder: '1712345678' },
  { iso: 'AE', name: 'United Arab Emirates', flag: '🇦🇪', dialCode: '+971', dialDigits: '971', minLength: 9, maxLength: 9, placeholder: '501234567' },
  { iso: 'SA', name: 'Saudi Arabia', flag: '🇸🇦', dialCode: '+966', dialDigits: '966', minLength: 9, maxLength: 9, placeholder: '501234567' },
  { iso: 'QA', name: 'Qatar', flag: '🇶🇦', dialCode: '+974', dialDigits: '974', minLength: 8, maxLength: 8, placeholder: '33123456' },
  { iso: 'KW', name: 'Kuwait', flag: '🇰🇼', dialCode: '+965', dialDigits: '965', minLength: 8, maxLength: 8, placeholder: '50123456' },
  { iso: 'OM', name: 'Oman', flag: '🇴🇲', dialCode: '+968', dialDigits: '968', minLength: 8, maxLength: 8, placeholder: '91234567' },
  { iso: 'GB', name: 'United Kingdom', flag: '🇬🇧', dialCode: '+44', dialDigits: '44', minLength: 10, maxLength: 10, placeholder: '7700900077' },
  { iso: 'US', name: 'United States', flag: '🇺🇸', dialCode: '+1', dialDigits: '1', minLength: 10, maxLength: 10, placeholder: '2122092834' },
  { iso: 'CA', name: 'Canada', flag: '🇨🇦', dialCode: '+1', dialDigits: '1', minLength: 10, maxLength: 10, placeholder: '4162040192' },
  { iso: 'TR', name: 'Turkey', flag: '🇹🇷', dialCode: '+90', dialDigits: '90', minLength: 10, maxLength: 10, placeholder: '5321234567' },
  { iso: 'MY', name: 'Malaysia', flag: '🇲🇾', dialCode: '+60', dialDigits: '60', minLength: 9, maxLength: 10, placeholder: '123456789' },
  { iso: 'ID', name: 'Indonesia', flag: '🇮🇩', dialCode: '+62', dialDigits: '62', minLength: 9, maxLength: 12, placeholder: '81234567890' },
  { iso: 'CN', name: 'China', flag: '🇨🇳', dialCode: '+86', dialDigits: '86', minLength: 11, maxLength: 11, placeholder: '13812345678' },
  { iso: 'DE', name: 'Germany', flag: '🇩🇪', dialCode: '+49', dialDigits: '49', minLength: 10, maxLength: 11, placeholder: '15112345678' },
  { iso: 'FR', name: 'France', flag: '🇫🇷', dialCode: '+33', dialDigits: '33', minLength: 9, maxLength: 9, placeholder: '612345678' },
  { iso: 'IT', name: 'Italy', flag: '🇮🇹', dialCode: '+39', dialDigits: '39', minLength: 9, maxLength: 10, placeholder: '3123456789' },
  { iso: 'ES', name: 'Spain', flag: '🇪🇸', dialCode: '+34', dialDigits: '34', minLength: 9, maxLength: 9, placeholder: '612345678' },
  { iso: 'NL', name: 'Netherlands', flag: '🇳🇱', dialCode: '+31', dialDigits: '31', minLength: 9, maxLength: 9, placeholder: '612345678' },
  { iso: 'CH', name: 'Switzerland', flag: '🇨🇭', dialCode: '+41', dialDigits: '41', minLength: 9, maxLength: 9, placeholder: '791234567' },
  { iso: 'SE', name: 'Sweden', flag: '🇸🇪', dialCode: '+46', dialDigits: '46', minLength: 9, maxLength: 9, placeholder: '701234567' },
  { iso: 'NO', name: 'Norway', flag: '🇳🇴', dialCode: '+47', dialDigits: '47', minLength: 8, maxLength: 8, placeholder: '41234567' },
  { iso: 'AU', name: 'Australia', flag: '🇦🇺', dialCode: '+61', dialDigits: '61', minLength: 9, maxLength: 9, placeholder: '412345678' },
  { iso: 'NZ', name: 'New Zealand', flag: '🇳🇿', dialCode: '+64', dialDigits: '64', minLength: 8, maxLength: 10, placeholder: '211234567' },
  { iso: 'JP', name: 'Japan', flag: '🇯🇵', dialCode: '+81', dialDigits: '81', minLength: 10, maxLength: 10, placeholder: '9012345678' },
  { iso: 'KR', name: 'South Korea', flag: '🇰🇷', dialCode: '+82', dialDigits: '82', minLength: 9, maxLength: 10, placeholder: '1012345678' },
  { iso: 'PH', name: 'Philippines', flag: '🇵🇭', dialCode: '+63', dialDigits: '63', minLength: 10, maxLength: 10, placeholder: '9171234567' },
  { iso: 'TH', name: 'Thailand', flag: '🇹🇭', dialCode: '+66', dialDigits: '66', minLength: 9, maxLength: 9, placeholder: '812345678' },
  { iso: 'BR', name: 'Brazil', flag: '🇧🇷', dialCode: '+55', dialDigits: '55', minLength: 10, maxLength: 11, placeholder: '11912345678' },
];

export const PK_PHONE_RE = /^(?:03\d{2}-?\d{7}|\+923\d{9}|923\d{9}|3\d{9})$/;
export const INTL_PHONE_RE = /^\+?[1-9]\d{6,14}$/;

const SYNTHETIC_US_555_RE =
  /^(?:\+?1[\s\-.()]*)?(?:\(?555\)?[\s\-.()]*\d{3}[\s\-.()]*\d{4}|(?:\(\d{3}\)|\d{3})[\s\-.()]*555[\s\-.()]*\d{4})$/;

const DIAL_CODE_SORTED = [...PHONE_COUNTRIES].sort(
  (a, b) => b.dialDigits.length - a.dialDigits.length,
);

export function getPhoneCountryByIso(iso?: string | null): PhoneCountryRule {
  const clean = String(iso || '').trim().toUpperCase();
  return PHONE_COUNTRIES.find((c) => c.iso === clean) || PHONE_COUNTRIES[0];
}

export function findPhoneCountryByNameOrCode(countryNameOrCode?: string | null): PhoneCountryRule | undefined {
  const clean = String(countryNameOrCode || '').trim().toLowerCase();
  if (!clean) return undefined;
  return PHONE_COUNTRIES.find(
    (c) =>
      c.iso.toLowerCase() === clean ||
      c.name.toLowerCase() === clean ||
      c.dialCode === clean ||
      c.dialDigits === clean,
  );
}

export function isPakistanCountry(countryNameOrCode?: string | null): boolean {
  const normalized = String(countryNameOrCode || '').trim().toLowerCase();
  return !normalized || normalized === 'pk' || normalized === 'pakistan' || normalized === '+92' || normalized === '92';
}

function matchDialRule(digitsWithoutPrefix: string, preferredIso?: string): PhoneCountryRule | undefined {
  const preferredRule = preferredIso ? getPhoneCountryByIso(preferredIso) : undefined;
  if (
    preferredRule &&
    digitsWithoutPrefix.startsWith(preferredRule.dialDigits) &&
    digitsWithoutPrefix.length > preferredRule.dialDigits.length
  ) {
    return preferredRule;
  }
  return DIAL_CODE_SORTED.find(
    (c) =>
      digitsWithoutPrefix.startsWith(c.dialDigits) &&
      digitsWithoutPrefix.length >= c.dialDigits.length,
  );
}

/**
 * Cleans user-typed or pasted phone input for the active country dropdown:
 * - Strips spaces, dashes, parentheses
 * - If input starts with `+` or `00` and includes a valid country code, auto-detects that country
 * - Strips leading country dial code and leading `0`s automatically (zero false errors on paste/typing)
 */
export function cleanNationalPhoneInput(
  rawInput: string,
  currentCountryIso: string = DEFAULT_PHONE_COUNTRY_ISO,
): { countryIso: string; nationalDigits: string } {
  const trimmed = String(rawInput || '').trim();
  const currentRule = getPhoneCountryByIso(currentCountryIso);
  if (!trimmed) {
    return { countryIso: currentRule.iso, nationalDigits: '' };
  }

  // Case 1: Explicit international prefix (+... or 00...)
  if (trimmed.startsWith('+') || /^00\d/.test(trimmed.replace(/[\s\-()]/g, ''))) {
    const rawDigits = trimmed.replace(/\D/g, '');
    const digitsNo00 = trimmed.startsWith('+') ? rawDigits : rawDigits.replace(/^00/, '');
    const matched = matchDialRule(digitsNo00, currentRule.iso);
    if (matched) {
      const remainder = digitsNo00.slice(matched.dialDigits.length).replace(/^0+/, '').slice(0, 15);
      return {
        countryIso: matched.iso,
        nationalDigits: remainder,
      };
    }
    return {
      countryIso: currentRule.iso,
      nationalDigits: digitsNo00.replace(/^0+/, '').slice(0, 15),
    };
  }

  // Case 2: Local or bare country-prefixed digits (e.g. "03161234567", "0316-1234567", "923161234567")
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) {
    return { countryIso: currentRule.iso, nationalDigits: '' };
  }

  if (currentRule.iso === 'PK') {
    // Handle pasted "923161234567" or "9203161234567"
    if (/^920?3\d*/.test(digits)) {
      digits = digits.slice(2);
    }
  } else if (digits.startsWith(currentRule.dialDigits) && digits.length > currentRule.maxLength) {
    digits = digits.slice(currentRule.dialDigits.length);
  }

  // Always clean leading 0s cleanly without raising an error
  digits = digits.replace(/^0+/, '').slice(0, 15);
  return {
    countryIso: currentRule.iso,
    nationalDigits: digits,
  };
}

/**
 * Parses an existing saved phone value (legacy `03XX-XXXXXXX`, `03XXXXXXXXX`, or E.164 `+92316XXXXXXX`)
 * into `{ countryIso, nationalDigits, e164 }` so every form selects the matching country automatically.
 */
export function parseInternationalPhone(
  raw?: string | null,
  preferredCountryIso: string = DEFAULT_PHONE_COUNTRY_ISO,
): { countryIso: string; nationalDigits: string; e164: string } {
  const trimmed = String(raw || '').trim();
  const fallbackIso = getPhoneCountryByIso(preferredCountryIso).iso;
  if (!trimmed || trimmed === '—' || trimmed.toLowerCase() === 'deleted') {
    return { countryIso: fallbackIso, nationalDigits: '', e164: '' };
  }

  const compact = trimmed.replace(/[\s\-().]/g, '');

  // Legacy Pakistani local formats: 03XXXXXXXXX -> +923XXXXXXXXX
  if (/^03\d{9}$/.test(compact)) {
    const nationalDigits = compact.slice(1);
    return {
      countryIso: 'PK',
      nationalDigits,
      e164: `+92${nationalDigits}`,
    };
  }

  // Bare Pakistani format without + (923XXXXXXXXX)
  if (/^923\d{9}$/.test(compact)) {
    const nationalDigits = compact.slice(2);
    return {
      countryIso: 'PK',
      nationalDigits,
      e164: `+92${nationalDigits}`,
    };
  }

  // General international E.164 (+...) or 00...
  if (compact.startsWith('+') || /^00[1-9]/.test(compact)) {
    const digits = compact.startsWith('+') ? compact.slice(1).replace(/\D/g, '') : compact.slice(2).replace(/\D/g, '');
    const matched = matchDialRule(digits, fallbackIso);
    if (matched) {
      const nationalDigits = digits.slice(matched.dialDigits.length).replace(/^0+/, '');
      return {
        countryIso: matched.iso,
        nationalDigits,
        e164: nationalDigits ? `${matched.dialCode}${nationalDigits}` : '',
      };
    }
    return {
      countryIso: fallbackIso,
      nationalDigits: digits,
      e164: digits ? `+${digits}` : '',
    };
  }

  // Fallback: clean against preferred country
  const cleaned = cleanNationalPhoneInput(trimmed, fallbackIso);
  const rule = getPhoneCountryByIso(cleaned.countryIso);
  return {
    countryIso: cleaned.countryIso,
    nationalDigits: cleaned.nationalDigits,
    e164: cleaned.nationalDigits ? `${rule.dialCode}${cleaned.nationalDigits}` : '',
  };
}

/**
 * Converts legacy Pakistani (`03XX-XXXXXXX` / `03XXXXXXXXX`) or spaced international numbers
 * cleanly into canonical E.164 format (`+92316XXXXXXX`).
 */
export function toInternationalPhone(
  raw?: string | null,
  defaultCountryIso: string = DEFAULT_PHONE_COUNTRY_ISO,
): string {
  const parsed = parseInternationalPhone(raw, defaultCountryIso);
  return parsed.e164;
}

/**
 * Displays any stored phone number in canonical international format (e.g. `+92316XXXXXXX`),
 * converting legacy `03XX-XXXXXXX` records automatically.
 */
export function formatPhoneForDisplay(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed === '—') return '—';
  if (trimmed === 'Deleted') return 'Deleted';
  return toInternationalPhone(trimmed) || trimmed;
}

export function normalizePkPhone(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const digits = trimmed.replace(/\D/g, '');
  if (/^03\d{9}$/.test(digits)) {
    return `+92${digits.slice(1)}`;
  }
  if (/^923\d{9}$/.test(digits)) {
    return `+${digits}`;
  }
  if (/^3\d{9}$/.test(digits)) {
    return `+92${digits}`;
  }
  return toInternationalPhone(trimmed, 'PK') || trimmed;
}

export function isValidPkPhone(raw: string): boolean {
  const compact = String(raw || '').trim().replace(/[\s\-()]/g, '');
  if (!compact) return false;
  if (/^03\d{9}$/.test(compact)) return true;
  if (/^\+923\d{9}$/.test(compact)) return true;
  if (/^923\d{9}$/.test(compact)) return true;
  if (/^3\d{9}$/.test(compact)) return true;
  return false;
}

export function validatePhoneByCountry(
  rawInput: string,
  countryIso: string = DEFAULT_PHONE_COUNTRY_ISO,
  options?: { required?: boolean },
): {
  valid: boolean;
  e164: string;
  nationalDigits: string;
  countryIso: string;
  error?: string;
} {
  const required = options?.required ?? true;
  const trimmed = String(rawInput || '').trim();
  const baseRule = getPhoneCountryByIso(countryIso);

  if (!trimmed) {
    return {
      valid: !required,
      e164: '',
      nationalDigits: '',
      countryIso: baseRule.iso,
      error: required ? 'Phone number is required.' : undefined,
    };
  }

  if (SYNTHETIC_US_555_RE.test(trimmed)) {
    return {
      valid: false,
      e164: trimmed,
      nationalDigits: '',
      countryIso: baseRule.iso,
      error: 'Please enter your real phone number instead of a placeholder example.',
    };
  }

  const parsed =
    trimmed.startsWith('+') || /^00\d/.test(trimmed)
      ? parseInternationalPhone(trimmed, baseRule.iso)
      : (() => {
          const cleaned = cleanNationalPhoneInput(trimmed, baseRule.iso);
          const rule = getPhoneCountryByIso(cleaned.countryIso);
          return {
            countryIso: rule.iso,
            nationalDigits: cleaned.nationalDigits,
            e164: cleaned.nationalDigits ? `${rule.dialCode}${cleaned.nationalDigits}` : '',
          };
        })();

  const rule = getPhoneCountryByIso(parsed.countryIso);
  const digits = parsed.nationalDigits;

  if (!digits) {
    return {
      valid: !required,
      e164: '',
      nationalDigits: '',
      countryIso: rule.iso,
      error: required ? 'Phone number is required.' : undefined,
    };
  }

  if (rule.dialDigits === '1' && (/^555\d{7}$/.test(digits) || /^\d{3}555\d{4}$/.test(digits))) {
    return {
      valid: false,
      e164: `${rule.dialCode}${digits}`,
      nationalDigits: digits,
      countryIso: rule.iso,
      error: 'Please enter your real phone number instead of a placeholder example.',
    };
  }

  if (rule.iso === 'PK') {
    if (!digits.startsWith('3')) {
      return {
        valid: false,
        e164: `${rule.dialCode}${digits}`,
        nationalDigits: digits,
        countryIso: rule.iso,
        error: `Pakistan numbers must start with 3 without leading 0 (e.g. ${rule.placeholder}).`,
      };
    }
    if (digits.length !== 10) {
      return {
        valid: false,
        e164: `${rule.dialCode}${digits}`,
        nationalDigits: digits,
        countryIso: rule.iso,
        error: `Pakistan numbers must be 10 digits starting with 3 (e.g. ${rule.placeholder}).`,
      };
    }
    return {
      valid: true,
      e164: `+92${digits}`,
      nationalDigits: digits,
      countryIso: 'PK',
    };
  }

  if (rule.mustStartWith && !digits.startsWith(rule.mustStartWith)) {
    return {
      valid: false,
      e164: `${rule.dialCode}${digits}`,
      nationalDigits: digits,
      countryIso: rule.iso,
      error: `${rule.name} numbers must start with ${rule.mustStartWith}.`,
    };
  }

  if (digits.length < rule.minLength || digits.length > rule.maxLength) {
    const expected =
      rule.minLength === rule.maxLength
        ? `${rule.minLength} digits`
        : `${rule.minLength}-${rule.maxLength} digits`;
    return {
      valid: false,
      e164: `${rule.dialCode}${digits}`,
      nationalDigits: digits,
      countryIso: rule.iso,
      error: `${rule.name} (${rule.dialCode}) numbers must be ${expected} (e.g. ${rule.placeholder}).`,
    };
  }

  return {
    valid: true,
    e164: `${rule.dialCode}${digits}`,
    nationalDigits: digits,
    countryIso: rule.iso,
  };
}

export function validatePkPhone(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const res = validatePhoneByCountry(raw, 'PK', { required: true });
  return {
    valid: res.valid,
    normalized: res.e164,
    error: res.error,
  };
}

export function validateAccountOrCheckoutPhone(
  raw: string,
  countryNameOrCode?: string | null,
  options?: { required?: boolean },
): { valid: boolean; normalized: string; error?: string } {
  const required = options?.required ?? true;
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return {
      valid: !required,
      normalized: '',
      error: required ? 'Please enter a valid phone number.' : undefined,
    };
  }

  if (SYNTHETIC_US_555_RE.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Please enter your real phone number instead of a placeholder example.',
    };
  }

  const matchedHint = findPhoneCountryByNameOrCode(countryNameOrCode);
  const parsed = parseInternationalPhone(trimmed, matchedHint?.iso || DEFAULT_PHONE_COUNTRY_ISO);
  const ruleMatched = PHONE_COUNTRIES.some((c) => parsed.e164.startsWith(c.dialCode));

  if (ruleMatched && parsed.countryIso) {
    const check = validatePhoneByCountry(
      trimmed.startsWith('+') || /^00\d/.test(trimmed) ? trimmed : parsed.nationalDigits,
      parsed.countryIso,
      { required },
    );
    return {
      valid: check.valid,
      normalized: check.e164,
      error: check.error,
    };
  }

  const digits = trimmed.replace(/\D/g, '');
  const e164 = digits ? (trimmed.startsWith('+') ? `+${digits}` : `+${digits}`) : '';
  if (!INTL_PHONE_RE.test(e164) || digits.length < 7 || digits.length > 15) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Please enter a valid international phone number (7-15 digits with country code).',
    };
  }

  return {
    valid: true,
    normalized: e164,
  };
}

export function shouldConfirmPhoneOverwrite(
  existingPhone?: string | null,
  nextPhone?: string | null,
): boolean {
  const prevClean = toInternationalPhone(existingPhone);
  const nextClean = toInternationalPhone(nextPhone);
  return Boolean(prevClean) && prevClean !== nextClean;
}
