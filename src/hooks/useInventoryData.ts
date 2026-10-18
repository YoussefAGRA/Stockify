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
import type { SupabaseRepository } from "@/lib/repository";
import { MissingOrganizationError } from "@/lib/supabase/tenantTable";
import { useOrganizationRepository } from "@/hooks/useOrganizationRepository";

function requireRepository(repository: SupabaseRepository | null): SupabaseRepository {
  if (!repository) throw new MissingOrganizationError();
  return repository;
}

interface QueryResult<T> {
  data: T;
  isLoading: boolean;
  error: Error | null;
}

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

export function useCategories(): QueryResult<Category[]> {
  const { isDemo, demoStore, version } = useDemo();
  const repository = useOrganizationRepository();
  const [data, setData] = useState<Category[]>([]);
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
        const result = isDemo && demoStore
          ? demoStore.getCategories()
          : await requireRepository(repository).getCategories();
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
  }, [isDemo, demoStore, refreshKey, version, repository]);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
}

export function useSuppliers(): QueryResult<Supplier[]> {
  const { isDemo, demoStore, version } = useDemo();
  const repository = useOrganizationRepository();
  const [data, setData] = useState<Supplier[]>([]);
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
        const result = isDemo && demoStore
          ? demoStore.getSuppliers()
          : await requireRepository(repository).getSuppliers();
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
  }, [demoStore, isDemo, refreshKey, version, repository]);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
}

export function useLocations(): QueryResult<Location[]> {
  const { isDemo, demoStore, version } = useDemo();
  const repository = useOrganizationRepository();
  const [data, setData] = useState<Location[]>([]);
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
        const result = isDemo && demoStore
          ? [...demoStore.getLocations()]
          : await requireRepository(repository).getLocations();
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
    window.addEventListener("inventory:locations:changed", handleRefresh);

    return () => {
      cancelled = true;
      window.removeEventListener("inventory:locations:changed", handleRefresh);
    };
  }, [demoStore, isDemo, refreshKey, version, repository]);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
}

export function useMovements(limit?: number): QueryResult<StockMovement[]> {
  const { isDemo, demoStore, version } = useDemo();
  const repository = useOrganizationRepository();
  const [data, setData] = useState<StockMovement[]>([]);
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
        const result = isDemo && demoStore
          ? demoStore.getMovements()
          : await requireRepository(repository).getMovements();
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
  }, [demoStore, isDemo, limit, refreshKey, version, repository]);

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

export function usePurchaseOrders(): QueryResult<PurchaseOrder[]> {
  const { isDemo, demoStore, version } = useDemo();
  void version;
  if (isDemo && demoStore) return { data: [...demoStore.getPurchaseOrders()], isLoading: false, error: null };
  return { data: [] as PurchaseOrder[], isLoading: false, error: null };
}

export function useRequests(): QueryResult<InventoryRequest[]> {
  const { isDemo, demoStore, version } = useDemo();
  void version;
  if (isDemo && demoStore) return { data: [...demoStore.getRequests()], isLoading: false, error: null };
  return { data: [] as InventoryRequest[], isLoading: false, error: null };
}
