import { useEffect, useMemo, useState } from "react";
import { useDemo } from "@/hooks/useDemo";
import type {
  Item,
  Category,
  Supplier,
  Location,
  StockMovement,
  PurchaseOrder,
  InventoryRequest,
} from "@/types/inventory";
import type { ItemFilters, StockSummary } from "@/lib/demo-store";
import { supabaseRepository } from "@/lib/repository";

interface QueryResult<T> {
  data: T;
  isLoading: boolean;
  error: Error | null;
}

export function useItems(filters?: ItemFilters): QueryResult<Item[]> {
  const [data, setData] = useState<Item[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await supabaseRepository.getItems(filters);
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
  }, [filters?.categoryId, filters?.supplierId, filters?.status, filters?.search, filters?.locationId, refreshKey]);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
}

export function useItemById(id: string): QueryResult<Item | undefined> {
  const [data, setData] = useState<Item | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await supabaseRepository.getItemById(id);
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
  }, [id]);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
}

export function useCategories(): QueryResult<Category[]> {
  const { isDemo, demoStore } = useDemo();
  const [data, setData] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await supabaseRepository.getCategories();
        if (!cancelled) {
          setData(result);
          setIsLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          const errorObject = err instanceof Error ? err : new Error(String(err));
          setError(errorObject);
          setData(isDemo && demoStore ? demoStore.getCategories() : []);
          setIsLoading(false);
        }
      }
    };

    const handleRefresh = () => {
      setRefreshKey((value) => value + 1);
    };

    load();
    window.addEventListener("inventory:categories:changed", handleRefresh);

    return () => {
      cancelled = true;
      window.removeEventListener("inventory:categories:changed", handleRefresh);
    };
  }, [isDemo, demoStore, refreshKey]);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
}

export function useSuppliers(): QueryResult<Supplier[]> {
  const [data, setData] = useState<Supplier[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const result = await supabaseRepository.getSuppliers();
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
    window.addEventListener("inventory:suppliers:changed", handleRefresh);

    return () => {
      cancelled = true;
      window.removeEventListener("inventory:suppliers:changed", handleRefresh);
    };
  }, [refreshKey]);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
}

export function useLocations(): QueryResult<Location[]> {
  const { isDemo, demoStore, version } = useDemo();
  return useMemo(() => {
    if (isDemo && demoStore) return { data: demoStore.getLocations(), isLoading: false, error: null };
    return { data: [] as Location[], isLoading: false, error: null };
  }, [isDemo, demoStore, version]);
}

export function useMovements(limit?: number): QueryResult<StockMovement[]> {
  const [data, setData] = useState<StockMovement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await supabaseRepository.getMovements();
        if (!cancelled) {
          const ordered = [...result].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          setData(limit ? ordered.slice(0, limit) : ordered);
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
  }, [limit, refreshKey]);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
}

export function useStockSummary(): QueryResult<StockSummary> {
  const [data, setData] = useState<StockSummary>({ total: 0, inStock: 0, lowStock: 0, outOfStock: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const items = await supabaseRepository.getItems();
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
  }, [refreshKey]);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
}

export function usePurchaseOrders(): QueryResult<PurchaseOrder[]> {
  const { isDemo, demoStore, version } = useDemo();
  return useMemo(() => {
    if (isDemo && demoStore) return { data: [...demoStore.getPurchaseOrders()], isLoading: false, error: null };
    return { data: [] as PurchaseOrder[], isLoading: false, error: null };
  }, [isDemo, demoStore, version]);
}

export function useRequests(): QueryResult<InventoryRequest[]> {
  const { isDemo, demoStore, version } = useDemo();
  return useMemo(() => {
    if (isDemo && demoStore) return { data: [...demoStore.getRequests()], isLoading: false, error: null };
    return { data: [] as InventoryRequest[], isLoading: false, error: null };
  }, [isDemo, demoStore, version]);
}
