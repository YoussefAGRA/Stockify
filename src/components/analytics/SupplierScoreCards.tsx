import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/EmptyState";
import { Package, Clock, CheckCircle, Target } from "lucide-react";
import type { PurchaseOrder, Supplier } from "@/types/inventory";
import { computeSupplierMetrics } from "@/lib/analytics/supplier-metrics";

interface Props {
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
}

function rateColor(rate: number) {
  if (rate >= 90) return "text-green-600 dark:text-green-400";
  if (rate >= 70) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

export function SupplierScoreCards({ suppliers, purchaseOrders }: Props) {
  const metrics = useMemo(
    () => computeSupplierMetrics(suppliers, purchaseOrders),
    [suppliers, purchaseOrders],
  );

  if (metrics.length === 0) {
    return <EmptyState icon={Package} title="No supplier data" description="No suppliers have purchase orders yet." />;
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {metrics.map((m) => (
        <Card key={m.supplier.id}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">{m.supplier.name}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-muted-foreground"><Package className="h-3.5 w-3.5" /> Total POs</span>
              <span className="font-medium">{m.totalPOs}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-muted-foreground"><Clock className="h-3.5 w-3.5" /> Avg Lead Time</span>
              <span className="font-medium">{m.avgLeadTime}d</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-muted-foreground"><CheckCircle className="h-3.5 w-3.5" /> On-Time Rate</span>
              <span className={`font-medium ${rateColor(m.onTimeRate)}`}>{m.onTimeRate}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-muted-foreground"><Target className="h-3.5 w-3.5" /> Fulfillment</span>
              <span className={`font-medium ${rateColor(m.fulfillmentAccuracy)}`}>{m.fulfillmentAccuracy}%</span>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
