import React, { useMemo, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import {
  ArrowUp,
  ChevronDown,
  CreditCard,
  Facebook,
  HelpCircle,
  Instagram,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { db } from '../lib/firebase';
import { useSiteConfig } from '../context/SiteConfigContext';
import {
  FooterLinkConfig,
  resolveFooterLinkAction,
} from '../lib/footerSettings';
import { buildWhatsAppSupportUrl, resolveSupportEmail } from '../lib/supportContact';
import { stripHtmlToPlainText } from '../lib/richTextHtml';
import { replaceBrandDisplayName } from '../lib/websiteBranding';
import { BrandLogoMark } from './BrandLogoMark';
import { PWAInstallButton } from './OfflineCenter';
import { SafeStyledHtml } from './SafeStyledHtml';
import { SupportContactForm } from './SupportContactForm';
import { SupportedPaymentsMarquee } from './SupportedPaymentsMarquee';

interface FooterSectionGroup {
  id: string;
  title: string;
  links: FooterLinkConfig[];
}

function safeExternalUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return null;
}

export const Footer: React.FC = () => {
  const { navigate, showToast, t, ap } = useMarketplace();
  const { config, websiteName, websiteTagline, hasCustomTagline, footerSettings } = useSiteConfig();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [openSectionId, setOpenSectionId] = useState<string | null>(null);
  const [showContactForm, setShowContactForm] = useState(false);

  const supportEmail = resolveSupportEmail(footerSettings.email || config.footer.email);
  const supportPhone = (footerSettings.phone || '').trim();
  const whatsappUrl = buildWhatsAppSupportUrl(
    footerSettings.whatsappNumber || footerSettings.phone || config.footer.whatsapp || config.footer.phone,
  );
  const businessAddress = (footerSettings.address || '').trim();

  const facebookUrl = safeExternalUrl(config.footer.facebook || '');
  const instagramUrl = safeExternalUrl(config.footer.instagram || '');
  const tiktokUrl = safeExternalUrl(config.footer.tiktok || '');
  const hasSocialLinks = Boolean(facebookUrl || instagramUrl || tiktokUrl);

  const hasVisiblePaymentLogos = useMemo(() => {
    const logos = footerSettings.paymentLogos;
    return Boolean(
      logos.visa ||
        logos.mastercard ||
        logos.jazzcash ||
        logos.easypaisa ||
        logos.cod ||
        logos.stripe ||
        logos.paypal ||
        logos.applePay ||
        logos.googlePay,
    );
  }, [footerSettings.paymentLogos]);

  const goToSupportSection = (hash: string) => {
    const normalized = hash.startsWith('#') ? hash : `#${hash}`;
    try {
      window.history.replaceState(null, '', normalized);
    } catch {
      // ignore restricted history environments
    }
    navigate('support');
    window.setTimeout(() => {
      const target = document.getElementById(normalized.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 120);
  };

  const scrollToAbout = () => {
    const el = document.getElementById('about');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      navigate('home');
      window.setTimeout(() => {
        const homeAbout = document.getElementById('about');
        if (homeAbout) {
          homeAbout.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          goToSupportSection('contact-support');
        }
      }, 150);
    }
  };

  const handleLinkClick = (rawHref: string) => {
    const action = resolveFooterLinkAction(rawHref);
    switch (action.type) {
      case 'external':
        window.open(action.url, '_blank', 'noopener,noreferrer');
        return;
      case 'mailto':
      case 'tel':
        window.location.href = action.url;
        return;
      case 'about':
        scrollToAbout();
        return;
      case 'home':
        navigate('home');
        return;
      case 'track-order':
        navigate('track-order');
        return;
      case 'category':
        navigate('category', { categoryId: action.categoryId });
        return;
      case 'support':
        if (action.sectionHash) {
          goToSupportSection(action.sectionHash);
        } else {
          navigate('support');
        }
        return;
      default:
        return;
    }
  };

  const footerSections: FooterSectionGroup[] = [
    {
      id: 'about',
      title: replaceBrandDisplayName(
        footerSettings.aboutHeading || `ABOUT ${websiteName.toUpperCase()}`,
        websiteName,
      ),
      links: footerSettings.aboutLinks,
    },
    {
      id: 'customer-service',
      title: footerSettings.customerServiceHeading || 'CUSTOMER SERVICE',
      links: footerSettings.customerServiceLinks,
    },
    {
      id: 'shopping',
      title: footerSettings.shoppingHeading || 'SHOPPING',
      links: footerSettings.shoppingLinks,
    },
    {
      id: 'policies',
      title: footerSettings.policiesHeading || 'POLICIES',
      links: footerSettings.policyLinks,
    },
  ];

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      showToast('Please enter a valid email address', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const id = cleaned.replace(/[^a-z0-9]/g, '_').slice(0, 80);
      await setDoc(doc(db, 'newsletter', id), {
        email: cleaned,
        subscribedAt: new Date().toISOString(),
      });
      setEmail('');
      showToast(`Subscribed to ${websiteName} offers!`, 'success');
    } catch {
      showToast('Could not subscribe right now. Please try again later.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBackToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const showSupportBox = Boolean(
    footerSettings.supportHeading ||
      footerSettings.supportDescription ||
      footerSettings.showEmailSupportButton ||
      (footerSettings.showWhatsappButton && whatsappUrl) ||
      footerSettings.showHelpCenterButton ||
      footerSettings.showSendMessageButton ||
      footerSettings.supportNote,
  );

  return (
    <footer className="w-full max-w-full overflow-x-clip bg-[#0B1F3A] text-slate-200 mt-12 pb-20 min-[769px]:pb-0">
      {/* Main Footer Grid */}
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 pt-12 pb-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
        {/* Brand, Contact Info & Direct Customer Support */}
        <div className="lg:col-span-5 space-y-5">
          <div>
            <div className="flex items-center gap-2.5 mb-3">
              <BrandLogoMark
                className="w-9 h-9 rounded-lg border border-white/15"
                textClassName="text-base font-display font-extrabold"
              />
              <div className="font-display font-extrabold text-xl text-white tracking-tight min-w-0 flex-1">
                <SafeStyledHtml
                  html={replaceBrandDisplayName(footerSettings.brandHeading || '', websiteName)}
                  fallback={websiteName}
                />
              </div>
            </div>
            <SafeStyledHtml
              as="p"
              html={footerSettings.aboutText}
              fallback={`${t.tagline}. ${t.heroSubtitle}`}
              className="text-sm text-slate-200 leading-relaxed"
            />
          </div>

          {/* Official Contact Information */}
          <ul className="text-sm text-slate-200 space-y-2">
            {businessAddress && (
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <span>{businessAddress}</span>
              </li>
            )}
            {supportPhone && (
              <li className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-blue-400 shrink-0" />
                <a
                  href={`tel:${supportPhone.replace(/[^+\d]/g, '')}`}
                  className="hover:text-white transition-colors"
                >
                  {supportPhone}
                </a>
              </li>
            )}
            <li className="flex items-center gap-2.5">
              <Mail className="w-4 h-4 text-blue-400 shrink-0" />
              <a
                href={`mailto:${supportEmail}`}
                className="hover:text-white underline-offset-2 hover:underline transition-colors break-all"
              >
                {supportEmail}
              </a>
            </li>
          </ul>

          {/* Customer Support Box */}
          {showSupportBox && (
            <div className="rounded-xl bg-white/5 border border-white/15 p-4 space-y-3">
              <div>
                <div className="font-display font-semibold text-sm text-white">
                  <SafeStyledHtml
                    html={footerSettings.supportHeading}
                    fallback="Customer Support"
                  />
                </div>
                {footerSettings.supportDescription && (
                  <SafeStyledHtml
                    as="p"
                    html={footerSettings.supportDescription}
                    className="text-xs text-slate-300 mt-1 leading-relaxed"
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {footerSettings.showEmailSupportButton && (
                  <a
                    href={`mailto:${supportEmail}?subject=${encodeURIComponent(`${websiteName} Marketplace Support`)}`}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold hover:bg-[#094BB0] transition-colors"
                  >
                    <Mail className="w-4 h-4 shrink-0" />
                    Email Support
                  </a>
                )}
                {footerSettings.showWhatsappButton && whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    WhatsApp Support
                  </a>
                )}
                {footerSettings.showHelpCenterButton && (
                  <button
                    type="button"
                    onClick={() => handleLinkClick(footerSettings.helpCenterLink || '/support')}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/10 border border-white/20 text-white text-xs font-semibold hover:bg-white/20 transition-colors cursor-pointer"
                  >
                    <HelpCircle className="w-4 h-4 shrink-0" />
                    Help Center
                  </button>
                )}
                {footerSettings.showSendMessageButton && (
                  <button
                    type="button"
                    onClick={() => setShowContactForm((prev) => !prev)}
                    aria-expanded={showContactForm}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/10 border border-blue-400/40 text-blue-100 text-xs font-semibold hover:bg-white/20 transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4 shrink-0" />
                    {showContactForm ? 'Hide Form' : 'Send a Message'}
                  </button>
                )}
              </div>

              {footerSettings.showSendMessageButton && showContactForm && (
                <div className="pt-3 border-t border-white/10">
                  <SupportContactForm variant="dark" compact />
                </div>
              )}

              {footerSettings.supportNote && (
                <SafeStyledHtml
                  as="p"
                  html={footerSettings.supportNote}
                  className="text-xs text-slate-300 leading-relaxed"
                />
              )}
            </div>
          )}

          {/* Social Links (rendered only when configured) & PWA Install */}
          {(footerSettings.showInstallAppButton || hasSocialLinks) && (
            <div className="flex flex-wrap items-center gap-3">
              {footerSettings.showInstallAppButton && (
                <PWAInstallButton customLink={footerSettings.installAppLink} />
              )}
              {hasSocialLinks && (
                <div className="flex items-center gap-2">
                  {facebookUrl && (
                    <a
                      href={facebookUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Facebook"
                      className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/20 transition-colors"
                    >
                      <Facebook className="w-4 h-4" />
                    </a>
                  )}
                  {instagramUrl && (
                    <a
                      href={instagramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Instagram"
                      className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/20 transition-colors"
                    >
                      <Instagram className="w-4 h-4" />
                    </a>
                  )}
                  {tiktokUrl && (
                    <a
                      href={tiktokUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="TikTok"
                      className="h-9 px-3 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center text-xs font-semibold text-slate-200 hover:text-white hover:bg-white/20 transition-colors"
                    >
                      TikTok
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 4 Structured Navigation Sections (Collapsible Accordions on Mobile) */}
        <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y divide-white/10 md:divide-y-0 md:gap-x-6 md:gap-y-8 border-t border-white/10 md:border-t-0">
          {footerSections.map((section) => {
            const isOpen = openSectionId === section.id;
            return (
              <div key={section.id} className="py-3 md:py-0">
                <button
                  type="button"
                  onClick={() => setOpenSectionId(isOpen ? null : section.id)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between md:pointer-events-none text-left cursor-pointer md:cursor-default md:mb-4"
                >
                  <h4 className="font-display font-semibold text-white text-xs tracking-wider uppercase flex-1 min-w-0">
                    <SafeStyledHtml html={section.title} />
                  </h4>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-300 transition-transform md:hidden shrink-0 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                <ul
                  className={`space-y-2.5 text-sm text-slate-200 mt-3 md:mt-0 ${
                    isOpen ? 'block' : 'hidden md:block'
                  }`}
                >
                  {section.links.map((link) => (
                    <li key={link.id}>
                      <button
                        type="button"
                        onClick={() => handleLinkClick(link.href)}
                        className="hover:text-white hover:underline underline-offset-2 transition-colors cursor-pointer text-left leading-snug"
                      >
                        {link.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      {/* Newsletter & Supported Payment Methods (Two clean rows on desktop) */}
      {(footerSettings.showNewsletter || hasVisiblePaymentLogos) && (
        <div className="border-t border-white/10">
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5 min-w-0">
            {footerSettings.showNewsletter && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-6 min-w-0">
                <div className="min-w-0 sm:max-w-md">
                  <SafeStyledHtml
                    as="h4"
                    html={footerSettings.newsletterHeading}
                    fallback={t.stayUpdated}
                    className="font-display font-semibold text-white text-sm"
                  />
                  <SafeStyledHtml
                    as="p"
                    html={footerSettings.newsletterDescription}
                    fallback={t.stayUpdatedDesc}
                    className="text-xs text-slate-300 mt-0.5"
                  />
                </div>
                <form
                  onSubmit={handleSubscribe}
                  className="flex gap-2 w-full sm:flex-1 sm:max-w-md min-w-0"
                >
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t.enterEmail}
                    className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-white/10 border border-white/20 text-sm text-white placeholder:text-slate-300 outline-none focus:border-blue-400"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-10 px-4 rounded-lg bg-[#0B5ED7] text-white text-sm font-semibold hover:bg-[#094BB0] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0 whitespace-nowrap"
                  >
                    <Mail className="w-4 h-4 shrink-0" />
                    {t.join}
                  </button>
                </form>
              </div>
            )}

            {hasVisiblePaymentLogos && (
              <div
                className={`min-w-0 w-full space-y-2.5 ${
                  footerSettings.showNewsletter ? 'pt-5 border-t border-white/10' : ''
                }`}
              >
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <CreditCard className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span>{ap.supportedPaymentMethods}</span>
                </div>
                <SupportedPaymentsMarquee visibility={footerSettings.paymentLogos} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom Copyright & Back to Top Bar */}
      <div className="border-t border-white/10">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-300 min-w-0">
          <div className="flex flex-col sm:flex-row items-center gap-2 text-center sm:text-left min-w-0">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
              <SafeStyledHtml
                html={replaceBrandDisplayName(footerSettings.copyrightText || '', websiteName)}
                fallback={`© ${new Date().getFullYear()} ${websiteName} (abbasihub.pk). All rights reserved.`}
              />
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-3 shrink-0">
            <span className="hidden sm:inline">{hasCustomTagline ? websiteTagline : t.tagline}</span>
            {footerSettings.showBackToTopButton && (
              <>
                <span aria-hidden="true" className="text-slate-500 hidden sm:inline">
                  ·
                </span>
                <button
                  type="button"
                  onClick={handleBackToTop}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-slate-100 hover:text-white hover:bg-white/20 text-xs font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <ArrowUp className="w-3.5 h-3.5 shrink-0" />
                  {ap.backToTop}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
};
