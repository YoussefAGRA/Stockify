import { createContext, useCallback, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useDemo } from "@/hooks/useDemo";
import { useOrganization } from "@/hooks/useOrganization";
import {
  DEFAULT_USER_ROLE,
  getPermissionsForMembershipRole,
  getPermissionsForRole,
  isValidUserRole,
  normalizeUserRole,
  type RolePermissions,
  type UserRoleType,
} from "@/lib/roles";

export interface RoleContextValue {
  /**
   * Canonical role string for UI badges and route guards when an active organization exists.
   * Defaults to `"requestor"` when no active organization is present, while `membershipRole`
   * and `hasActiveOrganization` reflect the exact multi-tenant membership state.
   */
  role: UserRoleType;
  /**
   * Exact role from the active `organization_members` membership (`null` when the user
   * has no active organization, while loading, or on error).
   */
  membershipRole: UserRoleType | null;
  /**
   * True only when a valid active organization membership is resolved (or in Demo mode).
   */
  hasActiveOrganization: boolean;
  permissions: RolePermissions;
  isAdmin: boolean;
  isManager: boolean;
  isRequestor: boolean;
  loading: boolean;
  /** Demo-only: override the current role */
  setDemoRole: (role: UserRoleType) => void;
}

export const RoleContext = createContext<RoleContextValue | null>(null);

export function RoleProvider({ children }: { children: ReactNode }) {
  const { isDemo } = useDemo();
  const { user, loading: authLoading } = useAuth();
  const {
    activeOrganization,
    activeMembershipRole,
    loading: orgLoading,
    initialized: orgInitialized,
    error: orgError,
  } = useOrganization();
  const [demoRole, setDemoRoleState] = useState<UserRoleType>("admin");

  const isDemoActive = isDemo && !user;

  const setDemoRole = useCallback(
    (nextRole: UserRoleType) => {
      if (!isDemo || user) return;
      setDemoRoleState(normalizeUserRole(nextRole));
    },
    [isDemo, user],
  );

  const effectiveLoading = isDemoActive
    ? false
    : authLoading || (Boolean(user?.id) && (orgLoading || !orgInitialized));

  const hasActiveOrganization = isDemoActive
    ? true
    : Boolean(user?.id) &&
      !effectiveLoading &&
      !orgError &&
      Boolean(activeOrganization?.id) &&
      isValidUserRole(activeMembershipRole);

  const membershipRole: UserRoleType | null = isDemoActive
    ? demoRole
    : hasActiveOrganization && isValidUserRole(activeMembershipRole)
      ? activeMembershipRole
      : null;

  const effectiveRole: UserRoleType = membershipRole
    ? normalizeUserRole(membershipRole)
    : DEFAULT_USER_ROLE;

  const value = useMemo<RoleContextValue>(() => {
    const permissions = isDemoActive
      ? getPermissionsForRole(demoRole)
      : getPermissionsForMembershipRole(membershipRole);

    return {
      role: effectiveRole,
      membershipRole,
      hasActiveOrganization,
      permissions,
      isAdmin: membershipRole === "admin",
      isManager: membershipRole === "manager",
      isRequestor: membershipRole === "requestor",
      loading: effectiveLoading,
      setDemoRole,
    };
  }, [
    demoRole,
    effectiveLoading,
    effectiveRole,
    hasActiveOrganization,
    isDemoActive,
    membershipRole,
    setDemoRole,
  ]);

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}
