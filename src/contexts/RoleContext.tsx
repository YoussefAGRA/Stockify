import { createContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useDemo } from "@/hooks/useDemo";
import { getPermissionsForRole, type RolePermissions, type UserRoleType } from "@/lib/roles";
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
  const [demoRole, setDemoRole] = useState<UserRoleType>("admin");
  const [role, setRole] = useState<UserRoleType>("requestor");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isDemo) {
      setRole(demoRole);
      setLoading(false);
      return;
    }

    if (authLoading) {
      setLoading(true);
      return;
    }

    const userId = user?.id;
    if (!userId) {
      setRole("requestor");
      setLoading(false);
      return;
    }

    let isMounted = true;
    setLoading(true);

    async function loadUserRole() {
      try {
        const userRoles = await getAllUserRoles();
        if (!isMounted) return;

        const matchedRole = userRoles.find((entry) => entry.userId === userId)?.role ?? "requestor";
        setRole(matchedRole);
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error("Failed to load user role", error);
        if (isMounted) {
          setRole("requestor");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    void loadUserRole();

    return () => {
      isMounted = false;
    };
  }, [authLoading, demoRole, isDemo, user?.id]);

  const value = useMemo<RoleContextValue>(() => {
    const permissions = getPermissionsForRole(role);
    return {
      role,
      permissions,
      isAdmin: role === "admin",
      isManager: role === "manager",
      isRequestor: role === "requestor",
      loading,
      setDemoRole,
    };
  }, [loading, role]);

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}
