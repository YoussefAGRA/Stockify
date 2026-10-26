import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from "@supabase/supabase-js";
import { supabase } from "./client";
import {
  classifyInviteFunctionFailure,
  INVITATION_COLUMNS,
  mapInvitationRow,
  mapMemberError,
  mapMemberRow,
  MemberServiceError,
  validateInvitationInput,
  type InvitationRow,
  type MemberRow,
  type OrganizationInvitationSummary,
  type OrganizationMemberSummary,
} from "@/lib/members";
import type { OrganizationMemberStatus } from "@/lib/organizations";
import type { UserRoleType } from "@/lib/roles";

/** Name of the Edge Function that creates an invitation and emails its link. */
export const INVITE_MEMBER_FUNCTION = "invite-member";

function requireOrganizationId(organizationId: string): string {
  const trimmed = organizationId.trim();
  if (!trimmed) throw new MemberServiceError("No active organization.", "membership_not_active");
  return trimmed;
}

/** Members of the organization, with name and email. Admins only (enforced by the RPC). */
export async function listOrganizationMembers(organizationId: string): Promise<OrganizationMemberSummary[]> {
  const { data, error } = await supabase.rpc("list_organization_members", {
    p_organization_id: requireOrganizationId(organizationId),
  });
  if (error) throw mapMemberError(error);
  return Array.isArray(data) ? (data as MemberRow[]).map(mapMemberRow) : [];
}

/** Pending invitations of the organization. Admins only (RLS); token_hash is never selected. */
export async function listPendingInvitations(organizationId: string): Promise<OrganizationInvitationSummary[]> {
  const { data, error } = await supabase
    .from("organization_invitations")
    .select(INVITATION_COLUMNS)
    .eq("organization_id", requireOrganizationId(organizationId))
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) throw mapMemberError(error);
  return Array.isArray(data) ? (data as InvitationRow[]).map(mapInvitationRow) : [];
}

async function readFunctionError(error: unknown): Promise<MemberServiceError> {
  if (error instanceof FunctionsHttpError) {
    const response = error.context as Response | undefined;
    const body = await response?.json().catch(() => null);
    const code = body && typeof body.code === "string" ? body.code : undefined;
    if (import.meta.env.DEV && !code) {
      // Gateway answers (no `code`) carry no token or secret, only the HTTP status and a short reason.
      console.warn("[invite-member] unavailable:", response?.status, body?.message ?? "");
    }
    return classifyInviteFunctionFailure({ kind: "http", status: response?.status, code });
  }
  if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) {
    if (import.meta.env.DEV) console.warn("[invite-member] unreachable:", error.name);
    return classifyInviteFunctionFailure({ kind: error instanceof FunctionsFetchError ? "network" : "relay" });
  }
  return mapMemberError(error);
}

/**
 * Creates an invitation and sends the email through the Edge Function. Resolves
 * only when the server created the invitation and the provider accepted the email.
 */
export async function sendOrganizationInvitation(input: {
  organizationId: string;
  email: string;
  role: UserRoleType;
}): Promise<OrganizationInvitationSummary> {
  const validated = validateInvitationInput(input);
  if (!validated.ok) {
    throw mapMemberError({ code: validated.code, message: validated.code });
  }

  const { data, error } = await supabase.functions.invoke(INVITE_MEMBER_FUNCTION, {
    body: {
      organizationId: requireOrganizationId(input.organizationId),
      email: validated.email,
      role: validated.role,
    },
  });
  if (error) throw await readFunctionError(error);

  const row = data && typeof data === "object" ? (data as { invitation?: InvitationRow }).invitation : undefined;
  if (!row?.id) {
    throw new MemberServiceError("The server did not confirm the invitation.", "unknown");
  }
  return mapInvitationRow(row);
}

export async function revokeOrganizationInvitation(invitationId: string): Promise<void> {
  const { error } = await supabase.rpc("revoke_organization_invitation", {
    p_invitation_id: invitationId,
  });
  if (error) throw mapMemberError(error);
}

async function updateMember(
  organizationId: string,
  memberId: string,
  changes: { role: UserRoleType } | { status: OrganizationMemberStatus },
): Promise<void> {
  const { data, error } = await supabase
    .from("organization_members")
    .update(changes)
    .eq("organization_id", requireOrganizationId(organizationId))
    .eq("id", memberId)
    .select("id")
    .maybeSingle();
  if (error) throw mapMemberError(error);
  // RLS filters rows the caller may not update: no row means nothing changed.
  if (!data) throw new MemberServiceError("This member could not be updated.", "member_not_found");
}

/** Changes a member role. The server enforces admin rights and last-admin protection. */
export function updateMemberRole(organizationId: string, memberId: string, role: UserRoleType): Promise<void> {
  return updateMember(organizationId, memberId, { role });
}

/** Deactivates or reactivates a member. The server enforces admin rights and last-admin protection. */
export function setMemberStatus(
  organizationId: string,
  memberId: string,
  status: OrganizationMemberStatus,
): Promise<void> {
  return updateMember(organizationId, memberId, { status });
}
