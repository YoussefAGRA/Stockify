import type { Database } from "@/types/database.generated";

export type Tables = Database["public"]["Tables"];

/**
 * Maps the keys of a partial domain object to their column names, dropping
 * keys that are absent (or have no column), so an update only touches the
 * fields the caller actually changed.
 */
export function mapDefinedKeys<TDomain extends object, TRow>(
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
