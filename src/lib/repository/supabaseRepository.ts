import type {
  Category,
  InventoryRequest,
  Item,
  Location,
  Notification,
  PurchaseOrder,
  StockMovement,
  Supplier,
} from "@/types/inventory";
import type { ItemFilters } from "@/lib/demo-store";
import * as categoriesDb from "@/lib/supabase/categories";
import * as itemsDb from "@/lib/supabase/items";
import * as locationsDb from "@/lib/supabase/locations";
import * as stockMovementsDb from "@/lib/supabase/stockMovements";
import * as purchaseOrdersDb from "@/lib/supabase/purchaseOrders";
import * as inventoryRequestsDb from "@/lib/supabase/inventoryRequests";
import * as notificationsDb from "@/lib/supabase/notifications";
import * as suppliersDb from "@/lib/supabase/suppliers";
import type { InventoryRepository } from "./types";
import {
  mapCategoryFromSupabase,
  mapCategoryToSupabaseInsert,
  mapCategoryToSupabaseUpdate,
  mapItemFromSupabase,
  mapItemToSupabase,
  mapLocationFromSupabase,
  mapLocationToSupabase,
  mapMovementFromSupabase,
  mapMovementToSupabase,
  mapNotificationFromSupabase,
  mapNotificationToSupabase,
  mapPurchaseOrderFromSupabase,
  mapPurchaseOrderToSupabase,
  mapRequestFromSupabase,
  mapRequestToSupabase,
  mapSupplierFromSupabase,
  mapSupplierToSupabase,
} from "./mapper";

export class SupabaseRepository implements InventoryRepository {
  async getItems(_filters?: ItemFilters): Promise<Item[]> {
    const rows = await itemsDb.getAll();
    return rows.map((row) => mapItemFromSupabase(row as never));
  }

  async getItemById(id: string): Promise<Item | undefined> {
    const row = await itemsDb.getById(id);
    return row ? mapItemFromSupabase(row as never) : undefined;
  }

  async createItem(item: Item): Promise<Item> {
    const row = await itemsDb.create(mapItemToSupabase(item) as never);
    return mapItemFromSupabase(row as never);
  }

  async updateItem(id: string, updates: Partial<Item>): Promise<Item | undefined> {
    const row = await itemsDb.update(id, updates as never);
    return row ? mapItemFromSupabase(row as never) : undefined;
  }

  async deleteItem(id: string): Promise<boolean> {
    await itemsDb.remove(id);
    return true;
  }

  async getCategories(): Promise<Category[]> {
    const rows = await categoriesDb.getAll();
    return rows.map((row) => mapCategoryFromSupabase(row));
  }

  async createCategory(category: import("@/types/inventory").CreateCategoryInput): Promise<Category> {
    const row = await categoriesDb.create(mapCategoryToSupabaseInsert(category));
    return mapCategoryFromSupabase(row);
  }

  async updateCategory(id: string, updates: Partial<Category>): Promise<Category | undefined> {
    const row = await categoriesDb.update(id, mapCategoryToSupabaseUpdate(updates));
    return row ? mapCategoryFromSupabase(row) : undefined;
  }

  async deleteCategory(id: string): Promise<boolean> {
    await categoriesDb.remove(id);
    return true;
  }

  async getSuppliers(): Promise<Supplier[]> {
    const rows = await suppliersDb.getAll();
    return rows.map((row) => mapSupplierFromSupabase(row as never));
  }

  async createSupplier(supplier: Supplier): Promise<Supplier> {
    const row = await suppliersDb.create(mapSupplierToSupabase(supplier) as never);
    return mapSupplierFromSupabase(row as never);
  }

  async updateSupplier(id: string, updates: Partial<Supplier>): Promise<Supplier | undefined> {
    const row = await suppliersDb.update(id, updates as never);
    return row ? mapSupplierFromSupabase(row as never) : undefined;
  }

  async deleteSupplier(id: string): Promise<boolean> {
    await suppliersDb.remove(id);
    return true;
  }

  async getLocations(): Promise<Location[]> {
    const rows = await locationsDb.getAll();
    return rows.map((row) => mapLocationFromSupabase(row as never));
  }

  async createLocation(location: Location): Promise<Location> {
    const row = await locationsDb.create(mapLocationToSupabase(location) as never);
    return mapLocationFromSupabase(row as never);
  }

  async updateLocation(id: string, updates: Partial<Location>): Promise<Location | undefined> {
    const row = await locationsDb.update(id, updates as never);
    return row ? mapLocationFromSupabase(row as never) : undefined;
  }

  async deleteLocation(id: string): Promise<boolean> {
    await locationsDb.remove(id);
    return true;
  }

  async getMovements(): Promise<StockMovement[]> {
    const rows = await stockMovementsDb.getAll();
    return rows.map((row) => mapMovementFromSupabase(row as never));
  }

  async createMovement(movement: StockMovement): Promise<StockMovement> {
    const row = await stockMovementsDb.create(mapMovementToSupabase(movement) as never);
    return mapMovementFromSupabase(row as never);
  }

  async getPurchaseOrders(): Promise<PurchaseOrder[]> {
    const rows = await purchaseOrdersDb.getAll();
    return rows.map((row) => mapPurchaseOrderFromSupabase(row as never));
  }

  async createPurchaseOrder(purchaseOrder: PurchaseOrder): Promise<PurchaseOrder> {
    const row = await purchaseOrdersDb.create(mapPurchaseOrderToSupabase(purchaseOrder) as never);
    return mapPurchaseOrderFromSupabase(row as never);
  }

  async updatePurchaseOrder(id: string, updates: Partial<PurchaseOrder>): Promise<PurchaseOrder | undefined> {
    const row = await purchaseOrdersDb.update(id, updates as never);
    return row ? mapPurchaseOrderFromSupabase(row as never) : undefined;
  }

  async deletePurchaseOrder(id: string): Promise<boolean> {
    await purchaseOrdersDb.remove(id);
    return true;
  }

  async getRequests(): Promise<InventoryRequest[]> {
    const rows = await inventoryRequestsDb.getAll();
    return rows.map((row) => mapRequestFromSupabase(row as never));
  }

  async createRequest(request: InventoryRequest): Promise<InventoryRequest> {
    const row = await inventoryRequestsDb.create(mapRequestToSupabase(request) as never);
    return mapRequestFromSupabase(row as never);
  }

  async updateRequest(id: string, updates: Partial<InventoryRequest>): Promise<InventoryRequest | undefined> {
    const row = await inventoryRequestsDb.update(id, updates as never);
    return row ? mapRequestFromSupabase(row as never) : undefined;
  }

  async getNotifications(): Promise<Notification[]> {
    const rows = await notificationsDb.getAll();
    return rows.map((row) => mapNotificationFromSupabase(row as never));
  }

  async markAsRead(id: string): Promise<void> {
    await notificationsDb.update(id, { is_read: true } as never);
  }

  async markAllAsRead(): Promise<void> {
    const notifications = await notificationsDb.getAll();
    await Promise.all(notifications.map((notification) => notificationsDb.update(notification.id, { is_read: true } as never)));
  }
}

export const supabaseRepository = new SupabaseRepository();
