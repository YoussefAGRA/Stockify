import { useCallback, useState } from "react";
import { useDemo } from "@/hooks/useDemo";
import type {
  Item,
  Supplier,
  Location,
  StockMovement,
  PurchaseOrder,
  InventoryRequest,
} from "@/types/inventory";
import type { DemoStore } from "@/lib/demo-store";
import { generateStockAlerts } from "@/lib/notification-generators";
import type { SupabaseRepository } from "@/lib/repository";
import { MissingOrganizationError } from "@/lib/supabase/tenantTable";
import { useOrganizationRepository } from "@/hooks/useOrganizationRepository";

interface MutationResult<TData> {
  mutate: (data: TData, opts?: { onSuccess?: () => void; onError?: (e: Error) => void }) => void;
  isLoading: boolean;
  error: Error | null;
}

function useDemoMutation<TData>(
  handler: (store: DemoStore, data: TData) => void,
): MutationResult<TData> {
  const { isDemo, demoStore, bumpVersion } = useDemo();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const mutate = useCallback(
    (data: TData, opts?: { onSuccess?: () => void; onError?: (e: Error) => void }) => {
      if (!isDemo || !demoStore) {
        opts?.onError?.(new Error("Not in demo mode"));
        return;
      }
      setIsLoading(true);
      try {
        handler(demoStore, data);
        bumpVersion();
        setError(null);
        opts?.onSuccess?.();
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        setError(err);
        opts?.onError?.(err);
      } finally {
        setIsLoading(false);
      }
    },
    [isDemo, demoStore, handler, bumpVersion],
  );

  return { mutate, isLoading, error };
}

function notifyItemsChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("inventory:items:changed"));
  }
}

export function useCreateItem() {
  return useRepositoryMutation<Item>(
    (store, data) => store.createItem(data),
    (repo, data) => repo.createItem(data),
    notifyItemsChanged,
  );
}

export function useUpdateItem() {
  return useRepositoryMutation<{ id: string; updates: Partial<Item> }>(
    (store, { id, updates }) => store.updateItem(id, updates),
    (repo, { id, updates }) => repo.updateItem(id, updates),
    notifyItemsChanged,
  );
}

export function useDeleteItem() {
  return useRepositoryMutation<string>(
    (store, id) => store.deleteItem(id),
    (repo, id) => repo.deleteItem(id),
    notifyItemsChanged,
  );
}

export function useCreateMovement() {
  return useRepositoryMutation<StockMovement>(
    (store, data) => {
      store.createMovement(data);
      generateStockAlerts(store);
    },
    (repo, data) => repo.createMovement(data),
    notifyItemsChanged,
  );
}

export function useCreatePurchaseOrder() {
  return useDemoMutation<PurchaseOrder>((store, data) => store.createPurchaseOrder(data));
}

export function useUpdatePurchaseOrder() {
  return useDemoMutation<{ id: string; updates: Partial<PurchaseOrder> }>((store, { id, updates }) =>
    store.updatePurchaseOrder(id, updates),
  );
}

export function useDeletePurchaseOrder() {
  return useDemoMutation<string>((store, id) => store.deletePurchaseOrder(id));
}

function notifySuppliersChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("inventory:suppliers:changed"));
  }
}

function useRepositoryMutation<TData>(
  demoHandler: (store: DemoStore, data: TData) => unknown,
  remoteHandler: (repository: SupabaseRepository, data: TData) => Promise<unknown>,
  notifyChanged: () => void,
): MutationResult<TData> {
  const { isDemo, demoStore, bumpVersion } = useDemo();
  const repository = useOrganizationRepository();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const mutate = useCallback(
    (data: TData, opts?: { onSuccess?: () => void; onError?: (e: Error) => void }) => {
      setIsLoading(true);
      const operation = isDemo
        ? Promise.resolve().then(() => {
            if (!demoStore) throw new Error("Demo store is unavailable");
            const result = demoHandler(demoStore, data);
            bumpVersion();
            return result;
          })
        : Promise.resolve().then(() => {
            if (!repository) throw new MissingOrganizationError();
            return remoteHandler(repository, data);
          });

      operation
        .then(() => {
          setError(null);
          notifyChanged();
          opts?.onSuccess?.();
        })
        .catch((e) => {
          const err = e instanceof Error ? e : new Error(String(e));
          setError(err);
          opts?.onError?.(err);
        })
        .finally(() => {
          setIsLoading(false);
        });
    },
    [bumpVersion, demoHandler, demoStore, isDemo, notifyChanged, remoteHandler, repository],
  );

  return { mutate, isLoading, error };
}

export function useCreateSupplier() {
  return useRepositoryMutation<Supplier>(
    (store, data) => store.createSupplier(data),
    (repo, data) => repo.createSupplier(data),
    notifySuppliersChanged,
  );
}

export function useUpdateSupplier() {
  return useRepositoryMutation<{ id: string; updates: Partial<Supplier> }>(
    (store, { id, updates }) => store.updateSupplier(id, updates),
    (repo, { id, updates }) => repo.updateSupplier(id, updates),
    notifySuppliersChanged,
  );
}

export function useDeleteSupplier() {
  return useRepositoryMutation<string>(
    (store, id) => store.deleteSupplier(id),
    (repo, id) => repo.deleteSupplier(id),
    notifySuppliersChanged,
  );
}

export function useCreateRequest() {
  return useDemoMutation<InventoryRequest>((store, data) => store.createRequest(data));
}

export function useUpdateRequest() {
  return useDemoMutation<{ id: string; updates: Partial<InventoryRequest> }>((store, { id, updates }) =>
    store.updateRequest(id, updates),
  );
}

// ─── Location mutations ─────────────────────────────────
function notifyLocationsChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("inventory:locations:changed"));
  }
}

export function useCreateLocation() {
  return useRepositoryMutation<Location>(
    (store, data) => store.createLocation(data),
    (repo, data) => repo.createLocation(data),
    notifyLocationsChanged,
  );
}

export function useUpdateLocation() {
  return useRepositoryMutation<{ id: string; updates: Partial<Location> }>(
    (store, { id, updates }) => store.updateLocation(id, updates),
    (repo, { id, updates }) => repo.updateLocation(id, updates),
    notifyLocationsChanged,
  );
}

export function useDeleteLocation() {
  return useRepositoryMutation<string>(
    (store, id) => store.deleteLocation(id),
    (repo, id) => repo.deleteLocation(id),
    () => {
      // The database detaches items (ON DELETE SET NULL), so items reload too.
      notifyLocationsChanged();
      notifyItemsChanged();
    },
  );
}

// ─── Category mutations ─────────────────────────────────
function notifyCategoriesChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("inventory:categories:changed"));
  }
}

export function useCreateCategory() {
  return useRepositoryMutation<import("@/types/inventory").CreateCategoryInput>(
    (store, data) => store.createCategory({
      ...data,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    }),
    (repo, data) => repo.createCategory(data),
    notifyCategoriesChanged,
  );
}

export function useUpdateCategory() {
  return useRepositoryMutation<{ id: string; updates: Partial<import("@/types/inventory").Category> }>(
    (store, { id, updates }) => store.updateCategory(id, updates),
    (repo, { id, updates }) => repo.updateCategory(id, updates),
    notifyCategoriesChanged,
  );
}

export function useDeleteCategory() {
  return useRepositoryMutation<string>(
    (store, id) => store.deleteCategory(id),
    (repo, id) => repo.deleteCategory(id),
    notifyCategoriesChanged,
  );
}
