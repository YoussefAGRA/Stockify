import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { X, CheckCheck, Bell, Settings2 } from "lucide-react";
import { NotificationPreferences } from "./NotificationPreferences";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useNotifications, useMarkAsRead, useMarkAllAsRead, useDismissNotification } from "@/hooks/useNotifications";
import { NotificationIcon } from "./notification-icons";
import { cn } from "@/lib/utils";
import type { Notification, NotificationType } from "@/types/inventory";
import { useTranslation } from "react-i18next";

type FilterTab = "all" | "unread" | "stock" | "po" | "requests";

const TAB_FILTER: Record<FilterTab, (n: Notification) => boolean> = {
  all: () => true,
  unread: (n) => !n.isRead,
  stock: (n) => n.type === "low_stock" || n.type === "zero_stock",
  po: (n) => n.type === "po_reminder" || n.type === "po_overdue",
  requests: (n) => n.type === "request_update",
};

interface NotificationCenterProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenPrefs?: () => void;
}

export function NotificationCenter({ open, onOpenChange, onOpenPrefs }: NotificationCenterProps) {
  const { t, i18n } = useTranslation("common");
  const [tab, setTab] = useState<FilterTab>("all");
  const { data: notifications } = useNotifications();
  const markAsRead = useMarkAsRead();
  const markAllAsRead = useMarkAllAsRead();
  const dismiss = useDismissNotification();
  const navigate = useNavigate();

  const filtered = notifications.filter(TAB_FILTER[tab]);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleClick = (n: Notification) => {
    if (!n.isRead) markAsRead(n.id);
    if (n.link) {
      onOpenChange(false);
      navigate({ to: n.link as "/app/dashboard" });
    }
  };

  return (
    <>
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={i18n.dir() === "rtl" ? "left" : "right"} className="flex w-full flex-col p-0 sm:w-[400px]" aria-describedby={undefined}>
        <SheetHeader className="border-b border-border px-4 py-3">
          <div className="flex items-center justify-between">
            <SheetTitle className="text-base">
              {t("navigation.notifications")}
              {unreadCount > 0 && (
                <span className="ms-2 rounded-full bg-destructive px-2 py-0.5 font-mono text-xs text-destructive-foreground">
                  {unreadCount}
                </span>
              )}
            </SheetTitle>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <Button variant="ghost" size="sm" className="text-xs" onClick={markAllAsRead}>
                  <CheckCheck className="me-1 h-3.5 w-3.5" />
                  {t("navigation.markAllRead")}
                </Button>
              )}
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onOpenPrefs?.()} aria-label={t("navigation.notificationSettings")}>
                <Settings2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </SheetHeader>

        <div className="border-b border-border px-4 py-2">
          <Tabs value={tab} onValueChange={(v) => setTab(v as FilterTab)}>
            <TabsList className="h-8 w-full">
              <TabsTrigger value="all" className="text-xs flex-1">{t("navigation.all")}</TabsTrigger>
              <TabsTrigger value="unread" className="text-xs flex-1">{t("navigation.unread")}</TabsTrigger>
              <TabsTrigger value="stock" className="text-xs flex-1">{t("navigation.stock")}</TabsTrigger>
              <TabsTrigger value="po" className="text-xs flex-1">PO</TabsTrigger>
              <TabsTrigger value="requests" className="text-xs flex-1">{t("navigation.requests")}</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <ScrollArea className="flex-1">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
              <Bell className="h-8 w-8" />
              <p className="text-sm">{t("navigation.noNotifications")}</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map((n) => (
                <NotificationItem
                  key={n.id}
                  notification={n}
                  onClick={() => handleClick(n)}
                  onDismiss={() => dismiss(n.id)}
                  dismissLabel={t("navigation.dismissNotification")}
                />
              ))}
            </div>
          )}
        </ScrollArea>
      </SheetContent>
    </Sheet>
    </>
  );
}

function NotificationItem({
  notification: n,
  onClick,
  onDismiss,
  dismissLabel,
}: {
  notification: Notification;
  onClick: () => void;
  onDismiss: () => void;
  dismissLabel: string;
}) {
  return (
    <div
      className={cn(
        "group relative flex cursor-pointer gap-3 px-4 py-3 transition-colors hover:bg-muted/50",
        !n.isRead && "bg-primary/5",
      )}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && onClick()}
    >
      {/* Unread dot */}
      {!n.isRead && (
        <span className="absolute start-1.5 top-5 h-2 w-2 rounded-full bg-primary" />
      )}

      <NotificationIcon type={n.type} />

      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-tight">{n.title}</p>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.message}</p>
        <p className="mt-1 text-[10px] text-muted-foreground">
          {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
        </p>
      </div>

      <button
        type="button"
        className="shrink-0 self-start rounded p-1 opacity-0 transition-opacity hover:bg-muted group-hover:opacity-100"
        onClick={(e) => { e.stopPropagation(); onDismiss(); }}
        aria-label={dismissLabel}
      >
        <X className="h-3.5 w-3.5 text-muted-foreground" />
      </button>
    </div>
  );
}
