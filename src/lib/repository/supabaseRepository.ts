import type {
  Category,
  CreateCategoryInput,
  InventoryRequest,
  Item,
  Location,
  Notification,
  PurchaseOrder,
  StockMovement,
  Supplier,
} from "@/types/inventory";
import { filterItems, type ItemFilters } from "@/lib/item-filters";
import { supabase } from "@/lib/supabase/client";
import { tenantTable } from "@/lib/supabase/tenantTable";
import { recordStockMovement } from "@/lib/supabase/movements";
import type { InventoryRepository } from "./types";
import {
  mapCategoryFromSupabase,
  mapCategoryToSupabaseInsert,
  mapCategoryToSupabaseUpdate,
  mapItemFromSupabase,
  mapItemToSupabaseInsert,
  mapItemUpdatesToSupabase,
  mapLocationFromSupabase,
  mapLocationToSupabaseInsert,
  mapLocationUpdatesToSupabase,
  mapMovementFromSupabase,
  mapNotificationFromSupabase,
  mapPurchaseOrderFromSupabase,
  mapPurchaseOrderToSupabase,
  mapRequestFromSupabase,
  mapRequestToSupabase,
  mapSupplierFromSupabase,
  mapSupplierToSupabaseInsert,
  mapSupplierUpdatesToSupabase,
  type SupabaseCategoryRow,
  type SupabaseInventoryRequestRow,
  type SupabaseItemRow,
  type SupabaseLocationRow,
  type SupabaseNotificationRow,
  type SupabasePurchaseOrderRow,
  type SupabaseStockMovementRow,
  type SupabaseSupplierRow,
} from "./mapper";

/**
 * Supabase-backed repository bound to one organization. Every read is filtered
 * by, and every write is stamped with, `organizationId`; create a new instance
 * when the active organization changes.
 */
export class SupabaseRepository implements InventoryRepository {
  private readonly items;
  private readonly categories;
  private readonly suppliers;
  private readonly locations;
  private readonly movements;
  private readonly purchaseOrders;
  private readonly requests;
  private readonly notifications;

  constructor(readonly organizationId: string) {
    this.items = tenantTable<SupabaseItemRow>("items", organizationId);
    this.categories = tenantTable<SupabaseCategoryRow>("categories", organizationId);
    this.suppliers = tenantTable<SupabaseSupplierRow>("suppliers", organizationId);
    this.locations = tenantTable<SupabaseLocationRow>("locations", organizationId);
    this.movements = tenantTable<SupabaseStockMovementRow & Record<string, unknown>>("stock_movements", organizationId);
    this.purchaseOrders = tenantTable<SupabasePurchaseOrderRow & Record<string, unknown>>("purchase_orders", organizationId);
    this.requests = tenantTable<SupabaseInventoryRequestRow & Record<string, unknown>>("inventory_requests", organizationId);
    this.notifications = tenantTable<SupabaseNotificationRow & Record<string, unknown>>("notifications", organizationId);
  }

  async getItems(filters?: ItemFilters): Promise<Item[]> {
    const rows = await this.items.list();
    return filterItems(rows.map(mapItemFromSupabase), filters);
  }

  async getItemById(id: string): Promise<Item | undefined> {
    const row = await this.items.getById(id);
    return row ? mapItemFromSupabase(row) : undefined;
  }

  async createItem(item: Item): Promise<Item> {
    return mapItemFromSupabase(await this.items.insert(mapItemToSupabaseInsert(item)));
  }

  async updateItem(id: string, updates: Partial<Item>): Promise<Item | undefined> {
    const row = await this.items.update(id, mapItemUpdatesToSupabase(updates));
    return row ? mapItemFromSupabase(row) : undefined;
  }

  async deleteItem(id: string): Promise<boolean> {
    try {
      await this.items.remove(id);
    } catch (err) {
      // stock_movements keeps its item (ON DELETE NO ACTION): history is never deleted.
      if (typeof err === "object" && err !== null && (err as { code?: unknown }).code === "23503") {
        throw new Error("This item has stock movement history and cannot be deleted. Archive it instead.");
      }
      throw err;
    }
    return true;
  }

  async getCategories(): Promise<Category[]> {
    const rows = await this.categories.list();
    return rows.map(mapCategoryFromSupabase);
  }

  async createCategory(category: CreateCategoryInput): Promise<Category> {
    return mapCategoryFromSupabase(await this.categories.insert(mapCategoryToSupabaseInsert(category)));
  }

  async updateCategory(id: string, updates: Partial<Category>): Promise<Category | undefined> {
    const row = await this.categories.update(id, mapCategoryToSupabaseUpdate(updates));
    return row ? mapCategoryFromSupabase(row) : undefined;
  }

  async deleteCategory(id: string): Promise<boolean> {
    await this.categories.remove(id);
    return true;
  }

  async getSuppliers(): Promise<Supplier[]> {
    const rows = await this.suppliers.list();
    return rows.map(mapSupplierFromSupabase);
  }

  async createSupplier(supplier: Supplier): Promise<Supplier> {
    return mapSupplierFromSupabase(await this.suppliers.insert(mapSupplierToSupabaseInsert(supplier)));
  }

  async updateSupplier(id: string, updates: Partial<Supplier>): Promise<Supplier | undefined> {
    const row = await this.suppliers.update(id, mapSupplierUpdatesToSupabase(updates));
    return row ? mapSupplierFromSupabase(row) : undefined;
  }

  async deleteSupplier(id: string): Promise<boolean> {
    await this.suppliers.remove(id);
    return true;
  }

  async getLocations(): Promise<Location[]> {
    const rows = await this.locations.list();
    return rows.map(mapLocationFromSupabase);
  }

  async createLocation(location: Location): Promise<Location> {
    return mapLocationFromSupabase(await this.locations.insert(mapLocationToSupabaseInsert(location)));
  }

  async updateLocation(id: string, updates: Partial<Location>): Promise<Location | undefined> {
    const row = await this.locations.update(id, mapLocationUpdatesToSupabase(updates));
    return row ? mapLocationFromSupabase(row) : undefined;
  }

  async deleteLocation(id: string): Promise<boolean> {
    await this.locations.remove(id);
    return true;
  }

  async getMovements(): Promise<StockMovement[]> {
    const rows = await this.movements.list();
    return rows.map(mapMovementFromSupabase);
  }

  /** Stock changes go through the transactional RPC only (direct inserts are revoked). */
  async createMovement(movement: StockMovement): Promise<StockMovement> {
    return recordStockMovement(this.organizationId, movement);
  }

  // ─── Domains below are not yet wired to Supabase in the UI (Phase 3D-4+). ───
  // They are organization-scoped already; their column mappings are reviewed
  // when each domain goes live.

  async getPurchaseOrders(): Promise<PurchaseOrder[]> {
    const rows = await this.purchaseOrders.list();
    return rows.map(mapPurchaseOrderFromSupabase);
  }

  async createPurchaseOrder(purchaseOrder: PurchaseOrder): Promise<PurchaseOrder> {
    return mapPurchaseOrderFromSupabase(
      await this.purchaseOrders.insert({ ...mapPurchaseOrderToSupabase(purchaseOrder) }),
    );
  }

  async updatePurchaseOrder(id: string, updates: Partial<PurchaseOrder>): Promise<PurchaseOrder | undefined> {
    const row = await this.purchaseOrders.update(id, updates as Record<string, unknown>);
    return row ? mapPurchaseOrderFromSupabase(row) : undefined;
  }

  async deletePurchaseOrder(id: string): Promise<boolean> {
    await this.purchaseOrders.remove(id);
    return true;
  }

  async getRequests(): Promise<InventoryRequest[]> {
    const rows = await this.requests.list();
    return rows.map(mapRequestFromSupabase);
  }

  async createRequest(request: InventoryRequest): Promise<InventoryRequest> {
    return mapRequestFromSupabase(await this.requests.insert({ ...mapRequestToSupabase(request) }));
  }

  async updateRequest(id: string, updates: Partial<InventoryRequest>): Promise<InventoryRequest | undefined> {
    const row = await this.requests.update(id, updates as Record<string, unknown>);
    return row ? mapRequestFromSupabase(row) : undefined;
  }

  async getNotifications(): Promise<Notification[]> {
    const rows = await this.notifications.list();
    return rows.map(mapNotificationFromSupabase);
  }

  async markAsRead(id: string): Promise<void> {
    await this.notifications.update(id, { is_read: true });
  }

  async markAllAsRead(): Promise<void> {
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("organization_id", this.organizationId)
      .eq("is_read", false);
    if (error) throw error;
  }
}

export function createSupabaseRepository(organizationId: string): SupabaseRepository {
  return new SupabaseRepository(organizationId);
}
