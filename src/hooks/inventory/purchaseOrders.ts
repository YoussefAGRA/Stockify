import { useDemo } from "@/hooks/useDemo";
import type { PurchaseOrder } from "@/types/inventory";
import { type QueryResult } from "./shared";

export function usePurchaseOrders(): QueryResult<PurchaseOrder[]> {
  const { isDemo, demoStore, version } = useDemo();
  void version;
  if (isDemo && demoStore) return { data: [...demoStore.getPurchaseOrders()], isLoading: false, error: null };
  return { data: [] as PurchaseOrder[], isLoading: false, error: null };
}
