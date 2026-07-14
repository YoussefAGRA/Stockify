import { supabase } from "./client";
import type { StockMovement } from "@/types/inventory";

/**
 * Data access functions for the stock movements table.
 */
export async function getAll(): Promise<StockMovement[]> {
  const { data, error } = await supabase.from<StockMovement>("stock_movements").select("*");
  if (error) throw error;
  return data ?? [];
}

export async function getById(id: string): Promise<StockMovement | null> {
  const { data, error } = await supabase.from<StockMovement>("stock_movements").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function create(data: Omit<StockMovement, "id" | "createdAt">): Promise<StockMovement> {
  const { data: result, error } = await supabase.from<StockMovement>("stock_movements").insert(data).single();
  if (error) throw error;
  return result;
}

export async function update(id: string, data: Partial<Omit<StockMovement, "id" | "createdAt">>): Promise<StockMovement> {
  const { data: result, error } = await supabase.from<StockMovement>("stock_movements").update(data).eq("id", id).single();
  if (error) throw error;
  return result;
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from<StockMovement>("stock_movements").delete().eq("id", id);
  if (error) throw error;
}
