import { isValidUserRole, type UserRoleType } from "@/lib/roles";
import {
  mapSupabaseOrgError,
  normalizeMemberStatus,
  OrganizationServiceError,
  type OrganizationErrorCode,
  type OrganizationInvitationStatus,
  type OrganizationMemberStatus,
} from "@/lib/organizations";

/** A member of the active organization, as returned by `list_organization_members`. */
export interface OrganizationMemberSummary {
  memberId: string;
  userId: string;
  role: UserRoleType;
  status: OrganizationMemberStatus;
  joinedAt: string;
  fullName: string | null;
  email: string;
}

/** An invitation of the active organization. The token hash is never read by the client. */
export interface OrganizationInvitationSummary {
  id: string;
  organizationId: string;
  email: string;
  role: UserRoleType;
  status: OrganizationInvitationStatus;
  expiresAt: string;
  createdAt: string;
}

export interface MemberRow {
  member_id?: string | null;
  user_id?: string | null;
  role?: unknown;
  status?: unknown;
  joined_at?: string | null;
  full_name?: string | null;
  email?: string | null;
}

export interface InvitationRow {
  id?: string | null;
  organization_id?: string | null;
  email?: string | null;
  role?: unknown;
  status?: unknown;
  expires_at?: string | null;
  created_at?: string | null;
}

/** Columns the client may read on `organization_invitations` (token_hash is not granted). */
export const INVITATION_COLUMNS = "id, organization_id, email, role, status, expires_at, created_at";

export type MemberErrorCode =
  | OrganizationErrorCode
  | "invalid_email"
  | "invalid_role"
  | "invitation_already_pending"
  | "user_already_active_member"
  | "last_admin"
  | "email_not_confirmed"
  | "email_not_configured"
  | "email_delivery_failed"
  | "member_not_found";

export class MemberServiceError extends Error {
  readonly code: MemberErrorCode;

  constructor(message: string, code: MemberErrorCode) {
    super(message);
    this.name = "MemberServiceError";
    this.code = code;
  }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeInviteEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidInviteEmail(value: string): boolean {
  const email = normalizeInviteEmail(value);
  return email.length >= 5 && email.length <= 254 && EMAIL_PATTERN.test(email);
}

/**
 * Validates an invitation request before it is sent. The server re-validates
 * everything (admin check, email, role enum); this only gives early feedback.
 */
export function validateInvitationInput(input: { email: string; role: unknown }):
  | { ok: true; email: string; role: UserRoleType }
  | { ok: false; code: "invalid_email" | "invalid_role" } {
  if (!isValidInviteEmail(input.email)) return { ok: false, code: "invalid_email" };
  if (!isValidUserRole(input.role)) return { ok: false, code: "invalid_role" };
  return { ok: true, email: normalizeInviteEmail(input.email), role: input.role };
}

function normalizeInvitationStatus(value: unknown): OrganizationInvitationStatus {
  return value === "pending" || value === "accepted" || value === "revoked" || value === "expired"
    ? value
    : "expired";
}

export function mapMemberRow(row: MemberRow): OrganizationMemberSummary {
  return {
    memberId: String(row.member_id ?? ""),
    userId: String(row.user_id ?? ""),
    role: isValidUserRole(row.role) ? row.role : "requestor",
    status: normalizeMemberStatus(row.status),
    joinedAt: String(row.joined_at ?? ""),
    fullName: row.full_name?.trim() || null,
    email: String(row.email ?? ""),
  };
}

export function mapInvitationRow(row: InvitationRow): OrganizationInvitationSummary {
  return {
    id: String(row.id ?? ""),
    organizationId: String(row.organization_id ?? ""),
    email: String(row.email ?? ""),
    role: isValidUserRole(row.role) ? row.role : "requestor",
    status: normalizeInvitationStatus(row.status),
    expiresAt: String(row.expires_at ?? ""),
    createdAt: String(row.created_at ?? ""),
  };
}

/** Number of active admins: the server refuses to demote or deactivate the last one. */
export function countActiveAdmins(members: OrganizationMemberSummary[]): number {
  return members.filter((m) => m.role === "admin" && m.status === "active").length;
}

export function isLastActiveAdmin(
  member: OrganizationMemberSummary,
  members: OrganizationMemberSummary[],
): boolean {
  return member.role === "admin" && member.status === "active" && countActiveAdmins(members) <= 1;
}

const MEMBER_ERROR_MESSAGES: Partial<Record<MemberErrorCode, string>> = {
  invalid_email: "Enter a valid email address.",
  invalid_role: "Choose a valid role.",
  invitation_already_pending: "A pending invitation already exists for this email.",
  user_already_active_member: "This person is already an active member of the organization.",
  last_admin: "The organization must keep at least one active admin.",
  email_not_confirmed: "Confirm your email address before accepting an invitation.",
  email_not_configured: "Invitation emails are not configured yet. No invitation was created.",
  email_delivery_failed: "The invitation email could not be sent. The invitation was cancelled.",
  member_not_found: "This member could not be updated. Refresh the list and try again.",
};

export function memberErrorMessage(code: MemberErrorCode, fallback: string): string {
  return MEMBER_ERROR_MESSAGES[code] ?? fallback;
}

/**
 * Maps Supabase, PostgREST and Edge Function errors to member error codes.
 * Messages never include tokens or token hashes.
 */
export function mapMemberError(err: unknown): MemberServiceError {
  if (err instanceof MemberServiceError) return err;

  const raw = typeof err === "object" && err !== null ? (err as Record<string, unknown>) : {};
  const message = typeof raw.message === "string" ? raw.message : err instanceof Error ? err.message : "";
  const code = typeof raw.code === "string" ? raw.code : "";
  const lower = `${code} ${message}`.toLowerCase();

  const known: Array<[string, MemberErrorCode]> = [
    ["email_delivery_failed", "email_delivery_failed"],
    ["email_not_configured", "email_not_configured"],
    ["email_not_confirmed", "email_not_confirmed"],
    ["invitation_already_pending", "invitation_already_pending"],
    ["idx_org_invitations_pending_email", "invitation_already_pending"],
    ["user_already_active_member", "user_already_active_member"],
    ["cannot_remove_last_active_admin", "last_admin"],
    ["invalid_invitation_email", "invalid_email"],
    ["invalid_email", "invalid_email"],
    ["invalid_role", "invalid_role"],
    ["member_not_found", "member_not_found"],
  ];
  for (const [needle, mapped] of known) {
    if (lower.includes(needle)) {
      return new MemberServiceError(memberErrorMessage(mapped, message), mapped);
    }
  }

  const orgError: OrganizationServiceError = mapSupabaseOrgError(err);
  return new MemberServiceError(orgError.message, orgError.code);
}
