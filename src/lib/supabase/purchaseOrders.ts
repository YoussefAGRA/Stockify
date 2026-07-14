import { supabase } from "./client";
import type { PurchaseOrder } from "@/types/inventory";

/**
 * Data access functions for the purchase orders table.
 */
export async function getAll(): Promise<PurchaseOrder[]> {
  const { data, error } = await supabase.from<PurchaseOrder>("purchase_orders").select("*");
  if (error) throw error;
  return data ?? [];
}

export async function getById(id: string): Promise<PurchaseOrder | null> {
  const { data, error } = await supabase.from<PurchaseOrder>("purchase_orders").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function create(data: Omit<PurchaseOrder, "id" | "createdAt" | "updatedAt">): Promise<PurchaseOrder> {
  const { data: result, error } = await supabase.from<PurchaseOrder>("purchase_orders").insert(data).single();
  if (error) throw error;
  return result;
}

export async function update(id: string, data: Partial<Omit<PurchaseOrder, "id" | "createdAt" | "updatedAt">>): Promise<PurchaseOrder> {
  const { data: result, error } = await supabase.from<PurchaseOrder>("purchase_orders").update(data).eq("id", id).single();
  if (error) throw error;
  return result;
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from<PurchaseOrder>("purchase_orders").delete().eq("id", id);
  if (error) throw error;
}
