import type { Item } from "@/types/inventory";

export interface ItemFilters {
  categoryId?: string;
  supplierId?: string;
  locationId?: string;
  status?: string;
  search?: string;
}

/** Single source of truth for catalog filtering, shared by demo and Supabase data sources. */
export function filterItems(items: Item[], filters?: ItemFilters): Item[] {
  let result = items;
  if (filters?.categoryId) result = result.filter((i) => i.categoryId === filters.categoryId);
  if (filters?.supplierId) result = result.filter((i) => i.supplierId === filters.supplierId);
  if (filters?.locationId) result = result.filter((i) => i.locationId === filters.locationId);
  if (filters?.status) result = result.filter((i) => i.status === filters.status);
  if (filters?.search) {
    const q = filters.search.toLowerCase();
    result = result.filter((i) => i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q));
  }
  return result;
}
