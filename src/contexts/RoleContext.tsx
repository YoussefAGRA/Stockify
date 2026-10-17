import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useDemo } from "@/hooks/useDemo";
import {
  DEFAULT_USER_ROLE,
  getPermissionsForRole,
  normalizeUserRole,
  resolveUserRole,
  type RolePermissions,
  type UserRoleType,
} from "@/lib/roles";
import { getAll as getAllUserRoles } from "@/lib/supabase/userRoles";

export interface RoleContextValue {
  role: UserRoleType;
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
  const [demoRole, setDemoRoleState] = useState<UserRoleType>("admin");
  const [role, setRole] = useState<UserRoleType>(DEFAULT_USER_ROLE);
  const [loading, setLoading] = useState<boolean>(() => !isDemo);
  const [resolvedUserId, setResolvedUserId] = useState<string | null>(null);

  const isDemoActive = isDemo && !user;

  const setDemoRole = useCallback(
    (nextRole: UserRoleType) => {
      if (!isDemo || user) return;
      setDemoRoleState(normalizeUserRole(nextRole));
    },
    [isDemo, user],
  );

  useEffect(() => {
    if (isDemoActive) {
      setRole(demoRole);
      setResolvedUserId(null);
      setLoading(false);
      return;
    }

    if (authLoading) {
      setLoading(true);
      return;
    }

    const userId = user?.id;
    if (!userId) {
      setRole(DEFAULT_USER_ROLE);
      setResolvedUserId(null);
      setLoading(false);
      return;
    }

    const currentUserId: string = userId;
    let isMounted = true;
    setLoading(true);

    async function loadUserRole() {
      try {
        const userRoles = await getAllUserRoles();
        if (!isMounted) return;

        const matchedRole = resolveUserRole(userRoles, currentUserId);
        setRole(matchedRole);
      } catch (error) {
        console.error("Failed to load user role", error);
        if (isMounted) {
          setRole(DEFAULT_USER_ROLE);
        }
      } finally {
        if (isMounted) {
          setResolvedUserId(currentUserId);
          setLoading(false);
        }
      }
    }

    void loadUserRole();

    return () => {
      isMounted = false;
    };
  }, [authLoading, demoRole, isDemoActive, user?.id]);

  // Synchronously treat role as loading whenever auth is loading or user.id has not yet resolved its role
  const effectiveLoading = isDemoActive
    ? false
    : authLoading || (Boolean(user?.id) && (loading || resolvedUserId !== user?.id));

  // Fail-closed: while loading or unauthenticated, never expose a stale privileged role
  const effectiveRole: UserRoleType = isDemoActive
    ? demoRole
    : !user?.id || effectiveLoading
      ? DEFAULT_USER_ROLE
      : role;

  const value = useMemo<RoleContextValue>(() => {
    const permissions = getPermissionsForRole(effectiveRole);
    return {
      role: effectiveRole,
      permissions,
      isAdmin: effectiveRole === "admin",
      isManager: effectiveRole === "manager",
      isRequestor: effectiveRole === "requestor",
      loading: effectiveLoading,
      setDemoRole,
    };
  }, [effectiveLoading, effectiveRole, setDemoRole]);

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

