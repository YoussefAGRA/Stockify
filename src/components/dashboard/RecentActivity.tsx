import { Link } from "@tanstack/react-router";
import { useMovements, useItems } from "@/hooks/useInventoryData";
import { ActivityItem } from "./ActivityItem";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/page-header";

export function RecentActivity() {
  const { data: movements } = useMovements(20);
  const { data: items } = useItems();

  const itemMap = new Map(items.map((i) => [i.id, i.name]));

  return (
    <Card className="h-full">
      <CardHeader className="pb-4">
        <SectionHeader
          title="Recent activity"
          action={<Link to="/app/movements" search={{ item: undefined }} className="text-sm font-medium text-primary hover:underline">View all</Link>}
        />
      </CardHeader>

      <CardContent>
        {movements.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No recent activity</p>
        ) : (
          <div className="max-h-96 divide-y divide-border overflow-y-auto">
            {movements.map((m) => <ActivityItem key={m.id} movement={m} itemName={itemMap.get(m.itemId)} />)}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
