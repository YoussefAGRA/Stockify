import { MovementType, type StockMovement } from "@/types/inventory";
import type { Tables } from "./shared";

export type SupabaseStockMovementRow = Tables["stock_movements"]["Row"];

const MOVEMENT_TYPES = new Set<string>(Object.values(MovementType));

/**
 * The database stores a positive `quantity` and a `direction`; the domain uses a
 * signed quantity (outgoing movements are negative). `reference_note` is the
 * single free-text column, shown both as reference and notes.
 */
export function mapMovementFromSupabase(row: SupabaseStockMovementRow): StockMovement {
  const type = MOVEMENT_TYPES.has(row.movement_type) ? (row.movement_type as MovementType) : MovementType.Adjusted;
  return {
    id: row.id,
    itemId: row.item_id,
    type,
    quantity: row.direction === "out" ? -Math.abs(row.quantity) : Math.abs(row.quantity),
    fromLocationId: row.from_location_id,
    toLocationId: row.to_location_id,
    reference: row.reference_note ?? "",
    notes: row.reference_note ?? "",
    performedBy: row.performed_by ?? "",
    createdAt: row.created_at,
  };
}
