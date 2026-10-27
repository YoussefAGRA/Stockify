import { useAuth } from "@/hooks/useAuth";
import { useDemo } from "@/hooks/useDemo";
import { DemoUserManagement } from "./DemoUserManagement";
import { OrganizationMembersPanel } from "./OrganizationMembersPanel";

/**
 * Demo mode (no signed-in user) keeps the simulated user list unchanged; a
 * signed-in user always manages the real members of the active organization.
 */
export function UserManagement() {
  const { isDemo } = useDemo();
  const { user } = useAuth();
  return isDemo && !user ? <DemoUserManagement /> : <OrganizationMembersPanel />;
}
