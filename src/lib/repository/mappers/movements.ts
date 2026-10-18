import type { StockMovement } from "@/types/inventory";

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
