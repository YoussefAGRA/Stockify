import { isValidUserRole, normalizeUserRole, type UserRoleType } from "@/lib/roles";

export type OrganizationMemberStatus = "active" | "inactive";
export type OrganizationInvitationStatus = "pending" | "accepted" | "revoked" | "expired";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationMembership {
  id: string;
  organizationId: string;
  userId: string;
  role: UserRoleType;
  status: OrganizationMemberStatus;
  invitedBy: string | null;
  joinedAt: string;
  updatedAt: string;
  organization: Organization | null;
}

export interface OrganizationRow {
  id?: string | null;
  name?: string | null;
  slug?: string | null;
  created_by?: string | null;
  createdBy?: string | null;
  created_at?: string | null;
  createdAt?: string | null;
  updated_at?: string | null;
  updatedAt?: string | null;
}

export interface OrganizationMembershipRow {
  id?: string | null;
  organization_id?: string | null;
  organizationId?: string | null;
  user_id?: string | null;
  userId?: string | null;
  role?: unknown;
  status?: unknown;
  invited_by?: string | null;
  invitedBy?: string | null;
  joined_at?: string | null;
  joinedAt?: string | null;
  updated_at?: string | null;
  updatedAt?: string | null;
  organizations?: OrganizationRow | OrganizationRow[] | null;
  organization?: OrganizationRow | null;
}

export type OrganizationErrorCode =
  | "unauthenticated"
  | "invalid_organization_name"
  | "organization_slug_taken"
  | "invalid_invitation_token"
  | "invitation_not_found"
  | "invitation_not_pending"
  | "invitation_expired"
  | "invitation_email_mismatch"
  | "email_not_confirmed"
  | "membership_not_active"
  | "forbidden"
  | "network"
  | "sql"
  | "unknown";

export class OrganizationServiceError extends Error {
  readonly code: OrganizationErrorCode;
  readonly status?: number;

  constructor(message: string, code: OrganizationErrorCode, status?: number) {
    super(message);
    this.name = "OrganizationServiceError";
    this.code = code;
    this.status = status;
  }
}

export function isOrganizationServiceError(err: unknown): err is OrganizationServiceError {
  return err instanceof OrganizationServiceError;
}

/**
 * Normalizes raw Supabase / PostgREST / network errors into a structured
 * `OrganizationServiceError` without ever leaking raw tokens.
 */
export function mapSupabaseOrgError(err: unknown): OrganizationServiceError {
  if (err instanceof OrganizationServiceError) {
    return err;
  }

  const rawMessage =
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof (err as { message: unknown }).message === "string"
      ? (err as { message: string }).message
      : err instanceof Error
        ? err.message
        : "An unexpected organization service error occurred.";

  const rawCode =
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    typeof (err as { code: unknown }).code === "string"
      ? (err as { code: string }).code
      : "";

  const status =
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    typeof (err as { status: unknown }).status === "number"
      ? (err as { status: number }).status
      : undefined;

  const lower = rawMessage.toLowerCase();

  if (lower.includes("unauthenticated") || status === 401) {
    return new OrganizationServiceError(
      "You must be signed in to perform this action.",
      "unauthenticated",
      status,
    );
  }
  if (lower.includes("invalid_organization_name")) {
    return new OrganizationServiceError(
      "Organization name must be between 2 and 120 characters.",
      "invalid_organization_name",
      status,
    );
  }
  if (
    lower.includes("organization_slug_taken") ||
    (rawCode === "23505" && lower.includes("slug"))
  ) {
    return new OrganizationServiceError(
      "This organization identifier (slug) is already taken. Please choose another one.",
      "organization_slug_taken",
      status,
    );
  }
  if (lower.includes("invalid_invitation_token")) {
    return new OrganizationServiceError(
      "The invitation token format is invalid.",
      "invalid_invitation_token",
      status,
    );
  }
  if (lower.includes("invitation_not_found")) {
    return new OrganizationServiceError(
      "No matching invitation was found for this token.",
      "invitation_not_found",
      status,
    );
  }
  if (lower.includes("invitation_not_pending")) {
    return new OrganizationServiceError(
      "This invitation has already been used or revoked.",
      "invitation_not_pending",
      status,
    );
  }
  if (lower.includes("invitation_expired")) {
    return new OrganizationServiceError(
      "This invitation has expired. Please request a new invitation from your administrator.",
      "invitation_expired",
      status,
    );
  }
  if (lower.includes("invitation_email_mismatch")) {
    return new OrganizationServiceError(
      "This invitation was sent to a different email address than your signed-in account.",
      "invitation_email_mismatch",
      status,
    );
  }
  if (lower.includes("email_not_confirmed")) {
    return new OrganizationServiceError(
      "Confirm your email address before accepting an invitation.",
      "email_not_confirmed",
      status,
    );
  }
  if (lower.includes("membership_not_active")) {
    return new OrganizationServiceError(
      "You do not have an active membership in the requested organization.",
      "membership_not_active",
      status,
    );
  }
  if (
    rawCode === "42501" ||
    status === 403 ||
    lower.includes("permission denied") ||
    lower.includes("row-level security") ||
    lower.includes("forbidden")
  ) {
    return new OrganizationServiceError(
      "You do not have permission to access or modify this organization.",
      "forbidden",
      status,
    );
  }
  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("network request failed") ||
    lower.includes("load failed")
  ) {
    return new OrganizationServiceError(
      "Network error while communicating with the server. Please check your connection.",
      "network",
      status,
    );
  }

  return new OrganizationServiceError(rawMessage, rawCode ? "sql" : "unknown", status);
}

/**
 * Normalizes a membership status value fail-closed to `"inactive"` if unknown.
 */
export function normalizeMemberStatus(value: unknown): OrganizationMemberStatus {
  return value === "active" ? "active" : "inactive";
}

/**
 * Maps a raw `public.organizations` row (`snake_case` or `camelCase`) into `Organization`.
 */
export function mapOrganizationRow(row: OrganizationRow): Organization {
  return {
    id: String(row.id ?? "").trim(),
    name: String(row.name ?? "").trim(),
    slug: String(row.slug ?? "").trim(),
    createdBy: row.createdBy ?? row.created_by ?? null,
    createdAt: String(row.createdAt ?? row.created_at ?? ""),
    updatedAt: String(row.updatedAt ?? row.updated_at ?? ""),
  };
}

/**
 * Maps a raw `public.organization_members` row (with optional joined `organizations`)
 * into the canonical `OrganizationMembership` frontend contract.
 */
export function mapOrganizationMembershipRow(
  row: OrganizationMembershipRow,
): OrganizationMembership {
  const organizationId = String(row.organizationId ?? row.organization_id ?? "").trim();
  const userId = String(row.userId ?? row.user_id ?? "").trim();
  const role: UserRoleType = isValidUserRole(row.role)
    ? row.role
    : normalizeUserRole(row.role);
  const status = normalizeMemberStatus(row.status);

  const rawEmbeddedOrg = Array.isArray(row.organizations)
    ? row.organizations[0] ?? null
    : row.organizations ?? row.organization ?? null;

  let organization: Organization | null = null;
  if (rawEmbeddedOrg && typeof rawEmbeddedOrg === "object") {
    const mappedOrg = mapOrganizationRow(rawEmbeddedOrg);
    if (mappedOrg.id) {
      organization = mappedOrg;
    }
  }

  return {
    id: String(row.id ?? "").trim(),
    organizationId: organization?.id || organizationId,
    userId,
    role,
    status,
    invitedBy: row.invitedBy ?? row.invited_by ?? null,
    joinedAt: String(row.joinedAt ?? row.joined_at ?? ""),
    updatedAt: String(row.updatedAt ?? row.updated_at ?? ""),
    organization,
  };
}

/**
 * Pure helper to generate a URL-safe slug preview from an organization name.
 */
export function slugifyOrganizationName(name: string): string {
  const normalized = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized.slice(0, 60);
}

/**
 * Hashes a raw invitation token into a 64-character lowercase hexadecimal SHA-256 string.
 * Never logs the raw token.
 */
export async function hashInvitationToken(rawToken: string): Promise<string> {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    throw new OrganizationServiceError(
      "Invitation token is required.",
      "invalid_invitation_token",
    );
  }

  const encoder = new TextEncoder();
  const data = encoder.encode(trimmed);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface ActiveOrganizationSelection {
  organizations: Organization[];
  activeMemberships: OrganizationMembership[];
  activeOrganizationId: string | null;
  activeOrganization: Organization | null;
  activeMembership: OrganizationMembership | null;
  activeMembershipRole: UserRoleType | null;
  rejectedPreferredOrgId: boolean;
  needsProfileSync: boolean;
}

/**
 * Pure, deterministic resolver that filters memberships to `active` status with a valid
 * `Organization`, validates `preferredActiveOrgId` against those active memberships,
 * and selects the active organization and role without ever trusting unverified IDs.
 */
export function resolveActiveOrganizationSelection(
  memberships: OrganizationMembership[],
  preferredActiveOrgId?: string | null,
): ActiveOrganizationSelection {
  const validActiveMemberships = (Array.isArray(memberships) ? memberships : [])
    .filter(
      (m): m is OrganizationMembership & { organization: Organization } =>
        Boolean(m) &&
        m.status === "active" &&
        Boolean(m.organizationId) &&
        Boolean(m.userId) &&
        Boolean(m.organization?.id) &&
        m.organization?.id === m.organizationId &&
        isValidUserRole(m.role),
    )
    .sort((a, b) => {
      const timeDiff = (a.joinedAt || "").localeCompare(b.joinedAt || "");
      if (timeDiff !== 0) return timeDiff;
      return a.organizationId.localeCompare(b.organizationId);
    });

  // Deduplicate by organizationId (keeping earliest active membership)
  const seenOrgIds = new Set<string>();
  const deduplicatedMemberships: Array<
    OrganizationMembership & { organization: Organization }
  > = [];
  for (const membership of validActiveMemberships) {
    if (!seenOrgIds.has(membership.organizationId)) {
      seenOrgIds.add(membership.organizationId);
      deduplicatedMemberships.push(membership);
    }
  }

  const organizations = deduplicatedMemberships.map((m) => m.organization);
  const trimmedPreferred = preferredActiveOrgId?.trim() || null;

  if (deduplicatedMemberships.length === 0) {
    return {
      organizations: [],
      activeMemberships: [],
      activeOrganizationId: null,
      activeOrganization: null,
      activeMembership: null,
      activeMembershipRole: null,
      rejectedPreferredOrgId: Boolean(trimmedPreferred),
      needsProfileSync: false,
    };
  }

  if (trimmedPreferred) {
    const matched = deduplicatedMemberships.find(
      (m) => m.organizationId === trimmedPreferred,
    );
    if (matched) {
      return {
        organizations,
        activeMemberships: deduplicatedMemberships,
        activeOrganizationId: matched.organizationId,
        activeOrganization: matched.organization,
        activeMembership: matched,
        activeMembershipRole: matched.role,
        rejectedPreferredOrgId: false,
        needsProfileSync: false,
      };
    }
  }

  // Fallback to first deterministic active membership
  const fallback = deduplicatedMemberships[0];
  return {
    organizations,
    activeMemberships: deduplicatedMemberships,
    activeOrganizationId: fallback.organizationId,
    activeOrganization: fallback.organization,
    activeMembership: fallback,
    activeMembershipRole: fallback.role,
    rejectedPreferredOrgId: Boolean(trimmedPreferred),
    needsProfileSync: true,
  };
}
