import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import {
  DEFAULT_PHONE_COUNTRY_ISO,
  PHONE_COUNTRIES,
  cleanNationalPhoneInput,
  getPhoneCountryByIso,
  parseInternationalPhone,
  validatePhoneByCountry,
} from '../lib/phoneValidation';

interface PhoneNumberInputProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (nextPhone: string) => void;
  required?: boolean;
  disabled?: boolean;
  defaultCountryIso?: string;
  error?: string;
  compact?: boolean;
  hideLabel?: boolean;
  labelClassName?: string;
  helperText?: string;
}

export const PhoneNumberInput: React.FC<PhoneNumberInputProps> = ({
  id = 'phone-input',
  label,
  value,
  onChange,
  required = false,
  disabled = false,
  defaultCountryIso = DEFAULT_PHONE_COUNTRY_ISO,
  error,
  compact = false,
  hideLabel = false,
  labelClassName,
  helperText,
}) => {
  const initialParsed = useMemo(
    () => parseInternationalPhone(value, defaultCountryIso),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [selectedIso, setSelectedIso] = useState<string>(
    initialParsed.countryIso || defaultCountryIso,
  );
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [touched, setTouched] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sync country dropdown & national digits whenever `value` is populated/auto-filled externally
  useEffect(() => {
    if (!value || !value.trim()) return;
    const parsed = parseInternationalPhone(value, selectedIso);
    const currentRule = getPhoneCountryByIso(selectedIso);
    const parsedRule = getPhoneCountryByIso(parsed.countryIso);
    if (
      parsed.countryIso &&
      parsed.countryIso !== selectedIso &&
      (currentRule.dialCode !== parsedRule.dialCode || value.trim().startsWith('03'))
    ) {
      setSelectedIso(parsed.countryIso);
    }
  }, [value, selectedIso]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);
    const onOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', onOutsideClick);
    document.addEventListener('keydown', onEscape);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onOutsideClick);
      document.removeEventListener('keydown', onEscape);
    };
  }, [dropdownOpen]);

  const activeRule = getPhoneCountryByIso(selectedIso);

  const nationalDigits = useMemo(() => {
    if (!value || !value.trim()) return '';
    const parsed = parseInternationalPhone(value, activeRule.iso);
    return parsed.nationalDigits;
  }, [activeRule.iso, value]);

  const filteredCountries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return PHONE_COUNTRIES;
    return PHONE_COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.iso.toLowerCase().includes(q) ||
        c.dialCode.includes(q) ||
        c.dialDigits.includes(q.replace(/^\+/, '')),
    );
  }, [searchQuery]);

  const validation = useMemo(() => {
    if (!nationalDigits && !touched) return null;
    if (!nationalDigits && !required) return null;
    return validatePhoneByCountry(nationalDigits, activeRule.iso, { required });
  }, [activeRule.iso, nationalDigits, required, touched]);

  const handleNumberChange = (rawText: string) => {
    const cleaned = cleanNationalPhoneInput(rawText, activeRule.iso);
    const targetRule = getPhoneCountryByIso(cleaned.countryIso);
    if (cleaned.countryIso !== activeRule.iso) {
      setSelectedIso(cleaned.countryIso);
    }
    const nextValue = cleaned.nationalDigits
      ? `${targetRule.dialCode}${cleaned.nationalDigits}`
      : '';
    onChange(nextValue);
  };

  const handleSelectCountry = (iso: string) => {
    const nextRule = getPhoneCountryByIso(iso);
    setSelectedIso(nextRule.iso);
    setDropdownOpen(false);
    setSearchQuery('');
    if (nationalDigits) {
      onChange(`${nextRule.dialCode}${nationalDigits}`);
    }
  };

  const displayError =
    error || (touched && validation && !validation.valid ? validation.error : '');

  const heightCls = compact ? 'h-9' : 'h-10 sm:h-11';
  const defaultLabelCls = compact
    ? 'block text-[11px] font-semibold text-slate-600 mb-1'
    : 'block text-xs font-semibold text-slate-700 mb-1';
  const resolvedLabel =
    label ?? (required ? 'Phone Number *' : 'Phone Number (Optional)');

  return (
    <div ref={containerRef} className="relative">
      {!hideLabel && (
        <label htmlFor={id} className={labelClassName || defaultLabelCls}>
          {resolvedLabel}
        </label>
      )}

      <div
        dir="ltr"
        className={`flex items-stretch rounded-xl border bg-white overflow-visible transition-colors ${
          displayError
            ? 'border-red-400 focus-within:border-red-500'
            : 'border-slate-200 focus-within:border-[#0B5ED7]'
        }`}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (!disabled) setDropdownOpen((open) => !open);
          }}
          aria-haspopup="listbox"
          aria-expanded={dropdownOpen}
          aria-label={`Country code ${activeRule.name} ${activeRule.dialCode}`}
          className={`${heightCls} px-2.5 sm:px-3 rounded-l-xl border-r border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs sm:text-sm font-semibold text-slate-800 inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed`}
        >
          <span className="text-base leading-none">{activeRule.flag}</span>
          <span className="tabular-nums font-bold text-slate-900">{activeRule.dialCode}</span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
        </button>

        <input
          id={id}
          type="tel"
          inputMode="numeric"
          dir="ltr"
          required={required}
          disabled={disabled}
          value={nationalDigits}
          onChange={(e) => handleNumberChange(e.target.value)}
          onBlur={() => setTouched(true)}
          placeholder={activeRule.placeholder}
          autoComplete="tel-national"
          className={`${heightCls} flex-1 min-w-0 px-3 rounded-r-xl bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 tabular-nums disabled:bg-slate-50`}
        />
      </div>

      {dropdownOpen && (
        <div
          role="listbox"
          aria-label="Select country calling code"
          className="absolute left-0 right-0 mt-1.5 z-50 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden"
        >
          <div className="p-2 border-b border-slate-100 bg-slate-50">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search country or code (e.g. Pakistan or +92)..."
                className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 outline-none focus:border-[#0B5ED7]"
              />
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-50">
            {filteredCountries.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-500">
                No country found for &ldquo;{searchQuery}&rdquo;
              </div>
            ) : (
              filteredCountries.map((c) => {
                const isSelected = c.iso === activeRule.iso;
                return (
                  <button
                    key={c.iso}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectCountry(c.iso)}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50 text-[#0B5ED7] font-bold' : 'text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="text-base leading-none shrink-0">{c.flag}</span>
                      <span className="truncate">{c.name}</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0 tabular-nums font-semibold">
                      <span>{c.dialCode}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#0B5ED7]" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {displayError ? (
        <p className="text-[11px] font-semibold text-red-600 mt-1">{displayError}</p>
      ) : helperText ? (
        <p className="text-[11px] text-slate-500 mt-1">{helperText}</p>
      ) : null}
    </div>
  );
};
