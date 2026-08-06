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
import type { ItemFilters } from "@/lib/demo-store";

export interface InventoryRepository {
  getItems(filters?: ItemFilters): Promise<Item[]>;
  getItemById(id: string): Promise<Item | undefined>;
  createItem(item: Item): Promise<Item>;
  updateItem(id: string, updates: Partial<Item>): Promise<Item | undefined>;
  deleteItem(id: string): Promise<boolean>;

  getCategories(): Promise<Category[]>;
  createCategory(category: CreateCategoryInput): Promise<Category>;
  updateCategory(id: string, updates: Partial<Category>): Promise<Category | undefined>;
  deleteCategory(id: string): Promise<boolean>;

  getSuppliers(): Promise<Supplier[]>;
  createSupplier(supplier: Supplier): Promise<Supplier>;
  updateSupplier(id: string, updates: Partial<Supplier>): Promise<Supplier | undefined>;
  deleteSupplier(id: string): Promise<boolean>;

  getLocations(): Promise<Location[]>;
  createLocation(location: Location): Promise<Location>;
  updateLocation(id: string, updates: Partial<Location>): Promise<Location | undefined>;
  deleteLocation(id: string): Promise<boolean>;

  getMovements(): Promise<StockMovement[]>;
  createMovement(movement: StockMovement): Promise<StockMovement>;

  getPurchaseOrders(): Promise<PurchaseOrder[]>;
  createPurchaseOrder(purchaseOrder: PurchaseOrder): Promise<PurchaseOrder>;
  updatePurchaseOrder(id: string, updates: Partial<PurchaseOrder>): Promise<PurchaseOrder | undefined>;
  deletePurchaseOrder(id: string): Promise<boolean>;

  getRequests(): Promise<InventoryRequest[]>;
  createRequest(request: InventoryRequest): Promise<InventoryRequest>;
  updateRequest(id: string, updates: Partial<InventoryRequest>): Promise<InventoryRequest | undefined>;

  getNotifications(): Promise<Notification[]>;
  markAsRead(id: string): Promise<void>;
  markAllAsRead(): Promise<void>;
}
