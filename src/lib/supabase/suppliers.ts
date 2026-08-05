import { supabase } from "./client";
import type { Supplier } from "@/types/inventory";

export async function getAll(): Promise<Supplier[]> {
  const { data, error } = await supabase.from("suppliers").select("*");
  if (error) throw error;
  return data ?? [];
}

export async function getById(id: string): Promise<Supplier | null> {
  const { data, error } = await supabase.from("suppliers").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function create(data: Omit<Supplier, "id" | "createdAt" | "updatedAt">): Promise<Supplier> {
  const { data: result, error } = await supabase.from("suppliers").insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function update(id: string, data: Partial<Omit<Supplier, "id" | "createdAt" | "updatedAt">>): Promise<Supplier> {
  const { data: result, error } = await supabase.from("suppliers").update(data).select().eq("id", id).single();
  if (error) throw error;
  return result;
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from("suppliers").delete().eq("id", id);
  if (error) throw error;
}

export async function getSuppliers(): Promise<Supplier[]> {
  return getAll();
}
