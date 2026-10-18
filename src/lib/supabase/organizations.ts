import { supabase } from "./client";
import {
  hashInvitationToken,
  mapOrganizationMembershipRow,
  mapOrganizationRow,
  mapSupabaseOrgError,
  OrganizationServiceError,
  type Organization,
  type OrganizationMembership,
  type OrganizationMembershipRow,
  type OrganizationRow,
} from "@/lib/organizations";

export * from "@/lib/organizations";

/**
 * Fetches all active organization memberships (with their joined `organizations` row)
 * for the given authenticated user.
 */
export async function getUserOrganizationMemberships(
  userId: string,
): Promise<OrganizationMembership[]> {
  const trimmedUserId = userId.trim();
  if (!trimmedUserId) {
    throw new OrganizationServiceError("User ID is required.", "unauthenticated");
  }

  const { data, error } = await supabase
    .from("organization_members")
    .select(
      "id, organization_id, user_id, role, status, invited_by, joined_at, updated_at, organizations ( id, name, slug, created_by, created_at, updated_at )",
    )
    .eq("user_id", trimmedUserId)
    .eq("status", "active")
    .order("joined_at", { ascending: true });

  if (error) {
    throw mapSupabaseOrgError(error);
  }

  if (!Array.isArray(data)) {
    return [];
  }

  const mapped = data
    .map((row) => mapOrganizationMembershipRow(row as unknown as OrganizationMembershipRow))
    .filter((m) => m.userId === trimmedUserId && m.status === "active" && Boolean(m.organizationId));

  // If any active membership row did not include an embedded `organizations` object,
  // attempt to hydrate from `public.organizations` for those IDs.
  const missingOrgIds = Array.from(
    new Set(mapped.filter((m) => !m.organization).map((m) => m.organizationId)),
  );

  if (missingOrgIds.length > 0) {
    const { data: orgRows, error: orgError } = await supabase
      .from("organizations")
      .select("id, name, slug, created_by, created_at, updated_at")
      .in("id", missingOrgIds);

    if (orgError) {
      throw mapSupabaseOrgError(orgError);
    }

    if (Array.isArray(orgRows)) {
      const orgMap = new Map<string, Organization>();
      for (const rawOrg of orgRows) {
        const org = mapOrganizationRow(rawOrg as OrganizationRow);
        if (org.id) {
          orgMap.set(org.id, org);
        }
      }
      for (const membership of mapped) {
        if (!membership.organization && orgMap.has(membership.organizationId)) {
          membership.organization = orgMap.get(membership.organizationId) ?? null;
        }
      }
    }
  }

  return mapped;
}

/**
 * Reads `active_organization_id` from `public.profiles` for the given user.
 */
export async function getActiveOrganizationIdFromProfile(
  userId: string,
): Promise<string | null> {
  const trimmedUserId = userId.trim();
  if (!trimmedUserId) {
    throw new OrganizationServiceError("User ID is required.", "unauthenticated");
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("id, active_organization_id")
    .eq("id", trimmedUserId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseOrgError(error);
  }

  if (!data || typeof data !== "object") {
    return null;
  }

  const rawId =
    (data as { active_organization_id?: string | null; activeOrganizationId?: string | null })
      .active_organization_id ??
    (data as { activeOrganizationId?: string | null }).activeOrganizationId ??
    null;

  return typeof rawId === "string" && rawId.trim().length > 0 ? rawId.trim() : null;
}

/**
 * Updates `profiles.active_organization_id` ONLY after verifying that the user
 * holds an `active` membership in the target organization.
 */
export async function setActiveOrganizationInProfile(
  userId: string,
  organizationId: string,
  knownActiveMemberships?: OrganizationMembership[],
): Promise<void> {
  const trimmedUserId = userId.trim();
  const trimmedOrgId = organizationId.trim();

  if (!trimmedUserId) {
    throw new OrganizationServiceError("User ID is required.", "unauthenticated");
  }
  if (!trimmedOrgId) {
    throw new OrganizationServiceError(
      "Target organization ID is required.",
      "membership_not_active",
    );
  }

  if (Array.isArray(knownActiveMemberships)) {
    const isMember = knownActiveMemberships.some(
      (m) =>
        m.userId === trimmedUserId &&
        m.organizationId === trimmedOrgId &&
        m.status === "active",
    );
    if (!isMember) {
      throw new OrganizationServiceError(
        "You are not an active member of the selected organization.",
        "membership_not_active",
      );
    }
  } else {
    const { data: membershipRow, error: checkError } = await supabase
      .from("organization_members")
      .select("id, status")
      .eq("user_id", trimmedUserId)
      .eq("organization_id", trimmedOrgId)
      .eq("status", "active")
      .maybeSingle();

    if (checkError) {
      throw mapSupabaseOrgError(checkError);
    }
    if (!membershipRow) {
      throw new OrganizationServiceError(
        "You are not an active member of the selected organization.",
        "membership_not_active",
      );
    }
  }

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ active_organization_id: trimmedOrgId })
    .eq("id", trimmedUserId);

  if (updateError) {
    throw mapSupabaseOrgError(updateError);
  }
}

/**
 * Creates a new organization and assigns the caller as its active `admin`
 * via the atomic PostgreSQL RPC `public.create_organization_with_admin`.
 */
export async function createOrganizationWithAdmin(
  name: string,
  slug?: string | null,
): Promise<Organization> {
  const trimmedName = name.trim();
  if (trimmedName.length < 2 || trimmedName.length > 120) {
    throw new OrganizationServiceError(
      "Organization name must be between 2 and 120 characters.",
      "invalid_organization_name",
    );
  }

  const trimmedSlug = slug?.trim().toLowerCase() || null;

  const { data, error } = await supabase.rpc("create_organization_with_admin", {
    p_name: trimmedName,
    p_slug: trimmedSlug,
  });

  if (error) {
    throw mapSupabaseOrgError(error);
  }

  const rawRow = Array.isArray(data) ? data[0] : data;
  if (!rawRow || typeof rawRow !== "object") {
    throw new OrganizationServiceError(
      "Server returned an empty response when creating the organization.",
      "sql",
    );
  }

  const organization = mapOrganizationRow(rawRow as OrganizationRow);
  if (!organization.id) {
    throw new OrganizationServiceError(
      "Created organization is missing a valid identifier.",
      "sql",
    );
  }

  return organization;
}

/**
 * Accepts an organization invitation by hashing the raw token with SHA-256
 * (64 lowercase hex chars) and calling `public.accept_organization_invitation(p_token_hash)`.
 * Never logs the raw token or accepts an invitation by `organization_id`.
 */
export async function acceptOrganizationInvitation(
  rawToken: string,
): Promise<OrganizationMembership> {
  const tokenHash = await hashInvitationToken(rawToken);

  const { data, error } = await supabase.rpc("accept_organization_invitation", {
    p_token_hash: tokenHash,
  });

  if (error) {
    throw mapSupabaseOrgError(error);
  }

  const rawRow = Array.isArray(data) ? data[0] : data;
  if (!rawRow || typeof rawRow !== "object") {
    throw new OrganizationServiceError(
      "Server returned an empty response when accepting the invitation.",
      "sql",
    );
  }

  const membership = mapOrganizationMembershipRow(rawRow as OrganizationMembershipRow);
  if (!membership.organizationId || membership.status !== "active") {
    throw new OrganizationServiceError(
      "Accepted invitation did not produce an active organization membership.",
      "membership_not_active",
    );
  }

  return membership;
}
