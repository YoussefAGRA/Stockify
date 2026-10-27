import type { Location, LocationType } from "@/types/inventory";
import { mapDefinedKeys, type Tables } from "./shared";

export type SupabaseLocationRow = Tables["locations"]["Row"];
export type SupabaseLocationInsert = Omit<Tables["locations"]["Insert"], "organization_id">;
export type SupabaseLocationUpdate = Omit<Tables["locations"]["Update"], "organization_id" | "id" | "created_at" | "updated_at">;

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
