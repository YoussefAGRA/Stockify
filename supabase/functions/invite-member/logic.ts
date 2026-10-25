// Pure helpers for the invite-member Edge Function. Web APIs only (no Deno or
// Node specifics), so the same file is exercised by the Playwright contract tests.

export type InviteRole = "admin" | "manager" | "requestor";

export interface InviteRequest {
  organizationId: string;
  email: string;
  role: InviteRole;
}

export interface InviteConfig {
  appUrl: string;
  fromEmail: string;
  resendApiKey: string;
  allowedOrigins: string[];
}

export type InviteErrorCode =
  | "method_not_allowed"
  | "origin_not_allowed"
  | "unauthenticated"
  | "invalid_request"
  | "invalid_email"
  | "invalid_role"
  | "forbidden"
  | "invitation_already_pending"
  | "user_already_active_member"
  | "email_not_configured"
  | "email_delivery_failed"
  | "internal_error";

export const INVITATION_TTL_HOURS = 168;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES: readonly InviteRole[] = ["admin", "manager", "requestor"];

export function parseInviteRequest(
  body: unknown,
): { ok: true; value: InviteRequest } | { ok: false; code: InviteErrorCode } {
  if (typeof body !== "object" || body === null) return { ok: false, code: "invalid_request" };
  const { organizationId, email, role } = body as Record<string, unknown>;

  if (typeof organizationId !== "string" || !UUID_PATTERN.test(organizationId)) {
    return { ok: false, code: "invalid_request" };
  }
  if (typeof email !== "string") return { ok: false, code: "invalid_email" };
  const cleanEmail = email.trim().toLowerCase();
  if (cleanEmail.length < 5 || cleanEmail.length > 254 || !EMAIL_PATTERN.test(cleanEmail)) {
    return { ok: false, code: "invalid_email" };
  }
  if (typeof role !== "string" || !ROLES.includes(role as InviteRole)) {
    return { ok: false, code: "invalid_role" };
  }
  return { ok: true, value: { organizationId, email: cleanEmail, role: role as InviteRole } };
}

/** The application URL must be https, or plain http on a loopback host for local development. */
export function isAcceptableAppUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

export function parseAllowedOrigins(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter((origin) => origin.length > 0);
}

export function isAllowedOrigin(origin: string | null, allowedOrigins: string[]): boolean {
  return origin !== null && allowedOrigins.includes(origin.replace(/\/+$/, ""));
}

/** Reads the configuration; returns null when anything required for sending is missing. */
export function readInviteConfig(get: (name: string) => string | undefined): InviteConfig | null {
  const appUrl = (get("INVITE_APP_URL") ?? "").trim().replace(/\/+$/, "");
  const fromEmail = (get("INVITE_FROM_EMAIL") ?? "").trim();
  const resendApiKey = (get("RESEND_API_KEY") ?? "").trim();
  const allowedOrigins = parseAllowedOrigins(get("INVITE_ALLOWED_ORIGINS"));
  if (!appUrl || !isAcceptableAppUrl(appUrl) || !fromEmail || !resendApiKey) return null;
  return { appUrl, fromEmail, resendApiKey, allowedOrigins: allowedOrigins.length > 0 ? allowedOrigins : [appUrl] };
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 256-bit random token, hex encoded. Only its SHA-256 hash is stored in PostgreSQL. */
export function generateInvitationToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

/** Same hashing as `hashInvitationToken` in the web app (trimmed, UTF-8, SHA-256, lowercase hex). */
export async function hashInvitationToken(rawToken: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawToken.trim()));
  return toHex(new Uint8Array(digest));
}

/**
 * The token travels in the URL fragment: browsers never send fragments to
 * servers, so it does not appear in access logs or Referer headers.
 */
export function buildInvitationLink(appUrl: string, rawToken: string): string {
  return `${appUrl.replace(/\/+$/, "")}/invite#token=${encodeURIComponent(rawToken)}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const ROLE_LABELS: Record<InviteRole, string> = {
  admin: "Admin",
  manager: "Inventory Manager",
  requestor: "Requestor",
};

export function buildInvitationEmail(input: {
  organizationName: string;
  role: InviteRole;
  link: string;
  expiresInHours: number;
}): { subject: string; html: string; text: string } {
  const org = input.organizationName.trim() || "a Stockify organization";
  const role = ROLE_LABELS[input.role];
  const days = Math.round(input.expiresInHours / 24);
  const subject = `You're invited to join ${org} on Stockify`;
  const text = [
    `You have been invited to join ${org} on Stockify as ${role}.`,
    "",
    `Accept the invitation: ${input.link}`,
    "",
    `This link expires in ${days} days. Sign in with this email address to accept it.`,
    "If you were not expecting this invitation, you can ignore this email.",
  ].join("\n");
  const html = [
    `<p>You have been invited to join <strong>${escapeHtml(org)}</strong> on Stockify as <strong>${escapeHtml(role)}</strong>.</p>`,
    `<p><a href="${escapeHtml(input.link)}">Accept the invitation</a></p>`,
    `<p>This link expires in ${days} days. Sign in with this email address to accept it.</p>`,
    "<p>If you were not expecting this invitation, you can ignore this email.</p>",
  ].join("");
  return { subject, html, text };
}

/** Maps errors raised by `create_organization_invitation` to an HTTP status and code. */
export function mapInvitationRpcError(error: { code?: string; message?: string }): {
  status: number;
  code: InviteErrorCode;
} {
  const message = (error.message ?? "").toLowerCase();
  if (message.includes("unauthenticated")) return { status: 401, code: "unauthenticated" };
  if (message.includes("forbidden") || error.code === "42501") return { status: 403, code: "forbidden" };
  if (message.includes("user_already_active_member")) return { status: 409, code: "user_already_active_member" };
  if (error.code === "23505") return { status: 409, code: "invitation_already_pending" };
  if (message.includes("invalid_invitation_email")) return { status: 400, code: "invalid_email" };
  if (error.code === "22023" || error.code === "22P02") return { status: 400, code: "invalid_request" };
  return { status: 500, code: "internal_error" };
}
