// Read hooks for inventory data, one module per domain under ./inventory.
// This barrel keeps the existing `@/hooks/useInventoryData` import path stable.
export { useItems, useItemById, useStockSummary } from "./inventory/items";
export { useCategories } from "./inventory/categories";
export { useSuppliers } from "./inventory/suppliers";
export { useLocations } from "./inventory/locations";
export { useMovements } from "./inventory/movements";
export { usePurchaseOrders } from "./inventory/purchaseOrders";
export { useRequests } from "./inventory/requests";
