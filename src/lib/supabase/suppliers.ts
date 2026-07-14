import { supabase } from "./client";

export async function getSuppliers() {
  const { data, error } = await supabase
    .from("suppliers")
    .select("*");

  if (error) {
    throw error;
  }

  return data;
}