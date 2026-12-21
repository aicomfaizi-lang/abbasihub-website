import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellOff,
  ChevronDown,
  ChevronUp,
  Coins,
  FileText,
  Globe,
  HardDrive,
  Headphones,
  Info,
  Languages,
  Loader2,
  MapPin,
  MessageCircle,
  Moon,
  Settings as SettingsIcon,
  Shield,
  ShoppingBag,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { COUNTRIES, CURRENCY_LIST, LANGUAGES } from '../data/localization';
import { buildWhatsAppOrderUrl } from '../data/catalog';
import { WHATSAPP_ORDER_NUMBER } from '../lib/firebase';
import { clearAllOfflineDownloads, estimateOfflineStorage } from '../lib/offlineDb';
import { CountryCode, CurrencyCode, LanguageCode } from '../types/marketplace';

const APP_VERSION = 'v2.4.0';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const SettingsPage: React.FC = () => {
  const {
    language,
    setLanguage,
    country,
    setCountry,
    currency,
    setCurrency,
    autoDetectCurrency,
    darkMode,
    toggleDarkMode,
    notificationsEnabled,
    toggleNotifications,
    firebaseUser,
    deleteMyAccount,
    refreshCatalog,
    navigate,
    showToast,
    t,
    ap,
  } = useMarketplace();
  const { config } = useSiteConfig();

  const [clearingCache, setClearingCache] = useState(false);
  const [cacheBytes, setCacheBytes] = useState<number>(0);
  const [expandedSection, setExpandedSection] = useState<'privacy' | 'terms' | 'about' | null>(null);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    let active = true;
    void estimateOfflineStorage().then((est) => {
      if (active) setCacheBytes(est.usageBytes);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleClearCache = async () => {
    if (clearingCache) return;
    setClearingCache(true);
    try {
      await clearAllOfflineDownloads();
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      await refreshCatalog();
      const est = await estimateOfflineStorage();
      setCacheBytes(est.usageBytes);
      showToast('App cache cleared successfully!', 'success');
    } catch {
      showToast('Could not clear cache right now.', 'error');
    } finally {
      setClearingCache(false);
    }
  };

  const toggleAccordion = (section: 'privacy' | 'terms' | 'about') => {
    setExpandedSection((prev) => (prev === section ? null : section));
  };

  const appName = config.header.logoText || 'ABBASIHUB';

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-6 py-5 sm:py-8 pb-24 lg:pb-10 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('home')}
            aria-label="Back to Home"
            className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 flex items-center gap-2 truncate">
              <SettingsIcon className="w-5 h-5 text-[#0B5ED7] shrink-0" />
              <span>Settings</span>
            </h1>
            <p className="text-xs text-slate-500 truncate">
              Manage appearance, preferences, cache, support &amp; account
            </p>
          </div>
        </div>
      </div>

      {/* 1. Appearance & Notifications */}
      <section className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50/70">
          <h2 className="font-display font-bold text-xs uppercase tracking-wider text-slate-500">
            Appearance &amp; Alerts
          </h2>
        </div>

        {/* Dark / Light Mode */}
        <div className="px-4 sm:px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0B5ED7] flex items-center justify-center shrink-0">
              {darkMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-500" />}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900">Dark Mode</div>
              <div className="text-xs text-slate-500 truncate">
                {darkMode ? 'Dark theme enabled' : 'Light theme enabled'}
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={darkMode}
            onClick={toggleDarkMode}
            className={`w-12 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 cursor-pointer ${
              darkMode ? 'bg-[#0B5ED7]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                darkMode ? 'translate-x-6' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Notifications ON/OFF */}
        <div className="px-4 sm:px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0B5ED7] flex items-center justify-center shrink-0">
              {notificationsEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4 text-slate-400" />}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900">Notifications</div>
              <div className="text-xs text-slate-500 truncate">
                {notificationsEnabled ? 'Order updates & deals alerts ON' : 'Notifications turned OFF'}
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={notificationsEnabled}
            onClick={toggleNotifications}
            className={`w-12 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 cursor-pointer ${
              notificationsEnabled ? 'bg-[#0B5ED7]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                notificationsEnabled ? 'translate-x-6' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>

      {/* 2. Region & Localization */}
      <section className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50/70">
          <h2 className="font-display font-bold text-xs uppercase tracking-wider text-slate-500">
            Region &amp; Preferences
          </h2>
        </div>

        {/* Language */}
        <div className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <label htmlFor="settings-language" className="flex items-center gap-3 text-sm font-semibold text-slate-900">
            <Languages className="w-4 h-4 text-[#0B5ED7] shrink-0" />
            <span>{ap.language}</span>
          </label>
          <select
            id="settings-language"
            data-no-translate="true"
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value as LanguageCode);
              showToast(ap.languageUpdated, 'success');
            }}
            className="w-full sm:w-64 h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-800 outline-none focus:border-[#0B5ED7]"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.flag} {lang.nativeName} ({lang.name})
              </option>
            ))}
          </select>
        </div>

        {/* Country */}
        <div className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <label htmlFor="settings-country" className="flex items-start gap-3 text-sm font-semibold text-slate-900">
            <MapPin className="w-4 h-4 text-[#0B5ED7] shrink-0 mt-0.5" />
            <div>
              <div>{ap.country}</div>
              <div className="text-[11px] font-normal text-slate-500">
                {currency}
              </div>
            </div>
          </label>
          <select
            id="settings-country"
            data-no-translate="true"
            value={country}
            onChange={(e) => {
              setCountry(e.target.value as CountryCode);
              showToast(ap.countryUpdated, 'success');
            }}
            className="w-full sm:w-64 h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-800 outline-none focus:border-[#0B5ED7]"
          >
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag} {c.name} ({c.currency})
              </option>
            ))}
          </select>
        </div>

        {/* Currency */}
        <div className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <label htmlFor="settings-currency" className="flex items-center gap-3 text-sm font-semibold text-slate-900">
            <Coins className="w-4 h-4 text-[#0B5ED7] shrink-0" />
            <span>{ap.currency}</span>
          </label>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <select
              id="settings-currency"
              data-no-translate="true"
              value={currency}
              onChange={(e) => {
                if (e.target.value === '__AUTO__') {
                  void autoDetectCurrency().then(() => showToast(ap.autoDetectedToast, 'info'));
                } else {
                  setCurrency(e.target.value as CurrencyCode);
                  showToast(ap.currencyUpdated, 'success');
                }
              }}
              className="flex-1 sm:w-52 h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-800 outline-none focus:border-[#0B5ED7]"
            >
              <option value="__AUTO__">🌐 {ap.autoDetect}</option>
              {CURRENCY_LIST.map((cur) => (
                <option key={cur.code} value={cur.code}>
                  {cur.flag} {cur.code} — {cur.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                void autoDetectCurrency().then(() => showToast(ap.autoDetectedToast, 'info'))
              }
              className="h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer shrink-0"
            >
              {ap.autoDetect}
            </button>
          </div>
        </div>
      </section>

      {/* 3. Storage & Clear Cache */}
      <section className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50/70">
          <h2 className="font-display font-bold text-xs uppercase tracking-wider text-slate-500">
            Storage &amp; Data
          </h2>
        </div>

        <div className="px-4 sm:px-5 py-4 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0B5ED7] flex items-center justify-center shrink-0">
              <HardDrive className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900">Clear Cache</div>
              <div className="text-xs text-slate-500 tabular-nums">
                Remove cached images &amp; offline packs ({formatBytes(cacheBytes)} used)
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={clearingCache}
            onClick={() => void handleClearCache()}
            className="h-9 px-4 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
          >
            {clearingCache ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5 text-[#0B5ED7]" />}
            {clearingCache ? 'Clearing...' : 'Clear Cache'}
          </button>
        </div>
      </section>

      {/* 4. Support, Legal & About App */}
      <section className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50/70">
          <h2 className="font-display font-bold text-xs uppercase tracking-wider text-slate-500">
            Support &amp; Information
          </h2>
        </div>

        {/* Help & Support */}
        <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <Headphones className="w-4 h-4 text-[#0B5ED7] shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900">Help &amp; Support</div>
              <div className="text-xs text-slate-500">Buyer protection, returns &amp; 24/7 assistance</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={buildWhatsAppOrderUrl('Assalam-o-Alaikum ABBASIHUB Support! I need help.')}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-3 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
            <button
              type="button"
              onClick={() => navigate('support')}
              className="h-8 px-3 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold cursor-pointer"
            >
              Open Help
            </button>
          </div>
        </div>

        {/* Privacy Policy */}
        <div>
          <button
            type="button"
            onClick={() => toggleAccordion('privacy')}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-left cursor-pointer"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-900">
              <Shield className="w-4 h-4 text-[#0B5ED7] shrink-0" />
              <span>Privacy Policy</span>
            </span>
            {expandedSection === 'privacy' ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>
          {expandedSection === 'privacy' && (
            <div className="px-4 sm:px-5 pb-4 text-xs text-slate-600 leading-relaxed space-y-2">
              <p>
                {appName} protects your personal information and order details using Firebase Authentication and strict Firestore access rules.
              </p>
              <p>
                Your address, phone number, and KYC verification details are isolated to your account and order fulfillment needs. You can permanently delete your account and personal records anytime from Settings or My Account.
              </p>
            </div>
          )}
        </div>

        {/* Terms */}
        <div>
          <button
            type="button"
            onClick={() => toggleAccordion('terms')}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-left cursor-pointer"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-900">
              <FileText className="w-4 h-4 text-[#0B5ED7] shrink-0" />
              <span>Terms &amp; Conditions</span>
            </span>
            {expandedSection === 'terms' ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>
          {expandedSection === 'terms' && (
            <div className="px-4 sm:px-5 pb-4 text-xs text-slate-600 leading-relaxed space-y-2">
              <p>
                {appName} connects buyers with verified independent sellers nationwide. Sellers are responsible for accurate listings, stock availability, and timely dispatch.
              </p>
              <p>
                Eligible orders qualify for 7-day return and dispute review. Fraudulent listings, counterfeit goods, or policy violations may result in product suspension or account removal.
              </p>
            </div>
          )}
        </div>

        {/* About App */}
        <div>
          <button
            type="button"
            onClick={() => toggleAccordion('about')}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-left cursor-pointer"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-900">
              <Info className="w-4 h-4 text-[#0B5ED7] shrink-0" />
              <span>About App</span>
            </span>
            {expandedSection === 'about' ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>
          {expandedSection === 'about' && (
            <div className="px-4 sm:px-5 pb-4 flex items-start gap-3">
              {config.header.logoImage ? (
                <img
                  src={config.header.logoImage}
                  alt={appName}
                  className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-[#0B5ED7] text-white flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-5 h-5" />
                </div>
              )}
              <div className="text-xs text-slate-600 leading-relaxed space-y-1">
                <div className="font-display font-bold text-sm text-slate-900">{appName}</div>
                <div className="font-medium text-[#0B5ED7]">{t.tagline}</div>
                <p>{config.footer.aboutText}</p>
                <p className="text-slate-500">
                  Support: {config.footer.whatsapp || WHATSAPP_ORDER_NUMBER} · {config.footer.email}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Version */}
        <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-900">
            <Globe className="w-4 h-4 text-[#0B5ED7] shrink-0" />
            <span>Version</span>
          </span>
          <span className="px-2.5 py-1 rounded-md bg-slate-100 text-xs font-mono font-semibold text-slate-700">
            {APP_VERSION}
          </span>
        </div>
      </section>

      {/* 5. Account & Delete My Account */}
      <section className="bg-red-50/70 rounded-2xl border border-red-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-red-900">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>Delete My Account</span>
          </div>
          <p className="text-xs text-red-700 leading-relaxed">
            {firebaseUser
              ? `Permanently delete ${firebaseUser.email || 'your account'} from Firebase Auth and Firestore, remove your listed products, and anonymize old orders.`
              : 'Sign in to permanently delete your account and personal records.'}
          </p>
        </div>

        {firebaseUser ? (
          <button
            type="button"
            onClick={() => {
              setDeleteError('');
              setDeletePassword('');
              setDeleteModalOpen(true);
            }}
            className="h-10 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete My Account
          </button>
        ) : (
          <button
            type="button"
            onClick={() => navigate('login')}
            className="h-10 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold cursor-pointer shrink-0"
          >
            Login
          </button>
        )}
      </section>

      {/* Confirm Delete My Account Modal */}
      {deleteModalOpen && firebaseUser && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display font-extrabold text-base text-slate-900">
                    Delete My Account?
                  </h3>
                  <p className="text-xs text-slate-500 truncate max-w-[240px]">
                    {firebaseUser.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setDeleteModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-800 space-y-1.5">
              <div className="font-bold">This action cannot be undone:</div>
              <ul className="list-disc pl-4 space-y-1">
                <li>Your Firebase Auth account &amp; Firestore profile will be permanently deleted.</li>
                <li>Any seller store and products you listed will be removed.</li>
                <li>Your past orders will remain in records as &quot;Deleted User&quot;.</li>
                <li>Your Gmail will be freed to register again anytime.</li>
              </ul>
            </div>

            {!firebaseUser.providerData.some((p) => p.providerId === 'google.com') &&
              firebaseUser.providerData.some((p) => p.providerId === 'password') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Confirm Your Password
                  </label>
                  <input
                    type="password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Enter account password"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-red-500"
                  />
                </div>
              )}

            {deleteError && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setDeleteModalOpen(false)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={async () => {
                  setDeleteError('');
                  setDeletingAccount(true);
                  try {
                    await deleteMyAccount(deletePassword || undefined);
                    setDeleteModalOpen(false);
                  } catch (err) {
                    const msg =
                      err instanceof Error
                        ? err.message
                        : 'Could not delete account. Please sign in again and retry.';
                    setDeleteError(msg);
                    showToast(msg, 'error');
                  } finally {
                    setDeletingAccount(false);
                  }
                }}
                className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {deletingAccount ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    Yes, Permanently Delete
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
