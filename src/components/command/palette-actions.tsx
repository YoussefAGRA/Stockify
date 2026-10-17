import {
  Plus,
  ArrowRightLeft,
  ShoppingCart,
  ClipboardList,
  Truck,
} from "lucide-react";
import type { useNavigate } from "@tanstack/react-router";
import type { usePermissions } from "@/hooks/usePermissions";

export interface ActionDef {
  id: string;
  labelKey: string;
  icon: React.ReactNode;
  shortcut?: string;
  action: (navigate: ReturnType<typeof useNavigate>) => void;
  permission?: Parameters<ReturnType<typeof usePermissions>["can"]>[0];
}

export const ACTIONS: ActionDef[] = [
  {
    id: "new-item",
    labelKey: "newItem",
    icon: <Plus className="h-4 w-4" />,
    shortcut: "N I",
    action: (nav) => nav({ to: "/app/catalog", search: { newItem: "true" } }),
    permission: "create_item",
  },
  {
    id: "new-movement",
    labelKey: "newMovement",
    icon: <ArrowRightLeft className="h-4 w-4" />,
    shortcut: "N M",
    action: (nav) => nav({ to: "/app/movements", search: { item: undefined, newMovement: "true" } }),
    permission: "log_movement",
  },
  {
    id: "new-purchase-order",
    labelKey: "newPurchaseOrder",
    icon: <ShoppingCart className="h-4 w-4" />,
    shortcut: "N P",
    action: (nav) => nav({ to: "/app/purchase-orders", search: { newPo: "true" } }),
    permission: "create_po",
  },
  {
    id: "new-request",
    labelKey: "newRequest",
    icon: <ClipboardList className="h-4 w-4" />,
    action: (nav) => nav({ to: "/app/requests", search: { request: undefined, newRequest: "true" } }),
    permission: "create_request",
  },
  {
    id: "new-supplier",
    labelKey: "newSupplier",
    icon: <Truck className="h-4 w-4" />,
    action: (nav) => nav({ to: "/app/suppliers", search: { newSupplier: "true" } }),
    permission: "manage_suppliers",
  },
];
