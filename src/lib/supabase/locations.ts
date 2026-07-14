import { supabase } from "./client";
import type { Location } from "@/types/inventory";

/**
 * Data access functions for the locations table.
 */
export async function getAll(): Promise<Location[]> {
  const { data, error } = await supabase.from<Location>("locations").select("*");
  if (error) throw error;
  return data ?? [];
}

export async function getById(id: string): Promise<Location | null> {
  const { data, error } = await supabase.from<Location>("locations").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function create(data: Omit<Location, "id" | "createdAt" | "updatedAt">): Promise<Location> {
  const { data: result, error } = await supabase.from<Location>("locations").insert(data).single();
  if (error) throw error;
  return result;
}

export async function update(id: string, data: Partial<Omit<Location, "id" | "createdAt" | "updatedAt">>): Promise<Location> {
  const { data: result, error } = await supabase.from<Location>("locations").update(data).eq("id", id).single();
  if (error) throw error;
  return result;
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from<Location>("locations").delete().eq("id", id);
  if (error) throw error;
}
