import type { Supplier } from "@/types/inventory";
import { mapDefinedKeys, type Tables } from "./shared";

export type SupabaseSupplierRow = Tables["suppliers"]["Row"];
export type SupabaseSupplierInsert = Omit<Tables["suppliers"]["Insert"], "organization_id">;
export type SupabaseSupplierUpdate = Omit<Tables["suppliers"]["Update"], "organization_id" | "id" | "created_at" | "updated_at">;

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
