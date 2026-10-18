import type { InventoryRequest } from "@/types/inventory";

export interface SupabaseInventoryRequestRow {
  id: string;
  request_number: string;
  title: string;
  status: InventoryRequest["status"];
  priority: InventoryRequest["priority"];
  requested_by: string;
  approved_by: string | null;
  reason: string;
  decline_reason: string | null;
  created_at: string;
  updated_at: string;
}

export function mapRequestToSupabase(request: InventoryRequest): SupabaseInventoryRequestRow {
  return {
    id: request.id,
    request_number: request.requestNumber,
    title: request.title,
    status: request.status,
    priority: request.priority,
    requested_by: request.requestedBy,
    approved_by: request.approvedBy,
    reason: request.reason,
    decline_reason: request.declineReason ?? null,
    created_at: request.createdAt,
    updated_at: request.updatedAt,
  };
}

export function mapRequestFromSupabase(row: SupabaseInventoryRequestRow): InventoryRequest {
  return {
    id: row.id,
    requestNumber: row.request_number,
    title: row.title,
    status: row.status,
    priority: row.priority,
    items: [],
    requestedBy: row.requested_by,
    approvedBy: row.approved_by,
    reason: row.reason,
    declineReason: row.decline_reason ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
