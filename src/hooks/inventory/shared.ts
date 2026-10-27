import type { SupabaseRepository } from "@/lib/repository";
import { MissingOrganizationError } from "@/lib/supabase/tenantTable";

export function requireRepository(repository: SupabaseRepository | null): SupabaseRepository {
  if (!repository) throw new MissingOrganizationError();
  return repository;
}

export interface QueryResult<T> {
  data: T;
  isLoading: boolean;
  error: Error | null;
}
