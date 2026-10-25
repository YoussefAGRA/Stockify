import { useCallback, useEffect, useRef, useState } from "react";
import { useOrganization } from "@/hooks/useOrganization";
import {
  mapMemberError,
  type MemberServiceError,
  type OrganizationInvitationSummary,
  type OrganizationMemberSummary,
} from "@/lib/members";
import type { OrganizationMemberStatus } from "@/lib/organizations";
import type { UserRoleType } from "@/lib/roles";
import {
  listOrganizationMembers,
  listPendingInvitations,
  revokeOrganizationInvitation,
  sendOrganizationInvitation,
  setMemberStatus as setMemberStatusRequest,
  updateMemberRole,
} from "@/lib/supabase/members";

export interface OrganizationMembersState {
  organizationId: string | null;
  members: OrganizationMemberSummary[];
  invitations: OrganizationInvitationSummary[];
  loading: boolean;
  error: MemberServiceError | null;
  reload: () => Promise<void>;
  invite: (input: { email: string; role: UserRoleType }) => Promise<OrganizationInvitationSummary>;
  revokeInvitation: (invitationId: string) => Promise<void>;
  changeRole: (memberId: string, role: UserRoleType) => Promise<void>;
  setStatus: (memberId: string, status: OrganizationMemberStatus) => Promise<void>;
}

/**
 * Members and pending invitations of the active organization (real mode only).
 * Switching organization clears the previous lists before anything is fetched,
 * and responses for an organization that is no longer active are discarded.
 */
export function useOrganizationMembers(): OrganizationMembersState {
  const { activeOrganizationId } = useOrganization();
  const organizationId = activeOrganizationId ?? null;

  const [members, setMembers] = useState<OrganizationMemberSummary[]>([]);
  const [invitations, setInvitations] = useState<OrganizationInvitationSummary[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<MemberServiceError | null>(null);
  const requestRef = useRef(0);
  const currentOrgRef = useRef<string | null>(organizationId);
  currentOrgRef.current = organizationId;

  const load = useCallback(async (orgId: string | null) => {
    const requestId = ++requestRef.current;
    if (!orgId) {
      setMembers([]);
      setInvitations([]);
      setLoadedFor(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [nextMembers, nextInvitations] = await Promise.all([
        listOrganizationMembers(orgId),
        listPendingInvitations(orgId),
      ]);
      if (requestId !== requestRef.current) return;
      setMembers(nextMembers);
      setInvitations(nextInvitations);
      setLoadedFor(orgId);
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setMembers([]);
      setInvitations([]);
      setLoadedFor(orgId);
      setError(mapMemberError(err));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setMembers([]);
    setInvitations([]);
    setLoadedFor(null);
    void load(organizationId);
  }, [organizationId, load]);

  const reload = useCallback(() => load(currentOrgRef.current), [load]);

  const requireOrg = useCallback((): string => {
    const orgId = currentOrgRef.current;
    if (!orgId) throw mapMemberError({ message: "membership_not_active" });
    return orgId;
  }, []);

  const invite = useCallback(
    async (input: { email: string; role: UserRoleType }) => {
      const created = await sendOrganizationInvitation({ organizationId: requireOrg(), ...input });
      await reload();
      return created;
    },
    [reload, requireOrg],
  );

  const revokeInvitation = useCallback(
    async (invitationId: string) => {
      requireOrg();
      await revokeOrganizationInvitation(invitationId);
      await reload();
    },
    [reload, requireOrg],
  );

  const changeRole = useCallback(
    async (memberId: string, role: UserRoleType) => {
      await updateMemberRole(requireOrg(), memberId, role);
      await reload();
    },
    [reload, requireOrg],
  );

  const setStatus = useCallback(
    async (memberId: string, status: OrganizationMemberStatus) => {
      await setMemberStatusRequest(requireOrg(), memberId, status);
      await reload();
    },
    [reload, requireOrg],
  );

  // Never expose lists that were loaded for another organization.
  const isCurrent = loadedFor === organizationId;

  return {
    organizationId,
    members: isCurrent ? members : [],
    invitations: isCurrent ? invitations : [],
    loading: loading || (Boolean(organizationId) && !isCurrent),
    error: isCurrent ? error : null,
    reload,
    invite,
    revokeInvitation,
    changeRole,
    setStatus,
  };
}
