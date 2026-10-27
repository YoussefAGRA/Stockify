import { MovementType, type StockMovement } from "@/types/inventory";

/** Arguments of `public.record_stock_movement`. The server computes the new stock. */
export interface RecordStockMovementParams {
  p_organization_id: string;
  p_item_id: string;
  p_movement_type: MovementType;
  p_quantity: number;
  p_direction: "in" | "out" | null;
  p_from_location_id: string | null;
  p_to_location_id: string | null;
  p_reference_note: string | null;
}

export type StockMovementErrorCode =
  | "insufficient_stock"
  | "forbidden"
  | "item_not_found"
  | "location_not_found"
  | "invalid_quantity"
  | "invalid_direction"
  | "invalid_movement_type"
  | "adjustment_reason_required"
  | "invalid_transfer_locations"
  | "transfer_source_mismatch"
  | "invalid_reference_note"
  | "quantity_change_requires_movement"
  | "unauthenticated"
  | "network"
  | "unknown";

const MESSAGES: Record<StockMovementErrorCode, string> = {
  insufficient_stock: "Not enough stock for this movement. Nothing was changed.",
  forbidden: "Only admins and inventory managers can record stock movements.",
  item_not_found: "This item was not found in the active organization.",
  location_not_found: "This location was not found in the active organization.",
  invalid_quantity: "Enter a whole quantity greater than zero.",
  invalid_direction: "Choose whether the adjustment adds or removes stock.",
  invalid_movement_type: "Choose a valid movement type.",
  adjustment_reason_required: "A reason is required for adjustments.",
  invalid_transfer_locations: "Choose two different locations for a transfer.",
  transfer_source_mismatch: "The item is no longer at the source location. Refresh and try again.",
  invalid_reference_note: "The reference is too long (500 characters maximum).",
  quantity_change_requires_movement: "Stock quantities can only change through a stock movement.",
  unauthenticated: "You must be signed in to record stock movements.",
  network: "Network error. The movement may not have been saved; refresh before retrying.",
  unknown: "The movement could not be recorded. Nothing was changed.",
};

export class StockMovementError extends Error {
  readonly code: StockMovementErrorCode;

  constructor(code: StockMovementErrorCode) {
    super(MESSAGES[code]);
    this.name = "StockMovementError";
    this.code = code;
  }
}

/**
 * Converts the domain movement (signed quantity) into RPC arguments
 * (positive magnitude + direction). Quantities the server must reject are
 * refused here first so the user gets immediate feedback.
 */
export function toRecordStockMovementParams(organizationId: string, movement: StockMovement): RecordStockMovementParams {
  const magnitude = Math.abs(movement.quantity);
  if (!Number.isInteger(movement.quantity) || magnitude === 0) {
    throw new StockMovementError("invalid_quantity");
  }

  const notes = [movement.reference, movement.notes]
    .map((value) => (value ?? "").trim())
    .filter((value, index, all) => value.length > 0 && all.indexOf(value) === index);

  const isTransfer = movement.type === MovementType.Transferred;
  return {
    p_organization_id: organizationId,
    p_item_id: movement.itemId,
    p_movement_type: movement.type,
    p_quantity: magnitude,
    p_direction: movement.type === MovementType.Adjusted ? (movement.quantity > 0 ? "in" : "out") : null,
    p_from_location_id: isTransfer ? movement.fromLocationId : null,
    p_to_location_id: isTransfer ? movement.toLocationId : null,
    p_reference_note: notes.length > 0 ? notes.join(" — ") : null,
  };
}

const KNOWN_CODES: StockMovementErrorCode[] = [
  "insufficient_stock",
  "item_not_found",
  "location_not_found",
  "invalid_quantity",
  "invalid_direction",
  "invalid_movement_type",
  "adjustment_reason_required",
  "invalid_transfer_locations",
  "transfer_source_mismatch",
  "invalid_reference_note",
  "quantity_change_requires_movement",
];

/** Maps RPC / network errors to a user message; database texts are never shown. */
export function mapStockMovementError(err: unknown): StockMovementError {
  if (err instanceof StockMovementError) return err;
  const raw = typeof err === "object" && err !== null ? (err as Record<string, unknown>) : {};
  const message = `${typeof raw.message === "string" ? raw.message : ""} ${err instanceof Error ? err.message : ""}`.toLowerCase();
  const code = typeof raw.code === "string" ? raw.code : "";

  for (const known of KNOWN_CODES) {
    if (message.includes(known)) return new StockMovementError(known);
  }
  if (message.includes("forbidden") || code === "42501") return new StockMovementError("forbidden");
  if (message.includes("unauthenticated") || raw.status === 401) return new StockMovementError("unauthenticated");
  if (/failed to fetch|networkerror|network request failed|load failed/.test(message)) {
    return new StockMovementError("network");
  }
  return new StockMovementError("unknown");
}
