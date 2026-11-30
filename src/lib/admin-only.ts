// Admin-only account: altafraza7384@gmail.com logs into the Driver Saathi
// app as admin only — never as a driver user. Added 2026-11-02 at the user's
// explicit scope: ONLY this email, NOT any other account. razakhan.chino@gmail.com was removed from admin on 2026-11-02 and is now user-only.
// Used by the login redirect, the ProtectedRoutes gate, the
// Admin Users list, and ensureProfile.
export const ADMIN_ONLY_EMAIL = "altafraza7384@gmail.com";
export function isAdminOnlyAccount(email: unknown): boolean {
  return typeof email === "string" && email.trim().toLowerCase() === ADMIN_ONLY_EMAIL;
}

/**
 * Admin Users list filter (audit H-M1): exclude the admin-only account by
 * the TRUSTED signed-in Auth uid, never by the user-editable profile email.
 * A user who set their profile email to the admin-only address used to
 * vanish from the admin list (no role gained, but hidden from the admin).
 * The admin panel's viewer IS the admin-only account (ProtectedRoutes
 * gates it), so the viewer's Auth uid identifies the account to exclude.
 * Firestore rules also hold profile email == Auth token email
 * (profile-email consistency), so the identity behind a uid cannot be
 * spoofed through the profile either.
 */
export function visibleAdminUsers<T extends { id: string }>(
  users: T[],
  viewerUid: string | undefined,
): T[] {
  return users.filter((u) => u.id !== viewerUid);
}
