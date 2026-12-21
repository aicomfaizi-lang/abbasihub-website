import React, { useEffect, useState } from 'react';
import { Check, Copy, Landmark, Smartphone } from 'lucide-react';
import {
  ConfiguredManualMethod,
  copyTextToClipboard,
} from '../lib/manualPayments';
import { useMarketplace } from '../context/MarketplaceContext';
import { formatAppString } from '../i18n/appTranslations';
import {
  translateInstructionAsync,
  translateInstructionSync,
} from '../i18n/instructionTranslator';

interface Props {
  account: ConfiguredManualMethod;
  amountLabel?: string;
}

export const ManualPaymentAccountBox: React.FC<Props> = ({ account, amountLabel }) => {
  const { language, ap } = useMarketplace();
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const rawInstructions = (account.instructions || '').trim();
  const [translatedInstructions, setTranslatedInstructions] = useState<string>(() =>
    rawInstructions ? translateInstructionSync(rawInstructions, language).result : '',
  );
  const [translating, setTranslating] = useState(false);

  useEffect(() => {
    if (!rawInstructions) {
      setTranslatedInstructions('');
      setTranslating(false);
      return;
    }
    if (language === 'EN') {
      setTranslatedInstructions(rawInstructions);
      setTranslating(false);
      return;
    }
    const sync = translateInstructionSync(rawInstructions, language);
    setTranslatedInstructions(sync.result);
    if (sync.exact) {
      setTranslating(false);
      return;
    }
    let active = true;
    setTranslating(true);
    void translateInstructionAsync(rawInstructions, language).then((translated) => {
      if (active) {
        setTranslatedInstructions(translated);
        setTranslating(false);
      }
    });
    return () => {
      active = false;
    };
  }, [rawInstructions, language]);

  const localizedMethodLabel =
    account.id === 'jazzcash'
      ? ap.jazzcash
      : account.id === 'easypaisa'
      ? ap.easypaisa
      : account.id === 'bank'
      ? ap.bankTransfer
      : account.label;

  const handleCopy = async (value: string, fieldKey: string) => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedField(fieldKey);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === fieldKey ? null : prev));
      }, 2000);
    }
  };

  const theme =
    account.id === 'easypaisa'
      ? {
          wrap: 'border-emerald-200 bg-emerald-50/70',
          iconBg: 'bg-emerald-100 text-emerald-700',
          copyBtn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
        }
      : account.id === 'bank'
      ? {
          wrap: 'border-slate-300 bg-slate-50',
          iconBg: 'bg-slate-200 text-slate-800',
          copyBtn: 'bg-slate-800 hover:bg-slate-900 text-white',
        }
      : {
          wrap: 'border-blue-200 bg-blue-50/70',
          iconBg: 'bg-blue-100 text-[#0B5ED7]',
          copyBtn: 'bg-[#0B5ED7] hover:bg-[#094BB0] text-white',
        };

  return (
    <div className={`rounded-xl border p-3.5 sm:p-4 space-y-2.5 text-xs ${theme.wrap}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${theme.iconBg}`}>
            {account.id === 'bank' ? (
              <Landmark className="w-4 h-4" />
            ) : (
              <Smartphone className="w-4 h-4" />
            )}
          </span>
          <span>
            {formatAppString(ap.manualAccountDetailsTitle, { method: localizedMethodLabel })}
          </span>
        </div>
        {amountLabel && (
          <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-extrabold text-slate-900 tabular-nums">
            {formatAppString(ap.sendAmountLabel, { amount: amountLabel })}
          </span>
        )}
      </div>

      <div className="space-y-1.5 bg-white/90 rounded-lg border border-white p-3">
        {account.id === 'bank' && account.bankName && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">{ap.bankName}</span>
            <strong className="text-slate-900 text-end">{account.bankName}</strong>
          </div>
        )}

        {account.accountTitle && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">{ap.accountTitle}</span>
            <strong className="text-slate-900 text-end">{account.accountTitle}</strong>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              {account.id === 'bank'
                ? ap.accountNumber
                : `${localizedMethodLabel} · ${ap.accountNumber}`}
            </div>
            <div className="font-mono font-extrabold text-sm text-slate-900 break-all" dir="ltr">
              {account.accountNumber}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCopy(account.accountNumber, 'number')}
            className={`h-8 px-3 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${theme.copyBtn}`}
          >
            {copiedField === 'number' ? (
              <>
                <Check className="w-3.5 h-3.5" />
                {ap.copied}
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                {ap.copy}
              </>
            )}
          </button>
        </div>

        {account.id === 'bank' && account.iban && account.iban !== account.accountNumber && (
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {ap.iban}
              </div>
              <div className="font-mono font-bold text-xs text-slate-900 break-all" dir="ltr">
                {account.iban}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(account.iban || '', 'iban')}
              className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              {copiedField === 'iban' ? (
                <>
                  <Check className="w-3 h-3 text-emerald-600" />
                  {ap.copied}
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  {ap.copy}
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {rawInstructions && (
        <div className="text-slate-700 leading-relaxed bg-white/70 rounded-lg px-3 py-2 border border-white">
          <span className="font-bold text-slate-900">{ap.instructions}: </span>
          <span data-no-translate="true">
            {translating && translatedInstructions === rawInstructions
              ? `${ap.translatingInstructions}`
              : translatedInstructions || rawInstructions}
          </span>
        </div>
      )}
    </div>
  );
};
