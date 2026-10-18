import type { Category } from "@/types/inventory";
import type { Tables } from "./shared";

export type SupabaseCategoryRow = Tables["categories"]["Row"];
export type SupabaseCategoryInsert = Omit<Tables["categories"]["Insert"], "organization_id">;
export type SupabaseCategoryUpdate = Omit<Tables["categories"]["Update"], "organization_id">;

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
