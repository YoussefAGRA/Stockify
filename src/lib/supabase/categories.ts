import { supabase } from "./client";
import type { Category } from "@/types/inventory";

/**
 * Data access functions for the categories table.
 */
export async function getAll(): Promise<Category[]> {
  const { data, error } = await supabase.from<Category>("categories").select("*");
  if (error) throw error;
  return data ?? [];
}

export async function getById(id: string): Promise<Category | null> {
  const { data, error } = await supabase.from<Category>("categories").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function create(data: Omit<Category, "id" | "createdAt" | "updatedAt">): Promise<Category> {
  const { data: result, error } = await supabase.from<Category>("categories").insert(data).single();
  if (error) throw error;
  return result;
}

export async function update(id: string, data: Partial<Omit<Category, "id" | "createdAt" | "updatedAt">>): Promise<Category> {
  const { data: result, error } = await supabase.from<Category>("categories").update(data).eq("id", id).single();
  if (error) throw error;
  return result;
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from<Category>("categories").delete().eq("id", id);
  if (error) throw error;
}
