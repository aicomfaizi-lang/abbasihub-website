import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  Eye,
  LayoutPanelTop,
  Link2,
  Loader2,
  Mail,
  MessageSquare,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  Trash2,
} from 'lucide-react';
import { useSiteConfig } from '../../context/SiteConfigContext';
import {
  DEFAULT_FOOTER_SETTINGS,
  FooterLinkConfig,
  FooterPaymentLogosConfig,
  FooterSettingsConfig,
  normalizeFooterSettings,
  saveFooterSettingsToFirestore,
} from '../../lib/footerSettings';
import { safeArray } from '../../lib/safeArrays';
import { hasRichHtmlMarkup, stripHtmlToPlainText } from '../../lib/richTextHtml';
import { buildWhatsAppSupportUrl } from '../../lib/supportContact';
import { FooterRichTextEditor } from '../../components/admin/FooterRichTextEditor';
import { SafeStyledHtml } from '../../components/SafeStyledHtml';

interface FooterSettingsPanelProps {
  adminEmail: string;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

type LinkColumnKey =
  | 'aboutLinks'
  | 'customerServiceLinks'
  | 'shoppingLinks'
  | 'policyLinks';

const LINK_COLUMN_META: Array<{ key: LinkColumnKey; title: string; subtitle: string }> = [
  {
    key: 'aboutLinks',
    title: 'ABOUT MARKETPLACE',
    subtitle: 'Example: About Us (#about), Our Marketplace (/category/all), Contact Us (#contact-support)',
  },
  {
    key: 'customerServiceLinks',
    title: 'CUSTOMER SERVICE',
    subtitle: 'Example: Help Center (/support), Track Order (/track-order), FAQs (#faqs)',
  },
  {
    key: 'shoppingLinks',
    title: 'SHOPPING',
    subtitle: 'Example: All Categories (/category/all), Best Sellers (/category/bestsellers)',
  },
  {
    key: 'policyLinks',
    title: 'POLICIES',
    subtitle: 'Example: Privacy Policy (#privacy-policy), Terms & Conditions (#terms)',
  },
];

const PAYMENT_LOGO_ITEMS: Array<{ key: keyof FooterPaymentLogosConfig; label: string }> = [
  { key: 'visa', label: 'Visa' },
  { key: 'mastercard', label: 'Mastercard' },
  { key: 'jazzcash', label: 'JazzCash' },
  { key: 'easypaisa', label: 'Easypaisa' },
  { key: 'cod', label: 'COD (Cash on Delivery)' },
  { key: 'stripe', label: 'Stripe' },
  { key: 'paypal', label: 'PayPal' },
  { key: 'applePay', label: 'Apple Pay' },
  { key: 'googlePay', label: 'Google Pay' },
];

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`h-7 px-2.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
      checked ? 'bg-[#0B5ED7] text-white' : 'bg-slate-200 text-slate-600'
    }`}
  >
    <span className={`w-2 h-2 rounded-full ${checked ? 'bg-white' : 'bg-slate-500'}`} />
    {checked ? 'ON' : 'OFF'}
  </button>
);

export const FooterSettingsPanel: React.FC<FooterSettingsPanelProps> = ({
  adminEmail,
  onLog,
  showToast,
}) => {
  const { websiteName, footerSettings, setFooterSettingsLocal } = useSiteConfig();
  const [sectionTab, setSectionTab] = useState<'content' | 'style-editor'>('content');
  const [draft, setDraft] = useState<FooterSettingsConfig>(() => normalizeFooterSettings(footerSettings));
  const [saving, setSaving] = useState(false);

  // Sync draft when remote footerSettings updates
  useEffect(() => {
    setDraft(normalizeFooterSettings(footerSettings));
  }, [footerSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await saveFooterSettingsToFirestore(draft, adminEmail);
      setFooterSettingsLocal(saved);
      setDraft(saved);
      void onLog(
        'footer_settings_updated',
        'config',
        'footerSettings',
        `Updated live footer settings (email=${saved.email}, newsletter=${saved.showNewsletter}, installApp=${saved.showInstallAppButton}, richStyles=true).`,
      );
      showToast('Footer Settings & Text Styles saved! Live footer updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save Footer Settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setDraft({
      ...DEFAULT_FOOTER_SETTINGS,
      aboutLinks: DEFAULT_FOOTER_SETTINGS.aboutLinks.map((l) => ({ ...l })),
      customerServiceLinks: DEFAULT_FOOTER_SETTINGS.customerServiceLinks.map((l) => ({ ...l })),
      shoppingLinks: DEFAULT_FOOTER_SETTINGS.shoppingLinks.map((l) => ({ ...l })),
      policyLinks: DEFAULT_FOOTER_SETTINGS.policyLinks.map((l) => ({ ...l })),
      paymentLogos: { ...DEFAULT_FOOTER_SETTINGS.paymentLogos },
    });
    showToast('Defaults loaded into form. Click Save Footer Settings to publish.', 'info');
  };

  const updateLinkRow = (
    column: LinkColumnKey,
    index: number,
    patch: Partial<FooterLinkConfig>,
  ) => {
    setDraft((prev) => ({
      ...prev,
      [column]: safeArray(prev[column]).map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }));
  };

  const addLinkRow = (column: LinkColumnKey) => {
    setDraft((prev) => ({
      ...prev,
      [column]: [
        ...safeArray(prev[column]),
        {
          id: `${column}-${Date.now()}`,
          label: 'New Link',
          href: '/support',
        },
      ],
    }));
  };

  const removeLinkRow = (column: LinkColumnKey, index: number) => {
    setDraft((prev) => ({
      ...prev,
      [column]: safeArray(prev[column]).filter((_, i) => i !== index),
    }));
  };

  const whatsappPreviewUrl = buildWhatsAppSupportUrl(draft.whatsappNumber || draft.phone);

  const renderStyledFieldHint = (value: string, fieldLabel: string) => (
    <div className="flex items-center justify-between gap-2 mb-1">
      <label className="font-semibold text-slate-700">{fieldLabel}</label>
      <button
        type="button"
        onClick={() => setSectionTab('style-editor')}
        className="text-[10px] font-bold text-[#0B5ED7] hover:underline inline-flex items-center gap-1 cursor-pointer"
      >
        <Palette className="w-3 h-3" />
        {hasRichHtmlMarkup(value) ? 'Styled HTML — Edit in Style Editor' : 'Style in Text Style Editor'}
      </button>
    </div>
  );

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {/* Header + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <LayoutPanelTop className="w-5 h-5 text-[#0B5ED7]" /> Footer Settings
          </h1>
          <p className="text-xs text-slate-500">
            Edit all footer content, links, payment logos, and rich text colors/sizes live without touching code.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={saving}
            className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : 'Save Footer Settings'}
          </button>
        </div>
      </div>

      {/* Sub-navigation: Content & Links vs SEPARATE Text Style Editor */}
      <div className="bg-white rounded-xl border border-slate-200 p-1.5 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSectionTab('content')}
          className={`h-9 px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            sectionTab === 'content'
              ? 'bg-[#0B5ED7] text-white'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <LayoutPanelTop className="w-3.5 h-3.5" /> Content, Links &amp; Toggles
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('style-editor')}
          className={`h-9 px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            sectionTab === 'style-editor'
              ? 'bg-[#0B5ED7] text-white'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Palette className="w-3.5 h-3.5" /> Text Style Editor
        </button>
      </div>

      {/* ==================== SEPARATE TEXT STYLE EDITOR ==================== */}
      {sectionTab === 'style-editor' && (
        <div className="space-y-5">
          {/* Instructions Banner */}
          <div className="rounded-xl bg-blue-50 border border-blue-200 p-4 text-xs text-[#0A3A82] space-y-1">
            <div className="font-display font-bold text-sm flex items-center gap-2">
              <Palette className="w-4 h-4 text-[#0B5ED7]" /> Rich Text Style Editor
            </div>
            <p className="leading-relaxed">
              Highlight any word or <strong>part of a word</strong> inside <strong>&quot;{websiteName}&quot;</strong> and apply colors, background highlights, font sizes (12px–32px), bold, italic, underline, and alignment. Styles are saved as safe HTML and displayed identically on your live navy blue footer.
            </p>
          </div>

          {/* Live Navy Blue Footer Style Preview */}
          <section className="rounded-xl bg-[#0B1F3A] text-slate-200 p-5 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-300 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" /> Live Footer Style Preview
              </div>
              <span className="text-[10px] text-slate-400">Matches actual website footer colors</span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 space-y-2.5">
                <div className="font-display font-extrabold text-xl text-white">
                  <SafeStyledHtml html={draft.brandHeading} fallback={websiteName} />
                </div>
                <SafeStyledHtml
                  as="p"
                  html={draft.aboutText}
                  className="text-sm text-slate-200 leading-relaxed"
                />
                <div className="rounded-lg bg-white/5 border border-white/15 p-3 space-y-1.5 mt-2">
                  <SafeStyledHtml
                    as="div"
                    html={draft.supportHeading}
                    className="font-display font-semibold text-sm text-white"
                  />
                  <SafeStyledHtml
                    as="p"
                    html={draft.supportDescription}
                    className="text-xs text-slate-300 leading-relaxed"
                  />
                  <SafeStyledHtml
                    as="p"
                    html={draft.supportNote}
                    className="text-xs text-slate-300 leading-relaxed"
                  />
                </div>
              </div>

              <div className="lg:col-span-6 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <SafeStyledHtml
                    as="h4"
                    html={draft.aboutHeading}
                    className="font-display font-semibold text-white text-xs tracking-wider uppercase"
                  />
                  <SafeStyledHtml
                    as="h4"
                    html={draft.customerServiceHeading}
                    className="font-display font-semibold text-white text-xs tracking-wider uppercase"
                  />
                  <SafeStyledHtml
                    as="h4"
                    html={draft.shoppingHeading}
                    className="font-display font-semibold text-white text-xs tracking-wider uppercase"
                  />
                  <SafeStyledHtml
                    as="h4"
                    html={draft.policiesHeading}
                    className="font-display font-semibold text-white text-xs tracking-wider uppercase"
                  />
                </div>
                <div className="pt-2 border-t border-white/10 space-y-1">
                  <SafeStyledHtml
                    as="h4"
                    html={draft.newsletterHeading}
                    className="font-display font-semibold text-white text-sm"
                  />
                  <SafeStyledHtml
                    as="p"
                    html={draft.newsletterDescription}
                    className="text-xs text-slate-300"
                  />
                </div>
                <div className="pt-2 border-t border-white/10 text-xs text-slate-300">
                  <SafeStyledHtml html={draft.copyrightText} />
                </div>
              </div>
            </div>
          </section>

          {/* Brand & Tagline Rich Editors */}
          <div className="space-y-4">
            <h2 className="font-display font-bold text-sm text-slate-900">Brand &amp; Tagline</h2>
            <FooterRichTextEditor
              label="Brand Name / Footer Logo Heading"
              helperText={`Customize styling or colors for "${websiteName}".`}
              value={draft.brandHeading}
              onChange={(next) => setDraft((p) => ({ ...p, brandHeading: next }))}
              defaultFontSize={20}
            />
            <FooterRichTextEditor
              label="Footer Tagline Text"
              helperText="Shown below your logo in the footer."
              value={draft.aboutText}
              onChange={(next) => setDraft((p) => ({ ...p, aboutText: next }))}
              defaultFontSize={14}
              multiline
            />
          </div>

          {/* Support Box Rich Editors */}
          <div className="space-y-4 pt-2 border-t border-slate-200">
            <h2 className="font-display font-bold text-sm text-slate-900">Customer Support Box</h2>
            <FooterRichTextEditor
              label="Support Heading"
              value={draft.supportHeading}
              onChange={(next) => setDraft((p) => ({ ...p, supportHeading: next }))}
              defaultFontSize={14}
            />
            <FooterRichTextEditor
              label="Support Description Text"
              value={draft.supportDescription}
              onChange={(next) => setDraft((p) => ({ ...p, supportDescription: next }))}
              defaultFontSize={12}
              multiline
            />
            <FooterRichTextEditor
              label="Support Note Text"
              value={draft.supportNote}
              onChange={(next) => setDraft((p) => ({ ...p, supportNote: next }))}
              defaultFontSize={12}
              multiline
            />
          </div>

          {/* Footer Column Headings Rich Editors */}
          <div className="space-y-4 pt-2 border-t border-slate-200">
            <h2 className="font-display font-bold text-sm text-slate-900">Footer Column Headings</h2>
            <FooterRichTextEditor
              label="Column 1 Heading (About)"
              value={draft.aboutHeading}
              onChange={(next) => setDraft((p) => ({ ...p, aboutHeading: next }))}
              defaultFontSize={12}
            />
            <FooterRichTextEditor
              label="Column 2 Heading (Customer Service)"
              value={draft.customerServiceHeading}
              onChange={(next) => setDraft((p) => ({ ...p, customerServiceHeading: next }))}
              defaultFontSize={12}
            />
            <FooterRichTextEditor
              label="Column 3 Heading (Shopping)"
              value={draft.shoppingHeading}
              onChange={(next) => setDraft((p) => ({ ...p, shoppingHeading: next }))}
              defaultFontSize={12}
            />
            <FooterRichTextEditor
              label="Column 4 Heading (Policies)"
              value={draft.policiesHeading}
              onChange={(next) => setDraft((p) => ({ ...p, policiesHeading: next }))}
              defaultFontSize={12}
            />
          </div>

          {/* Newsletter & Copyright Rich Editors */}
          <div className="space-y-4 pt-2 border-t border-slate-200">
            <h2 className="font-display font-bold text-sm text-slate-900">Newsletter &amp; Copyright</h2>
            <FooterRichTextEditor
              label="Newsletter Heading"
              value={draft.newsletterHeading}
              onChange={(next) => setDraft((p) => ({ ...p, newsletterHeading: next }))}
              defaultFontSize={14}
            />
            <FooterRichTextEditor
              label="Newsletter Description Text"
              value={draft.newsletterDescription}
              onChange={(next) => setDraft((p) => ({ ...p, newsletterDescription: next }))}
              defaultFontSize={12}
              multiline
            />
            <FooterRichTextEditor
              label="Copyright Text"
              value={draft.copyrightText}
              onChange={(next) => setDraft((p) => ({ ...p, copyrightText: next }))}
              defaultFontSize={12}
            />
          </div>
        </div>
      )}

      {/* ==================== CONTENT, LINKS & TOGGLES ==================== */}
      {sectionTab === 'content' && (
        <div className="space-y-5">
          {/* A) Brand Info */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="font-display font-bold text-sm text-slate-900">A) Brand Info</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="md:col-span-2">
                {renderStyledFieldHint(draft.aboutText, 'Footer Tagline Text')}
                {hasRichHtmlMarkup(draft.aboutText) ? (
                  <div className="rounded-lg border border-slate-200 bg-[#0B1F3A] px-3.5 py-2.5 text-sm text-slate-100">
                    <SafeStyledHtml html={draft.aboutText} />
                  </div>
                ) : (
                  <textarea
                    rows={2}
                    value={draft.aboutText}
                    onChange={(e) => setDraft((p) => ({ ...p, aboutText: e.target.value }))}
                    placeholder="Everything You Need, All in One Place. Shop thousands of products..."
                    className="w-full p-2.5 rounded-lg border border-slate-200 focus:border-[#0B5ED7] outline-none"
                  />
                )}
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={draft.address}
                  onChange={(e) => setDraft((p) => ({ ...p, address: e.target.value }))}
                  placeholder="Islamabad, Pakistan"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 focus:border-[#0B5ED7] outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={draft.phone}
                  onChange={(e) => setDraft((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="03168703692"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 focus:border-[#0B5ED7] outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Support Email</label>
                <input
                  type="email"
                  value={draft.email}
                  onChange={(e) => setDraft((p) => ({ ...p, email: e.target.value }))}
                  placeholder="abbaskaghulam04@gmail.com"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 focus:border-[#0B5ED7] outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Email Support button &amp; footer mailto link automatically use this email.
                </p>
              </div>
              <div>
                {renderStyledFieldHint(draft.copyrightText, 'Copyright Text')}
                {hasRichHtmlMarkup(draft.copyrightText) ? (
                  <div className="rounded-lg border border-slate-200 bg-[#0B1F3A] px-3 py-2 text-xs text-slate-100 min-h-9 flex items-center">
                    <SafeStyledHtml html={draft.copyrightText} />
                  </div>
                ) : (
                  <input
                    type="text"
                    value={draft.copyrightText}
                    onChange={(e) => setDraft((p) => ({ ...p, copyrightText: e.target.value }))}
                    placeholder={`© ${new Date().getFullYear()} ${websiteName} (abbasihub.pk). All rights reserved.`}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 focus:border-[#0B5ED7] outline-none"
                  />
                )}
              </div>
            </div>
          </section>

          {/* B) Customer Support Box */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#0B5ED7]" /> B) Customer Support Box
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                {renderStyledFieldHint(draft.supportHeading, 'Support Heading')}
                {hasRichHtmlMarkup(draft.supportHeading) ? (
                  <div className="rounded-lg border border-slate-200 bg-[#0B1F3A] px-3 py-2 text-sm text-white min-h-9 flex items-center">
                    <SafeStyledHtml html={draft.supportHeading} />
                  </div>
                ) : (
                  <input
                    type="text"
                    value={stripHtmlToPlainText(draft.supportHeading)}
                    onChange={(e) => setDraft((p) => ({ ...p, supportHeading: e.target.value }))}
                    placeholder="Customer Support"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 focus:border-[#0B5ED7] outline-none"
                  />
                )}
              </div>
              <div>
                {renderStyledFieldHint(draft.supportNote, 'Note Text')}
                {hasRichHtmlMarkup(draft.supportNote) ? (
                  <div className="rounded-lg border border-slate-200 bg-[#0B1F3A] px-3 py-2 text-xs text-slate-200 min-h-9 flex items-center">
                    <SafeStyledHtml html={draft.supportNote} />
                  </div>
                ) : (
                  <input
                    type="text"
                    value={draft.supportNote}
                    onChange={(e) => setDraft((p) => ({ ...p, supportNote: e.target.value }))}
                    placeholder="For product inquiries, please message the seller directly..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 focus:border-[#0B5ED7] outline-none"
                  />
                )}
              </div>
              <div className="md:col-span-2">
                {renderStyledFieldHint(draft.supportDescription, 'Support Description Text')}
                {hasRichHtmlMarkup(draft.supportDescription) ? (
                  <div className="rounded-lg border border-slate-200 bg-[#0B1F3A] px-3.5 py-2.5 text-xs text-slate-200">
                    <SafeStyledHtml html={draft.supportDescription} />
                  </div>
                ) : (
                  <textarea
                    rows={2}
                    value={draft.supportDescription}
                    onChange={(e) => setDraft((p) => ({ ...p, supportDescription: e.target.value }))}
                    placeholder="Need help with an order, return, or account?"
                    className="w-full p-2.5 rounded-lg border border-slate-200 focus:border-[#0B5ED7] outline-none"
                  />
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">Email Support Button</span>
                  <ToggleSwitch
                    checked={draft.showEmailSupportButton}
                    onChange={(next) => setDraft((p) => ({ ...p, showEmailSupportButton: next }))}
                    label="Toggle Email Support Button"
                  />
                </div>
                <div className="text-[11px] text-slate-500 break-all">
                  Uses Support Email above: <strong className="text-slate-700">{draft.email || 'Not set'}</strong>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">WhatsApp Support Button</span>
                  <ToggleSwitch
                    checked={draft.showWhatsappButton}
                    onChange={(next) => setDraft((p) => ({ ...p, showWhatsappButton: next }))}
                    label="Toggle WhatsApp Support Button"
                  />
                </div>
                <input
                  type="text"
                  value={draft.whatsappNumber}
                  onChange={(e) => setDraft((p) => ({ ...p, whatsappNumber: e.target.value }))}
                  placeholder="03168703692"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white outline-none focus:border-[#0B5ED7]"
                />
                {whatsappPreviewUrl && (
                  <div className="text-[10px] text-emerald-700 truncate">
                    Auto link: {whatsappPreviewUrl}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">Help Center Button</span>
                  <ToggleSwitch
                    checked={draft.showHelpCenterButton}
                    onChange={(next) => setDraft((p) => ({ ...p, showHelpCenterButton: next }))}
                    label="Toggle Help Center Button"
                  />
                </div>
                <input
                  type="text"
                  value={draft.helpCenterLink}
                  onChange={(e) => setDraft((p) => ({ ...p, helpCenterLink: e.target.value }))}
                  placeholder="/support"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white outline-none focus:border-[#0B5ED7]"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">Send a Message Button</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Shows/hides the direct customer support message form toggle.
                  </div>
                </div>
                <ToggleSwitch
                  checked={draft.showSendMessageButton}
                  onChange={(next) => setDraft((p) => ({ ...p, showSendMessageButton: next }))}
                  label="Toggle Send a Message Button"
                />
              </div>
            </div>
          </section>

          {/* C) Stay Updated Newsletter */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#0B5ED7]" /> C) Stay Updated Newsletter
              </div>
              <ToggleSwitch
                checked={draft.showNewsletter}
                onChange={(next) => setDraft((p) => ({ ...p, showNewsletter: next }))}
                label="Toggle Stay Updated Newsletter"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                {renderStyledFieldHint(draft.newsletterHeading, 'Heading')}
                {hasRichHtmlMarkup(draft.newsletterHeading) ? (
                  <div className="rounded-lg border border-slate-200 bg-[#0B1F3A] px-3 py-2 text-sm text-white min-h-9 flex items-center">
                    <SafeStyledHtml html={draft.newsletterHeading} />
                  </div>
                ) : (
                  <input
                    type="text"
                    value={draft.newsletterHeading}
                    onChange={(e) => setDraft((p) => ({ ...p, newsletterHeading: e.target.value }))}
                    placeholder="Stay Updated"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 focus:border-[#0B5ED7] outline-none"
                  />
                )}
              </div>
              <div>
                {renderStyledFieldHint(draft.newsletterDescription, 'Description Text')}
                {hasRichHtmlMarkup(draft.newsletterDescription) ? (
                  <div className="rounded-lg border border-slate-200 bg-[#0B1F3A] px-3 py-2 text-xs text-slate-200 min-h-9 flex items-center">
                    <SafeStyledHtml html={draft.newsletterDescription} />
                  </div>
                ) : (
                  <input
                    type="text"
                    value={draft.newsletterDescription}
                    onChange={(e) => setDraft((p) => ({ ...p, newsletterDescription: e.target.value }))}
                    placeholder="Get verified deal alerts, flash sales, and marketplace updates."
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 focus:border-[#0B5ED7] outline-none"
                  />
                )}
              </div>
            </div>
          </section>

          {/* D) Footer Link Columns */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#0B5ED7]" /> D) Footer Link Columns
            </div>
            <p className="text-[11px] text-slate-500">
              Use internal paths (<code>/support</code>, <code>/track-order</code>, <code>/category/all</code>), section hashes (<code>#about</code>, <code>#privacy-policy</code>, <code>#terms</code>, <code>#faqs</code>), or full external URLs (<code>https://...</code>).
            </p>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {LINK_COLUMN_META.map((col) => {
                const links = safeArray(draft[col.key]);
                return (
                  <div
                    key={col.key}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-extrabold text-slate-900 tracking-wide">
                          {col.title}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">{col.subtitle}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => addLinkRow(col.key)}
                        className="h-7 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-[#0B5ED7] inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3 h-3" /> Add Link
                      </button>
                    </div>

                    <div className="space-y-2">
                      {links.length === 0 ? (
                        <div className="text-[11px] text-slate-400 py-2 text-center">
                          No items yet
                        </div>
                      ) : (
                        links.map((link, idx) => (
                          <div key={link.id || `${col.key}-${idx}`} className="grid grid-cols-12 gap-2 items-center">
                            <input
                              type="text"
                              value={link.label || ''}
                              onChange={(e) => updateLinkRow(col.key, idx, { label: e.target.value })}
                              placeholder="Link Text"
                              aria-label={`${col.title} link ${idx + 1} text`}
                              className="col-span-5 h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs outline-none focus:border-[#0B5ED7]"
                            />
                            <input
                              type="text"
                              value={link.href || ''}
                              onChange={(e) => updateLinkRow(col.key, idx, { href: e.target.value })}
                              placeholder="/support or https://..."
                              aria-label={`${col.title} link ${idx + 1} URL`}
                              className="col-span-6 h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono outline-none focus:border-[#0B5ED7]"
                            />
                            <button
                              type="button"
                              onClick={() => removeLinkRow(col.key, idx)}
                              aria-label={`Remove ${link.label || 'link'}`}
                              className="col-span-1 h-8 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* E) Payment Methods */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#0B5ED7]" /> E) Payment Methods (Show / Hide Logos)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {PAYMENT_LOGO_ITEMS.map((item) => {
                const logos = draft.paymentLogos || DEFAULT_FOOTER_SETTINGS.paymentLogos;
                const enabled = Boolean(logos[item.key]);
                return (
                  <div
                    key={item.key}
                    className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                      enabled
                        ? 'bg-blue-50/50 border-blue-200 text-slate-900'
                        : 'bg-slate-50 border-slate-200 text-slate-500'
                    }`}
                  >
                    <span className="font-semibold">{item.label}</span>
                    <ToggleSwitch
                      checked={enabled}
                      onChange={(next) =>
                        setDraft((p) => ({
                          ...p,
                          paymentLogos: {
                            ...(p.paymentLogos || DEFAULT_FOOTER_SETTINGS.paymentLogos),
                            [item.key]: next,
                          },
                        }))
                      }
                      label={`Show ${item.label} logo in footer`}
                    />
                  </div>
                );
              })}
            </div>
          </section>

          {/* F) Other */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-[#0B5ED7]" /> F) Other
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">Install App Button</span>
                  <ToggleSwitch
                    checked={draft.showInstallAppButton}
                    onChange={(next) => setDraft((p) => ({ ...p, showInstallAppButton: next }))}
                    label="Toggle Install App Button"
                  />
                </div>
                <input
                  type="text"
                  value={draft.installAppLink}
                  onChange={(e) => setDraft((p) => ({ ...p, installAppLink: e.target.value }))}
                  placeholder="Optional download URL (leave blank for built-in PWA install)"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white outline-none focus:border-[#0B5ED7]"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">Back to Top Button</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Shows/hides the Back to Top button in the bottom copyright bar.
                  </div>
                </div>
                <ToggleSwitch
                  checked={draft.showBackToTopButton}
                  onChange={(next) => setDraft((p) => ({ ...p, showBackToTopButton: next }))}
                  label="Toggle Back to Top Button"
                />
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Bottom Save Bar */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="text-[11px] text-slate-500">
          {footerSettings.updatedAt
            ? `Last saved: ${new Date(footerSettings.updatedAt).toLocaleString()}`
            : 'Using default footer content. Save to publish custom edits to Firestore.'}
        </div>
        <button
          type="submit"
          disabled={saving}
          className="h-10 px-6 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          {saving ? 'Saving...' : 'Save Footer Settings'}
        </button>
      </div>
    </form>
  );
};
