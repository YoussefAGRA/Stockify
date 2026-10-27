import { isValidUserRole, type UserRoleType } from "@/lib/roles";

/** Maps route paths to the minimum roles allowed once an active organization is present */
const ROUTE_ACCESS: Record<string, UserRoleType[]> = {
  "/app": ["admin", "manager", "requestor"],
  "/app/dashboard": ["admin", "manager", "requestor"],
  "/app/catalog": ["admin", "manager", "requestor"],
  "/app/locations": ["admin", "manager", "requestor"],
  "/app/requests": ["admin", "manager", "requestor"],
  "/app/movements": ["admin", "manager"],
  "/app/suppliers": ["admin", "manager"],
  "/app/purchase-orders": ["admin", "manager", "requestor"],
  "/app/analytics": ["admin", "manager"],
  "/app/ai-insights": ["admin", "manager"],
  "/app/settings": ["admin"],
  "/app/help": ["admin", "manager", "requestor"],
};

export function normalizeRoutePath(path: string): string {
  const withoutQueryOrHash = path.split(/[?#]/)[0] || "/";
  if (withoutQueryOrHash.length > 1 && withoutQueryOrHash.endsWith("/")) {
    return withoutQueryOrHash.slice(0, -1);
  }
  return withoutQueryOrHash;
}

export function isOnboardingRoute(path: string): boolean {
  return normalizeRoutePath(path) === "/app/onboarding";
}

/**
 * Returns true if the given role can access the path.
 * Unknown paths default to admin-only. Null/invalid roles always return false.
 */
export function canAccessRoute(path: string, role: UserRoleType | null | undefined): boolean {
  if (!isValidUserRole(role)) return false;
  const normalizedPath = normalizeRoutePath(path);
  const allowed = ROUTE_ACCESS[normalizedPath];
  if (!allowed) return role === "admin";
  return allowed.includes(role);
}

export interface AppNavigationGuardInput {
  pathname: string;
  isAuthenticated: boolean;
  isDemo: boolean;
  isLoading: boolean;
  hasOrgError: boolean;
  hasActiveOrganization: boolean;
  role: UserRoleType | null | undefined;
}

export type AppNavigationGuardStatus =
  | "loading"
  | "redirect_unauthenticated"
  | "org_error"
  | "redirect_org_error_to_dashboard"
  | "onboarding"
  | "redirect_to_onboarding"
  | "redirect_onboarding_to_dashboard"
  | "redirect_access_denied"
  | "allowed";

export interface AppNavigationGuardDecision {
  status: AppNavigationGuardStatus;
  redirectTo: "/" | "/app/onboarding" | "/app/dashboard" | null;
  renderOutlet: boolean;
  renderAppShell: boolean;
}

/**
 * Pure, deterministic multi-tenant route guard state machine for `/app/*`.
 * Enforces fail-closed behavior for unauthenticated sessions, loading states,
 * organization load errors, 0-organization onboarding, and role-based route access.
 */
export function resolveAppNavigationGuard(
  input: AppNavigationGuardInput,
): AppNavigationGuardDecision {
  const normalizedPath = normalizeRoutePath(input.pathname);

  if (!input.isDemo && input.isLoading) {
    return {
      status: "loading",
      redirectTo: null,
      renderOutlet: false,
      renderAppShell: false,
    };
  }

  if (!input.isDemo && !input.isAuthenticated) {
    return {
      status: "redirect_unauthenticated",
      redirectTo: "/",
      renderOutlet: false,
      renderAppShell: false,
    };
  }

  if (!input.isDemo && input.hasOrgError) {
    if (normalizedPath !== "/app/dashboard") {
      return {
        status: "redirect_org_error_to_dashboard",
        redirectTo: "/app/dashboard",
        renderOutlet: false,
        renderAppShell: false,
      };
    }
    return {
      status: "org_error",
      redirectTo: null,
      renderOutlet: false,
      renderAppShell: false,
    };
  }

  if (!input.isDemo && !input.hasActiveOrganization) {
    if (normalizedPath !== "/app/onboarding") {
      return {
        status: "redirect_to_onboarding",
        redirectTo: "/app/onboarding",
        renderOutlet: false,
        renderAppShell: false,
      };
    }
    return {
      status: "onboarding",
      redirectTo: null,
      renderOutlet: true,
      renderAppShell: false,
    };
  }

  if (normalizedPath === "/app/onboarding") {
    return {
      status: "redirect_onboarding_to_dashboard",
      redirectTo: "/app/dashboard",
      renderOutlet: false,
      renderAppShell: false,
    };
  }

  if (!canAccessRoute(normalizedPath, input.role)) {
    return {
      status: "redirect_access_denied",
      redirectTo: "/app/dashboard",
      renderOutlet: false,
      renderAppShell: false,
    };
  }

  return {
    status: "allowed",
    redirectTo: null,
    renderOutlet: true,
    renderAppShell: true,
  };
}
