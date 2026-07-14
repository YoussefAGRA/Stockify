import { supabase } from "./client";
import type { UserRole } from "@/types/inventory";

/**
 * Data access functions for user roles stored in a dedicated table.
 */
export async function getAll(): Promise<UserRole[]> {
  const { data, error } = await supabase.from<UserRole>("user_roles").select("*");
  if (error) throw error;
  return data ?? [];
}

export async function getById(id: string): Promise<UserRole | null> {
  const { data, error } = await supabase.from<UserRole>("user_roles").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function create(data: Omit<UserRole, "id">): Promise<UserRole> {
  const { data: result, error } = await supabase.from<UserRole>("user_roles").insert(data).single();
  if (error) throw error;
  return result;
}

export async function update(id: string, data: Partial<Omit<UserRole, "id">>): Promise<UserRole> {
  const { data: result, error } = await supabase.from<UserRole>("user_roles").update(data).eq("id", id).single();
  if (error) throw error;
  return result;
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from<UserRole>("user_roles").delete().eq("id", id);
  if (error) throw error;
}
