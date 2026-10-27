/**
 * Keeps the raw invitation token of an /invite link between the moment the
 * link is opened and the moment the signed-in user accepts it (possibly after
 * signing in or registering). sessionStorage only: it never leaves this tab and
 * is cleared once the invitation is accepted or found unusable.
 */

const PENDING_INVITATION_KEY = "stockify:pending-invitation";

/** Extracts the token from an invitation URL fragment (`#token=...`). */
export function readInvitationTokenFromHash(hash: string): string | null {
  const fragment = hash.startsWith("#") ? hash.slice(1) : hash;
  const token = new URLSearchParams(fragment).get("token")?.trim();
  return token ? token : null;
}

export function savePendingInvitationToken(token: string): void {
  try {
    if (typeof window !== "undefined") sessionStorage.setItem(PENDING_INVITATION_KEY, token.trim());
  } catch {
    // Storage unavailable: the token stays in memory for this page only.
  }
}

export function getPendingInvitationToken(): string | null {
  try {
    if (typeof window === "undefined") return null;
    return sessionStorage.getItem(PENDING_INVITATION_KEY)?.trim() || null;
  } catch {
    return null;
  }
}

export function clearPendingInvitationToken(): void {
  try {
    if (typeof window !== "undefined") sessionStorage.removeItem(PENDING_INVITATION_KEY);
  } catch {
    // Ignore storage errors
  }
}
