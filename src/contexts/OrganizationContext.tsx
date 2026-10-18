import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/hooks/useAuth";
import { useDemo } from "@/hooks/useDemo";
import type { UserRoleType } from "@/lib/roles";
import {
  acceptOrganizationInvitation,
  createOrganizationWithAdmin,
  getActiveOrganizationIdFromProfile,
  getUserOrganizationMemberships,
  mapSupabaseOrgError,
  OrganizationServiceError,
  resolveActiveOrganizationSelection,
  setActiveOrganizationInProfile,
  type Organization,
  type OrganizationErrorCode,
  type OrganizationMembership,
} from "@/lib/supabase/organizations";

const DEMO_ORGANIZATION: Organization = {
  id: "demo-org-01",
  name: "Acme Demo Workspace",
  slug: "acme-demo-workspace",
  createdBy: "user-01",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const DEMO_MEMBERSHIP: OrganizationMembership = {
  id: "demo-member-01",
  organizationId: DEMO_ORGANIZATION.id,
  userId: "user-01",
  role: "admin",
  status: "active",
  invitedBy: null,
  joinedAt: DEMO_ORGANIZATION.createdAt,
  updatedAt: DEMO_ORGANIZATION.updatedAt,
  organization: DEMO_ORGANIZATION,
};

export interface OrganizationContextValue {
  organizations: Organization[];
  memberships: OrganizationMembership[];
  activeOrganizationId: string | null;
  activeOrganization: Organization | null;
  activeMembershipRole: UserRoleType | null;
  loading: boolean;
  initialized: boolean;
  error: string | null;
  errorCode: OrganizationErrorCode | null;
  refreshOrganizations: () => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  createOrganization: (input: { name: string; slug?: string }) => Promise<Organization>;
  acceptInvitation: (rawToken: string) => Promise<void>;
}

export const OrganizationContext = createContext<OrganizationContextValue | null>(null);

export function OrganizationProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { isDemo } = useDemo();

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [memberships, setMemberships] = useState<OrganizationMembership[]>([]);
  const [activeOrganizationId, setActiveOrganizationId] = useState<string | null>(null);
  const [activeOrganization, setActiveOrganization] = useState<Organization | null>(null);
  const [activeMembershipRole, setActiveMembershipRole] = useState<UserRoleType | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [initialized, setInitialized] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<OrganizationErrorCode | null>(null);
  const [resolvedUserId, setResolvedUserId] = useState<string | null>(null);

  const requestCounterRef = useRef(0);
  const currentUserId = user?.id ?? null;

  const resetOrganizationState = useCallback(() => {
    setOrganizations([]);
    setMemberships([]);
    setActiveOrganizationId(null);
    setActiveOrganization(null);
    setActiveMembershipRole(null);
    setError(null);
    setErrorCode(null);
  }, []);

  const loadUserOrganizations = useCallback(
    async (targetUserId: string, preferredOrgIdOverride?: string | null) => {
      const requestId = ++requestCounterRef.current;
      setLoading(true);
      setError(null);
      setErrorCode(null);

      try {
        const fetchedMemberships = await getUserOrganizationMemberships(targetUserId);

        if (requestId !== requestCounterRef.current) {
          return;
        }

        const effectivePreferredOrgId =
          preferredOrgIdOverride !== undefined
            ? preferredOrgIdOverride
            : fetchedMemberships.length > 0
              ? await getActiveOrganizationIdFromProfile(targetUserId).catch(() => null)
              : null;

        if (requestId !== requestCounterRef.current) {
          return;
        }

        const selection = resolveActiveOrganizationSelection(
          fetchedMemberships,
          effectivePreferredOrgId,
        );

        setOrganizations(selection.organizations);
        setMemberships(selection.activeMemberships);
        setActiveOrganizationId(selection.activeOrganizationId);
        setActiveOrganization(selection.activeOrganization);
        setActiveMembershipRole(selection.activeMembershipRole);
        setError(null);
        setErrorCode(null);
        setResolvedUserId(targetUserId);
        setInitialized(true);
        setLoading(false);

        if (
          selection.needsProfileSync &&
          selection.activeOrganizationId &&
          selection.activeMemberships.length > 0
        ) {
          void setActiveOrganizationInProfile(
            targetUserId,
            selection.activeOrganizationId,
            selection.activeMemberships,
          ).catch(() => {
            // Non-blocking profile pointer heal; authorization remains enforced by organization_members.
          });
        }
      } catch (err) {
        if (requestId !== requestCounterRef.current) {
          return;
        }

        const mappedError = mapSupabaseOrgError(err);
        // Fail closed: zero organizations, zero active role, explicit error exposed.
        setOrganizations([]);
        setMemberships([]);
        setActiveOrganizationId(null);
        setActiveOrganization(null);
        setActiveMembershipRole(null);
        setError(mappedError.message);
        setErrorCode(mappedError.code);
        setResolvedUserId(targetUserId);
        setInitialized(true);
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (isDemo && !currentUserId) {
      requestCounterRef.current += 1;
      setError(null);
      setErrorCode(null);
      setResolvedUserId(null);
      setInitialized(true);
      setLoading(false);
      return;
    }

    if (authLoading) {
      setLoading(true);
      return;
    }

    if (!currentUserId) {
      requestCounterRef.current += 1;
      resetOrganizationState();
      setResolvedUserId(null);
      setInitialized(true);
      setLoading(false);
      return;
    }

    void loadUserOrganizations(currentUserId);
  }, [authLoading, currentUserId, isDemo, loadUserOrganizations, resetOrganizationState]);

  const refreshOrganizations = useCallback(async () => {
    if (isDemo && !currentUserId) {
      return;
    }
    if (!currentUserId) {
      resetOrganizationState();
      return;
    }
    await loadUserOrganizations(currentUserId);
  }, [currentUserId, isDemo, loadUserOrganizations, resetOrganizationState]);

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      const trimmedOrgId = organizationId.trim();
      if (!trimmedOrgId) {
        throw new OrganizationServiceError(
          "Target organization ID is required.",
          "membership_not_active",
        );
      }

      if (isDemo && !currentUserId) {
        if (trimmedOrgId !== DEMO_ORGANIZATION.id) {
          throw new OrganizationServiceError(
            "Cannot switch to an unknown organization in demo mode.",
            "membership_not_active",
          );
        }
        return;
      }

      if (!currentUserId) {
        throw new OrganizationServiceError(
          "You must be signed in to switch organizations.",
          "unauthenticated",
        );
      }

      const targetMembership = memberships.find(
        (m) =>
          m.userId === currentUserId &&
          m.organizationId === trimmedOrgId &&
          m.status === "active" &&
          Boolean(m.organization),
      );

      if (!targetMembership || !targetMembership.organization) {
        throw new OrganizationServiceError(
          "You do not have an active membership in the selected organization.",
          "membership_not_active",
        );
      }

      await setActiveOrganizationInProfile(currentUserId, trimmedOrgId, memberships);

      setActiveOrganizationId(targetMembership.organizationId);
      setActiveOrganization(targetMembership.organization);
      setActiveMembershipRole(targetMembership.role);
      setError(null);
      setErrorCode(null);
    },
    [currentUserId, isDemo, memberships],
  );

  const createOrganization = useCallback(
    async (input: { name: string; slug?: string }): Promise<Organization> => {
      if (!currentUserId) {
        throw new OrganizationServiceError(
          "You must be signed in to create an organization.",
          "unauthenticated",
        );
      }

      const createdOrg = await createOrganizationWithAdmin(input.name, input.slug);
      await loadUserOrganizations(currentUserId, createdOrg.id);
      return createdOrg;
    },
    [currentUserId, loadUserOrganizations],
  );

  const acceptInvitation = useCallback(
    async (rawToken: string): Promise<void> => {
      if (!currentUserId) {
        throw new OrganizationServiceError(
          "You must be signed in to accept an invitation.",
          "unauthenticated",
        );
      }

      const membership = await acceptOrganizationInvitation(rawToken);
      await loadUserOrganizations(currentUserId, membership.organizationId);
    },
    [currentUserId, loadUserOrganizations],
  );

  // Synchronous render-phase protection: never expose stale organization or role state
  // when transitioning between users or before the current user's memberships are resolved.
  const isDemoSession = isDemo && !currentUserId;
  const isCurrentUserResolved = !currentUserId || resolvedUserId === currentUserId;

  const effectiveLoading = isDemoSession
    ? false
    : authLoading || loading || Boolean(currentUserId && !isCurrentUserResolved);

  const effectiveInitialized = isDemoSession
    ? true
    : initialized && isCurrentUserResolved && !authLoading;

  const value = useMemo<OrganizationContextValue>(() => {
    if (isDemoSession) {
      return {
        organizations: [DEMO_ORGANIZATION],
        memberships: [DEMO_MEMBERSHIP],
        activeOrganizationId: DEMO_ORGANIZATION.id,
        activeOrganization: DEMO_ORGANIZATION,
        activeMembershipRole: "admin",
        loading: false,
        initialized: true,
        error: null,
        errorCode: null,
        refreshOrganizations,
        switchOrganization,
        createOrganization,
        acceptInvitation,
      };
    }

    const canExposeUserOrgState = Boolean(currentUserId) && isCurrentUserResolved && !effectiveLoading;

    return {
      organizations: canExposeUserOrgState ? organizations : [],
      memberships: canExposeUserOrgState ? memberships : [],
      activeOrganizationId: canExposeUserOrgState ? activeOrganizationId : null,
      activeOrganization: canExposeUserOrgState ? activeOrganization : null,
      activeMembershipRole: canExposeUserOrgState ? activeMembershipRole : null,
      loading: effectiveLoading,
      initialized: effectiveInitialized,
      error: canExposeUserOrgState ? error : null,
      errorCode: canExposeUserOrgState ? errorCode : null,
      refreshOrganizations,
      switchOrganization,
      createOrganization,
      acceptInvitation,
    };
  }, [
    acceptInvitation,
    activeMembershipRole,
    activeOrganization,
    activeOrganizationId,
    createOrganization,
    currentUserId,
    effectiveInitialized,
    effectiveLoading,
    error,
    errorCode,
    isCurrentUserResolved,
    isDemoSession,
    memberships,
    organizations,
    refreshOrganizations,
    switchOrganization,
  ]);

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}
