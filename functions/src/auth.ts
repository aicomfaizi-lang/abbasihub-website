import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { CallableRequest, HttpsError } from 'firebase-functions/v2/https';

export type AdminRoleKey =
  | 'super_admin'
  | 'operations_admin'
  | 'product_manager'
  | 'order_manager'
  | 'finance_manager'
  | 'support_manager';

export const VALID_ADMIN_ROLES: AdminRoleKey[] = [
  'super_admin',
  'operations_admin',
  'product_manager',
  'order_manager',
  'finance_manager',
  'support_manager',
];

export const adminApp = getApps().length ? getApp() : initializeApp();
export const adminAuth = getAuth(adminApp);
export const adminDb = getFirestore(adminApp);

export interface VerifiedAdminContext {
  uid: string;
  email: string;
  role: AdminRoleKey;
  permissions?: string[];
  via: 'custom_claim' | 'admins_collection';
}

export function requireAuth(request: CallableRequest<unknown>): { uid: string; email: string } {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', 'Sign-in is required to perform this action.');
  }
  return {
    uid: request.auth.uid,
    email: typeof request.auth.token?.email === 'string' ? request.auth.token.email : '',
  };
}

/**
 * Verifies administrator privileges using ONLY trusted sources:
 *   1. Firebase Authentication custom claims (`super_admin: true` or `admin: true`)
 *      unless explicitly deactivated in `/admins/{uid}` (`active === false`).
 *   2. Explicitly managed `/admins/{uid}` record with `active === true` and valid role.
 *
 * NEVER trusts `users/{uid}.role` or unverified email strings.
 */
export async function requireAdmin(
  request: CallableRequest<unknown>,
  allowedRoles?: AdminRoleKey[],
  requiredMenu?: string,
): Promise<VerifiedAdminContext> {
  const { uid, email } = requireAuth(request);
  const token = request.auth?.token || {};
  const adminSnap = await adminDb.doc(`admins/${uid}`).get();
  const adminDoc = adminSnap.exists ? adminSnap.data() || {} : null;

  if (adminDoc && adminDoc.active === false) {
    throw new HttpsError('permission-denied', 'Your administrator account is inactive.');
  }

  const docPermissions = Array.isArray(adminDoc?.permissions)
    ? adminDoc.permissions.filter((p): p is string => typeof p === 'string')
    : undefined;

  if (token.super_admin === true) {
    return { uid, email, role: 'super_admin', permissions: docPermissions, via: 'custom_claim' };
  }

  if (token.admin === true) {
    const claimRole =
      typeof token.adminRole === 'string' && VALID_ADMIN_ROLES.includes(token.adminRole as AdminRoleKey)
        ? (token.adminRole as AdminRoleKey)
        : 'operations_admin';
    if (claimRole === 'super_admin') {
      return { uid, email, role: 'super_admin', permissions: docPermissions, via: 'custom_claim' };
    }
    const roleAllowed = !allowedRoles || allowedRoles.includes(claimRole);
    const menuAllowed = Boolean(requiredMenu && docPermissions && docPermissions.includes(requiredMenu));
    if (roleAllowed || menuAllowed) {
      return { uid, email, role: claimRole, permissions: docPermissions, via: 'custom_claim' };
    }
    throw new HttpsError('permission-denied', `Role "${claimRole}" is not authorized for this action.`);
  }

  if (!adminDoc) {
    throw new HttpsError('permission-denied', 'Administrator privileges are required.');
  }
  if (adminDoc.active !== true) {
    throw new HttpsError('permission-denied', 'Your administrator account is inactive.');
  }
  const docRole = typeof adminDoc.role === 'string' ? (adminDoc.role as AdminRoleKey) : 'operations_admin';
  if (!VALID_ADMIN_ROLES.includes(docRole)) {
    throw new HttpsError('permission-denied', 'Invalid administrator role configuration.');
  }
  if (docRole === 'super_admin') {
    return { uid, email, role: 'super_admin', permissions: docPermissions, via: 'admins_collection' };
  }
  const roleAllowed = !allowedRoles || allowedRoles.includes(docRole);
  const menuAllowed = Boolean(requiredMenu && docPermissions && docPermissions.includes(requiredMenu));
  if (!roleAllowed && !menuAllowed) {
    throw new HttpsError('permission-denied', `Role "${docRole}" is not authorized for this action.`);
  }
  return { uid, email, role: docRole, permissions: docPermissions, via: 'admins_collection' };
}

export async function requireSuperAdmin(
  request: CallableRequest<unknown>,
): Promise<VerifiedAdminContext> {
  const ctx = await requireAdmin(request, ['super_admin']);
  if (ctx.role !== 'super_admin') {
    throw new HttpsError('permission-denied', 'Super Admin privileges are required.');
  }
  return ctx;
}

export function isValidId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{2,128}$/.test(value);
}

export function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

export async function writeActivityLog(params: {
  adminId: string;
  adminEmail: string;
  adminRole: string;
  action: string;
  module: string;
  targetType: string;
  targetId: string;
  details: string;
}): Promise<void> {
  const id = `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  await adminDb.doc(`activityLogs/${id}`).set({
    id,
    adminId: params.adminId,
    adminEmail: params.adminEmail || 'admin',
    adminRole: params.adminRole,
    action: params.action.slice(0, 80),
    module: params.module.slice(0, 60),
    targetType: params.targetType.slice(0, 60),
    targetId: params.targetId.slice(0, 128),
    details: params.details.slice(0, 600),
    timestamp: new Date().toISOString(),
  });
}
