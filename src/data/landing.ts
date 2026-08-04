import { 
  Activity, MapPin, BellRing, ShieldCheck, 
  BarChart3, Truck, ShoppingCart, Globe, TrendingUp, Users,
  Store, Warehouse, Factory, ShoppingBag, SendToBack,
  UserPlus, PackagePlus, LineChart
} from "lucide-react";
import uiDashboard from "@/assets/mockup-dashboard.png";
import uiCatalog from "@/assets/mockup-catalog.png";
import uiAnalytics from "@/assets/mockup-analytics.png";

export const keyBenefits = [
  { id: "realTime", icon: Activity },
  { id: "multiLocation", icon: MapPin },
  { id: "alerts", icon: BellRing },
  { id: "roles", icon: ShieldCheck },
];

export const problemsSolved = [
  { id: "spread" },
  { id: "stockouts" },
  { id: "slow" },
  { id: "visibility" },
];

export const mainFeatures = [
  { id: "tracking", icon: BarChart3, link: "#" },
  { id: "suppliers", icon: Truck, link: "#" },
  { id: "purchaseOrders", icon: ShoppingCart, link: "#" },
  { id: "multiLocation", icon: Globe, link: "#" },
  { id: "analytics", icon: TrendingUp, link: "#" },
  { id: "team", icon: Users, link: "#" },
];

export const showcaseModules = [
  { id: "dashboard", image: uiDashboard },
  { id: "catalog", image: uiCatalog },
  { id: "suppliers", image: uiDashboard },
  { id: "purchaseOrders", image: uiDashboard },
  { id: "analytics", image: uiAnalytics },
];

export const useCasesData = [
  { id: "retail", icon: Store },
  { id: "warehouses", icon: Warehouse },
  { id: "manufacturers", icon: Factory },
  { id: "ecommerce", icon: ShoppingBag },
  { id: "distributors", icon: SendToBack },
];

export const howItWorksSteps = [
  { id: "step1", icon: UserPlus },
  { id: "step2", icon: PackagePlus },
  { id: "step3", icon: Users },
  { id: "step4", icon: LineChart },
];

export const pricingTiers = [
  { id: "starter", popular: false, featuresCount: 4 },
  { id: "growth", popular: true, featuresCount: 6 },
  { id: "business", popular: false, featuresCount: 5 },
];

export const faqsData = [
  { id: "q1" },
  { id: "q2" },
  { id: "q3" },
  { id: "q4" },
  { id: "q5" },
  { id: "q6" },
  { id: "q7" },
  { id: "q8" },
];

export const footerNavigation = {
  product: [
    { id: "features", href: "#features", disabled: false },
    { id: "demo", href: "#", disabled: false },
    { id: "pricing", href: "#pricing", disabled: false },
    { id: "roadmap", href: "#", disabled: true },
  ],
  solutions: [
    { id: "retail", href: "#", disabled: true },
    { id: "warehouses", href: "#", disabled: true },
    { id: "ecommerce", href: "#", disabled: true },
    { id: "manufacturing", href: "#", disabled: true },
  ],
  resources: [
    { id: "documentation", href: "#", disabled: true },
    { id: "helpCenter", href: "#", disabled: true },
    { id: "contact", href: "#", disabled: true },
    { id: "status", href: "#", disabled: true },
  ],
  company: [
    { id: "about", href: "#", disabled: true },
    { id: "careers", href: "#", disabled: true },
    { id: "security", href: "#", disabled: true },
  ],
  legal: [
    { id: "privacyPolicy", href: "#", disabled: true },
    { id: "termsOfService", href: "#", disabled: true },
    { id: "cookiePolicy", href: "#", disabled: true },
  ],
};
