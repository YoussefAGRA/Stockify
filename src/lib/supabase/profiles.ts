import { supabase } from "./client";

export interface Profile {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Data access functions for the profiles table.
 * This table is separate from Supabase auth users and stores application-specific profile metadata.
 */
export async function getAll(): Promise<Profile[]> {
  const { data, error } = await supabase.from<Profile>("profiles").select("*");
  if (error) throw error;
  return data ?? [];
}

export async function getById(id: string): Promise<Profile | null> {
  const { data, error } = await supabase.from<Profile>("profiles").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function create(data: Omit<Profile, "id" | "createdAt" | "updatedAt">): Promise<Profile> {
  const { data: result, error } = await supabase.from<Profile>("profiles").insert(data).single();
  if (error) throw error;
  return result;
}

export async function update(id: string, data: Partial<Omit<Profile, "id" | "createdAt" | "updatedAt">>): Promise<Profile> {
  const { data: result, error } = await supabase.from<Profile>("profiles").update(data).eq("id", id).single();
  if (error) throw error;
  return result;
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from<Profile>("profiles").delete().eq("id", id);
  if (error) throw error;
}
