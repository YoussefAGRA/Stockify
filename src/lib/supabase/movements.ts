import { supabase } from "./client";
import { mapMovementFromSupabase, type SupabaseStockMovementRow } from "@/lib/repository/mappers/movements";
import { mapStockMovementError, StockMovementError, toRecordStockMovementParams } from "@/lib/stock-movements";
import type { StockMovement } from "@/types/inventory";

/**
 * Records a stock movement through `public.record_stock_movement`: the server
 * checks the caller, locks the item, computes the new quantity and writes the
 * movement and the stock in one transaction. Resolves only on server success.
 */
export async function recordStockMovement(organizationId: string, movement: StockMovement): Promise<StockMovement> {
  const params = toRecordStockMovementParams(organizationId, movement);
  const { data, error } = await supabase.rpc("record_stock_movement", params);
  if (error) {
    if (import.meta.env.DEV) console.warn("[record_stock_movement]", error.code, error.message);
    throw mapStockMovementError(error);
  }
  const row = (Array.isArray(data) ? data[0] : data) as SupabaseStockMovementRow | null;
  if (!row?.id) throw new StockMovementError("unknown");
  return mapMovementFromSupabase(row);
}
