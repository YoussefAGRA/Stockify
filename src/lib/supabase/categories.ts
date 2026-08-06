import { supabase } from "./client";
import type { Database } from "@/types/database.generated";

type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];
type CategoryInsert = Database["public"]["Tables"]["categories"]["Insert"];
type CategoryUpdate = Database["public"]["Tables"]["categories"]["Update"];

/**
 * Data access functions for the categories table.
 */
export async function getAll(): Promise<CategoryRow[]> {
  const { data, error } = await supabase.from("categories").select("*");
  if (error) throw error;
  return data ?? [];
}

export async function getById(id: string): Promise<CategoryRow | null> {
  const { data, error } = await supabase.from("categories").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function create(data: CategoryInsert): Promise<CategoryRow> {
  const { data: result, error } = await supabase.from("categories").insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function update(id: string, data: CategoryUpdate): Promise<CategoryRow> {
  const { data: result, error } = await supabase.from("categories").update(data).select().eq("id", id).single();
  if (error) throw error;
  return result;
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from("categories").delete().eq("id", id);
  if (error) throw error;
}
