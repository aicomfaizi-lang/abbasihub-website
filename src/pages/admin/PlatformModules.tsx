import React, { useEffect, useMemo, useState } from 'react';
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Coins,
  Download,
  Flame,
  Image as ImageIcon,
  LayoutPanelTop,
  LifeBuoy,
  Loader2,
  Lock,
  Package,
  Send,
  Settings,
  Shield,
  Trash2,
  Truck,
  Video,
  X,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useSiteConfig } from '../../context/SiteConfigContext';
import { isPrimarySuperAdminEmail } from '../../lib/marketplaceReset';
import { callSetAdminRoleClaim, USE_CLOUD_FUNCTIONS } from '../../lib/secureBackend';
import { HeroSectionManager, TodaysDealsManager } from './HeroAndDealsManager';
import { CurrencyRatesSettingsCard } from './CurrencyRatesSettingsCard';
import { FooterSettingsPanel } from './FooterSettingsPanel';
import {
  ADMIN_ROLE_LABELS,
  ALL_ADMIN_MENUS,
  exportToCsv,
  ROLE_DEFAULT_PERMISSIONS,
} from '../../lib/adminPermissions';
import {
  ActivityLog,
  AdminAccount,
  AdminMenuId,
  AdminRoleKey,
  AppNotification,
  GeneralSettingsConfig,
  SupportTicket,
} from '../../types/marketplace';
import { CloudinaryVideoSettings } from '../../lib/productVideos';
import { normalizeGeneralSettingsConfig, safeArray } from '../../lib/safeArrays';

const cardCls = 'bg-white rounded-xl border border-slate-200 overflow-hidden';
const thCls = 'px-4 py-3 text-left text-xs text-slate-500 font-semibold bg-slate-50 border-b border-slate-100 whitespace-nowrap';
const tdCls = 'px-4 py-3 text-xs text-slate-700';

// =========================================================================
// 18. NOTIFICATIONS
// =========================================================================
export const NotificationsPanel: React.FC<{
  notifications: AppNotification[];
  onRefresh: () => void;
  onCreateNotification: (n: Omit<AppNotification, 'id' | 'read' | 'createdAt'>) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({ notifications, onRefresh, onCreateNotification, showToast }) => {
  const safeNotifications = safeArray(notifications);
  const [audience, setAudience] = useState<AppNotification['audience']>('all');
  const [type, setType] = useState<AppNotification['type']>('system');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [filterRead, setFilterRead] = useState<'all' | 'unread' | 'read'>('all');

  const filtered = useMemo(
    () =>
      safeNotifications
        .filter((n) => (filterRead === 'all' ? true : filterRead === 'unread' ? !n.read : n.read))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    [filterRead, safeNotifications],
  );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    await onCreateNotification({
      audience,
      type,
      title: title.trim(),
      message: message.trim(),
      deliveryChannel: 'in_app',
    });
    setTitle(''); setMessage('');
    showToast('In-app notification published. External Email/SMS delivery requires provider credentials.', 'success');
    onRefresh();
  };

  const markAllRead = async () => {
    for (const n of safeNotifications.filter((x) => !x.read).slice(0, 30)) {
      await updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => {});
    }
    showToast('Marked visible notifications as read.', 'info');
    onRefresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#0B5ED7]" /> Notifications ({safeNotifications.filter((n) => !n.read).length} unread)
          </h1>
          <p className="text-xs text-slate-500">In-app marketplace alerts for orders, sellers, payouts, refunds, and complaints. Email/SMS requires SMTP/Twilio keys.</p>
        </div>
        <button onClick={() => void markAllRead()} className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
          <CheckCheck className="w-4 h-4 text-emerald-600" /> Mark All Read
        </button>
      </div>

      <form onSubmit={handleSend} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select value={audience} onChange={(e) => setAudience(e.target.value as AppNotification['audience'])} className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white">
            <option value="all">All Users</option>
            <option value="admin">Admins Only</option>
            <option value="seller">Sellers</option>
            <option value="customer">Customers</option>
          </select>
          <select value={type} onChange={(e) => setType(e.target.value as AppNotification['type'])} className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white">
            <option value="system">System Alert</option>
            <option value="order">Order Update</option>
            <option value="seller_registration">Seller Registration</option>
            <option value="product_moderation">Product Moderation</option>
            <option value="payout">Payout Notice</option>
            <option value="refund">Refund Notice</option>
            <option value="complaint">Complaint Alert</option>
          </select>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Notification Title *" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        </div>
        <div className="flex gap-2">
          <input required value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Message content..." className="flex-1 h-9 px-3 rounded-lg border border-slate-200 text-xs" />
          <button type="submit" className="h-9 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
            <Send className="w-3.5 h-3.5" /> Send
          </button>
        </div>
      </form>

      <div className="flex gap-2">
        {(['all', 'unread', 'read'] as const).map((st) => (
          <button key={st} onClick={() => setFilterRead(st)} className={`h-8 px-3 rounded-lg text-xs font-semibold capitalize cursor-pointer ${filterRead === st ? 'bg-[#0B5ED7] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
            {st}
          </button>
        ))}
      </div>

      <div className={cardCls}>
        <div className="divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">No notifications in this view.</div>
          ) : (
            filtered.map((n) => (
              <div key={n.id} className={`p-4 flex items-start justify-between gap-3 ${!n.read ? 'bg-blue-50/40' : ''}`}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-900">{n.title}</span>
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{n.audience}</span>
                    <span className="text-[10px] text-[#0B5ED7] uppercase font-semibold">{n.deliveryChannel}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                  <div className="text-[11px] text-slate-400 mt-1">{new Date(n.createdAt).toLocaleString()}</div>
                </div>
                <div className="flex gap-2 shrink-0">
                  {!n.read && (
                    <button
                      onClick={async () => {
                        try {
                          await updateDoc(doc(db, 'notifications', n.id), { read: true });
                          onRefresh();
                        } catch {
                          showToast('Permission denied updating notification. Publish updated firestore.rules in Firebase Console.', 'error');
                        }
                      }}
                      className="text-[11px] font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
                    >
                      Mark Read
                    </button>
                  )}
                  <button
                    onClick={async () => {
                      try {
                        await deleteDoc(doc(db, 'notifications', n.id));
                        onRefresh();
                      } catch {
                        showToast('Permission denied deleting notification. Publish updated firestore.rules in Firebase Console.', 'error');
                      }
                    }}
                    className="text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 19. SUPPORT & COMPLAINTS
// =========================================================================
export const SupportTicketsPanel: React.FC<{
  tickets: SupportTicket[];
  adminEmail: string;
  onRefresh: () => void;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({ tickets, adminEmail, onRefresh, onLog, showToast }) => {
  const safeTickets = safeArray(tickets);
  const [selected, setSelected] = useState<SupportTicket | null>(null);
  const [replyText, setReplyText] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const filtered = safeTickets.filter((t) => statusFilter === 'all' || t.status === statusFilter);

  const sendReply = async () => {
    if (!selected || !replyText.trim()) return;
    const now = new Date().toISOString();
    const replies = [
      ...safeArray(selected.replies),
      { id: `R-${Date.now()}`, senderRole: 'admin' as const, senderName: adminEmail, message: replyText.trim(), createdAt: now },
    ];
    try {
      await updateDoc(doc(db, 'supportTickets', selected.id), {
        replies,
        status: 'in_progress',
        assignedAdminEmail: adminEmail,
        updatedAt: now,
      });
      await onLog('ticket_replied', 'supportTicket', selected.id, `Replied to ${selected.subject}`);
      setSelected({ ...selected, replies, status: 'in_progress', assignedAdminEmail: adminEmail });
      setReplyText('');
      showToast('Reply sent.', 'success');
      onRefresh();
    } catch {
      showToast('Permission denied replying to ticket. Publish updated firestore.rules in Firebase Console.', 'error');
    }
  };

  const setTicketStatus = async (t: SupportTicket, status: SupportTicket['status']) => {
    try {
      await updateDoc(doc(db, 'supportTickets', t.id), { status, updatedAt: new Date().toISOString() });
      await onLog(`ticket_${status}`, 'supportTicket', t.id, t.subject);
      setSelected((prev) => (prev?.id === t.id ? { ...prev, status } : prev));
      showToast(`Ticket marked ${status}.`, 'success');
      onRefresh();
    } catch {
      showToast('Permission denied updating ticket. Publish updated firestore.rules in Firebase Console.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <LifeBuoy className="w-5 h-5 text-[#0B5ED7]" /> Support &amp; Complaints ({filtered.length})
          </h1>
          <p className="text-xs text-slate-500">Customer &amp; seller ticket queue with assignments, priorities, replies, and resolution tracking.</p>
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs">
          <option value="all">All Statuses</option>
          <option value="open">Open</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={cardCls}>
          <div className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">No support tickets found.</div>
            ) : (
              filtered.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSelected(t)}
                  className={`w-full p-4 text-left hover:bg-slate-50 cursor-pointer ${selected?.id === t.id ? 'bg-blue-50/60' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">{t.subject}</span>
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">{t.priority}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{t.requesterName} ({t.requesterRole}) · {t.status}</div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          {!selected ? (
            <div className="py-12 text-center text-xs text-slate-400">Select a ticket to inspect conversation history and respond.</div>
          ) : (
            <>
              <div className="border-b border-slate-100 pb-3">
                <div className="font-bold text-sm text-slate-900">{selected.subject}</div>
                <div className="text-[11px] text-slate-500">{selected.requesterEmail} · Assigned: {selected.assignedAdminEmail || 'Unassigned'}</div>
              </div>
              <div className="text-xs bg-slate-50 p-3 rounded-lg">{selected.message}</div>
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {safeArray(selected.replies).map((r) => (
                  <div key={r.id} className={`p-2.5 rounded-lg text-xs ${r.senderRole === 'admin' ? 'bg-blue-50 text-slate-900 ml-6' : 'bg-slate-100 mr-6'}`}>
                    <div className="font-bold text-[10px] uppercase text-[#0B5ED7]">{r.senderName}</div>
                    <div>{r.message}</div>
                  </div>
                ))}
              </div>
              <textarea rows={2} value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Type admin reply..." className="w-full p-2.5 rounded-lg border border-slate-200 text-xs" />
              <div className="flex flex-wrap gap-2">
                <button onClick={() => void sendReply()} className="h-8 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-bold cursor-pointer">Send Reply</button>
                <button onClick={() => void setTicketStatus(selected, 'resolved')} className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer">Resolve</button>
                <button onClick={() => void setTicketStatus(selected, 'closed')} className="h-8 px-3 rounded-lg bg-slate-700 text-white text-xs font-semibold cursor-pointer">Close</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 20. ADMIN MANAGEMENT & RBAC PERMISSIONS
// =========================================================================
export const AdminManagementPanel: React.FC<{
  admins: AdminAccount[];
  currentAdminEmail: string;
  isSuperAdminRole: boolean;
  onRefresh: () => void;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({ admins, currentAdminEmail, isSuperAdminRole, onRefresh, onLog, showToast }) => {
  const safeAdmins = safeArray(admins);
  const [uid, setUid] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<AdminRoleKey>('operations_admin');
  const [permissions, setPermissions] = useState<AdminMenuId[]>(ROLE_DEFAULT_PERMISSIONS.operations_admin);

  const handleSaveAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdminRole) {
      showToast('Only Super Admin can create or edit admin accounts.', 'error');
      return;
    }
    if (!uid.trim() || !email.trim()) {
      showToast('Firebase User UID and Email are required.', 'error');
      return;
    }
    const cleanUid = uid.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    const now = new Date().toISOString();
    const record: AdminAccount = {
      uid: cleanUid,
      email: email.trim().toLowerCase(),
      displayName: displayName.trim() || email.trim(),
      role,
      permissions: role === 'super_admin' ? [...ALL_ADMIN_MENUS] : permissions,
      active: true,
      createdBy: currentAdminEmail,
      createdAt: now,
      updatedAt: now,
    };
    try {
      if (USE_CLOUD_FUNCTIONS) {
        await callSetAdminRoleClaim({
          targetUid: cleanUid,
          role,
          permissions: record.permissions,
        });
      } else {
        await setDoc(doc(db, 'admins', cleanUid), record);
        await onLog('admin_saved', 'admin', cleanUid, `Assigned role ${role} to ${record.email}`);
      }
      setUid(''); setEmail(''); setDisplayName('');
      showToast(`Admin permissions saved for ${record.email}.`, 'success');
      onRefresh();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not save admin account. Ensure you are Super Admin.',
        'error',
      );
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#0B5ED7]" /> Admin Management &amp; RBAC ({safeAdmins.length})
        </h1>
        <p className="text-xs text-slate-500">Assign admin roles and menu permissions enforced by both UI navigation and Firestore Security Rules.</p>
      </div>

      {isSuperAdminRole && (
        <form onSubmit={handleSaveAdmin} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input required value={uid} onChange={(e) => setUid(e.target.value)} placeholder="Firebase User UID *" className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono" />
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Admin Email *" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Display Name" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
            <select
              value={role}
              onChange={(e) => {
                const next = e.target.value as AdminRoleKey;
                setRole(next);
                setPermissions(safeArray(ROLE_DEFAULT_PERMISSIONS[next]));
              }}
              className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
            >
              {(Object.keys(ADMIN_ROLE_LABELS) as AdminRoleKey[]).map((r) => (
                <option key={r} value={r}>{ADMIN_ROLE_LABELS[r]}</option>
              ))}
            </select>
          </div>
          {role !== 'super_admin' && (
            <div>
              <div className="text-[11px] font-bold text-slate-600 mb-2">Allowed Menus for this Role:</div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_ADMIN_MENUS.map((m) => {
                  const active = safeArray(permissions).includes(m);
                  return (
                    <button
                      type="button"
                      key={m}
                      onClick={() => setPermissions((prev) => active ? safeArray(prev).filter((x) => x !== m) : [...safeArray(prev), m])}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase cursor-pointer ${active ? 'bg-[#0B5ED7] text-white' : 'bg-slate-100 text-slate-500'}`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <button type="submit" className="h-9 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-bold cursor-pointer">Save Admin Account</button>
        </form>
      )}

      <div className={cardCls}>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className={thCls}>Admin</th>
                <th className={thCls}>Role</th>
                <th className={thCls}>Permissions</th>
                <th className={thCls}>Status</th>
                <th className={thCls}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {safeAdmins.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-xs text-slate-400">Primary Super Admin accounts are managed via allowlist. Add delegated role admins above.</td></tr>
              ) : (
                safeAdmins.map((a) => (
                  <tr key={a.uid}>
                    <td className={tdCls}><div className="font-bold">{a.displayName}</div><div className="text-[11px] text-slate-500">{a.email}</div></td>
                    <td className={`${tdCls} font-bold text-[#0B5ED7]`}>{ADMIN_ROLE_LABELS[a.role] || a.role}</td>
                    <td className={`${tdCls} text-[11px]`}>{safeArray(a.permissions).length} menus</td>
                    <td className={tdCls}>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${a.active ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                        {a.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className={tdCls}>
                      {isSuperAdminRole && (
                        <button
                          onClick={async () => {
                            try {
                              if (USE_CLOUD_FUNCTIONS) {
                                await callSetAdminRoleClaim({
                                  targetUid: a.uid,
                                  role: a.active ? 'revoke' : a.role,
                                  permissions: a.permissions,
                                });
                              } else {
                                await updateDoc(doc(db, 'admins', a.uid), { active: !a.active, updatedAt: new Date().toISOString() });
                                await onLog('admin_toggled', 'admin', a.uid, `${a.email} set active=${!a.active}`);
                              }
                              onRefresh();
                            } catch (err) {
                              showToast(
                                err instanceof Error
                                  ? err.message
                                  : 'Permission denied updating admin account. Ensure you are Super Admin and rules are published.',
                                'error',
                              );
                            }
                          }}
                          className="text-[11px] font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
                        >
                          {a.active ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 21. GENERAL SETTINGS
// =========================================================================
export const GeneralSettingsPanel: React.FC<{
  settings: GeneralSettingsConfig;
  onSaveSettings: (next: GeneralSettingsConfig) => Promise<void>;
  adminEmail?: string;
  onLog?: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast?: (text: string, type?: 'success' | 'info' | 'error') => void;
  onResetAllData?: () => Promise<void>;
  fbaEnabled?: boolean;
  togglingFba?: boolean;
  onToggleFba?: (next: boolean) => Promise<void>;
  cloudinarySettings?: CloudinaryVideoSettings;
  onSaveCloudinarySettings?: (next: CloudinaryVideoSettings) => Promise<void>;
}> = ({
  settings,
  onSaveSettings,
  adminEmail = '',
  onLog,
  showToast,
  onResetAllData,
  fbaEnabled = false,
  togglingFba = false,
  onToggleFba,
  cloudinarySettings,
  onSaveCloudinarySettings,
}) => {
  const { websiteName } = useSiteConfig();
  const [subTab, setSubTab] = useState<'general' | 'footer' | 'fulfillment' | 'currency' | 'hero' | 'deals'>('general');
  const [draft, setDraft] = useState<GeneralSettingsConfig>(() => normalizeGeneralSettingsConfig(settings));
  const [cloudNameDraft, setCloudNameDraft] = useState(cloudinarySettings?.cloudName || '');
  const [uploadPresetDraft, setUploadPresetDraft] = useState(cloudinarySettings?.uploadPreset || '');
  const [savingCloudinary, setSavingCloudinary] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resettingData, setResettingData] = useState(false);
  const canResetMarketplace = isPrimarySuperAdminEmail(adminEmail);

  useEffect(() => {
    setDraft(normalizeGeneralSettingsConfig(settings));
  }, [settings]);

  useEffect(() => {
    setCloudNameDraft(cloudinarySettings?.cloudName || '');
    setUploadPresetDraft(cloudinarySettings?.uploadPreset || '');
  }, [cloudinarySettings?.cloudName, cloudinarySettings?.uploadPreset]);

  const handleSaveCloudinary = async () => {
    if (!onSaveCloudinarySettings) return;
    setSavingCloudinary(true);
    try {
      await onSaveCloudinarySettings({
        cloudName: cloudNameDraft.trim(),
        uploadPreset: uploadPresetDraft.trim(),
      });
      await safeLog(
        'cloudinary_video_settings_saved',
        'settings',
        'websiteSettings',
        cloudNameDraft.trim() && uploadPresetDraft.trim()
          ? `Enabled Cloudinary video uploads (cloud: ${cloudNameDraft.trim()})`
          : 'Cleared Cloudinary video upload settings (disabled direct MP4 upload)',
      );
    } finally {
      setSavingCloudinary(false);
    }
  };

  const safeLog = onLog || (async () => {});
  const safeToast = showToast || (() => {});

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({ ...draft, updatedAt: new Date().toISOString() });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReset = async () => {
    if (!canResetMarketplace || !onResetAllData) return;
    setResettingData(true);
    try {
      await onResetAllData();
      setResetModalOpen(false);
    } finally {
      setResettingData(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation inside General Settings */}
      <div className="bg-white rounded-xl border border-slate-200 p-1.5 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSubTab('general')}
          className={`h-9 px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
            subTab === 'general' ? 'bg-[#0B5ED7] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Settings className="w-3.5 h-3.5" /> General Settings
        </button>
        <button
          type="button"
          onClick={() => setSubTab('fulfillment')}
          className={`h-9 px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
            subTab === 'fulfillment' ? 'bg-[#0B5ED7] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Truck className="w-3.5 h-3.5" /> Fulfillment
        </button>
        <button
          type="button"
          onClick={() => setSubTab('footer')}
          className={`h-9 px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
            subTab === 'footer' ? 'bg-[#0B5ED7] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <LayoutPanelTop className="w-3.5 h-3.5" /> Footer Settings
        </button>
        <button
          type="button"
          onClick={() => setSubTab('currency')}
          className={`h-9 px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
            subTab === 'currency' ? 'bg-[#0B5ED7] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Coins className="w-3.5 h-3.5" /> Currency Rates
        </button>
        <button
          type="button"
          onClick={() => setSubTab('hero')}
          className={`h-9 px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
            subTab === 'hero' ? 'bg-[#0B5ED7] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <ImageIcon className="w-3.5 h-3.5" /> Hero Section Management
        </button>
        <button
          type="button"
          onClick={() => setSubTab('deals')}
          className={`h-9 px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
            subTab === 'deals' ? 'bg-[#0B5ED7] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Flame className="w-3.5 h-3.5" /> Today&apos;s Deal Management
        </button>
      </div>

      {subTab === 'fulfillment' && (
        <div className="space-y-4">
          <div>
            <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
              <Truck className="w-5 h-5 text-[#0B5ED7]" /> Fulfillment Settings (FBA / FBM)
            </h1>
            <p className="text-xs text-slate-500">
              Control whether sellers and buyers can use {websiteName} Fulfilled (FBA). Saved in Firestore <code>settings/websiteSettings</code>.
            </p>
          </div>

          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900">
                  {fbaEnabled ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Lock className="w-4 h-4 text-amber-600" />
                  )}
                  <span>Enable {websiteName} Fulfilled (FBA)</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      fbaEnabled
                        ? 'bg-blue-50 text-[#0B5ED7] border-blue-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {fbaEnabled ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        FBA ON — Sellers &amp; Buyers can use {websiteName} Fulfilled
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        FBA LOCKED — Seller Fulfilled (FBM) Only
                      </>
                    )}
                  </span>
                </div>
              </div>

              {onToggleFba && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={fbaEnabled}
                  aria-label={`Enable ${websiteName} Fulfilled (FBA)`}
                  disabled={togglingFba}
                  onClick={() => void onToggleFba(!fbaEnabled)}
                  className={`h-9 px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60 shadow-2xs shrink-0 ${
                    fbaEnabled
                      ? 'bg-[#0B5ED7] hover:bg-[#094BB0] text-white'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  {togglingFba ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <span
                      className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors ${
                        fbaEnabled ? 'bg-white/30 justify-end' : 'bg-white/25 justify-start'
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
                    </span>
                  )}
                  <span>{fbaEnabled ? 'ON (Click to Lock FBA)' : 'OFF (Click to Enable FBA)'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-1.5 text-xs">
                <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-emerald-700" />
                  Seller Fulfilled (FBM) — Active
                </div>
                <p className="text-emerald-800 leading-relaxed">
                  Seller packs and ships orders directly using courier tracking. Always active by default. COD payments release net earnings to Seller Wallet when marked Delivered or Paid.
                </p>
              </div>
              <div
                className={`rounded-xl border p-4 space-y-1.5 text-xs ${
                  fbaEnabled
                    ? 'bg-blue-50/70 border-blue-200 text-[#0A3A82]'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <div className="font-bold flex items-center gap-1.5">
                  {fbaEnabled ? (
                    <Truck className="w-4 h-4 text-[#0B5ED7]" />
                  ) : (
                    <Lock className="w-4 h-4 text-slate-500" />
                  )}
                  {websiteName} Fulfilled (FBA) — {fbaEnabled ? 'Active' : 'Locked by Admin'}
                </div>
                <p className="leading-relaxed">
                  {fbaEnabled
                    ? `Enabled: Sellers can choose ${websiteName} Fulfilled (FBA) on products, Buyers see the ${websiteName} Fulfilled badge, and ${websiteName} handles delivery and escrow payment settlement.`
                    : 'Locked: Hidden/disabled for Sellers and Buyers. Products display "Seller Fulfilled" only, and FBA wallet escrow logic stays dormant until turned ON.'}
                </p>
              </div>
            </div>
          </section>
        </div>
      )}

      {subTab === 'currency' && (
        <CurrencyRatesSettingsCard onLog={safeLog} showToast={safeToast} />
      )}

      {subTab === 'hero' && (
        <HeroSectionManager adminEmail={adminEmail} onLog={safeLog} showToast={safeToast} />
      )}

      {subTab === 'deals' && (
        <TodaysDealsManager adminEmail={adminEmail} onLog={safeLog} showToast={safeToast} />
      )}

      {subTab === 'footer' && (
        <FooterSettingsPanel adminEmail={adminEmail} onLog={safeLog} showToast={safeToast} />
      )}

      {subTab === 'general' && (
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
                <Settings className="w-5 h-5 text-[#0B5ED7]" /> General Settings
              </h1>
              <p className="text-xs text-slate-500">Global marketplace identity, currency, tax, commission defaults, registration controls, and maintenance mode.</p>
            </div>
            <button type="submit" disabled={saving} className="h-9 px-5 rounded-lg bg-[#0B5ED7] text-white text-xs font-bold cursor-pointer">
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div><label className="text-[11px] font-bold text-slate-600 block mb-1">Website Name</label><input value={draft.siteName} onChange={(e) => setDraft({ ...draft, siteName: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" /></div>
            <div><label className="text-[11px] font-bold text-slate-600 block mb-1">Tagline</label><input value={draft.tagline} onChange={(e) => setDraft({ ...draft, tagline: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" /></div>
            <div><label className="text-[11px] font-bold text-slate-600 block mb-1">Default Currency</label><input value={draft.defaultCurrency} onChange={(e) => setDraft({ ...draft, defaultCurrency: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" /></div>
            <div><label className="text-[11px] font-bold text-slate-600 block mb-1">Time Zone</label><input value={draft.timeZone} onChange={(e) => setDraft({ ...draft, timeZone: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" /></div>
            <div><label className="text-[11px] font-bold text-slate-600 block mb-1">Default Language</label><input value={draft.defaultLanguage} onChange={(e) => setDraft({ ...draft, defaultLanguage: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" /></div>
            <div><label className="text-[11px] font-bold text-slate-600 block mb-1">Contact Email</label><input value={draft.contactEmail} onChange={(e) => setDraft({ ...draft, contactEmail: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" /></div>
            <div><label className="text-[11px] font-bold text-slate-600 block mb-1">Contact Phone</label><input value={draft.contactPhone} onChange={(e) => setDraft({ ...draft, contactPhone: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" /></div>
            <div><label className="text-[11px] font-bold text-slate-600 block mb-1">Tax Rate (%)</label><input type="number" min={0} max={50} value={draft.taxRatePercent} onChange={(e) => setDraft({ ...draft, taxRatePercent: Number(e.target.value) || 0 })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" /></div>
            <div><label className="text-[11px] font-bold text-slate-600 block mb-1">Default Commission (%)</label><input type="number" min={0} max={50} value={draft.defaultCommissionRate} onChange={(e) => setDraft({ ...draft, defaultCommissionRate: Number(e.target.value) || 0 })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" /></div>
            <div><label className="text-[11px] font-bold text-slate-600 block mb-1">Favicon URL</label><input value={draft.faviconUrl} onChange={(e) => setDraft({ ...draft, faviconUrl: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" /></div>
            <div><label className="text-[11px] font-bold text-slate-600 block mb-1">SMTP Host (info only; password in .env)</label><input value={draft.smtpHost || ''} onChange={(e) => setDraft({ ...draft, smtpHost: e.target.value })} placeholder="smtp.example.com" className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" /></div>
            <div><label className="text-[11px] font-bold text-slate-600 block mb-1">Max Login Attempts</label><input type="number" min={3} max={20} value={draft.maxLoginAttempts} onChange={(e) => setDraft({ ...draft, maxLoginAttempts: Number(e.target.value) || 5 })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" /></div>
            <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-6 pt-2 border-t border-slate-100">
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer"><input type="checkbox" checked={draft.allowSellerRegistration} onChange={(e) => setDraft({ ...draft, allowSellerRegistration: e.target.checked })} /> Allow Seller Registration</label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer"><input type="checkbox" checked={draft.allowCustomerRegistration} onChange={(e) => setDraft({ ...draft, allowCustomerRegistration: e.target.checked })} /> Allow Customer Registration</label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer"><input type="checkbox" checked={draft.requireEmailVerification} onChange={(e) => setDraft({ ...draft, requireEmailVerification: e.target.checked })} /> Require Email Verification</label>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-rose-700 cursor-pointer"><input type="checkbox" checked={draft.maintenanceMode} onChange={(e) => setDraft({ ...draft, maintenanceMode: e.target.checked })} /> Maintenance Mode</label>
            </div>
          </div>

          {/* Cloudinary Product Video Upload Settings */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-display font-extrabold text-sm text-slate-900 flex items-center gap-2">
                  <Video className="w-4 h-4 text-[#0B5ED7]" />
                  Cloudinary Video Upload Settings
                </h2>
                <p className="text-xs text-slate-500">
                  Enable direct MP4 product video uploads (max 30 seconds, max 20 MB) for sellers using an unsigned Cloudinary upload preset. Never enter API secrets here.
                </p>
              </div>
              <button
                type="button"
                disabled={savingCloudinary || !onSaveCloudinarySettings}
                onClick={() => void handleSaveCloudinary()}
                className="h-9 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {savingCloudinary ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  'Save Cloudinary Settings'
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="admin-cloudinary-cloud-name"
                  className="text-[11px] font-bold text-slate-600 block mb-1"
                >
                  Cloud Name
                </label>
                <input
                  id="admin-cloudinary-cloud-name"
                  type="text"
                  value={cloudNameDraft}
                  onChange={(e) => setCloudNameDraft(e.target.value)}
                  placeholder="e.g. your-cloud-name"
                  maxLength={120}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
                />
              </div>
              <div>
                <label
                  htmlFor="admin-cloudinary-upload-preset"
                  className="text-[11px] font-bold text-slate-600 block mb-1"
                >
                  Upload Preset (Unsigned)
                </label>
                <input
                  id="admin-cloudinary-upload-preset"
                  type="text"
                  value={uploadPresetDraft}
                  onChange={(e) => setUploadPresetDraft(e.target.value)}
                  placeholder="e.g. product_videos_unsigned"
                  maxLength={120}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
                />
              </div>
            </div>

            <div className="text-[11px] text-slate-500">
              {cloudNameDraft.trim() && uploadPresetDraft.trim() ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Direct MP4 video upload is configured and enabled for sellers.
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-amber-700 font-semibold">
                  <Lock className="w-3.5 h-3.5" />
                  Empty — direct MP4 video upload is hidden/disabled for sellers (&quot;Video upload is not enabled by admin.&quot;). Video links still work.
                </span>
              )}
            </div>
          </section>

          {canResetMarketplace && onResetAllData && (
            <section className="bg-red-50/70 rounded-xl border border-red-200 p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <h2 className="font-display font-extrabold text-sm text-red-800 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    Danger Zone
                  </h2>
                  <p className="text-xs text-red-700 leading-relaxed">
                    Permanently delete all products, orders, seller orders, wallet transactions, top-ups, withdrawals, payouts, refunds, disputes, reviews, notifications, carts, wishlists, chats, sellers, and non-admin user accounts from Firestore. Only the primary Super Admin account and marketplace categories will be kept, with all balances reset to Rs 0.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setResetModalOpen(true)}
                  className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Reset All Marketplace Data
                </button>
              </div>
            </section>
          )}
        </form>
      )}

      {resetModalOpen && canResetMarketplace && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-marketplace-title"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h3 id="reset-marketplace-title" className="font-display font-extrabold text-base text-slate-900">
                  Reset All Marketplace Data
                </h3>
              </div>
              <button
                type="button"
                disabled={resettingData}
                onClick={() => setResetModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer disabled:opacity-50"
                aria-label="Close confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">
              Are you sure? This will delete ALL Products, Orders, Wallets, Transactions. This cannot be undone.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={resettingData}
                onClick={() => setResetModalOpen(false)}
                className="h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resettingData}
                onClick={() => void handleConfirmReset()}
                className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {resettingData ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Clearing Data...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    Confirm Delete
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

// =========================================================================
// 22. ACTIVITY LOGS (Immutable Audit Trail)
// =========================================================================
export const ActivityLogsPanel: React.FC<{ logs: ActivityLog[] }> = ({ logs }) => {
  const safeLogs = safeArray(logs);
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('all');

  const modules = useMemo(() => Array.from(new Set(safeLogs.map((l) => l.module).filter(Boolean))), [safeLogs]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return safeLogs
      .filter((l) => {
        if (moduleFilter !== 'all' && l.module !== moduleFilter) return false;
        if (!q) return true;
        return (
          (l.action || '').toLowerCase().includes(q) ||
          (l.adminEmail || '').toLowerCase().includes(q) ||
          (l.details || '').toLowerCase().includes(q) ||
          (l.targetId || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  }, [safeLogs, moduleFilter, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#0B5ED7]" /> Activity Logs ({filtered.length})
          </h1>
          <p className="text-xs text-slate-500">Immutable append-only audit trail protected by Firestore rules (updates and deletions blocked).</p>
        </div>
        <button
          onClick={() =>
            exportToCsv('abbasihub-activity-logs.csv', [
              ['Timestamp', 'Admin Email', 'Module', 'Action', 'Target', 'Details'],
              ...filtered.map((l) => [l.timestamp, l.adminEmail, l.module, l.action, `${l.targetType}:${l.targetId}`, l.details]),
            ])
          }
          className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Export CSV
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search action, admin email, target, details..." className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px] h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs" />
        <select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} className="w-full sm:w-auto h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs">
          <option value="all">All Modules</option>
          {modules.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>

      <div className={cardCls}>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className={thCls}>Timestamp</th>
                <th className={thCls}>Admin</th>
                <th className={thCls}>Module / Action</th>
                <th className={thCls}>Target</th>
                <th className={thCls}>Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-xs text-slate-400">No administrative actions recorded yet.</td></tr>
              ) : (
                filtered.slice(0, 100).map((l) => (
                  <tr key={l.id}>
                    <td className={`${tdCls} whitespace-nowrap`}>{new Date(l.timestamp).toLocaleString()}</td>
                    <td className={tdCls}><div className="font-semibold">{l.adminEmail}</div><div className="text-[10px] text-slate-400 uppercase">{l.adminRole || 'admin'}</div></td>
                    <td className={tdCls}><span className="font-mono font-bold text-[#0B5ED7]">{l.action}</span><div className="text-[10px] uppercase text-slate-400">{l.module}</div></td>
                    <td className={`${tdCls} font-mono text-[11px]`}>{l.targetType}:{l.targetId}</td>
                    <td className={`${tdCls} max-w-[260px]`}>{l.details}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
