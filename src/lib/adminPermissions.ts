import { collection, doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { ActivityLog, AdminMenuId, AdminRoleKey, AppNotification } from '../types/marketplace';

export const ALL_ADMIN_MENUS: AdminMenuId[] = [
  'dashboard',
  'seller-requests',
  'sellers',
  'seller-badges',
  'buyer-requests',
  'group-deals',
  'customers',
  'products',
  'moderation',
  'categories',
  'orders',
  'returns',
  'disputes',
  'payments',
  'commission-payout',
  'sponsored-campaigns',
  'payment-settings',
  'shipping',
  'coupons',
  'analytics',
  'website',
  'appearance',
  'notifications',
  'support',
  'admins',
  'general-settings',
  'activity-logs',
];

export const ADMIN_ROLE_LABELS: Record<AdminRoleKey, string> = {
  super_admin: 'Super Admin',
  operations_admin: 'Operations Admin',
  product_manager: 'Product Manager',
  order_manager: 'Order Manager',
  finance_manager: 'Finance Manager',
  support_manager: 'Support Manager',
};

export const ROLE_DEFAULT_PERMISSIONS: Record<AdminRoleKey, AdminMenuId[]> = {
  super_admin: [...ALL_ADMIN_MENUS],
  operations_admin: [
    'dashboard',
    'seller-requests',
    'sellers',
    'seller-badges',
    'buyer-requests',
    'group-deals',
    'customers',
    'orders',
    'returns',
    'disputes',
    'shipping',
    'coupons',
    'sponsored-campaigns',
    'analytics',
    'website',
    'appearance',
    'notifications',
    'support',
    'activity-logs',
  ],
  product_manager: [
    'dashboard',
    'products',
    'moderation',
    'categories',
    'coupons',
    'website',
    'appearance',
    'notifications',
  ],
  order_manager: [
    'dashboard',
    'orders',
    'returns',
    'disputes',
    'shipping',
    'notifications',
    'support',
  ],
  finance_manager: [
    'dashboard',
    'payments',
    'commission-payout',
    'sponsored-campaigns',
    'payment-settings',
    'returns',
    'analytics',
    'notifications',
  ],
  support_manager: [
    'dashboard',
    'buyer-requests',
    'customers',
    'orders',
    'returns',
    'disputes',
    'notifications',
    'support',
  ],
};

export function hasMenuAccess(
  role: AdminRoleKey | null,
  customPermissions: AdminMenuId[] | undefined,
  menuId: AdminMenuId,
): boolean {
  if (!role) return false;
  if (role === 'super_admin') return true;
  if (Array.isArray(customPermissions) && customPermissions.length > 0) {
    return customPermissions.includes(menuId);
  }
  return ROLE_DEFAULT_PERMISSIONS[role]?.includes(menuId) ?? false;
}

export function exportToCsv(filename: string, rows: Array<Array<string | number | boolean | null | undefined>>) {
  const escapeCell = (val: string | number | boolean | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes('"') || str.includes(',') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = rows.map((row) => row.map(escapeCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function logAdminActivity(params: {
  adminId: string;
  adminEmail: string;
  adminRole?: string;
  action: string;
  module: string;
  targetType: string;
  targetId: string;
  details: string;
}): Promise<ActivityLog | null> {
  try {
    const id = `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const entry: ActivityLog = {
      id,
      adminId: params.adminId.slice(0, 128),
      adminEmail: params.adminEmail.slice(0, 180),
      adminRole: (params.adminRole || 'admin').slice(0, 40),
      action: params.action.slice(0, 80),
      module: params.module.slice(0, 60),
      targetType: params.targetType.slice(0, 60),
      targetId: params.targetId.slice(0, 128),
      details: params.details.slice(0, 600),
      timestamp: new Date().toISOString(),
    };
    await setDoc(doc(collection(db, 'activityLogs'), id), entry);
    return entry;
  } catch (err) {
    console.warn('Could not record activity log:', err);
    return null;
  }
}

export async function createAppNotification(params: {
  audience: AppNotification['audience'];
  recipientId?: string;
  recipientEmail?: string;
  type: AppNotification['type'];
  title: string;
  message: string;
  deliveryChannel?: AppNotification['deliveryChannel'];
}): Promise<AppNotification | null> {
  try {
    const id = `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const item: AppNotification = {
      id,
      audience: params.audience,
      ...(params.recipientId ? { recipientId: params.recipientId.slice(0, 128) } : {}),
      ...(params.recipientEmail ? { recipientEmail: params.recipientEmail.slice(0, 180) } : {}),
      type: params.type,
      title: params.title.slice(0, 140),
      message: params.message.slice(0, 600),
      read: false,
      deliveryChannel: params.deliveryChannel || 'in_app',
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(collection(db, 'notifications'), id), item);
    return item;
  } catch (err) {
    console.warn('Could not create notification:', err);
    return null;
  }
}

export function formatPkr(amount: number): string {
  return `Rs ${Math.round(Number(amount) || 0).toLocaleString()}`;
}
