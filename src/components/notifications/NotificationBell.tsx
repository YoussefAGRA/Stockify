import { Bell } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { useUnreadCount } from "@/hooks/useNotifications";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";

interface NotificationBellProps {
  onClick: () => void;
}

export function NotificationBell({ onClick }: NotificationBellProps) {
  const { t } = useTranslation("common");
  const count = useUnreadCount();
  const displayCount = count > 99 ? "99+" : count;

  return (
    <IconButton
      variant="ghost"
      className="relative shrink-0"
      onClick={onClick}
      label={count > 0 ? t("navigation.unreadNotifications", { count }) : t("navigation.notifications")}
    >
      <Bell className={cn("h-4 w-4", count > 0 && "animate-[shake_0.5s_ease-in-out]")} />
      {count > 0 && (
        <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 font-mono text-xs font-bold text-destructive-foreground">
          {displayCount}
        </span>
      )}
    </IconButton>
  );
}
