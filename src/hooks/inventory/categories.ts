import { useEffect, useMemo, useState } from "react";
import { useDemo } from "@/hooks/useDemo";
import type { Category } from "@/types/inventory";
import { useOrganizationRepository } from "@/hooks/useOrganizationRepository";
import { requireRepository, type QueryResult } from "./shared";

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
