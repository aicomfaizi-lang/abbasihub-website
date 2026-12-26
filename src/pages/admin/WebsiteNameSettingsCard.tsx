import React, { useEffect, useState } from 'react';
import { Check, Globe, Loader2, Pencil, Save, Sparkles, X } from 'lucide-react';
import { useSiteConfig } from '../../context/SiteConfigContext';
import {
  DEFAULT_WEBSITE_NAME,
  DEFAULT_WEBSITE_TAGLINE,
  getWebsiteInitial,
  resolveWebsiteName,
} from '../../lib/websiteBranding';

interface WebsiteNameSettingsCardProps {
  isAdmin: boolean;
  adminEmail: string;
  onLog?: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  onSyncedGeneralSettings?: (siteName: string, tagline: string) => void;
  showToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

export const WebsiteNameSettingsCard: React.FC<WebsiteNameSettingsCardProps> = ({
  isAdmin,
  adminEmail,
  onLog,
  onSyncedGeneralSettings,
  showToast,
}) => {
  const { config, websiteName, websiteTagline, saveWebsiteBranding } = useSiteConfig();
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(websiteName);
  const [draftTagline, setDraftTagline] = useState(websiteTagline);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) {
      setDraftName(websiteName);
      setDraftTagline(websiteTagline);
    }
  }, [websiteName, websiteTagline, editing]);

  const previewName = resolveWebsiteName(editing ? draftName : websiteName);
  const previewInitial = getWebsiteInitial(previewName);
  const previewTagline = (editing ? draftTagline : websiteTagline).trim() || DEFAULT_WEBSITE_TAGLINE;

  const handleStartEdit = () => {
    if (!isAdmin) {
      showToast('Only Admin can edit Website Name settings.', 'error');
      return;
    }
    setDraftName(websiteName);
    setDraftTagline(websiteTagline);
    setEditing(true);
  };

  const handleCancel = () => {
    setDraftName(websiteName);
    setDraftTagline(websiteTagline);
    setEditing(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      showToast('Only Admin can change Website Name.', 'error');
      return;
    }
    const cleanInput = draftName.trim();
    if (!cleanInput) {
      showToast('Website Name cannot be empty (or will fall back to ABBASIHUB).', 'error');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveWebsiteBranding(cleanInput, draftTagline, adminEmail);
      onSyncedGeneralSettings?.(saved.siteName, saved.tagline || DEFAULT_WEBSITE_TAGLINE);
      if (onLog) {
        await onLog(
          'website_name_updated',
          'settings',
          'websiteSettings',
          `Updated Website Name to "${saved.siteName}"${saved.tagline ? ` (Tagline: "${saved.tagline}")` : ''}`,
        );
      }
      setEditing(false);
      showToast(`Website Name updated globally to "${saved.siteName}"!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save Website Name.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0B5ED7]" />
            <span>Website Name &amp; Global Identity</span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Updates header, footer, logo initial letter, auth pages, seller center, receipts, browser tab, and metadata live across all users.
          </p>
        </div>

        {!editing && (
          <button
            type="button"
            onClick={handleStartEdit}
            className="h-9 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>
        )}
      </div>

      {/* Live Brand Preview */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {config.header.logoImage ? (
            <img
              src={config.header.logoImage}
              alt={previewName}
              className="w-10 h-10 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
            />
          ) : (
            <div
              className="w-10 h-10 rounded-xl text-white flex items-center justify-center font-display font-extrabold text-lg shrink-0 shadow-xs"
              style={{ backgroundColor: config.theme.mainColor || '#0B5ED7' }}
            >
              {previewInitial}
            </div>
          )}
          <div className="min-w-0">
            <div className="font-display font-extrabold text-base text-slate-900 truncate">
              {previewName}
            </div>
            <div className="text-xs text-slate-500 truncate">{previewTagline}</div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-[#0B5ED7] text-[11px] font-bold shrink-0">
          <Sparkles className="w-3 h-3" />
          Logo Initial: {previewInitial}
        </span>
      </div>

      {!editing ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border border-slate-200 px-3.5 py-2.5 bg-white">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Website Name
            </div>
            <div className="font-display font-bold text-sm text-slate-900 mt-0.5 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{websiteName}</span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 px-3.5 py-2.5 bg-white">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Tagline (Optional)
            </div>
            <div className="font-medium text-sm text-slate-700 mt-0.5 truncate">
              {websiteTagline || DEFAULT_WEBSITE_TAGLINE}
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-3.5 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div>
              <label htmlFor="admin-website-name" className="block font-semibold text-slate-700 mb-1">
                Website Name *
              </label>
              <input
                id="admin-website-name"
                type="text"
                required
                maxLength={60}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder={DEFAULT_WEBSITE_NAME}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 outline-none focus:border-[#0B5ED7]"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Default fallback: <strong>{DEFAULT_WEBSITE_NAME}</strong>. Logo initial updates automatically to <strong>{previewInitial}</strong>.
              </p>
            </div>
            <div>
              <label htmlFor="admin-website-tagline" className="block font-semibold text-slate-700 mb-1">
                Tagline (Optional)
              </label>
              <input
                id="admin-website-tagline"
                type="text"
                maxLength={120}
                value={draftTagline}
                onChange={(e) => setDraftTagline(e.target.value)}
                placeholder={DEFAULT_WEBSITE_TAGLINE}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 outline-none focus:border-[#0B5ED7]"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Shown in header subtitle, footer, and page meta descriptions.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={handleCancel}
              className="h-9 px-4 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{saving ? 'Saving...' : 'Save'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
