import { useState } from "react";
import { format } from "date-fns";
import { Building2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AsyncErrorState } from "@/components/shared/AsyncErrorState";
import { EmptyState } from "@/components/shared/EmptyState";
import { useAuth } from "@/hooks/useAuth";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";
import {
  isLastActiveAdmin,
  mapMemberError,
  type OrganizationInvitationSummary,
  type OrganizationMemberSummary,
} from "@/lib/members";
import type { UserRoleType } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { InviteMemberDialog } from "./InviteMemberDialog";
import { MemberRoleControl, MemberStatusControl } from "./MemberControls";
import { MEMBER_ROLE_LABELS } from "./memberLabels";
import { PendingInvitationsList } from "./PendingInvitationsList";

type PendingAction =
  | { kind: "role"; member: OrganizationMemberSummary; role: UserRoleType }
  | { kind: "deactivate"; member: OrganizationMemberSummary }
  | { kind: "reactivate"; member: OrganizationMemberSummary }
  | { kind: "revoke"; invitation: OrganizationInvitationSummary };

function describe(action: PendingAction): { title: string; description: string; confirm: string; success: string } {
  switch (action.kind) {
    case "role":
      return {
        title: "Change role?",
        description: `${action.member.email} will become ${MEMBER_ROLE_LABELS[action.role]}.`,
        confirm: "Change role",
        success: `Role of ${action.member.email} changed to ${MEMBER_ROLE_LABELS[action.role]}`,
      };
    case "deactivate":
      return {
        title: "Deactivate member?",
        description: `${action.member.email} loses access to this organization immediately. You can reactivate them later.`,
        confirm: "Deactivate",
        success: `${action.member.email} deactivated`,
      };
    case "reactivate":
      return {
        title: "Reactivate member?",
        description: `${action.member.email} regains access with the role ${MEMBER_ROLE_LABELS[action.member.role]}.`,
        confirm: "Reactivate",
        success: `${action.member.email} reactivated`,
      };
    case "revoke":
      return {
        title: "Revoke invitation?",
        description: `The link sent to ${action.invitation.email} will stop working.`,
        confirm: "Revoke",
        success: `Invitation for ${action.invitation.email} revoked`,
      };
  }
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : format(date, "MMM d, yyyy");
}

export function OrganizationMembersPanel() {
  const { user } = useAuth();
  const { organizationId, members, invitations, loading, error, reload, invite, revokeInvitation, changeRole, setStatus } =
    useOrganizationMembers();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);

  if (!organizationId) {
    return <EmptyState icon={Building2} title="No active organization" description="Select an organization to manage its members." />;
  }
  if (error) {
    return <AsyncErrorState error={error} onRetry={() => void reload()} title="Members could not be loaded" description={error.message} />;
  }
  if (loading && members.length === 0) {
    return (
      <div role="status" data-testid="members-loading" className="space-y-2">
        <span className="sr-only">Loading members…</span>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-12 animate-pulse rounded-md bg-muted" />
        ))}
      </div>
    );
  }

  const runAction = async () => {
    if (!pendingAction) return;
    const { success } = describe(pendingAction);
    setBusy(true);
    try {
      if (pendingAction.kind === "role") await changeRole(pendingAction.member.memberId, pendingAction.role);
      if (pendingAction.kind === "deactivate") await setStatus(pendingAction.member.memberId, "inactive");
      if (pendingAction.kind === "reactivate") await setStatus(pendingAction.member.memberId, "active");
      if (pendingAction.kind === "revoke") await revokeInvitation(pendingAction.invitation.id);
      toast.success(success);
    } catch (err) {
      toast.error(mapMemberError(err).message);
    } finally {
      setBusy(false);
      setPendingAction(null);
    }
  };

  const dialog = pendingAction ? describe(pendingAction) : null;

  return (
    <div className="space-y-6" data-testid="organization-members-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-foreground">Members ({members.length})</h3>
        <Button size="sm" onClick={() => setInviteOpen(true)} data-testid="invite-member-button">
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Invite member
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Member</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead className="w-[120px]">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((member) => {
              const isSelf = member.userId === user?.id;
              const lastAdmin = isLastActiveAdmin(member, members);
              return (
                <TableRow
                  key={member.memberId}
                  data-testid="member-row"
                  className={cn(member.status === "inactive" && "text-muted-foreground")}
                >
                  <TableCell>
                    <div className="font-medium">{member.fullName ?? member.email}</div>
                    {member.fullName && <div className="text-xs text-muted-foreground">{member.email}</div>}
                  </TableCell>
                  <TableCell>
                    <MemberRoleControl
                      member={member}
                      isSelf={isSelf}
                      isLastAdmin={lastAdmin}
                      disabled={busy}
                      onChangeRole={(role) => setPendingAction({ kind: "role", member, role })}
                    />
                  </TableCell>
                  <TableCell>
                    <Badge variant={member.status === "active" ? "default" : "secondary"} className="text-xs">
                      {member.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm">{formatDate(member.joinedAt)}</TableCell>
                  <TableCell>
                    <MemberStatusControl
                      member={member}
                      isSelf={isSelf}
                      isLastAdmin={lastAdmin}
                      disabled={busy}
                      onDeactivate={() => setPendingAction({ kind: "deactivate", member })}
                      onReactivate={() => setPendingAction({ kind: "reactivate", member })}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <PendingInvitationsList
        invitations={invitations}
        disabled={busy}
        onRevoke={(invitation) => setPendingAction({ kind: "revoke", invitation })}
      />

      <InviteMemberDialog open={inviteOpen} onOpenChange={setInviteOpen} onInvite={invite} />

      <AlertDialog open={pendingAction !== null} onOpenChange={(open) => !open && !busy && setPendingAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{dialog?.title}</AlertDialogTitle>
            <AlertDialogDescription>{dialog?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void runAction();
              }}
            >
              {dialog?.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
