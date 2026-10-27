import { format } from "date-fns";
import { Mail } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { OrganizationInvitationSummary } from "@/lib/members";
import { MEMBER_ROLE_LABELS } from "./memberLabels";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : format(date, "MMM d, yyyy");
}

interface PendingInvitationsListProps {
  invitations: OrganizationInvitationSummary[];
  disabled: boolean;
  onRevoke: (invitation: OrganizationInvitationSummary) => void;
}

export function PendingInvitationsList({ invitations, disabled, onRevoke }: PendingInvitationsListProps) {
  return (
    <section aria-labelledby="pending-invitations-title" className="space-y-2">
      <h3 id="pending-invitations-title" className="text-sm font-medium text-foreground">
        Pending invitations ({invitations.length})
      </h3>
      {invitations.length === 0 ? (
        <p className="text-sm text-muted-foreground">No pending invitation.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border" data-testid="pending-invitations">
          {invitations.map((invitation) => (
            <li
              key={invitation.id}
              data-testid="pending-invitation-row"
              className="flex flex-wrap items-center justify-between gap-2 p-3"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Mail className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate text-sm font-medium">{invitation.email}</span>
                <Badge variant="outline" className="text-xs">
                  {MEMBER_ROLE_LABELS[invitation.role]}
                </Badge>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground">Expires {formatDate(invitation.expiresAt)}</span>
                <Button size="sm" variant="ghost" disabled={disabled} onClick={() => onRevoke(invitation)}>
                  Revoke
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
