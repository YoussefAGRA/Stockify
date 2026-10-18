import { useEffect, useMemo, useState } from "react";
import { useDemo } from "@/hooks/useDemo";
import type { Location } from "@/types/inventory";
import { useOrganizationRepository } from "@/hooks/useOrganizationRepository";
import { requireRepository, type QueryResult } from "./shared";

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
