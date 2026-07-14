import { supabase } from "./client";
import type { InventoryRequest } from "@/types/inventory";

/**
 * Data access functions for the inventory requests table.
 */
export async function getAll(): Promise<InventoryRequest[]> {
  const { data, error } = await supabase.from<InventoryRequest>("inventory_requests").select("*");
  if (error) throw error;
  return data ?? [];
}

export async function getById(id: string): Promise<InventoryRequest | null> {
  const { data, error } = await supabase.from<InventoryRequest>("inventory_requests").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function create(data: Omit<InventoryRequest, "id" | "createdAt" | "updatedAt">): Promise<InventoryRequest> {
  const { data: result, error } = await supabase.from<InventoryRequest>("inventory_requests").insert(data).single();
  if (error) throw error;
  return result;
}

export async function update(id: string, data: Partial<Omit<InventoryRequest, "id" | "createdAt" | "updatedAt">>): Promise<InventoryRequest> {
  const { data: result, error } = await supabase.from<InventoryRequest>("inventory_requests").update(data).eq("id", id).single();
  if (error) throw error;
  return result;
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from<InventoryRequest>("inventory_requests").delete().eq("id", id);
  if (error) throw error;
}
