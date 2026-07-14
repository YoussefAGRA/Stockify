import { DemoStore } from "@/lib/demo-store";
import type { InventoryRepository } from "./types";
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

export class DemoRepository implements InventoryRepository {
  private readonly store: DemoStore;

  constructor(store: DemoStore = new DemoStore()) {
    this.store = store;
  }

  async getItems(filters?: ItemFilters): Promise<Item[]> {
    return this.store.getItems(filters);
  }

  async getItemById(id: string): Promise<Item | undefined> {
    return this.store.getItemById(id);
  }

  async createItem(item: Item): Promise<Item> {
    return this.store.createItem(item);
  }

  async updateItem(id: string, updates: Partial<Item>): Promise<Item | undefined> {
    return this.store.updateItem(id, updates);
  }

  async deleteItem(id: string): Promise<boolean> {
    return this.store.deleteItem(id);
  }

  async getCategories(): Promise<Category[]> {
    return this.store.getCategories();
  }

  async createCategory(category: Category): Promise<Category> {
    return this.store.createCategory(category);
  }

  async updateCategory(id: string, updates: Partial<Category>): Promise<Category | undefined> {
    return this.store.updateCategory(id, updates);
  }

  async deleteCategory(id: string): Promise<boolean> {
    return this.store.deleteCategory(id);
  }

  async getSuppliers(): Promise<Supplier[]> {
    return this.store.getSuppliers();
  }

  async createSupplier(supplier: Supplier): Promise<Supplier> {
    return this.store.createSupplier(supplier);
  }

  async updateSupplier(id: string, updates: Partial<Supplier>): Promise<Supplier | undefined> {
    return this.store.updateSupplier(id, updates);
  }

  async deleteSupplier(id: string): Promise<boolean> {
    return this.store.deleteSupplier(id);
  }

  async getLocations(): Promise<Location[]> {
    return this.store.getLocations();
  }

  async createLocation(location: Location): Promise<Location> {
    return this.store.createLocation(location);
  }

  async updateLocation(id: string, updates: Partial<Location>): Promise<Location | undefined> {
    return this.store.updateLocation(id, updates);
  }

  async deleteLocation(id: string): Promise<boolean> {
    return this.store.deleteLocation(id);
  }

  async getMovements(): Promise<StockMovement[]> {
    return this.store.getMovements();
  }

  async createMovement(movement: StockMovement): Promise<StockMovement> {
    return this.store.createMovement(movement);
  }

  async getPurchaseOrders(): Promise<PurchaseOrder[]> {
    return this.store.getPurchaseOrders();
  }

  async createPurchaseOrder(purchaseOrder: PurchaseOrder): Promise<PurchaseOrder> {
    return this.store.createPurchaseOrder(purchaseOrder);
  }

  async updatePurchaseOrder(id: string, updates: Partial<PurchaseOrder>): Promise<PurchaseOrder | undefined> {
    return this.store.updatePurchaseOrder(id, updates);
  }

  async deletePurchaseOrder(id: string): Promise<boolean> {
    return this.store.deletePurchaseOrder(id);
  }

  async getRequests(): Promise<InventoryRequest[]> {
    return this.store.getRequests();
  }

  async createRequest(request: InventoryRequest): Promise<InventoryRequest> {
    return this.store.createRequest(request);
  }

  async updateRequest(id: string, updates: Partial<InventoryRequest>): Promise<InventoryRequest | undefined> {
    return this.store.updateRequest(id, updates);
  }

  async getNotifications(): Promise<Notification[]> {
    return this.store.getNotifications();
  }

  async markAsRead(id: string): Promise<void> {
    this.store.markAsRead(id);
  }

  async markAllAsRead(): Promise<void> {
    this.store.markAllAsRead();
  }
}

export const demoRepository = new DemoRepository();
