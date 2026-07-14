import { supabase } from "./client";
import type { Item } from "@/types/inventory";

/**
 * Data access functions for the items table.
 */
export async function getAll(): Promise<Item[]> {
  const { data, error } = await supabase.from<Item>("items").select("*");
  if (error) throw error;
  return data ?? [];
}

export async function getById(id: string): Promise<Item | null> {
  const { data, error } = await supabase.from<Item>("items").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function create(data: Omit<Item, "id" | "createdAt" | "updatedAt">): Promise<Item> {
  const { data: result, error } = await supabase.from<Item>("items").insert(data).single();
  if (error) throw error;
  return result;
}

export async function update(id: string, data: Partial<Omit<Item, "id" | "createdAt" | "updatedAt">>): Promise<Item> {
  const { data: result, error } = await supabase.from<Item>("items").update(data).eq("id", id).single();
  if (error) throw error;
  return result;
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from<Item>("items").delete().eq("id", id);
  if (error) throw error;
}
