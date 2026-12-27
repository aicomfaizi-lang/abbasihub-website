export const CITIES_CONFIG_DOC = 'citySettings';
export const SELECTED_CITY_STORAGE_KEY = 'qareebi_selected_city';
export const SELECTED_COUNTRY_STORAGE_KEY = 'qareebi_selected_country';
export const ONLY_MY_CITY_STORAGE_KEY = 'qareebi_only_my_city';

export const DEFAULT_CITIES: string[] = [
  'Karachi',
  'Lahore',
  'Islamabad',
  'Rawalpindi',
  'Faisalabad',
  'Multan',
  'Peshawar',
  'Quetta',
  'Hyderabad',
  'Gujranwala',
  'Sialkot',
  'Bahawalpur',
  'Sargodha',
  'Sukkur',
  'Larkana',
  'Other',
];

export const ALL_COUNTRIES: string[] = [
  'Afghanistan',
  'Albania',
  'Algeria',
  'Andorra',
  'Angola',
  'Antigua and Barbuda',
  'Argentina',
  'Armenia',
  'Australia',
  'Austria',
  'Azerbaijan',
  'Bahamas',
  'Bahrain',
  'Bangladesh',
  'Barbados',
  'Belarus',
  'Belgium',
  'Belize',
  'Benin',
  'Bhutan',
  'Bolivia',
  'Bosnia and Herzegovina',
  'Botswana',
  'Brazil',
  'Brunei',
  'Bulgaria',
  'Burkina Faso',
  'Burundi',
  'Cabo Verde',
  'Cambodia',
  'Cameroon',
  'Canada',
  'Central African Republic',
  'Chad',
  'Chile',
  'China',
  'Colombia',
  'Comoros',
  'Congo',
  'Costa Rica',
  'Croatia',
  'Cuba',
  'Cyprus',
  'Czech Republic',
  'Democratic Republic of the Congo',
  'Denmark',
  'Djibouti',
  'Dominica',
  'Dominican Republic',
  'Ecuador',
  'Egypt',
  'El Salvador',
  'Equatorial Guinea',
  'Eritrea',
  'Estonia',
  'Eswatini',
  'Ethiopia',
  'Fiji',
  'Finland',
  'France',
  'Gabon',
  'Gambia',
  'Georgia',
  'Germany',
  'Ghana',
  'Greece',
  'Grenada',
  'Guatemala',
  'Guinea',
  'Guinea-Bissau',
  'Guyana',
  'Haiti',
  'Honduras',
  'Hungary',
  'Iceland',
  'India',
  'Indonesia',
  'Iran',
  'Iraq',
  'Ireland',
  'Israel',
  'Italy',
  'Ivory Coast',
  'Jamaica',
  'Japan',
  'Jordan',
  'Kazakhstan',
  'Kenya',
  'Kiribati',
  'Kuwait',
  'Kyrgyzstan',
  'Laos',
  'Latvia',
  'Lebanon',
  'Lesotho',
  'Liberia',
  'Libya',
  'Liechtenstein',
  'Lithuania',
  'Luxembourg',
  'Madagascar',
  'Malawi',
  'Malaysia',
  'Maldives',
  'Mali',
  'Malta',
  'Marshall Islands',
  'Mauritania',
  'Mauritius',
  'Mexico',
  'Micronesia',
  'Moldova',
  'Monaco',
  'Mongolia',
  'Montenegro',
  'Morocco',
  'Mozambique',
  'Myanmar',
  'Namibia',
  'Nauru',
  'Nepal',
  'Netherlands',
  'New Zealand',
  'Nicaragua',
  'Niger',
  'Nigeria',
  'North Korea',
  'North Macedonia',
  'Norway',
  'Oman',
  'Pakistan',
  'Palau',
  'Palestine',
  'Panama',
  'Papua New Guinea',
  'Paraguay',
  'Peru',
  'Philippines',
  'Poland',
  'Portugal',
  'Qatar',
  'Romania',
  'Russia',
  'Rwanda',
  'Saint Kitts and Nevis',
  'Saint Lucia',
  'Saint Vincent and the Grenadines',
  'Samoa',
  'San Marino',
  'Sao Tome and Principe',
  'Saudi Arabia',
  'Senegal',
  'Serbia',
  'Seychelles',
  'Sierra Leone',
  'Singapore',
  'Slovakia',
  'Slovenia',
  'Solomon Islands',
  'Somalia',
  'South Africa',
  'South Korea',
  'South Sudan',
  'Spain',
  'Sri Lanka',
  'Sudan',
  'Suriname',
  'Sweden',
  'Switzerland',
  'Syria',
  'Taiwan',
  'Tajikistan',
  'Tanzania',
  'Thailand',
  'Timor-Leste',
  'Togo',
  'Tonga',
  'Trinidad and Tobago',
  'Tunisia',
  'Turkey',
  'Turkmenistan',
  'Tuvalu',
  'Uganda',
  'Ukraine',
  'United Arab Emirates',
  'United Kingdom',
  'United States',
  'Uruguay',
  'Uzbekistan',
  'Vanuatu',
  'Vatican City',
  'Venezuela',
  'Vietnam',
  'Yemen',
  'Zambia',
  'Zimbabwe',
];

export interface CitySettingsConfig {
  cities: string[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface SellerLocationRef {
  city?: string | null;
  country?: string | null;
  area?: string | null;
}

export function normalizeCityName(city?: string | null): string {
  return String(city || '').trim().toLowerCase();
}

export function normalizeCountryName(country?: string | null): string {
  return String(country || '').trim().toLowerCase();
}

/**
 * Existing Pakistani sellers whose `country` field was not saved yet
 * default cleanly to 'Pakistan' so their saved city stays matched.
 */
export function resolveSellerCountry(seller?: SellerLocationRef | null): string {
  const explicit = String(seller?.country || '').trim();
  if (explicit) return explicit;
  return 'Pakistan';
}

export function normalizeCityList(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_CITIES];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, 60);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }
  if (cleaned.length === 0) return [...DEFAULT_CITIES];
  return cleaned;
}

export function isSameCity(sellerCity?: string | null, buyerCity?: string | null): boolean {
  const b = normalizeCityName(buyerCity);
  if (!b) return true;
  const s = normalizeCityName(sellerCity);
  return Boolean(s && s === b);
}

export function isSameCountry(
  sellerCountry?: string | null,
  buyerCountry?: string | null,
): boolean {
  const b = normalizeCountryName(buyerCountry);
  if (!b) return true;
  const s = normalizeCountryName(sellerCountry || 'Pakistan');
  return Boolean(s && s === b);
}

export function getSellerCityLabel(
  seller?: { city?: string; country?: string; area?: string } | null,
  fallbackCity?: string | null,
): string {
  const city = String(seller?.city || fallbackCity || '').trim();
  return city;
}

export function getSellerLocationLabel(
  seller?: { city?: string; country?: string; area?: string } | null,
  fallbackCity?: string | null,
): string {
  const city = String(seller?.city || fallbackCity || '').trim();
  const country = String(seller?.country || '').trim();
  if (city && country && country.toLowerCase() !== 'pakistan') {
    return `${city}, ${country}`;
  }
  if (city) return city;
  return country;
}

export function partitionByBuyerCity<T>(
  items: T[],
  getCity: (item: T) => string | undefined | null,
  selectedCity: string,
  onlyMyCity: boolean,
): { sameCity: T[]; otherCities: T[]; hasActiveCityFilter: boolean } {
  const cleanBuyerCity = selectedCity.trim();
  if (!cleanBuyerCity) {
    return { sameCity: items, otherCities: [], hasActiveCityFilter: false };
  }
  const sameCity: T[] = [];
  const otherCities: T[] = [];
  for (const item of items) {
    if (isSameCity(getCity(item), cleanBuyerCity)) {
      sameCity.push(item);
    } else {
      otherCities.push(item);
    }
  }
  return {
    sameCity,
    otherCities: onlyMyCity ? [] : otherCities,
    hasActiveCityFilter: true,
  };
}

/**
 * International Nearby Sellers partitioner:
 * - Same city first
 * - Same country next
 * - Rest of world after
 * When `onlyMyCity` is true, hides items outside the buyer's selected city (or country if city is empty).
 */
export function partitionByBuyerLocation<T>(
  items: T[],
  getLocation: (item: T) => SellerLocationRef | undefined | null,
  selectedCountry: string,
  selectedCity: string,
  onlyMyCity: boolean,
): {
  primary: T[];
  sameCity: T[];
  sameCountry: T[];
  otherLocations: T[];
  otherCities: T[];
  hasActiveLocationFilter: boolean;
  hasActiveCityFilter: boolean;
} {
  const cleanCountry = selectedCountry.trim();
  const cleanCity = selectedCity.trim();

  if (!cleanCountry && !cleanCity) {
    return {
      primary: items,
      sameCity: items,
      sameCountry: [],
      otherLocations: [],
      otherCities: [],
      hasActiveLocationFilter: false,
      hasActiveCityFilter: false,
    };
  }

  const sameCity: T[] = [];
  const sameCountry: T[] = [];
  const otherLocations: T[] = [];

  for (const item of items) {
    const loc = getLocation(item);
    const sellerCity = loc?.city || '';
    const sellerCountry = resolveSellerCountry(loc);

    const countryMatch = cleanCountry
      ? normalizeCountryName(sellerCountry) === normalizeCountryName(cleanCountry)
      : false;
    const cityMatch = cleanCity
      ? normalizeCityName(sellerCity) === normalizeCityName(cleanCity)
      : false;

    if (cleanCity && cleanCountry) {
      if (cityMatch && countryMatch) {
        sameCity.push(item);
      } else if (countryMatch) {
        sameCountry.push(item);
      } else {
        otherLocations.push(item);
      }
    } else if (cleanCity) {
      if (cityMatch) {
        sameCity.push(item);
      } else {
        otherLocations.push(item);
      }
    } else {
      // Country selected without specific city
      if (countryMatch) {
        sameCountry.push(item);
      } else {
        otherLocations.push(item);
      }
    }
  }

  const primary = cleanCity ? sameCity : sameCountry;
  const rawOthers = cleanCity ? [...sameCountry, ...otherLocations] : otherLocations;
  const otherCities = onlyMyCity ? [] : rawOthers;

  return {
    primary,
    sameCity: primary,
    sameCountry: onlyMyCity ? [] : sameCountry,
    otherLocations: onlyMyCity ? [] : otherLocations,
    otherCities,
    hasActiveLocationFilter: true,
    hasActiveCityFilter: true,
  };
}

export function readStoredBuyerCity(): string {
  try {
    if (typeof window === 'undefined') return '';
    return String(window.localStorage.getItem(SELECTED_CITY_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function writeStoredBuyerCity(city: string): void {
  try {
    if (typeof window === 'undefined') return;
    const clean = city.trim();
    if (clean) {
      window.localStorage.setItem(SELECTED_CITY_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(SELECTED_CITY_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function readStoredBuyerCountry(): string {
  try {
    if (typeof window === 'undefined') return '';
    return String(window.localStorage.getItem(SELECTED_COUNTRY_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function writeStoredBuyerCountry(country: string): void {
  try {
    if (typeof window === 'undefined') return;
    const clean = country.trim();
    if (clean) {
      window.localStorage.setItem(SELECTED_COUNTRY_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(SELECTED_COUNTRY_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function readStoredOnlyMyCity(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(ONLY_MY_CITY_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeStoredOnlyMyCity(enabled: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(ONLY_MY_CITY_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}
