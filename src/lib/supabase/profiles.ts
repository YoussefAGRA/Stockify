import { supabase } from "./client";

export interface Profile {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  activeOrganizationId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileRow {
  id?: string | null;
  user_id?: string | null;
  userId?: string | null;
  email?: string | null;
  full_name?: string | null;
  fullName?: string | null;
  avatar_url?: string | null;
  avatarUrl?: string | null;
  active_organization_id?: string | null;
  activeOrganizationId?: string | null;
  created_at?: string | null;
  createdAt?: string | null;
  updated_at?: string | null;
  updatedAt?: string | null;
}

export function mapProfileRow(row: ProfileRow): Profile {
  const resolvedId = String(row.id ?? row.userId ?? row.user_id ?? "");
  const resolvedUserId = String(row.userId ?? row.user_id ?? row.id ?? "");

  return {
    id: resolvedId,
    userId: resolvedUserId,
    email: String(row.email ?? ""),
    fullName: String(row.fullName ?? row.full_name ?? ""),
    avatarUrl: row.avatarUrl ?? row.avatar_url ?? null,
    activeOrganizationId: row.activeOrganizationId ?? row.active_organization_id ?? null,
    createdAt: String(row.createdAt ?? row.created_at ?? ""),
    updatedAt: String(row.updatedAt ?? row.updated_at ?? ""),
  };
}

/**
 * Data access functions for the profiles table.
 * This table is separate from Supabase auth users and stores application-specific profile metadata.
 */
export async function getAll(): Promise<Profile[]> {
  const { data, error } = await supabase.from("profiles").select("*");
  if (error) throw error;
  if (!Array.isArray(data)) return [];
  return data.map((row) => mapProfileRow(row as ProfileRow));
}

export async function getById(id: string): Promise<Profile | null> {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", id).single();
  if (error) throw error;
  return data ? mapProfileRow(data as ProfileRow) : null;
}

export async function create(
  data: Omit<Profile, "id" | "createdAt" | "updatedAt">,
): Promise<Profile> {
  const payload: Record<string, unknown> = {
    id: data.userId,
    email: data.email,
    full_name: data.fullName,
  };
  if (data.avatarUrl !== undefined) {
    payload.avatar_url = data.avatarUrl;
  }
  if (data.activeOrganizationId !== undefined) {
    payload.active_organization_id = data.activeOrganizationId;
  }
  const { data: result, error } = await supabase.from("profiles").insert(payload).select().single();
  if (error) throw error;
  return mapProfileRow(result as ProfileRow);
}

export async function update(
  id: string,
  data: Partial<Omit<Profile, "id" | "createdAt" | "updatedAt">>,
): Promise<Profile> {
  const payload: Record<string, unknown> = {};
  if (data.email !== undefined) payload.email = data.email;
  if (data.fullName !== undefined) payload.full_name = data.fullName;
  if (data.avatarUrl !== undefined) payload.avatar_url = data.avatarUrl;
  if (data.activeOrganizationId !== undefined) {
    payload.active_organization_id = data.activeOrganizationId;
  }

  const { data: result, error } = await supabase
    .from("profiles")
    .update(payload)
    .select()
    .eq("id", id)
    .single();
  if (error) throw error;
  return mapProfileRow(result as ProfileRow);
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from("profiles").delete().eq("id", id);
  if (error) throw error;
}

