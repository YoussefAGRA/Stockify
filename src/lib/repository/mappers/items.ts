import type { Item } from "@/types/inventory";
import { mapDefinedKeys, type Tables } from "./shared";

export type SupabaseItemRow = Tables["items"]["Row"];
/** Insert payload without `organization_id`, which the tenant scope adds. */
export type SupabaseItemInsert = Omit<Tables["items"]["Insert"], "organization_id">;
export type SupabaseItemUpdate = Omit<Tables["items"]["Update"], "organization_id" | "id" | "created_at" | "updated_at">;

const ITEM_COLUMNS: { [K in keyof Item]?: (value: NonNullable<Item[K]> | null) => SupabaseItemUpdate } = {
  sku: (v) => ({ sku: v ?? "" }),
  barcode: (v) => ({ barcode: v }),
  name: (v) => ({ name: v ?? "" }),
  description: (v) => ({ description: v }),
  categoryId: (v) => ({ category_id: v }),
  status: (v) => ({ status: v ?? "active" }),
  unit: (v) => ({ unit_of_measure: v }),
  // currentStock has no entry: the quantity only changes through record_stock_movement.
  reorderPoint: (v) => ({ reorder_threshold: v ?? 0 }),
  reorderQuantity: (v) => ({ reorder_quantity: v ?? 0 }),
  costPrice: (v) => ({ cost_per_unit: v }),
  sellingPrice: (v) => ({ sale_price: v }),
  locationId: (v) => ({ location_id: v }),
  supplierId: (v) => ({ preferred_supplier_id: v }),
  imageUrl: (v) => ({ image_url: v }),
  customFields: (v) => ({ custom_fields: v ?? {} }),
};

export function mapItemToSupabaseInsert(item: Item): SupabaseItemInsert {
  return {
    id: item.id,
    sku: item.sku,
    barcode: item.barcode,
    name: item.name,
    description: item.description,
    category_id: item.categoryId,
    status: item.status,
    unit_of_measure: item.unit,
    quantity_on_hand: item.currentStock,
    reorder_threshold: item.reorderPoint,
    reorder_quantity: item.reorderQuantity,
    cost_per_unit: item.costPrice,
    sale_price: item.sellingPrice,
    location_id: item.locationId,
    preferred_supplier_id: item.supplierId,
    image_url: item.imageUrl,
    custom_fields: item.customFields,
  };
}

export function mapItemUpdatesToSupabase(updates: Partial<Item>): SupabaseItemUpdate {
  return mapDefinedKeys<Item, SupabaseItemUpdate>(updates, ITEM_COLUMNS);
}

export function mapItemFromSupabase(row: SupabaseItemRow): Item {
  return {
    id: row.id,
    sku: row.sku,
    barcode: row.barcode,
    name: row.name,
    description: row.description ?? "",
    categoryId: row.category_id,
    status: row.status as Item["status"],
    unit: row.unit_of_measure ?? "each",
    currentStock: row.quantity_on_hand,
    reorderPoint: row.reorder_threshold,
    reorderQuantity: row.reorder_quantity,
    costPrice: Number(row.cost_per_unit ?? 0),
    sellingPrice: Number(row.sale_price ?? 0),
    locationId: row.location_id,
    supplierId: row.preferred_supplier_id,
    imageUrl: row.image_url,
    customFields: (row.custom_fields ?? {}) as Item["customFields"],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
