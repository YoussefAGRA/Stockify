import { supabase } from "./client";
import type { Notification } from "@/types/inventory";

/**
 * Data access functions for the notifications table.
 */
export async function getAll(): Promise<Notification[]> {
  const { data, error } = await supabase.from<Notification>("notifications").select("*");
  if (error) throw error;
  return data ?? [];
}

export async function getById(id: string): Promise<Notification | null> {
  const { data, error } = await supabase.from<Notification>("notifications").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function create(data: Omit<Notification, "id" | "createdAt">): Promise<Notification> {
  const { data: result, error } = await supabase.from<Notification>("notifications").insert(data).single();
  if (error) throw error;
  return result;
}

export async function update(id: string, data: Partial<Omit<Notification, "id" | "createdAt">>): Promise<Notification> {
  const { data: result, error } = await supabase.from<Notification>("notifications").update(data).eq("id", id).single();
  if (error) throw error;
  return result;
}

export async function remove(id: string): Promise<void> {
  const { error } = await supabase.from<Notification>("notifications").delete().eq("id", id);
  if (error) throw error;
}
