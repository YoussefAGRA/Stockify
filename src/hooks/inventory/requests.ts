import { useDemo } from "@/hooks/useDemo";
import type { InventoryRequest } from "@/types/inventory";
import { type QueryResult } from "./shared";

export function useRequests(): QueryResult<InventoryRequest[]> {
  const { isDemo, demoStore, version } = useDemo();
  void version;
  if (isDemo && demoStore) return { data: [...demoStore.getRequests()], isLoading: false, error: null };
  return { data: [] as InventoryRequest[], isLoading: false, error: null };
}
