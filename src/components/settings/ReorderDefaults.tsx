import { useState, useEffect } from "react";
import { toast } from "sonner";
import { useDemo } from "@/hooks/useDemo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const FACTORY = { reorderPoint: 10, leadTimeDays: 7, safetyMultiplier: 1.5, orderQuantity: 25 };

export function ReorderDefaults() {
  const { demoStore, bumpVersion } = useDemo();
  const stored = demoStore?.getReorderDefaults() ?? FACTORY;
  const { leadTimeDays, orderQuantity, reorderPoint, safetyMultiplier } = stored;

  const [values, setValues] = useState(stored);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setValues({ leadTimeDays, orderQuantity, reorderPoint, safetyMultiplier });
  }, [leadTimeDays, orderQuantity, reorderPoint, safetyMultiplier]);

  const set = (key: keyof typeof values, v: string) => {
    setValues((prev) => ({ ...prev, [key]: Number(v) || 0 }));
  };

  const handleSave = () => {
    if (values.reorderPoint < 0 || values.leadTimeDays < 1 || values.safetyMultiplier < 1 || values.orderQuantity < 1) {
      toast.error("Please fix validation errors"); return;
    }
    setSaving(true);
    demoStore?.setReorderDefaults(values);
    bumpVersion();
    setTimeout(() => { setSaving(false); toast.success("Reorder defaults saved"); }, 300);
  };

  const handleReset = () => {
    setValues(FACTORY);
    demoStore?.setReorderDefaults(FACTORY);
    bumpVersion();
    toast.success("Defaults restored");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reorder Defaults</CardTitle>
        <CardDescription>Global defaults applied to new items unless overridden.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="default-reorder-point">Default Reorder Point</FieldLabel>
            <Input id="default-reorder-point" type="number" min={0} value={values.reorderPoint} onChange={(e) => set("reorderPoint", e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="default-lead-time">Default Lead Time (days)</FieldLabel>
            <Input id="default-lead-time" type="number" min={1} value={values.leadTimeDays} onChange={(e) => set("leadTimeDays", e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="safety-stock-multiplier">Safety Stock Multiplier</FieldLabel>
            <Input id="safety-stock-multiplier" type="number" min={1} step={0.1} value={values.safetyMultiplier} onChange={(e) => set("safetyMultiplier", e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="default-order-quantity">Default Order Quantity</FieldLabel>
            <Input id="default-order-quantity" type="number" min={1} value={values.orderQuantity} onChange={(e) => set("orderQuantity", e.target.value)} />
          </Field>
        </div>
        <div className="flex items-center gap-3 pt-2">
          <Button onClick={handleSave} loading={saving}>Save</Button>
          <Button variant="ghost" onClick={handleReset}>Reset to Defaults</Button>
        </div>
      </CardContent>
    </Card>
  );
}
