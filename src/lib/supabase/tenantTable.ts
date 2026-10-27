import { supabase } from "./client";

/** Business tables whose rows belong to exactly one organization (`organization_id NOT NULL`). */
export type TenantTableName =
  | "items"
  | "categories"
  | "suppliers"
  | "locations"
  | "stock_movements"
  | "purchase_orders"
  | "inventory_requests"
  | "notifications";

type Row = Record<string, unknown>;

export class MissingOrganizationError extends Error {
  constructor() {
    super("No active organization: tenant data access is not allowed.");
    this.name = "MissingOrganizationError";
  }
}

/**
 * Data access for one tenant table, scoped to a single organization.
 *
 * RLS already restricts rows to organizations the user belongs to; this scope
 * additionally restricts them to the *active* organization, so a user who is a
 * member of several organizations never reads or writes across them, and every
 * INSERT carries the `organization_id` the schema requires.
 */
export function tenantTable<TRow extends Row = Row>(table: TenantTableName, organizationId: string) {
  if (!organizationId) throw new MissingOrganizationError();

  return {
    async list(): Promise<TRow[]> {
      const { data, error } = await supabase.from(table).select("*").eq("organization_id", organizationId);
      if (error) throw error;
      return (data ?? []) as TRow[];
    },

    async getById(id: string): Promise<TRow | null> {
      const { data, error } = await supabase
        .from(table)
        .select("*")
        .eq("organization_id", organizationId)
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return (data as TRow | null) ?? null;
    },

    async insert(values: Row): Promise<TRow> {
      const { data, error } = await supabase
        .from(table)
        .insert({ ...values, organization_id: organizationId })
        .select()
        .single();
      if (error) throw error;
      return data as TRow;
    },

    async update(id: string, values: Row): Promise<TRow | null> {
      const { organization_id: _ignored, ...safeValues } = values;
      const { data, error } = await supabase
        .from(table)
        .update(safeValues)
        .eq("organization_id", organizationId)
        .eq("id", id)
        .select()
        .maybeSingle();
      if (error) throw error;
      return (data as TRow | null) ?? null;
    },

    async remove(id: string): Promise<void> {
      const { error } = await supabase.from(table).delete().eq("organization_id", organizationId).eq("id", id);
      if (error) throw error;
    },
  };
}
