import type { Notification } from "@/types/inventory";

export interface SupabaseNotificationRow {
  id: string;
  type: Notification["type"];
  title: string;
  message: string;
  is_read: boolean;
  link: string | null;
  reference_id: string | null;
  created_at: string;
}

export function mapNotificationToSupabase(notification: Notification): SupabaseNotificationRow {
  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    message: notification.message,
    is_read: notification.isRead,
    link: notification.link,
    reference_id: notification.referenceId,
    created_at: notification.createdAt,
  };
}

export function mapNotificationFromSupabase(row: SupabaseNotificationRow): Notification {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    message: row.message,
    isRead: row.is_read,
    link: row.link,
    referenceId: row.reference_id,
    createdAt: row.created_at,
  };
}
