# ABBASIHUB Firestore Security Specification

## 1. Data Invariants
1. **Identity Integrity**: Every user-owned document (`users/{uid}`, `carts/{uid}`, `wishlists/{uid}`, `orders`, `sellerOrders`, `reviews`, `payoutRequests`, `disputes`, `sellerVerifications`) strictly binds `ownerId` or `buyerId` to `request.auth.uid` on creation and forbids changing ownership.
2. **PII Isolation**: `/users/{userId}`, `/sellerVerifications/{sellerId}`, `/payoutRequests/{payoutId}`, and `/orders/{orderId}` are strictly inaccessible to unrelated authenticated or unauthenticated users.
3. **RBAC & Admin Bootstrapping**: Only verified `aicomfaizi@gmail.com` (`request.auth.token.email_verified == true`) or documents present in `/admins/{uid}` satisfy `isAdmin()`. Users cannot self-assign `role: "admin"` or `status: "approved"` on seller onboarding.
4. **Input Boundaries**: All IDs match `^[a-zA-Z0-9_\-]+$` and `<= 128` chars; all strings have strict `.size()` caps; arrays are bounded (`items.size() <= 50`, `productIds.size() <= 100`).
5. **Immutable Audit Fields**: `createdAt`, `ownerId`, `buyerId`, `sellerId`, and `orderId` are immutable on update.
6. **Public Catalog Scoping**: `/products` and `/sellers` list queries are public only for `active` products and `approved` storefronts; owners and admins can query their own drafts/pending items.

## 2. Adversarial Test Matrix (Dirty Dozen)
1. **Self-assigned Admin Role**: User creates `/users/u1` with `role: 'admin'` -> `PERMISSION_DENIED`.
2. **Email Spoofing**: Unverified token with `email: 'aicomfaizi@gmail.com'` and `email_verified: false` calls admin write -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Create product with undeclared `isFeaturedAdminOverride: true` -> `PERMISSION_DENIED`.
4. **Cross-User PII Read**: Buyer A reads `/users/buyerB` -> `PERMISSION_DENIED`.
5. **KYC Leak**: Buyer A reads `/sellerVerifications/sellerB` -> `PERMISSION_DENIED`.
6. **Self-Approved Seller**: User creates `/sellers/s1` with `status: 'approved'` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Create `/products/` with 200-char ID or invalid characters -> `PERMISSION_DENIED`.
8. **Ownership Hijack**: Seller A updates `/products/prodB` owned by Seller B -> `PERMISSION_DENIED`.
9. **Commission Tampering**: Seller updates `commissionAmount` or `sellerNetAmount` on `/sellerOrders/so1` -> `PERMISSION_DENIED`.
10. **Payout Self-Approval**: Seller updates `/payoutRequests/p1` with `status: 'paid'` -> `PERMISSION_DENIED`.
11. **Unscoped Orders List**: Buyer queries `/orders` without scoping to `buyerId == uid` -> `PERMISSION_DENIED`.
12. **Cart Cross-Write**: Buyer A writes to `/carts/buyerB` -> `PERMISSION_DENIED`.
