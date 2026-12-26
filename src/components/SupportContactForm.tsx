import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Mail, MessageCircle, Send } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSiteConfig } from '../context/SiteConfigContext';
import { buildWhatsAppSupportUrl, resolveSupportEmail } from '../lib/supportContact';

interface SupportContactFormProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
}

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export const SupportContactForm: React.FC<SupportContactFormProps> = ({
  variant = 'light',
  compact = false,
}) => {
  const { userProfile, showToast } = useMarketplace();
  const { config, websiteName } = useSiteConfig();
  const isDark = variant === 'dark';

  const supportEmail = resolveSupportEmail(config.footer.email);
  const whatsappUrl = buildWhatsAppSupportUrl(config.footer.whatsapp || config.footer.phone);

  const [name, setName] = useState(userProfile?.displayName || '');
  const [email, setEmail] = useState(userProfile?.email || '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successRef, setSuccessRef] = useState<string | null>(null);
  const formStartedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    if (userProfile?.displayName && !name) setName(userProfile.displayName);
    if (userProfile?.email && !email) setEmail(userProfile.email);
    // Only prefill empty fields when user profile becomes available
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userProfile?.displayName, userProfile?.email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessRef(null);

    const cleanedName = name.trim();
    const cleanedEmail = email.trim().toLowerCase();
    const cleanedSubject = subject.trim();
    const cleanedMessage = message.trim();

    if (cleanedName.length < 2 || cleanedName.length > 100) {
      setErrorMsg('Please enter your name (2 to 100 characters).');
      return;
    }
    if (!EMAIL_RE.test(cleanedEmail)) {
      setErrorMsg('Please enter a valid email address so our team can reply.');
      return;
    }
    if (cleanedSubject.length < 3 || cleanedSubject.length > 150) {
      setErrorMsg('Please enter a subject (3 to 150 characters).');
      return;
    }
    if (cleanedMessage.length < 10 || cleanedMessage.length > 3000) {
      setErrorMsg('Please write at least 10 characters in your message.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/support/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanedName,
          email: cleanedEmail,
          subject: cleanedSubject,
          message: cleanedMessage,
          website,
          formStartedAt: formStartedAtRef.current,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        delivered?: boolean;
        referenceId?: string;
        message?: string;
      };

      if (!resp.ok || !data.ok || !data.delivered) {
        const fallback = `Could not send your message right now. Please email ${supportEmail} directly.`;
        const msg = data.message || fallback;
        setErrorMsg(msg);
        showToast('Message could not be sent', 'error');
        return;
      }

      setSuccessRef(data.referenceId || 'CONFIRMED');
      setSubject('');
      setMessage('');
      formStartedAtRef.current = Date.now();
      showToast('Support message sent successfully!', 'success');
    } catch {
      setErrorMsg(
        `Unable to reach the support server. Please check your connection or email ${supportEmail} directly.`,
      );
      showToast('Network error sending message', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const labelClass = isDark
    ? 'block text-xs font-medium text-slate-200 mb-1'
    : 'block text-xs font-semibold text-slate-700 mb-1';
  const inputClass = isDark
    ? 'w-full px-3 py-2 rounded-lg bg-white/10 border border-white/20 text-sm text-white placeholder:text-slate-400 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-400/20'
    : 'w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#0B5ED7] focus:ring-2 focus:ring-[#0B5ED7]/15';

  if (successRef) {
    return (
      <div
        className={`rounded-xl border p-4 space-y-3 ${
          isDark
            ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-100'
            : 'bg-emerald-50 border-emerald-200 text-emerald-900'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <CheckCircle2
            className={`w-5 h-5 shrink-0 mt-0.5 ${isDark ? 'text-emerald-300' : 'text-emerald-600'}`}
          />
          <div className="space-y-1 text-sm">
            <div className="font-semibold">Message sent to {websiteName} Support</div>
            <p className={isDark ? 'text-xs text-emerald-100/90' : 'text-xs text-emerald-800'}>
              Your inquiry has been delivered to{' '}
              <a href={`mailto:${supportEmail}`} className="underline font-medium">
                {supportEmail}
              </a>
              . Reference ID: <span className="font-mono font-semibold">{successRef}</span>. We will reply directly to your email address.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setSuccessRef(null);
            formStartedAtRef.current = Date.now();
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
            isDark
              ? 'bg-white/15 hover:bg-white/25 text-white'
              : 'bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100'
          }`}
        >
          Send Another Message
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-2.5' : 'space-y-4'} noValidate>
      {/* Hidden honeypot field for spam bots */}
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />

      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-2 gap-2.5' : 'sm:grid-cols-2 gap-4'}`}>
        <div>
          <label htmlFor={`support-name-${variant}`} className={labelClass}>
            Customer Name
          </label>
          <input
            id={`support-name-${variant}`}
            type="text"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your full name"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`support-email-${variant}`} className={labelClass}>
            Customer Email
          </label>
          <input
            id={`support-email-${variant}`}
            type="email"
            required
            maxLength={180}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label htmlFor={`support-subject-${variant}`} className={labelClass}>
          Subject
        </label>
        <input
          id={`support-subject-${variant}`}
          type="text"
          required
          maxLength={150}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Order help, return request, or question"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor={`support-message-${variant}`} className={labelClass}>
          Message
        </label>
        <textarea
          id={`support-message-${variant}`}
          required
          maxLength={3000}
          rows={compact ? 3 : 4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Describe how we can help you (include order ID if applicable)..."
          className={`${inputClass} resize-y`}
        />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className={`rounded-lg border p-3 text-xs space-y-2 ${
            isDark
              ? 'bg-red-500/15 border-red-400/35 text-red-100'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-start gap-2">
            <AlertCircle className={`w-4 h-4 shrink-0 mt-0.5 ${isDark ? 'text-red-300' : 'text-red-600'}`} />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-6">
            <a
              href={`mailto:${supportEmail}?subject=${encodeURIComponent(subject || `${websiteName} Support Request`)}`}
              className={`inline-flex items-center gap-1 underline font-semibold ${
                isDark ? 'text-white' : 'text-[#0B5ED7]'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              Email {supportEmail}
            </a>
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1 underline font-semibold ${
                  isDark ? 'text-emerald-300' : 'text-emerald-700'
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp Support
              </a>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Sending...
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              Send Message
            </>
          )}
        </button>
        <span className={isDark ? 'text-[11px] text-slate-300' : 'text-xs text-slate-500'}>
          No login required · Replies go to your email
        </span>
      </div>
    </form>
  );
};
