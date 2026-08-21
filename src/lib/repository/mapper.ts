import type {
  Category,
  InventoryRequest,
  Item,
  Location,
  Notification,
  PurchaseOrder,
  StockMovement,
  Supplier,
} from "@/types/inventory";

export interface SupabaseItemRow {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  description: string;
  category_id: string | null;
  status: Item["status"];
  unit_of_measure: string;
  quantity_on_hand: number;
  reorder_threshold: number;
  reorder_quantity: number;
  cost_per_unit: number;
  sale_price: number;
  location_id: string | null;
  preferred_supplier_id: string | null;
  image_url: string | null;
  custom_fields: Record<string, string | number | boolean>;
  created_at: string;
  updated_at: string;
}

import type { Database } from "@/types/database.generated";

export type SupabaseCategoryRow = Database["public"]["Tables"]["categories"]["Row"];
export type SupabaseCategoryInsert = Database["public"]["Tables"]["categories"]["Insert"];
export type SupabaseCategoryUpdate = Database["public"]["Tables"]["categories"]["Update"];

export interface SupabaseSupplierRow {
  id: string;
  name: string;
  contact_person: string;
  email: string;
  phone: string;
  address: string;
  lead_time_days: number;
  rating: number;
  is_active: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface SupabaseLocationRow {
  id: string;
  name: string;
  type: Location["type"];
  parent_id: string | null;
  description: string;
  address: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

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

export function mapItemToSupabase(item: Item): SupabaseItemRow {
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
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

export function mapItemFromSupabase(row: SupabaseItemRow): Item {
  return {
    id: row.id,
    sku: row.sku,
    barcode: row.barcode,
    name: row.name,
    description: row.description,
    categoryId: row.category_id,
    status: row.status,
    unit: row.unit_of_measure,
    currentStock: row.quantity_on_hand,
    reorderPoint: row.reorder_threshold,
    reorderQuantity: row.reorder_quantity,
    costPrice: row.cost_per_unit,
    sellingPrice: row.sale_price,
    locationId: row.location_id,
    supplierId: row.preferred_supplier_id,
    imageUrl: row.image_url,
    customFields: row.custom_fields,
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

export function mapSupplierToSupabase(supplier: Supplier): SupabaseSupplierRow {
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
    created_at: supplier.createdAt,
    updated_at: supplier.updatedAt,
  };
}

export function mapSupplierFromSupabase(row: SupabaseSupplierRow): Supplier {
  return {
    id: row.id,
    name: row.name,
    contactName: row.contact_person,
    email: row.email,
    phone: row.phone,
    address: row.address,
    leadTimeDays: row.lead_time_days,
    rating: row.rating,
    isActive: row.is_active,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapLocationToSupabase(location: Location): SupabaseLocationRow {
  return {
    id: location.id,
    name: location.name,
    type: location.type,
    parent_id: location.parentId,
    description: location.description,
    address: location.address,
    is_active: location.isActive,
    created_at: location.createdAt,
    updated_at: location.updatedAt,
  };
}

export function mapLocationFromSupabase(row: SupabaseLocationRow): Location {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    parentId: row.parent_id,
    description: row.description,
    address: row.address,
    isActive: row.is_active,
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
