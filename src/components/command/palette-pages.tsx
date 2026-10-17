import {
  LayoutDashboard,
  Package,
  ArrowRightLeft,
  Truck,
  ShoppingCart,
  ClipboardList,
  MapPin,
  Settings,
  BarChart3,
  Sparkles,
  HelpCircle,
} from "lucide-react";

export interface PageDef {
  labelKey: string;
  path: string;
  icon: React.ReactNode;
}

export const PAGES: PageDef[] = [
  { labelKey: "dashboard", path: "/app/dashboard", icon: <LayoutDashboard className="h-4 w-4" /> },
  { labelKey: "catalog", path: "/app/catalog", icon: <Package className="h-4 w-4" /> },
  { labelKey: "movements", path: "/app/movements", icon: <ArrowRightLeft className="h-4 w-4" /> },
  { labelKey: "locations", path: "/app/locations", icon: <MapPin className="h-4 w-4" /> },
  { labelKey: "suppliers", path: "/app/suppliers", icon: <Truck className="h-4 w-4" /> },
  { labelKey: "purchaseOrders", path: "/app/purchase-orders", icon: <ShoppingCart className="h-4 w-4" /> },
  { labelKey: "requests", path: "/app/requests", icon: <ClipboardList className="h-4 w-4" /> },
  { labelKey: "analytics", path: "/app/analytics", icon: <BarChart3 className="h-4 w-4" /> },
  { labelKey: "aiInsights", path: "/app/ai-insights", icon: <Sparkles className="h-4 w-4" /> },
  { labelKey: "settings", path: "/app/settings", icon: <Settings className="h-4 w-4" /> },
  { labelKey: "help", path: "/app/help", icon: <HelpCircle className="h-4 w-4" /> },
];
