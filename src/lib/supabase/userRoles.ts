import { supabase } from "./client";
import { normalizeUserRole } from "@/lib/roles";
import type { UserRole, UserRoleType } from "@/types/inventory";

/**
 * Raw or partially-normalized row shape from `public.user_roles`.
 */
export interface UserRoleRow {
  id?: string | null;
  user_id?: string | null;
  userId?: string | null;
  role?: unknown;
}

/**
 * Maps a raw Supabase `user_roles` row (`user_id`) or domain object (`userId`)
 * into the canonical `UserRole` frontend contract (`{ id, userId, role }`).
 */
export function mapUserRoleRow(row: UserRoleRow): UserRole {
  const resolvedUserId = row.userId ?? row.user_id ?? "";
  const resolvedRole = normalizeUserRole(row.role) as UserRoleType;

  return {
    id: String(row.id ?? ""),
    userId: String(resolvedUserId),
    role: resolvedRole,
  };
}

/**
 * Data access functions for user roles stored in a dedicated table.
 */
export async function getAll(): Promise<UserRole[]> {
  const { data, error } = await supabase.from("user_roles").select("*");
  if (error) throw error;
  if (!Array.isArray(data)) return [];
  return data
    .map((row) => mapUserRoleRow(row as UserRoleRow))
    .filter((entry) => Boolean(entry.userId));
}

export async function getByUserId(userId: string): Promise<UserRole | null> {
  if (!userId) return null;
  const { data, error } = await supabase
    .from("user_roles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data ? mapUserRoleRow(data as UserRoleRow) : null;
}

export async function getById(id: string): Promise<UserRole | null> {
  const { data, error } = await supabase.from("user_roles").select("*").eq("id", id).single();
  if (error) throw error;
  return data ? mapUserRoleRow(data as UserRoleRow) : null;
}

export async function create(
  data: Omit<UserRole, "id"> & { user_id?: string },
): Promise<UserRole> {
  const payload = {
    user_id: data.userId ?? data.user_id,
    role: normalizeUserRole(data.role),
  };
  const { data: result, error } = await supabase
    .from("user_roles")
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return mapUserRoleRow(result as UserRoleRow);
}

export async function update(
  id: string,
  data: Partial<Omit<UserRole, "id">> & { user_id?: string },
): Promise<UserRole> {
  const payload: Record<string, unknown> = {};
  if (data.userId !== undefined || data.user_id !== undefined) {
    payload.user_id = data.userId ?? data.user_id;
  }
  if (data.role !== undefined) {
    payload.role = normalizeUserRole(data.role);
  }
  const { data: result, error } = await supabase
    .from("user_roles")
    .update(payload)
    .select()
    .eq("id", id)
    .single();
  if (error) throw error;
  return mapUserRoleRow(result as UserRoleRow);
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from("user_roles").delete().eq("id", id);
  if (error) throw error;
}

