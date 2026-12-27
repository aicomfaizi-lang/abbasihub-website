import React, { useEffect, useState } from 'react';
import { Coins, Loader2, RotateCcw, Save } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { CURRENCIES, CurrencyCode } from '../../data/localization';
import {
  DEFAULT_CURRENCY_RATES,
  EDITABLE_CURRENCY_CODES,
  formatMoney,
} from '../../lib/currency';
import { formatAppString } from '../../i18n/appTranslations';

interface Props {
  onLog?: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast?: (text: string, type?: 'success' | 'info' | 'error') => void;
}

export const CurrencyRatesSettingsCard: React.FC<Props> = ({ onLog, showToast }) => {
  const { currencyRates, saveCurrencyRates, ap } = useMarketplace();
  const safeRates = currencyRates && typeof currencyRates === 'object' ? currencyRates : DEFAULT_CURRENCY_RATES;
  const [draft, setDraft] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const code of EDITABLE_CURRENCY_CODES) {
      init[code] = String(safeRates[code] ?? DEFAULT_CURRENCY_RATES[code] ?? 1);
    }
    return init;
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const code of EDITABLE_CURRENCY_CODES) {
      next[code] = String(safeRates[code] ?? DEFAULT_CURRENCY_RATES[code] ?? 1);
    }
    setDraft(next);
  }, [safeRates]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericRates: Record<string, number> = { ...safeRates, PKR: 1 };
    for (const code of EDITABLE_CURRENCY_CODES) {
      const val = Number(draft[code]);
      if (!Number.isFinite(val) || val <= 0) {
        showToast?.(`Invalid exchange rate for ${code}. Must be greater than 0.`, 'error');
        return;
      }
      numericRates[code] = Number(val.toFixed(4));
    }

    setSaving(true);
    try {
      await saveCurrencyRates(numericRates);
      await onLog?.(
        'currency_rates_updated',
        'config',
        'currencyRates',
        `Updated live rates (USD=${numericRates.USD}, EUR=${numericRates.EUR}, GBP=${numericRates.GBP}, AED=${numericRates.AED}, SAR=${numericRates.SAR})`,
      );
      showToast?.(ap.currencyRatesSaved, 'success');
    } catch (err) {
      showToast?.(
        err instanceof Error ? err.message : 'Failed to save currency rates.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    const reset: Record<string, string> = {};
    for (const code of EDITABLE_CURRENCY_CODES) {
      reset[code] = String(DEFAULT_CURRENCY_RATES[code] ?? 1);
    }
    setDraft(reset);
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <Coins className="w-5 h-5 text-[#0B5ED7]" />
            {ap.currencyRatesTitle}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">{ap.currencyRatesDesc}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="h-9 px-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {ap.currencyRatesResetBtn}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? ap.sending : ap.currencyRatesSaveBtn}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-slate-700">
        <strong>PKR = 1 (Base Currency)</strong> — All orders, wallet balances, and payouts are stored canonically in PKR in Firestore. Storefront displays converted values using <code>Display = BasePKR / Rate</code>.
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {EDITABLE_CURRENCY_CODES.map((code: CurrencyCode) => {
          const meta = CURRENCIES[code];
          const numVal = Number(draft[code]) || DEFAULT_CURRENCY_RATES[code] || 1;
          const previewFormatted = formatMoney(1000, code, { ...currencyRates, [code]: numVal });
          return (
            <div
              key={code}
              className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-lg">{meta.flag}</span>
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-slate-900">{code}</div>
                    <div className="text-[11px] text-slate-500 truncate">{meta.name}</div>
                  </div>
                </div>
                <span className="text-[11px] font-mono font-bold text-[#0B5ED7] shrink-0">
                  {meta.symbol}
                </span>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                  {formatAppString(ap.ratePerUnitHint, { code })}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.0001"
                  required
                  value={draft[code] ?? ''}
                  onChange={(e) => setDraft((prev) => ({ ...prev, [code]: e.target.value }))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm font-mono font-bold text-slate-900 outline-none focus:border-[#0B5ED7]"
                />
              </div>

              <div className="text-[11px] text-slate-600 tabular-nums">
                {formatAppString(ap.exampleConversion, { value: previewFormatted })}
              </div>
            </div>
          );
        })}
      </div>
    </form>
  );
};
