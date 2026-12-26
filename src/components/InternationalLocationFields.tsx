import React from 'react';
import {
  OTHER_LOCATION_OPTION,
  TOP_30_COUNTRIES,
  findCountryDataExact,
  getCitiesForCountryAndProvince,
  getProvincesForCountry,
} from '../data/worldLocations';

interface InternationalLocationFieldsProps {
  /** Currently selected country name (e.g. "Pakistan", "United States", or custom country) */
  country: string;
  /** Currently selected state/province/region/emirate */
  province: string;
  /** Currently selected city name */
  city: string;
  /** Called whenever country changes (also returns sensible next province/city suggestions) */
  onChange: (next: { country: string; province: string; city: string }) => void;
  /** Optional: hide the country dropdown when rendered separately (e.g. Checkout header dropdown) */
  hideCountry?: boolean;
  /** Optional: mark Province & City required */
  required?: boolean;
  /** Optional visual density */
  compact?: boolean;
  /** Optional custom class for input/select elements */
  inputClassName?: string;
  /** Optional label class */
  labelClassName?: string;
  /** Optional callback to show custom country helper */
  idPrefix?: string;
}

/**
 * Amazon-style cascading international location fields:
 *   Country -> State / Province / Emirate / Region -> City
 * Supports all preset countries in worldLocations.ts AND manual entry ("Other")
 * for any country, province/state, or city worldwide.
 */
export const InternationalLocationFields: React.FC<InternationalLocationFieldsProps> = ({
  country,
  province,
  city,
  onChange,
  hideCountry = false,
  required = false,
  compact = false,
  inputClassName,
  labelClassName,
  idPrefix = 'loc',
}) => {
  const countryData = findCountryDataExact(country);
  const isKnownCountry = Boolean(countryData);
  const isCustomCountry = !hideCountry && country !== '' && !isKnownCountry;

  const provinces = isKnownCountry ? getProvincesForCountry(countryData!.name) : [];
  const hasPresetProvinces = provinces.length > 0;
  const provinceLabel = countryData?.provinceLabel || 'State / Province / Region';

  const cities = isKnownCountry
    ? getCitiesForCountryAndProvince(countryData!.name, province)
    : [];
  const hasPresetCities = cities.length > 0;

  const isCustomProvince =
    hasPresetProvinces && Boolean(province) && !provinces.some((p) => p.name === province);
  const isCustomCity =
    hasPresetCities && Boolean(city) && !cities.includes(city);

  const [manualCountryMode, setManualCountryMode] = React.useState(isCustomCountry);
  const [manualProvinceMode, setManualProvinceMode] = React.useState(isCustomProvince);
  const [manualCityMode, setManualCityMode] = React.useState(isCustomCity);

  // Sync manual mode flags if parent resets country/province/city externally
  React.useEffect(() => {
    if (hideCountry) return;
    if (findCountryDataExact(country)) {
      setManualCountryMode(false);
    } else if (country && country.trim() !== '') {
      setManualCountryMode(true);
    }
  }, [country, hideCountry]);

  React.useEffect(() => {
    if (!hasPresetProvinces) {
      setManualProvinceMode(false);
    } else if (province && provinces.some((p) => p.name === province)) {
      setManualProvinceMode(false);
    }
  }, [hasPresetProvinces, province, provinces]);

  React.useEffect(() => {
    if (!hasPresetCities) {
      setManualCityMode(false);
    } else if (city && cities.includes(city)) {
      setManualCityMode(false);
    }
  }, [hasPresetCities, city, cities]);

  const defaultInputCls = compact
    ? 'w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm outline-none focus:border-[#0B5ED7]'
    : 'w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm outline-none focus:border-[#0B5ED7]';
  const fieldCls = inputClassName || defaultInputCls;
  const lblCls =
    labelClassName ||
    (compact
      ? 'block text-[11px] font-semibold text-slate-600 mb-1'
      : 'block text-xs font-semibold text-slate-700 mb-1');

  const handleSelectCountry = (val: string) => {
    if (val === OTHER_LOCATION_OPTION) {
      setManualCountryMode(true);
      setManualProvinceMode(false);
      setManualCityMode(false);
      onChange({ country: '', province: '', city: '' });
      return;
    }
    setManualCountryMode(false);
    setManualProvinceMode(false);
    setManualCityMode(false);
    const nextProvs = getProvincesForCountry(val);
    if (nextProvs.length > 0) {
      onChange({
        country: val,
        province: nextProvs[0].name,
        city: nextProvs[0].cities[0] || '',
      });
    } else {
      const nextCities = getCitiesForCountryAndProvince(val, '');
      onChange({
        country: val,
        province: '',
        city: nextCities[0] || '',
      });
    }
  };

  const handleSelectProvince = (val: string) => {
    if (val === OTHER_LOCATION_OPTION) {
      setManualProvinceMode(true);
      setManualCityMode(true);
      onChange({ country, province: '', city: '' });
      return;
    }
    setManualProvinceMode(false);
    setManualCityMode(false);
    const nextCities = getCitiesForCountryAndProvince(countryData?.name || country, val);
    onChange({
      country,
      province: val,
      city: nextCities[0] || '',
    });
  };

  const handleSelectCity = (val: string) => {
    if (val === OTHER_LOCATION_OPTION) {
      setManualCityMode(true);
      onChange({ country, province, city: '' });
      return;
    }
    setManualCityMode(false);
    onChange({ country, province, city: val });
  };

  return (
    <>
      {!hideCountry && (
        <div>
          <label htmlFor={`${idPrefix}-country`} className={lblCls}>
            Country {required ? '*' : ''}
          </label>
          {manualCountryMode ? (
            <div className="flex gap-1.5">
              <input
                id={`${idPrefix}-country`}
                required={required}
                maxLength={60}
                value={country}
                onChange={(e) => onChange({ country: e.target.value, province, city })}
                placeholder="Enter your country name"
                className={`${fieldCls} flex-1 min-w-0`}
              />
              <button
                type="button"
                onClick={() => handleSelectCountry(TOP_30_COUNTRIES[0].name)}
                className="px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 whitespace-nowrap cursor-pointer shrink-0"
              >
                List
              </button>
            </div>
          ) : (
            <select
              id={`${idPrefix}-country`}
              required={required}
              value={countryData ? countryData.name : ''}
              onChange={(e) => handleSelectCountry(e.target.value)}
              className={fieldCls}
            >
              {!countryData && <option value="">Select Country</option>}
              {TOP_30_COUNTRIES.map((c) => (
                <option key={c.code} value={c.name}>
                  {c.flag} {c.name}
                </option>
              ))}
              <option value={OTHER_LOCATION_OPTION}>🌐 Other Country (Enter manually)</option>
            </select>
          )}
        </div>
      )}

      <div>
        <label htmlFor={`${idPrefix}-province`} className={lblCls}>
          {provinceLabel} {required && hasPresetProvinces ? '*' : ''}
        </label>
        {hasPresetProvinces && !manualProvinceMode ? (
          <select
            id={`${idPrefix}-province`}
            required={required}
            value={isCustomProvince ? OTHER_LOCATION_OPTION : province}
            onChange={(e) => handleSelectProvince(e.target.value)}
            className={fieldCls}
          >
            {!province && <option value="">Select {provinceLabel}</option>}
            {provinces.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
            <option value={OTHER_LOCATION_OPTION}>Other (Enter manually)</option>
          </select>
        ) : (
          <div className="flex gap-1.5">
            <input
              id={`${idPrefix}-province`}
              required={required && hasPresetProvinces}
              maxLength={80}
              value={province}
              onChange={(e) => onChange({ country, province: e.target.value, city })}
              placeholder={`Enter ${provinceLabel.toLowerCase()}`}
              className={`${fieldCls} flex-1 min-w-0`}
            />
            {hasPresetProvinces && manualProvinceMode && (
              <button
                type="button"
                onClick={() => handleSelectProvince(provinces[0].name)}
                className="px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 whitespace-nowrap cursor-pointer shrink-0"
              >
                List
              </button>
            )}
          </div>
        )}
      </div>

      <div>
        <label htmlFor={`${idPrefix}-city`} className={lblCls}>
          City {required ? '*' : ''}
        </label>
        {hasPresetCities && !manualCityMode && !manualProvinceMode ? (
          <select
            id={`${idPrefix}-city`}
            required={required}
            value={isCustomCity ? OTHER_LOCATION_OPTION : city}
            onChange={(e) => handleSelectCity(e.target.value)}
            className={fieldCls}
          >
            {!city && <option value="">Select City</option>}
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            <option value={OTHER_LOCATION_OPTION}>Other City (Enter manually)</option>
          </select>
        ) : (
          <div className="flex gap-1.5">
            <input
              id={`${idPrefix}-city`}
              required={required}
              maxLength={80}
              value={city}
              onChange={(e) => onChange({ country, province, city: e.target.value })}
              placeholder="Enter city name"
              className={`${fieldCls} flex-1 min-w-0`}
            />
            {hasPresetCities && manualCityMode && !manualProvinceMode && (
              <button
                type="button"
                onClick={() => handleSelectCity(cities[0])}
                className="px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 whitespace-nowrap cursor-pointer shrink-0"
              >
                List
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
};
