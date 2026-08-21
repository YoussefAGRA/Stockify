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
import { supabaseRepository } from "@/lib/repository";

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
  return useSupplierMutation<Item>((data) => {
    return supabaseRepository.createItem(data).then((result) => {
      notifyItemsChanged();
      return result;
    });
  });
}

export function useUpdateItem() {
  return useSupplierMutation<{ id: string; updates: Partial<Item> }>(({ id, updates }) => {
    return supabaseRepository.updateItem(id, updates).then((result) => {
      if (result) {
        notifyItemsChanged();
      }
      return result;
    });
  });
}

export function useDeleteItem() {
  return useSupplierMutation<string>((id) => {
    return supabaseRepository.deleteItem(id).then((result) => {
      if (result) {
        notifyItemsChanged();
      }
      return result;
    });
  });
}

export function useCreateMovement() {
  return useDemoMutation<StockMovement>((store, data) => {
    store.createMovement(data);
    generateStockAlerts(store);
  });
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

function useSupplierMutation<TData>(
  handler: (data: TData) => Promise<unknown>,
): MutationResult<TData> {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const mutate = useCallback(
    (data: TData, opts?: { onSuccess?: () => void; onError?: (e: Error) => void }) => {
      setIsLoading(true);
      handler(data)
        .then(() => {
          setError(null);
          notifySuppliersChanged();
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
    [handler],
  );

  return { mutate, isLoading, error };
}

export function useCreateSupplier() {
  return useSupplierMutation<Supplier>((data) => supabaseRepository.createSupplier(data));
}

export function useUpdateSupplier() {
  return useSupplierMutation<{ id: string; updates: Partial<Supplier> }>(({ id, updates }) =>
    supabaseRepository.updateSupplier(id, updates),
  );
}

export function useDeleteSupplier() {
  return useSupplierMutation<string>((id) => supabaseRepository.deleteSupplier(id));
}

export function useCreateRequest() {
  return useDemoMutation<InventoryRequest>((store, data) => store.createRequest(data));
}

export function useUpdateRequest() {
  return useDemoMutation<{ id: string; updates: Partial<InventoryRequest> }>((store, { id, updates }) =>
    store.updateRequest(id, updates),
  );
}

export function useCreateLocation() {
  return useDemoMutation<Location>((store, data) => store.createLocation(data));
}

export function useUpdateLocation() {
  return useDemoMutation<{ id: string; updates: Partial<Location> }>((store, { id, updates }) =>
    store.updateLocation(id, updates),
  );
}

export function useDeleteLocation() {
  return useDemoMutation<string>((store, id) => store.deleteLocation(id));
}

// ─── Category mutations ─────────────────────────────────
function notifyCategoriesChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("inventory:categories:changed"));
  }
}

export function useCreateCategory() {
  return useSupplierMutation<import("@/types/inventory").CreateCategoryInput>((data) => {
    return supabaseRepository.createCategory(data).then((result) => {
      notifyCategoriesChanged();
      return result;
    });
  });
}

export function useUpdateCategory() {
  return useSupplierMutation<{ id: string; updates: Partial<import("@/types/inventory").Category> }>(({ id, updates }) => {
    return supabaseRepository.updateCategory(id, updates).then((result) => {
      if (result) {
        notifyCategoriesChanged();
      }
      return result;
    });
  });
}

export function useDeleteCategory() {
  return useSupplierMutation<string>((id) => {
    return supabaseRepository.deleteCategory(id).then((result) => {
      if (result) {
        notifyCategoriesChanged();
      }
      return result;
    });
  });
}
