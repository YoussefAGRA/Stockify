import type { UserRoleType } from "@/lib/roles";

export const MEMBER_ROLE_LABELS: Record<UserRoleType, string> = {
  admin: "Admin",
  manager: "Inventory Manager",
  requestor: "Requestor",
};
