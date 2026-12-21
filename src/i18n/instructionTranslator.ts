import { LanguageCode } from '../data/localization';

const CACHE_KEY = 'abbasihub_inst_tx_v1';

const LANG_TO_ISO: Partial<Record<LanguageCode, string>> = {
  EN: 'en',
  UR: 'ur',
  SD: 'sd',
  BAL: 'ur',
  PA: 'pa',
  SKR: 'ur',
  AR: 'ar',
  HI: 'hi',
  FR: 'fr',
  ES: 'es',
  DE: 'de',
  TR: 'tr',
  ZH: 'zh-CN',
  PT: 'pt',
  RU: 'ru',
  JA: 'ja',
  KO: 'ko',
  IT: 'it',
  NL: 'nl',
  ID: 'id',
  MS: 'ms',
  TH: 'th',
  VI: 'vi',
  BN: 'bn',
  FA: 'fa',
};

/**
 * Instant built-in translations for common Admin Payment Settings buyer instructions.
 * Matches exact or substring English phrases so non-English users see native script immediately.
 */
const COMMON_INSTRUCTION_PHRASES: Array<{
  enMatch: RegExp;
  translations: Partial<Record<string, string>>;
}> = [
  {
    enMatch: /send\s+(me\s+|money\s+|payment\s+|amount\s+)?(in|to)\s+this\s+account/i,
    translations: {
      ur: 'اس اکاؤنٹ میں رقم بھیجیں',
      ar: 'أرسل المبلغ إلى هذا الحساب',
      hi: 'इस खाते में राशि भेजें',
      fr: 'Envoyez le montant sur ce compte',
      es: 'Envía el monto a esta cuenta',
      de: 'Senden Sie den Betrag an dieses Konto',
      tr: 'Ödemeyi bu hesaba gönderin',
      zh: '请将款项转入此账户',
    },
  },
  {
    enMatch: /send\s+exact\s+amount/i,
    translations: {
      ur: 'بالکل درست رقم بھیجیں',
      ar: 'أرسل المبلغ بالضبط',
      hi: 'सटीक राशि भेजें',
      fr: 'Envoyez le montant exact',
      es: 'Envía el monto exacto',
      de: 'Senden Sie den genauen Betrag',
      tr: 'Tam tutarı gönderin',
      zh: '请支付准确金额',
    },
  },
  {
    enMatch: /upload\s+(payment\s+)?screenshot/i,
    translations: {
      ur: 'ادائیگی کا اسکرین شاٹ اپلوڈ کریں',
      ar: 'ارفع لقطة شاشة الدفع',
      hi: 'भुगतान स्क्रीनशॉट अपलोड करें',
      fr: 'Importez la capture d’écran du paiement',
      es: 'Sube la captura de pago',
      de: 'Laden Sie den Zahlungs-Screenshot hoch',
      tr: 'Ödeme ekran görüntüsünü yükleyin',
      zh: '请上传付款截图',
    },
  },
  {
    enMatch: /enter\s+(transaction\s+id|tid)/i,
    translations: {
      ur: 'ٹرانزیکشن آئی ڈی (TID) درج کریں',
      ar: 'أدخل رقم المعاملة (TID)',
      hi: 'ट्रांज़ैक्शन आईडी (TID) दर्ज करें',
      fr: 'Saisissez l’ID de transaction (TID)',
      es: 'Ingresa el ID de transacción (TID)',
      de: 'Geben Sie die Transaktions-ID (TID) ein',
      tr: 'İşlem numarasını (TID) girin',
      zh: '请输入交易编号 (TID)',
    },
  },
  {
    enMatch: /wait\s+for\s+(admin\s+)?approval/i,
    translations: {
      ur: 'ایڈمن کی منظوری کا انتظار کریں',
      ar: 'انتظر موافقة الإدارة',
      hi: 'एडमिन की मंज़ूरी की प्रतीक्षा करें',
      fr: 'Attendez l’approbation de l’administrateur',
      es: 'Espera la aprobación del administrador',
      de: 'Warten Sie auf die Admin-Genehmigung',
      tr: 'Yönetici onayını bekleyin',
      zh: '请等待管理员审核',
    },
  },
  {
    enMatch: /do\s+not\s+send\s+from\s+third\s+party/i,
    translations: {
      ur: 'کسی تیسرے فریق کے اکاؤنٹ سے رقم نہ بھیجیں',
      ar: 'لا ترسل من حساب طرف ثالث',
      hi: 'किसी तीसरे पक्ष के खाते से न भेजें',
      fr: 'N’envoyez pas depuis un compte tiers',
      es: 'No envíes desde cuentas de terceros',
      de: 'Nicht von Drittkonten senden',
      tr: 'Üçüncü taraf hesaptan göndermeyin',
      zh: '请勿使用第三方账户转账',
    },
  },
  {
    enMatch: /after\s+payment/i,
    translations: {
      ur: 'ادائیگی کے بعد',
      ar: 'بعد الدفع',
      hi: 'भुगतान के बाद',
      fr: 'Après paiement',
      es: 'Después del pago',
      de: 'Nach der Zahlung',
      tr: 'Ödemeden sonra',
      zh: '付款后',
    },
  },
  {
    enMatch: /contact\s+(admin|support)/i,
    translations: {
      ur: 'ایڈمن یا سپورٹ سے رابطہ کریں',
      ar: 'تواصل مع الدعم',
      hi: 'सहायता से संपर्क करें',
      fr: 'Contactez le support',
      es: 'Contacta a soporte',
      de: 'Support kontaktieren',
      tr: 'Destek ile iletişime geçin',
      zh: '请联系客服',
    },
  },
  {
    enMatch: /instant\s+transfer/i,
    translations: {
      ur: 'فوری ٹرانسفر',
      ar: 'تحويل فوري',
      hi: 'तुरंत ट्रांसफर',
      fr: 'Virement instantané',
      es: 'Transferencia instantánea',
      de: 'Sofortüberweisung',
      tr: 'Anında transfer',
      zh: '即时转账',
    },
  },
  {
    enMatch: /verify\s+your\s+payment|verify\s+after\s+payment/i,
    translations: {
      ur: 'ادائیگی کی تصدیق کریں',
      ar: 'تحقق من دفعتك',
      hi: 'अपने भुगतान की पुष्टि करें',
      fr: 'Vérifiez votre paiement',
      es: 'Verifica tu pago',
      de: 'Zahlung bestätigen',
      tr: 'Ödemenizi doğrulayın',
      zh: '核实您的付款',
    },
  },
];

function getCacheKey(lang: LanguageCode, text: string): string {
  return `${lang}::${text.trim().toLowerCase()}`;
}

function readLocalCache(): Record<string, string> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeLocalCache(cache: Record<string, string>): void {
  try {
    // Keep cache compact (max 150 entries)
    const entries = Object.entries(cache);
    const trimmed = entries.length > 150 ? Object.fromEntries(entries.slice(-150)) : cache;
    localStorage.setItem(CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota
  }
}

function shortKeyForLang(lang: LanguageCode): string {
  if (lang === 'ZH') return 'zh';
  if (['UR', 'SD', 'BAL', 'PA', 'SKR'].includes(lang)) return 'ur';
  return lang.toLowerCase();
}

/**
 * Synchronous best-effort translation using localStorage cache + built-in phrase dictionary.
 */
export function translateInstructionSync(text: string, lang: LanguageCode): {
  result: string;
  exact: boolean;
} {
  const clean = (text || '').trim();
  if (!clean || lang === 'EN') return { result: clean, exact: true };

  // Check persistent cache first
  const cache = readLocalCache();
  const cached = cache[getCacheKey(lang, clean)];
  if (cached) return { result: cached, exact: true };

  // Check built-in phrase rules
  const key = shortKeyForLang(lang);
  const matchedSegments: string[] = [];
  for (const rule of COMMON_INSTRUCTION_PHRASES) {
    if (rule.enMatch.test(clean) && rule.translations[key]) {
      matchedSegments.push(rule.translations[key] as string);
    }
  }
  if (matchedSegments.length > 0) {
    return { result: matchedSegments.join('. '), exact: false };
  }

  return { result: clean, exact: false };
}

/**
 * Async auto-translation for Admin-authored Buyer Instructions using server proxy `/api/translate`.
 * Results are cached in localStorage so repeated renders are instantaneous and offline-friendly.
 */
export async function translateInstructionAsync(
  text: string,
  lang: LanguageCode,
): Promise<string> {
  const clean = (text || '').trim();
  if (!clean || lang === 'EN') return clean;

  const cache = readLocalCache();
  const cacheKey = getCacheKey(lang, clean);
  if (cache[cacheKey]) return cache[cacheKey];

  const targetIso = LANG_TO_ISO[lang];
  if (!targetIso || targetIso === 'en') return clean;

  try {
    const resp = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean, target: targetIso }),
    });
    if (!resp.ok) return translateInstructionSync(clean, lang).result;
    const data = (await resp.json().catch(() => null)) as { ok?: boolean; translated?: string } | null;
    if (data?.ok && data.translated && data.translated.trim()) {
      const translated = data.translated.trim();
      cache[cacheKey] = translated;
      writeLocalCache(cache);
      return translated;
    }
  } catch {
    // Graceful offline fallback
  }
  return translateInstructionSync(clean, lang).result;
}
