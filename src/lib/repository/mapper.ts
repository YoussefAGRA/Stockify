import type {
  Category,
  InventoryRequest,
  Item,
  Location,
  LocationType,
  Notification,
  PurchaseOrder,
  StockMovement,
  Supplier,
} from "@/types/inventory";

import type { Database } from "@/types/database.generated";

type Tables = Database["public"]["Tables"];

export type SupabaseItemRow = Tables["items"]["Row"];
/** Insert payload without `organization_id`, which the tenant scope adds. */
export type SupabaseItemInsert = Omit<Tables["items"]["Insert"], "organization_id">;
export type SupabaseItemUpdate = Omit<Tables["items"]["Update"], "organization_id" | "id" | "created_at" | "updated_at">;

export type SupabaseCategoryRow = Tables["categories"]["Row"];
export type SupabaseCategoryInsert = Omit<Tables["categories"]["Insert"], "organization_id">;
export type SupabaseCategoryUpdate = Omit<Tables["categories"]["Update"], "organization_id">;

export type SupabaseSupplierRow = Tables["suppliers"]["Row"];
export type SupabaseSupplierInsert = Omit<Tables["suppliers"]["Insert"], "organization_id">;
export type SupabaseSupplierUpdate = Omit<Tables["suppliers"]["Update"], "organization_id" | "id" | "created_at" | "updated_at">;

/**
 * Maps the keys of a partial domain object to their column names, dropping
 * keys that are absent (or have no column), so an update only touches the
 * fields the caller actually changed.
 */
function mapDefinedKeys<TDomain extends object, TRow>(
  updates: Partial<TDomain>,
  columns: { [K in keyof TDomain]?: (value: NonNullable<TDomain[K]> | null) => Partial<TRow> },
): TRow {
  const row: Partial<TRow> = {};
  for (const key of Object.keys(updates) as (keyof TDomain)[]) {
    const value = updates[key];
    const toColumn = columns[key];
    if (value === undefined || !toColumn) continue;
    Object.assign(row, toColumn(value as NonNullable<TDomain[typeof key]> | null));
  }
  return row as TRow;
}

export type SupabaseLocationRow = Tables["locations"]["Row"];
export type SupabaseLocationInsert = Omit<Tables["locations"]["Insert"], "organization_id">;
export type SupabaseLocationUpdate = Omit<Tables["locations"]["Update"], "organization_id" | "id" | "created_at" | "updated_at">;

export interface SupabaseStockMovementRow {
  id: string;
  item_id: string;
  type: StockMovement["type"];
  quantity: number;
  from_location_id: string | null;
  to_location_id: string | null;
  reference: string;
  notes: string;
  performed_by: string;
  created_at: string;
}

export interface SupabasePurchaseOrderRow {
  id: string;
  order_number: string;
  supplier_id: string;
  status: PurchaseOrder["status"];
  total_cost: number;
  expected_delivery_date: string | null;
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface SupabaseInventoryRequestRow {
  id: string;
  request_number: string;
  title: string;
  status: InventoryRequest["status"];
  priority: InventoryRequest["priority"];
  requested_by: string;
  approved_by: string | null;
  reason: string;
  decline_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupabaseNotificationRow {
  id: string;
  type: Notification["type"];
  title: string;
  message: string;
  is_read: boolean;
  link: string | null;
  reference_id: string | null;
  created_at: string;
}

const ITEM_COLUMNS: { [K in keyof Item]?: (value: NonNullable<Item[K]> | null) => SupabaseItemUpdate } = {
  sku: (v) => ({ sku: v ?? "" }),
  barcode: (v) => ({ barcode: v }),
  name: (v) => ({ name: v ?? "" }),
  description: (v) => ({ description: v }),
  categoryId: (v) => ({ category_id: v }),
  status: (v) => ({ status: v ?? "active" }),
  unit: (v) => ({ unit_of_measure: v }),
  currentStock: (v) => ({ quantity_on_hand: v ?? 0 }),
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

export function mapCategoryToSupabaseInsert(category: import("@/types/inventory").CreateCategoryInput): SupabaseCategoryInsert {
  return {
    name: category.name,
    parent_id: category.parentId,
    description: category.description,
  };
}

export function mapCategoryToSupabaseUpdate(category: Partial<Category>): SupabaseCategoryUpdate {
  return {
    name: category.name,
    parent_id: category.parentId,
    description: category.description,
  };
}

export function mapCategoryFromSupabase(row: SupabaseCategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    parentId: row.parent_id,
    createdAt: row.created_at,
  };
}

const SUPPLIER_COLUMNS: { [K in keyof Supplier]?: (value: NonNullable<Supplier[K]> | null) => SupabaseSupplierUpdate } = {
  name: (v) => ({ name: v ?? "" }),
  contactName: (v) => ({ contact_person: v }),
  email: (v) => ({ email: v }),
  phone: (v) => ({ phone: v }),
  address: (v) => ({ address: v }),
  leadTimeDays: (v) => ({ lead_time_days: v }),
  rating: (v) => ({ rating: v ?? 0 }),
  isActive: (v) => ({ is_active: v ?? true }),
  notes: (v) => ({ notes: v }),
};

export function mapSupplierToSupabaseInsert(supplier: Supplier): SupabaseSupplierInsert {
  return {
    id: supplier.id,
    name: supplier.name,
    contact_person: supplier.contactName,
    email: supplier.email,
    phone: supplier.phone,
    address: supplier.address,
    lead_time_days: supplier.leadTimeDays,
    rating: supplier.rating,
    is_active: supplier.isActive,
    notes: supplier.notes,
  };
}

export function mapSupplierUpdatesToSupabase(updates: Partial<Supplier>): SupabaseSupplierUpdate {
  return mapDefinedKeys<Supplier, SupabaseSupplierUpdate>(updates, SUPPLIER_COLUMNS);
}

export function mapSupplierFromSupabase(row: SupabaseSupplierRow): Supplier {
  return {
    id: row.id,
    name: row.name,
    contactName: row.contact_person ?? "",
    email: row.email ?? "",
    phone: row.phone ?? "",
    address: row.address ?? "",
    leadTimeDays: row.lead_time_days ?? 0,
    rating: Number(row.rating ?? 0),
    isActive: row.is_active ?? true,
    notes: row.notes ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const LOCATION_TYPES: readonly LocationType[] = ["warehouse", "zone", "aisle", "shelf", "bin"];

const LOCATION_COLUMNS: { [K in keyof Location]?: (value: NonNullable<Location[K]> | null) => SupabaseLocationUpdate } = {
  name: (v) => ({ name: v ?? "" }),
  type: (v) => ({ type: v ?? "warehouse" }),
  parentId: (v) => ({ parent_id: v }),
  description: (v) => ({ description: v }),
  address: (v) => ({ address: v }),
  isActive: (v) => ({ is_active: v ?? true }),
};

export function mapLocationToSupabaseInsert(location: Location): SupabaseLocationInsert {
  return {
    id: location.id,
    name: location.name,
    type: location.type,
    parent_id: location.parentId,
    description: location.description,
    address: location.address,
    is_active: location.isActive,
  };
}

export function mapLocationUpdatesToSupabase(updates: Partial<Location>): SupabaseLocationUpdate {
  return mapDefinedKeys<Location, SupabaseLocationUpdate>(updates, LOCATION_COLUMNS);
}

export function mapLocationFromSupabase(row: SupabaseLocationRow): Location {
  return {
    id: row.id,
    name: row.name,
    type: LOCATION_TYPES.includes(row.type as LocationType) ? (row.type as LocationType) : "warehouse",
    parentId: row.parent_id,
    description: row.description ?? "",
    address: row.address ?? "",
    isActive: row.is_active ?? true,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapMovementToSupabase(movement: StockMovement): SupabaseStockMovementRow {
  return {
    id: movement.id,
    item_id: movement.itemId,
    type: movement.type,
    quantity: movement.quantity,
    from_location_id: movement.fromLocationId,
    to_location_id: movement.toLocationId,
    reference: movement.reference,
    notes: movement.notes,
    performed_by: movement.performedBy,
    created_at: movement.createdAt,
  };
}

export function mapMovementFromSupabase(row: SupabaseStockMovementRow): StockMovement {
  return {
    id: row.id,
    itemId: row.item_id,
    type: row.type,
    quantity: row.quantity,
    fromLocationId: row.from_location_id,
    toLocationId: row.to_location_id,
    reference: row.reference,
    notes: row.notes,
    performedBy: row.performed_by,
    createdAt: row.created_at,
  };
}

export function mapPurchaseOrderToSupabase(purchaseOrder: PurchaseOrder): SupabasePurchaseOrderRow {
  return {
    id: purchaseOrder.id,
    order_number: purchaseOrder.orderNumber,
    supplier_id: purchaseOrder.supplierId,
    status: purchaseOrder.status,
    total_cost: purchaseOrder.totalCost,
    expected_delivery_date: purchaseOrder.expectedDelivery,
    notes: purchaseOrder.notes,
    created_by: purchaseOrder.createdBy,
    created_at: purchaseOrder.createdAt,
    updated_at: purchaseOrder.updatedAt,
  };
}

export function mapPurchaseOrderFromSupabase(row: SupabasePurchaseOrderRow): PurchaseOrder {
  return {
    id: row.id,
    orderNumber: row.order_number,
    supplierId: row.supplier_id,
    status: row.status,
    items: [],
    totalCost: row.total_cost,
    expectedDelivery: row.expected_delivery_date,
    notes: row.notes,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapRequestToSupabase(request: InventoryRequest): SupabaseInventoryRequestRow {
  return {
    id: request.id,
    request_number: request.requestNumber,
    title: request.title,
    status: request.status,
    priority: request.priority,
    requested_by: request.requestedBy,
    approved_by: request.approvedBy,
    reason: request.reason,
    decline_reason: request.declineReason ?? null,
    created_at: request.createdAt,
    updated_at: request.updatedAt,
  };
}

export function mapRequestFromSupabase(row: SupabaseInventoryRequestRow): InventoryRequest {
  return {
    id: row.id,
    requestNumber: row.request_number,
    title: row.title,
    status: row.status,
    priority: row.priority,
    items: [],
    requestedBy: row.requested_by,
    approvedBy: row.approved_by,
    reason: row.reason,
    declineReason: row.decline_reason ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapNotificationToSupabase(notification: Notification): SupabaseNotificationRow {
  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    message: notification.message,
    is_read: notification.isRead,
    link: notification.link,
    reference_id: notification.referenceId,
    created_at: notification.createdAt,
  };
}

export function mapNotificationFromSupabase(row: SupabaseNotificationRow): Notification {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    message: row.message,
    isRead: row.is_read,
    link: row.link,
    referenceId: row.reference_id,
    createdAt: row.created_at,
  };
}
