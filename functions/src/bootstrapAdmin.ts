/**
 * Trusted one-time administrator bootstrap script.
 *
 * Uses Application Default Credentials (NO service account keys committed to code).
 *
 * Usage (from your local machine after `gcloud auth application-default login`):
 *
 *   cd functions
 *   npm install
 *   ADMIN_BOOTSTRAP_UID="<FIREBASE_AUTH_UID>" ADMIN_BOOTSTRAP_ROLE="super_admin" npm run bootstrap:admin
 *
 * Or pass an email address to look up the UID:
 *
 *   ADMIN_BOOTSTRAP_EMAIL="aicomfaizi@gmail.com" ADMIN_BOOTSTRAP_ROLE="super_admin" npm run bootstrap:admin
 *
 * After running, ask the administrator to sign out and sign back in so the new
 * Firebase Auth custom claims are included in their ID token.
 */
import { adminAuth, adminDb, AdminRoleKey, VALID_ADMIN_ROLES } from './auth';

async function main(): Promise<void> {
  const targetUidEnv = (process.env.ADMIN_BOOTSTRAP_UID || '').trim();
  const targetEmailEnv = (process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
  const requestedRole = (process.env.ADMIN_BOOTSTRAP_ROLE || 'super_admin').trim() as AdminRoleKey;

  if (!VALID_ADMIN_ROLES.includes(requestedRole)) {
    throw new Error(
      `Invalid ADMIN_BOOTSTRAP_ROLE "${requestedRole}". Allowed: ${VALID_ADMIN_ROLES.join(', ')}`,
    );
  }
  if (!targetUidEnv && !targetEmailEnv) {
    throw new Error('Provide either ADMIN_BOOTSTRAP_UID or ADMIN_BOOTSTRAP_EMAIL.');
  }

  const userRecord = targetUidEnv
    ? await adminAuth.getUser(targetUidEnv)
    : await adminAuth.getUserByEmail(targetEmailEnv);

  const isSuper = requestedRole === 'super_admin';
  const claims = {
    ...(userRecord.customClaims || {}),
    admin: true,
    super_admin: isSuper,
    adminRole: requestedRole,
  };

  await adminAuth.setCustomUserClaims(userRecord.uid, claims);

  const now = new Date().toISOString();
  await adminDb.doc(`admins/${userRecord.uid}`).set(
    {
      uid: userRecord.uid,
      email: userRecord.email || '',
      displayName: userRecord.displayName || (isSuper ? 'Super Admin' : 'Admin'),
      role: requestedRole,
      permissions: [],
      active: true,
      createdBy: 'bootstrap_cli',
      updatedAt: now,
      createdAt: now,
    },
    { merge: true },
  );

  await adminDb.doc(`activityLogs/BOOT-${Date.now()}`).set({
    id: `BOOT-${Date.now()}`,
    adminId: userRecord.uid,
    adminEmail: userRecord.email || 'bootstrap',
    adminRole: requestedRole,
    action: 'admin_bootstrapped',
    module: 'admins',
    targetType: 'admin',
    targetId: userRecord.uid,
    details: `Granted ${requestedRole} custom claim and /admins record via trusted bootstrap CLI.`,
    timestamp: now,
  });

  console.log(
    `SUCCESS: Assigned role="${requestedRole}" custom claims and /admins/${userRecord.uid} (${userRecord.email || 'no email'}).`,
  );
  console.log('NOTE: User must sign out and sign in again for the refreshed ID token claims to apply.');
}

main().catch((err) => {
  console.error('Bootstrap failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
