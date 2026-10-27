import { useEffect, useMemo, useState } from "react";
import { useDemo } from "@/hooks/useDemo";
import type { Item } from "@/types/inventory";
import type { ItemFilters, StockSummary } from "@/lib/demo-store";
import { useOrganizationRepository } from "@/hooks/useOrganizationRepository";
import { requireRepository, type QueryResult } from "./shared";

export function useItems(filters?: ItemFilters): QueryResult<Item[]> {
  const { isDemo, demoStore, version } = useDemo();
  const repository = useOrganizationRepository();
  const [data, setData] = useState<Item[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const hasFilters = filters !== undefined;
  const categoryId = filters?.categoryId;
  const locationId = filters?.locationId;
  const search = filters?.search;
  const status = filters?.status;
  const supplierId = filters?.supplierId;
  const stableFilters = useMemo<ItemFilters | undefined>(() => {
    if (!hasFilters) return undefined;

    return {
      categoryId,
      supplierId,
      status,
      search,
      locationId,
    };
  }, [categoryId, hasFilters, locationId, search, status, supplierId]);

  useEffect(() => {
    void version;
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const result = isDemo && demoStore
          ? demoStore.getItems(stableFilters)
          : await requireRepository(repository).getItems(stableFilters);
        if (!cancelled) {
          setData(result);
          setIsLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error(String(err)));
          setData([]);
          setIsLoading(false);
        }
      }
    };

    const handleRefresh = () => {
      setRefreshKey((value) => value + 1);
    };

    load();
    window.addEventListener("inventory:items:changed", handleRefresh);

    return () => {
      cancelled = true;
      window.removeEventListener("inventory:items:changed", handleRefresh);
    };
  }, [demoStore, isDemo, refreshKey, stableFilters, version, repository]);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
}

export function useItemById(id: string): QueryResult<Item | undefined> {
  const { isDemo, demoStore, version } = useDemo();
  const repository = useOrganizationRepository();
  const [data, setData] = useState<Item | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    void version;
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const result = isDemo && demoStore
          ? demoStore.getItemById(id)
          : await requireRepository(repository).getItemById(id);
        if (!cancelled) {
          setData(result);
          setIsLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error(String(err)));
          setData(undefined);
          setIsLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [demoStore, id, isDemo, version, repository]);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
}

export function useStockSummary(): QueryResult<StockSummary> {
  const { isDemo, demoStore, version } = useDemo();
  const repository = useOrganizationRepository();
  const [data, setData] = useState<StockSummary>({ total: 0, inStock: 0, lowStock: 0, outOfStock: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    void version;
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const items = isDemo && demoStore
          ? demoStore.getItems()
          : await requireRepository(repository).getItems();
        if (!cancelled) {
          const summary = {
            total: items.length,
            inStock: items.filter((item) => item.currentStock > item.reorderPoint).length,
            lowStock: items.filter((item) => item.currentStock > 0 && item.currentStock <= item.reorderPoint).length,
            outOfStock: items.filter((item) => item.currentStock === 0).length,
          };
          setData(summary);
          setIsLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error(String(err)));
          setData({ total: 0, inStock: 0, lowStock: 0, outOfStock: 0 });
          setIsLoading(false);
        }
      }
    };

    const handleRefresh = () => {
      setRefreshKey((value) => value + 1);
    };

    load();
    window.addEventListener("inventory:items:changed", handleRefresh);

    return () => {
      cancelled = true;
      window.removeEventListener("inventory:items:changed", handleRefresh);
    };
  }, [demoStore, isDemo, refreshKey, version, repository]);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
}
