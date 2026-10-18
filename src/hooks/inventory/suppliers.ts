import { useEffect, useMemo, useState } from "react";
import { useDemo } from "@/hooks/useDemo";
import type { Supplier } from "@/types/inventory";
import { useOrganizationRepository } from "@/hooks/useOrganizationRepository";
import { requireRepository, type QueryResult } from "./shared";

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
