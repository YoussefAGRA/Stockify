import { OrderStatus, type PurchaseOrder, type Supplier } from "@/types/inventory";

export interface SupplierMetrics {
  supplier: Supplier;
  totalPOs: number;
  avgLeadTime: number;
  onTimeRate: number;
  fulfillmentAccuracy: number;
}

export function computeSupplierMetrics(
  suppliers: Supplier[],
  purchaseOrders: PurchaseOrder[],
): SupplierMetrics[] {
  return suppliers
    .map((supplier) => {
      const supplierPOs = purchaseOrders.filter((purchaseOrder) => purchaseOrder.supplierId === supplier.id);
      if (supplierPOs.length === 0) return null;

      const receivedPOs = supplierPOs.filter(
        (purchaseOrder) =>
          purchaseOrder.status === OrderStatus.Received || purchaseOrder.status === OrderStatus.Partial,
      );
      const leadTimes = receivedPOs.map((purchaseOrder) => {
        const created = new Date(purchaseOrder.createdAt).getTime();
        const updated = new Date(purchaseOrder.updatedAt).getTime();
        return Math.max(1, Math.round((updated - created) / 86_400_000));
      });
      const avgLeadTime = leadTimes.length
        ? Math.round(leadTimes.reduce((sum, leadTime) => sum + leadTime, 0) / leadTimes.length)
        : 0;

      const withExpectedDelivery = receivedPOs.filter((purchaseOrder) => purchaseOrder.expectedDelivery);
      const onTime = withExpectedDelivery.filter(
        (purchaseOrder) => new Date(purchaseOrder.updatedAt) <= new Date(purchaseOrder.expectedDelivery!),
      );
      const onTimeRate = withExpectedDelivery.length
        ? Math.round((onTime.length / withExpectedDelivery.length) * 100)
        : 100;

      let totalLines = 0;
      let accurateLines = 0;
      receivedPOs.forEach((purchaseOrder) => {
        purchaseOrder.items.forEach((lineItem) => {
          totalLines += 1;
          if (lineItem.quantityReceived >= lineItem.quantityOrdered) accurateLines += 1;
        });
      });

      return {
        supplier,
        totalPOs: supplierPOs.length,
        avgLeadTime,
        onTimeRate,
        fulfillmentAccuracy: totalLines ? Math.round((accurateLines / totalLines) * 100) : 100,
      };
    })
    .filter((metrics): metrics is SupplierMetrics => metrics !== null);
}
