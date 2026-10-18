export type UserRoleType = "admin" | "manager" | "requestor";

export const VALID_USER_ROLES: readonly UserRoleType[] = ["admin", "manager", "requestor"];
export const DEFAULT_USER_ROLE: UserRoleType = "requestor";

export interface RolePermissions {
  canManageItems: boolean;
  canLogMovements: boolean;
  canManagePOs: boolean;
  canManageSuppliers: boolean;
  canApproveRequests: boolean;
  canViewAnalytics: boolean;
  canAccessSettings: boolean;
  canManageUsers: boolean;
}

const ROLE_PERMISSIONS: Record<UserRoleType, RolePermissions> = {
  admin: {
    canManageItems: true,
    canLogMovements: true,
    canManagePOs: true,
    canManageSuppliers: true,
    canApproveRequests: true,
    canViewAnalytics: true,
    canAccessSettings: true,
    canManageUsers: true,
  },
  manager: {
    canManageItems: true,
    canLogMovements: true,
    canManagePOs: true,
    canManageSuppliers: true,
    canApproveRequests: true,
    canViewAnalytics: true,
    canAccessSettings: false,
    canManageUsers: false,
  },
  requestor: {
    canManageItems: false,
    canLogMovements: false,
    canManagePOs: false,
    canManageSuppliers: false,
    canApproveRequests: false,
    canViewAnalytics: false,
    canAccessSettings: false,
    canManageUsers: false,
  },
};

export function isValidUserRole(value: unknown): value is UserRoleType {
  return typeof value === "string" && (VALID_USER_ROLES as readonly string[]).includes(value);
}

export function normalizeUserRole(
  value: unknown,
  fallback: UserRoleType = DEFAULT_USER_ROLE,
): UserRoleType {
  return isValidUserRole(value) ? value : fallback;
}

export interface UserRoleLike {
  userId?: string | null;
  user_id?: string | null;
  role?: unknown;
}

/**
 * Resolves the role for a specific userId from a list of role records
 * (supporting both camelCase `userId` and snake_case `user_id` contracts).
 * Defaults to the least-privileged role ("requestor") when missing or invalid.
 */
export function resolveUserRole(
  entries: ReadonlyArray<UserRoleLike> | null | undefined,
  userId: string | null | undefined,
): UserRoleType {
  if (!userId || !Array.isArray(entries) || entries.length === 0) {
    return DEFAULT_USER_ROLE;
  }

  const matched = entries.find((entry) => {
    const entryUserId = entry?.userId ?? entry?.user_id;
    return typeof entryUserId === "string" && entryUserId === userId;
  });

  return normalizeUserRole(matched?.role, DEFAULT_USER_ROLE);
}

export const NO_ORG_PERMISSIONS: RolePermissions = {
  canManageItems: false,
  canLogMovements: false,
  canManagePOs: false,
  canManageSuppliers: false,
  canApproveRequests: false,
  canViewAnalytics: false,
  canAccessSettings: false,
  canManageUsers: false,
};

export function getPermissionsForRole(role: UserRoleType): RolePermissions {
  return ROLE_PERMISSIONS[normalizeUserRole(role)];
}

/**
 * Returns the permissions for an active organization membership role.
 * If the user has no active organization membership (`null` / `undefined` / invalid),
 * returns `NO_ORG_PERMISSIONS` (fail-closed with zero privileges).
 */
export function getPermissionsForMembershipRole(
  role: UserRoleType | null | undefined,
): RolePermissions {
  if (!isValidUserRole(role)) {
    return NO_ORG_PERMISSIONS;
  }
  return ROLE_PERMISSIONS[role];
}


