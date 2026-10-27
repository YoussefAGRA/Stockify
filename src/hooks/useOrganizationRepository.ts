import { useMemo } from "react";
import { useOrganization } from "@/hooks/useOrganization";
import { createSupabaseRepository, type SupabaseRepository } from "@/lib/repository";

/**
 * Supabase repository bound to the active organization, or `null` when there is
 * none (callers must then expose no tenant data). A new instance is returned
 * whenever the active organization changes, so data hooks that depend on it
 * reload instead of showing the previous organization's records.
 */
export function useOrganizationRepository(): SupabaseRepository | null {
  const { activeOrganizationId } = useOrganization();
  return useMemo(
    () => (activeOrganizationId ? createSupabaseRepository(activeOrganizationId) : null),
    [activeOrganizationId],
  );
}
