import type { PurchaseOrder } from "@/types/inventory";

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
