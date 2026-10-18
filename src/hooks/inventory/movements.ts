import { useEffect, useMemo, useState } from "react";
import { useDemo } from "@/hooks/useDemo";
import type { StockMovement } from "@/types/inventory";
import { useOrganizationRepository } from "@/hooks/useOrganizationRepository";
import { requireRepository, type QueryResult } from "./shared";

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
