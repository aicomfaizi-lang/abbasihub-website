import React, { useMemo, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import {
  ArrowUp,
  ChevronDown,
  CreditCard,
  Facebook,
  Instagram,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { db, WHATSAPP_INTL_NUMBER, WHATSAPP_ORDER_NUMBER } from '../lib/firebase';
import { useSiteConfig } from '../context/SiteConfigContext';
import { ALL_PAYMENT_METHODS, resolveCountryPaymentMap } from '../lib/paymentConfig';
import { PWAInstallButton } from './OfflineCenter';

interface FooterLinkItem {
  label: string;
  onClick: () => void;
}

interface FooterSectionGroup {
  id: string;
  title: string;
  links: FooterLinkItem[];
}

function buildAdminSupportWhatsAppUrl(rawNumber: string, message: string): string {
  const digits = rawNumber.replace(/\D/g, '');
  let intl = WHATSAPP_INTL_NUMBER;
  if (digits.length >= 10) {
    if (digits.startsWith('0')) {
      intl = `92${digits.slice(1)}`;
    } else {
      intl = digits;
    }
  }
  return `https://wa.me/${intl}?text=${encodeURIComponent(message)}`;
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
  const { navigate, showToast, t, ap, paymentConfig, country, firebaseUser, hasSellerRole } = useMarketplace();
  const { config } = useSiteConfig();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [openSectionId, setOpenSectionId] = useState<string | null>(null);

  const supportWhatsAppNumber = (config.footer.whatsapp || WHATSAPP_ORDER_NUMBER).trim();
  const supportEmail = (config.footer.email || 'support@abbasihub.pk').trim();
  const supportPhone = (config.footer.phone || '').trim();
  const businessAddress = (config.footer.address || '').trim();

  const whatsappSupportUrl = buildAdminSupportWhatsAppUrl(
    supportWhatsAppNumber,
    'Assalam-o-Alaikum ABBASIHUB Support! I need help with the marketplace.',
  );

  const facebookUrl = safeExternalUrl(config.footer.facebook || '');
  const instagramUrl = safeExternalUrl(config.footer.instagram || '');
  const tiktokUrl = safeExternalUrl(config.footer.tiktok || '');
  const hasSocialLinks = Boolean(facebookUrl || instagramUrl || tiktokUrl);

  const supportedPaymentMethods = useMemo(() => {
    const resolved = resolveCountryPaymentMap(country, paymentConfig);
    return ALL_PAYMENT_METHODS.filter((method) => resolved[method.id]);
  }, [country, paymentConfig]);

  const scrollToAbout = () => {
    const el = document.getElementById('about');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      navigate('support');
    }
  };

  const footerSections: FooterSectionGroup[] = [
    {
      id: 'about',
      title: 'ABOUT ABBASI HUB',
      links: [
        { label: 'About Us', onClick: scrollToAbout },
        { label: 'Our Marketplace', onClick: () => navigate('category', { categoryId: 'all' }) },
        { label: 'Contact Us', onClick: () => navigate('support') },
      ],
    },
    {
      id: 'customer-service',
      title: 'CUSTOMER SERVICE',
      links: [
        { label: 'Help Center', onClick: () => navigate('support') },
        { label: 'Track Order', onClick: () => navigate('track-order') },
        { label: 'Buyer Protection', onClick: () => navigate('support') },
        { label: 'Returns & Refunds', onClick: () => navigate('support') },
        { label: 'FAQs', onClick: () => navigate('support') },
      ],
    },
    {
      id: 'shopping',
      title: 'SHOPPING',
      links: [
        { label: 'All Categories', onClick: () => navigate('category', { categoryId: 'all' }) },
        { label: 'Best Sellers', onClick: () => navigate('category', { categoryId: 'bestsellers' }) },
        { label: 'New Arrivals', onClick: () => navigate('category', { categoryId: 'new' }) },
        { label: 'Featured Products', onClick: () => navigate('category', { categoryId: 'all' }) },
      ],
    },
    ...(hasSellerRole
      ? [
          {
            id: 'sell',
            title: 'SELLER CENTER',
            links: [
              { label: 'Seller Dashboard', onClick: () => navigate('seller-dashboard') },
            ],
          },
        ]
      : []),
    {
      id: 'policies',
      title: 'POLICIES',
      links: [
        { label: 'Privacy Policy', onClick: () => navigate('support') },
        { label: 'Terms & Conditions', onClick: () => navigate('support') },
        { label: 'Shipping Policy', onClick: () => navigate('support') },
        { label: 'Refund & Return Policy', onClick: () => navigate('support') },
      ],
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
      showToast('Subscribed to ABBASIHUB offers!', 'success');
    } catch {
      showToast('Could not subscribe right now. Please try again later.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBackToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="bg-[#0B1F3A] text-slate-200 mt-12 pb-20">
      {/* Main Footer Grid */}
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 pt-12 pb-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
        {/* Brand, Contact Info & Admin Customer Support */}
        <div className="lg:col-span-4 space-y-5">
          <div>
            <div className="flex items-center gap-2.5 mb-3">
              {config.header.logoImage ? (
                <img
                  src={config.header.logoImage}
                  alt={config.header.logoText || 'ABBASIHUB'}
                  className="w-9 h-9 rounded-lg object-cover border border-white/15 shrink-0 bg-white"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-[#0B5ED7] text-white flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-5 h-5" />
                </div>
              )}
              <div className="font-display font-extrabold text-xl text-white tracking-tight">
                {config.header.logoText || 'ABBASIHUB'}
              </div>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              {config.footer.aboutText || `${t.tagline}. ${t.heroSubtitle}`}
            </p>
          </div>

          {/* Official Contact Information */}
          <ul className="text-xs text-slate-300 space-y-2">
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
            {supportEmail && (
              <li className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-blue-400 shrink-0" />
                <a
                  href={`mailto:${supportEmail}`}
                  className="hover:text-white transition-colors break-all"
                >
                  {supportEmail}
                </a>
              </li>
            )}
            {supportWhatsAppNumber && (
              <li className="flex items-center gap-2.5">
                <MessageCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                <a
                  href={whatsappSupportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white transition-colors"
                >
                  WhatsApp: {supportWhatsAppNumber}
                </a>
              </li>
            )}
          </ul>

          {/* Admin Customer Support Box */}
          <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-3">
            <div>
              <div className="font-display font-semibold text-sm text-white">
                Admin Customer Support
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Need help? Contact our support team directly.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={whatsappSupportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D] transition-colors"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                Chat with Admin on WhatsApp
              </a>
              <a
                href={`mailto:${supportEmail}?subject=${encodeURIComponent('ABBASIHUB Marketplace Support')}`}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/10 border border-white/20 text-white text-xs font-semibold hover:bg-white/20 transition-colors"
              >
                <Mail className="w-4 h-4 shrink-0" />
                Email Support
              </a>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Admin WhatsApp is for marketplace support only. For product inquiries, please contact the seller directly on the product or store page.
            </p>
          </div>

          {/* Social Links (rendered only when configured) & PWA Install */}
          <div className="flex flex-wrap items-center gap-3">
            <PWAInstallButton />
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
        </div>

        {/* 5 Structured Navigation Sections (Collapsible on Mobile) */}
        <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 divide-y divide-white/10 md:divide-y-0 md:gap-x-6 md:gap-y-8 border-t border-white/10 md:border-t-0">
          {footerSections.map((section) => {
            const isOpen = openSectionId === section.id;
            return (
              <div key={section.id} className="py-3 md:py-0">
                <button
                  type="button"
                  onClick={() => setOpenSectionId(isOpen ? null : section.id)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between md:pointer-events-none text-left cursor-pointer md:cursor-default md:mb-3.5"
                >
                  <h4 className="font-display font-semibold text-white text-xs tracking-wider uppercase">
                    {section.title}
                  </h4>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform md:hidden shrink-0 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                <ul
                  className={`space-y-2.5 text-sm text-slate-300 mt-3 md:mt-0 ${
                    isOpen ? 'block' : 'hidden md:block'
                  }`}
                >
                  {section.links.map((link) => (
                    <li key={link.label}>
                      <button
                        type="button"
                        onClick={link.onClick}
                        className="hover:text-white transition-colors cursor-pointer text-left leading-snug"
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

      {/* Newsletter & Supported Payment Methods Row */}
      <div className="border-t border-white/10">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start lg:items-center">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="sm:min-w-[190px]">
              <h4 className="font-display font-semibold text-white text-sm">{t.stayUpdated}</h4>
              <p className="text-xs text-slate-400 mt-0.5">{t.stayUpdatedDesc}</p>
            </div>
            <form onSubmit={handleSubscribe} className="flex gap-2 flex-1 max-w-md w-full">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t.enterEmail}
                className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-white/10 border border-white/20 text-sm text-white placeholder:text-slate-400 outline-none focus:border-blue-400"
              />
              <button
                type="submit"
                disabled={submitting}
                className="h-10 px-4 rounded-lg bg-[#0B5ED7] text-white text-sm font-semibold hover:bg-[#094BB0] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
              >
                <Mail className="w-4 h-4" />
                {t.join}
              </button>
            </form>
          </div>

          {supportedPaymentMethods.length > 0 && (
            <div className="lg:text-right space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <CreditCard className="w-3.5 h-3.5 text-blue-400" />
                <span>{ap.supportedPaymentMethods}</span>
              </div>
              <div className="flex flex-wrap items-center lg:justify-end gap-2">
                {supportedPaymentMethods.map((method) => (
                  <span
                    key={method.id}
                    className="inline-flex items-center px-2.5 py-1 rounded-md bg-white/10 border border-white/15 text-[11px] font-medium text-slate-200"
                  >
                    {method.shortLabel}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Copyright, System Logs & Back to Top Bar */}
      <div className="border-t border-white/10">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex flex-col sm:flex-row items-center gap-2 text-center sm:text-left">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
              {config.footer.copyrightText ||
                `© ${new Date().getFullYear()} ABBASIHUB (abbasihub.pk). All rights reserved.`}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <span className="hidden sm:inline">{t.tagline}</span>
            {!firebaseUser && (
              <>
                <span aria-hidden="true" className="text-slate-600 hidden sm:inline">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => navigate('admin-dashboard')}
                  className="text-[11px] text-slate-500 opacity-75 hover:opacity-100 transition-opacity cursor-pointer font-normal bg-transparent border-0 p-0"
                >
                  System Logs
                </button>
              </>
            )}
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <button
              type="button"
              onClick={handleBackToTop}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-slate-200 hover:text-white hover:bg-white/20 text-xs font-medium transition-colors cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              {ap.backToTop}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
