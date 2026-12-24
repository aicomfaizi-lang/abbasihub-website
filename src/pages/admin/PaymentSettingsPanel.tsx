import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  Lock,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { COUNTRIES } from '../../data/localization';
import { isSuperAdminEmail } from '../../lib/firebase';
import {
  ALL_PAYMENT_METHODS,
  getDefaultCountryPaymentMethods,
  resolveCountryPaymentMap,
} from '../../lib/paymentConfig';
import {
  CountryCode,
  PaymentGatewayPublicConfig,
  PaymentGatewaySecretConfig,
  PaymentMethod,
  PaymentSettingsSection,
} from '../../types/marketplace';

interface Props {
  adminEmail: string;
  paymentConfig: PaymentGatewayPublicConfig;
  loadSecrets: () => Promise<PaymentGatewaySecretConfig>;
  onSave: (
    publicCfg: PaymentGatewayPublicConfig,
    secretCfg?: PaymentGatewaySecretConfig,
  ) => Promise<void>;
  onSaveSection: (
    section: PaymentSettingsSection,
    publicCfg: PaymentGatewayPublicConfig,
    secretCfg?: PaymentGatewaySecretConfig,
  ) => Promise<void>;
}

const QUICK_COUNTRIES: Array<{ code: CountryCode; label: string }> = [
  { code: 'PK', label: '🇵🇰 Pakistan (PKR)' },
  { code: 'US', label: '🇺🇸 USA (USD)' },
  { code: 'AE', label: '🇦🇪 UAE (AED)' },
  { code: 'GB', label: '🇬🇧 UK (GBP)' },
  { code: 'EU', label: '🇪🇺 Europe (EUR)' },
  { code: 'SA', label: '🇸🇦 Saudi Arabia (SAR)' },
];

type SectionFeedbackMap = Partial<Record<PaymentSettingsSection, boolean>>;
type SectionErrorMap = Partial<Record<PaymentSettingsSection, string>>;

export const PaymentSettingsPanel: React.FC<Props> = ({
  adminEmail,
  paymentConfig,
  loadSecrets,
  onSave,
  onSaveSection,
}) => {
  const [draft, setDraft] = useState<PaymentGatewayPublicConfig>(paymentConfig);
  const [secrets, setSecrets] = useState<PaymentGatewaySecretConfig>({
    stripeSecretKey: '',
    paypalClientSecret: '',
  });
  const [selectedCountry, setSelectedCountry] = useState<CountryCode>('PK');
  const [showStripeSecret, setShowStripeSecret] = useState(false);
  const [showPaypalSecret, setShowPaypalSecret] = useState(false);
  const [loadingSecrets, setLoadingSecrets] = useState(true);
  const [savingSection, setSavingSection] = useState<PaymentSettingsSection | null>(null);
  const [sectionSuccess, setSectionSuccess] = useState<SectionFeedbackMap>({});
  const [sectionErrors, setSectionErrors] = useState<SectionErrorMap>({});

  useEffect(() => {
    setDraft(paymentConfig);
  }, [paymentConfig]);

  useEffect(() => {
    let active = true;
    setLoadingSecrets(true);
    void loadSecrets()
      .then((res) => {
        if (active) setSecrets(res);
      })
      .finally(() => {
        if (active) setLoadingSecrets(false);
      });
    return () => {
      active = false;
    };
  }, [loadSecrets]);

  const currentCountryMeta = useMemo(
    () => COUNTRIES.find((c) => c.code === selectedCountry) || COUNTRIES[0],
    [selectedCountry],
  );

  const currentMap = useMemo(
    () => resolveCountryPaymentMap(selectedCountry, draft),
    [draft, selectedCountry],
  );

  const hasCustomOverride = Boolean(draft.countryMethods?.[selectedCountry]);
  const isMatchedSuperAdmin = isSuperAdminEmail(adminEmail);

  const clearFeedback = (section: PaymentSettingsSection) => {
    setSectionSuccess((prev) => ({ ...prev, [section]: false, all: false }));
    setSectionErrors((prev) => ({ ...prev, [section]: '', all: '' }));
  };

  const handleToggleMethod = (method: PaymentMethod) => {
    clearFeedback('countries');
    setDraft((prev) => {
      const resolved = resolveCountryPaymentMap(selectedCountry, prev);
      return {
        ...prev,
        countryMethods: {
          ...prev.countryMethods,
          [selectedCountry]: {
            ...resolved,
            [method]: !resolved[method],
          },
        },
      };
    });
  };

  const handleResetCountryDefaults = () => {
    clearFeedback('countries');
    setDraft((prev) => {
      const defaults = getDefaultCountryPaymentMethods(selectedCountry);
      return {
        ...prev,
        countryMethods: {
          ...prev.countryMethods,
          [selectedCountry]: defaults,
        },
      };
    });
  };

  const handleSaveOneSection = async (section: PaymentSettingsSection) => {
    setSavingSection(section);
    setSectionSuccess((prev) => ({ ...prev, [section]: false }));
    setSectionErrors((prev) => ({ ...prev, [section]: '' }));
    try {
      if (section === 'all') {
        await onSave(draft, secrets);
      } else if (section === 'gateway') {
        await onSaveSection('gateway', draft, secrets);
      } else {
        await onSaveSection(section, draft);
      }
      setSectionSuccess((prev) => ({ ...prev, [section]: true }));
    } catch (err) {
      setSectionErrors((prev) => ({
        ...prev,
        [section]:
          err instanceof Error ? err.message : 'Could not save payment settings.',
      }));
    } finally {
      setSavingSection(null);
    }
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSaveOneSection('all');
  };

  const renderSectionFooter = (
    section: PaymentSettingsSection,
    buttonLabel: string,
    buttonId: string,
  ) => {
    const isSavingThis = savingSection === section;
    const isSavedThis = Boolean(sectionSuccess[section]);
    const errorThis = sectionErrors[section];

    return (
      <div className="pt-3 mt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          {isSavedThis ? (
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Saved Successfully</span>
            </div>
          ) : errorThis ? (
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errorThis}</span>
            </div>
          ) : (
            <span className="text-[11px] text-slate-400">
              Saves only this section to Firestore.
            </span>
          )}
        </div>
        <button
          id={buttonId}
          type="button"
          disabled={savingSection !== null}
          onClick={() => void handleSaveOneSection(section)}
          className="h-9 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
        >
          {isSavingThis ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          {isSavingThis ? 'Saving...' : buttonLabel}
        </button>
      </div>
    );
  };

  return (
    <form onSubmit={handleSaveAll} className="space-y-6 pb-4">
      {/* Header + Logged-in Super Admin Email */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-xl text-slate-900">
              Payment Settings (Dynamic by Country)
            </h2>
            <p className="text-xs text-slate-500">
              Turn any payment method ON/OFF per country, edit JazzCash / Easypaisa / Bank details, and manage Stripe &amp; PayPal keys independently by section.
            </p>
          </div>
          {sectionSuccess.all && (
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Saved Successfully</span>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-700 min-w-0">
            <Mail className="w-4 h-4 text-[#0B5ED7] shrink-0" />
            <span className="font-semibold">Logged-in Admin Email:</span>
            <span className="font-mono font-bold text-slate-900 truncate">
              {adminEmail || 'Not signed in'}
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-md ${
              isMatchedSuperAdmin
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-700 border border-amber-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {isMatchedSuperAdmin ? 'Authorized Super Admin' : 'Admin Role Verified'}
          </span>
        </div>
      </div>

      {/* 1. Country Payment Method Matrix */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900">
            <Globe className="w-4 h-4 text-[#0B5ED7]" />
            <span>Payment Methods by Country</span>
          </div>
          {hasCustomOverride && (
            <button
              type="button"
              onClick={handleResetCountryDefaults}
              className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset {currentCountryMeta.name} Defaults
            </button>
          )}
        </div>

        {/* Quick-select chips + full country dropdown */}
        <div className="flex flex-wrap items-center gap-2">
          {QUICK_COUNTRIES.map((qc) => (
            <button
              key={qc.code}
              type="button"
              onClick={() => setSelectedCountry(qc.code)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                selectedCountry === qc.code
                  ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {qc.label}
            </button>
          ))}
          <select
            aria-label="Select Country to Configure Payment Methods"
            value={selectedCountry}
            onChange={(e) => setSelectedCountry(e.target.value as CountryCode)}
            className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-[#0B5ED7]"
          >
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag} {c.name} ({c.currency})
              </option>
            ))}
          </select>
        </div>

        <div className="text-xs text-slate-500">
          Configuring methods for{' '}
          <strong className="text-slate-800">
            {currentCountryMeta.flag} {currentCountryMeta.name} ({currentCountryMeta.currency})
          </strong>
          . Toggle any method ON or OFF below and save.
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {ALL_PAYMENT_METHODS.map((m) => {
            const isOn = currentMap[m.id];
            return (
              <div
                key={m.id}
                className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 transition-colors ${
                  isOn ? 'border-blue-200 bg-blue-50/40' : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">{m.label}</div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {m.id === 'raast' && !isOn ? 'Coming Soon (OFF)' : isOn ? 'Enabled at Checkout' : 'Turned OFF'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isOn}
                  aria-label={`Toggle ${m.label} for ${currentCountryMeta.name}`}
                  onClick={() => handleToggleMethod(m.id)}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 cursor-pointer ${
                    isOn ? 'bg-[#0B5ED7]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      isOn ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>

        {renderSectionFooter('countries', 'Save Country Methods', 'save-countries-btn')}
      </div>

      {/* 2. Manual Payment Accounts (Each with its own Save button) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
        <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900">
          <Smartphone className="w-4 h-4 text-[#0B5ED7]" />
          <span>Manual Payment Accounts (Pakistan &amp; Regional)</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* JazzCash */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="font-bold text-xs uppercase tracking-wider text-slate-700">
                JAZZCASH (MANUAL)
              </div>
              <div>
                <label htmlFor="jazzcash-account-title" className="block text-xs font-semibold text-slate-700 mb-1">
                  JazzCash Account Title
                </label>
                <input
                  id="jazzcash-account-title"
                  type="text"
                  maxLength={120}
                  value={draft.jazzcash.accountTitle}
                  onChange={(e) => {
                    clearFeedback('jazzcash');
                    setDraft((p) => ({
                      ...p,
                      jazzcash: { ...p.jazzcash, accountTitle: e.target.value },
                    }));
                  }}
                  placeholder="Enter account holder full name"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
                />
              </div>
              <div>
                <label htmlFor="jazzcash-account-number" className="block text-xs font-semibold text-slate-700 mb-1">
                  JazzCash Account Number
                </label>
                <input
                  id="jazzcash-account-number"
                  type="text"
                  maxLength={40}
                  value={draft.jazzcash.accountNumber}
                  onChange={(e) => {
                    clearFeedback('jazzcash');
                    setDraft((p) => ({
                      ...p,
                      jazzcash: { ...p.jazzcash, accountNumber: e.target.value },
                    }));
                  }}
                  placeholder="e.g. 03XX-XXXXXXX"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono outline-none focus:border-[#0B5ED7]"
                />
              </div>
              <div>
                <label htmlFor="jazzcash-instructions" className="block text-xs font-semibold text-slate-700 mb-1">
                  Buyer Instructions
                </label>
                <input
                  id="jazzcash-instructions"
                  type="text"
                  maxLength={250}
                  value={draft.jazzcash.instructions || ''}
                  onChange={(e) => {
                    clearFeedback('jazzcash');
                    setDraft((p) => ({
                      ...p,
                      jazzcash: { ...p.jazzcash, instructions: e.target.value },
                    }));
                  }}
                  placeholder="e.g. Enter TID and upload screenshot after transfer"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
                />
              </div>
            </div>
            {renderSectionFooter('jazzcash', 'Save JazzCash', 'save-jazzcash-btn')}
          </div>

          {/* Easypaisa */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="font-bold text-xs uppercase tracking-wider text-slate-700">
                EASYPAISA (MANUAL)
              </div>
              <div>
                <label htmlFor="easypaisa-account-title" className="block text-xs font-semibold text-slate-700 mb-1">
                  Easypaisa Account Title
                </label>
                <input
                  id="easypaisa-account-title"
                  type="text"
                  maxLength={120}
                  value={draft.easypaisa.accountTitle}
                  onChange={(e) => {
                    clearFeedback('easypaisa');
                    setDraft((p) => ({
                      ...p,
                      easypaisa: { ...p.easypaisa, accountTitle: e.target.value },
                    }));
                  }}
                  placeholder="Enter account holder full name"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
                />
              </div>
              <div>
                <label htmlFor="easypaisa-account-number" className="block text-xs font-semibold text-slate-700 mb-1">
                  Easypaisa Account Number
                </label>
                <input
                  id="easypaisa-account-number"
                  type="text"
                  maxLength={40}
                  value={draft.easypaisa.accountNumber}
                  onChange={(e) => {
                    clearFeedback('easypaisa');
                    setDraft((p) => ({
                      ...p,
                      easypaisa: { ...p.easypaisa, accountNumber: e.target.value },
                    }));
                  }}
                  placeholder="e.g. 03XX-XXXXXXX"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono outline-none focus:border-[#0B5ED7]"
                />
              </div>
              <div>
                <label htmlFor="easypaisa-instructions" className="block text-xs font-semibold text-slate-700 mb-1">
                  Buyer Instructions
                </label>
                <input
                  id="easypaisa-instructions"
                  type="text"
                  maxLength={250}
                  value={draft.easypaisa.instructions || ''}
                  onChange={(e) => {
                    clearFeedback('easypaisa');
                    setDraft((p) => ({
                      ...p,
                      easypaisa: { ...p.easypaisa, instructions: e.target.value },
                    }));
                  }}
                  placeholder="e.g. Include Order ID in reference"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
                />
              </div>
            </div>
            {renderSectionFooter('easypaisa', 'Save Easypaisa', 'save-easypaisa-btn')}
          </div>
        </div>

        {/* Bank Transfer + Raast */}
        <div className="rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-slate-700">
            <Building2 className="w-3.5 h-3.5 text-[#0B5ED7]" />
            <span>BANK TRANSFER (MANUAL) &amp; Raast Note</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="bank-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Bank Name
              </label>
              <input
                id="bank-name"
                type="text"
                maxLength={100}
                value={draft.bank.bankName}
                onChange={(e) => {
                  clearFeedback('bank');
                  setDraft((p) => ({
                    ...p,
                    bank: { ...p.bank, bankName: e.target.value },
                  }));
                }}
                placeholder="e.g. Meezan Bank / HBL"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label htmlFor="bank-account-title" className="block text-xs font-semibold text-slate-700 mb-1">
                Bank Account Title
              </label>
              <input
                id="bank-account-title"
                type="text"
                maxLength={120}
                value={draft.bank.accountTitle}
                onChange={(e) => {
                  clearFeedback('bank');
                  setDraft((p) => ({
                    ...p,
                    bank: { ...p.bank, accountTitle: e.target.value },
                  }));
                }}
                placeholder="Account holder full name"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label htmlFor="bank-account-number" className="block text-xs font-semibold text-slate-700 mb-1">
                Bank Account Number
              </label>
              <input
                id="bank-account-number"
                type="text"
                maxLength={64}
                value={draft.bank.accountNumber}
                onChange={(e) => {
                  clearFeedback('bank');
                  setDraft((p) => ({
                    ...p,
                    bank: { ...p.bank, accountNumber: e.target.value },
                  }));
                }}
                placeholder="Bank account number"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label htmlFor="bank-iban" className="block text-xs font-semibold text-slate-700 mb-1">
                IBAN Number
              </label>
              <input
                id="bank-iban"
                type="text"
                maxLength={64}
                value={draft.bank.iban}
                onChange={(e) => {
                  clearFeedback('bank');
                  setDraft((p) => ({
                    ...p,
                    bank: { ...p.bank, iban: e.target.value },
                  }));
                }}
                placeholder="PKXX XXXX XXXX XXXX"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono outline-none focus:border-[#0B5ED7]"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Bank Transfer Instructions
              </label>
              <input
                type="text"
                maxLength={250}
                value={draft.bank.instructions || ''}
                onChange={(e) => {
                  clearFeedback('bank');
                  setDraft((p) => ({
                    ...p,
                    bank: { ...p.bank, instructions: e.target.value },
                  }));
                }}
                placeholder="Optional transfer verification note"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Raast Status / Coming Soon Note
              </label>
              <input
                type="text"
                maxLength={200}
                value={draft.raastNote}
                onChange={(e) => {
                  clearFeedback('bank');
                  setDraft((p) => ({ ...p, raastNote: e.target.value }));
                }}
                placeholder="Raast Instant Payment integration coming soon."
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
              />
            </div>
          </div>
          {renderSectionFooter('bank', 'Save Bank', 'save-bank-btn')}
        </div>
      </div>

      {/* 3. Stripe & PayPal International Keys */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900">
            <CreditCard className="w-4 h-4 text-[#0B5ED7]" />
            <span>Stripe / PayPal (International Gateways)</span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
            <Lock className="w-3 h-3" />
            Secret keys isolated to Super Admin
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Stripe Keys */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="font-bold text-xs text-slate-800">Stripe (Card / Apple Pay / Google Pay)</div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Stripe Publishable Key
              </label>
              <input
                type="text"
                maxLength={200}
                value={draft.stripePublishableKey}
                onChange={(e) => {
                  clearFeedback('gateway');
                  setDraft((p) => ({ ...p, stripePublishableKey: e.target.value }));
                }}
                placeholder="pk_live_... or pk_test_..."
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Stripe Secret Key (Optional — Admin-Only Vault)
              </label>
              <div className="relative">
                <input
                  type={showStripeSecret ? 'text' : 'password'}
                  maxLength={250}
                  disabled={loadingSecrets}
                  value={secrets.stripeSecretKey}
                  onChange={(e) => {
                    clearFeedback('gateway');
                    setSecrets((p) => ({ ...p, stripeSecretKey: e.target.value }));
                  }}
                  placeholder={loadingSecrets ? 'Loading...' : 'sk_live_... or sk_test_...'}
                  className="w-full h-9 pl-3 pr-9 rounded-lg border border-slate-200 text-xs font-mono outline-none focus:border-[#0B5ED7]"
                />
                <button
                  type="button"
                  onClick={() => setShowStripeSecret((v) => !v)}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Toggle Stripe secret visibility"
                >
                  {showStripeSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {/* PayPal Settings */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="font-bold text-xs text-slate-800">PayPal International</div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                PayPal Merchant Email
              </label>
              <input
                type="email"
                maxLength={180}
                value={draft.paypalEmail}
                onChange={(e) => {
                  clearFeedback('gateway');
                  setDraft((p) => ({ ...p, paypalEmail: e.target.value }));
                }}
                placeholder="payments@yourstore.com"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                PayPal Client ID (Optional)
              </label>
              <input
                type="text"
                maxLength={200}
                value={draft.paypalClientId}
                onChange={(e) => {
                  clearFeedback('gateway');
                  setDraft((p) => ({ ...p, paypalClientId: e.target.value }));
                }}
                placeholder="PayPal REST App Client ID"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono outline-none focus:border-[#0B5ED7]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                PayPal Client Secret (Optional — Admin-Only Vault)
              </label>
              <div className="relative">
                <input
                  type={showPaypalSecret ? 'text' : 'password'}
                  maxLength={250}
                  disabled={loadingSecrets}
                  value={secrets.paypalClientSecret || ''}
                  onChange={(e) => {
                    clearFeedback('gateway');
                    setSecrets((p) => ({ ...p, paypalClientSecret: e.target.value }));
                  }}
                  placeholder={loadingSecrets ? 'Loading...' : 'PayPal Client Secret'}
                  className="w-full h-9 pl-3 pr-9 rounded-lg border border-slate-200 text-xs font-mono outline-none focus:border-[#0B5ED7]"
                />
                <button
                  type="button"
                  onClick={() => setShowPaypalSecret((v) => !v)}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Toggle PayPal secret visibility"
                >
                  {showPaypalSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </div>

        {renderSectionFooter('gateway', 'Save Gateway', 'save-gateway-btn')}
      </div>

      {/* Always-visible Sticky Bottom Save All Bar */}
      <div className="sticky bottom-20 lg:bottom-3 z-20 rounded-2xl border border-slate-200 bg-white/95 backdrop-blur-sm shadow-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          {sectionSuccess.all ? (
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Saved Successfully</span>
            </div>
          ) : sectionErrors.all ? (
            <div className="text-xs font-semibold text-red-600 truncate">
              {sectionErrors.all}
            </div>
          ) : (
            <div className="text-xs text-slate-500">
              Use individual Save buttons above or Save All Payment Settings here.
            </div>
          )}
        </div>
        <button
          type="submit"
          disabled={savingSection !== null}
          className="h-10 px-5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 shrink-0 shadow-xs"
        >
          {savingSection === 'all' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          {savingSection === 'all' ? 'Saving...' : 'Save Payment Settings'}
        </button>
      </div>
    </form>
  );
};
