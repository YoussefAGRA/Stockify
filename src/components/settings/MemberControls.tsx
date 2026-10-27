import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { OrganizationMemberSummary } from "@/lib/members";
import type { UserRoleType } from "@/lib/roles";
import { MEMBER_ROLE_LABELS } from "./memberLabels";

interface MemberControlProps {
  member: OrganizationMemberSummary;
  isSelf: boolean;
  isLastAdmin: boolean;
  disabled: boolean;
}

function LockedRole({ role, reason }: { role: UserRoleType; reason: string }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="secondary" tabIndex={0} className="cursor-default text-xs">
            {MEMBER_ROLE_LABELS[role]}
          </Badge>
        </TooltipTrigger>
        <TooltipContent>{reason}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** Role selector; the server re-checks admin rights and the last-admin rule. */
export function MemberRoleControl({
  member,
  isSelf,
  isLastAdmin,
  disabled,
  onChangeRole,
}: MemberControlProps & { onChangeRole: (role: UserRoleType) => void }) {
  if (member.status !== "active") return <LockedRole role={member.role} reason="Reactivate the member to change their role" />;
  if (isSelf) return <LockedRole role={member.role} reason="You cannot change your own role" />;
  if (isLastAdmin) {
    return <LockedRole role={member.role} reason="This is the only admin. Promote another member first." />;
  }

  return (
    <Select
      value={member.role}
      disabled={disabled}
      onValueChange={(value) => {
        if (value !== member.role) onChangeRole(value as UserRoleType);
      }}
    >
      <SelectTrigger className="h-8 w-[170px] text-xs" aria-label={`Role of ${member.email}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(MEMBER_ROLE_LABELS) as UserRoleType[]).map((value) => (
          <SelectItem key={value} value={value}>
            {MEMBER_ROLE_LABELS[value]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Deactivate / reactivate action for a member row. */
export function MemberStatusControl({
  member,
  isSelf,
  isLastAdmin,
  disabled,
  onDeactivate,
  onReactivate,
}: MemberControlProps & { onDeactivate: () => void; onReactivate: () => void }) {
  if (member.status === "inactive") {
    return (
      <Button size="sm" variant="outline" disabled={disabled} onClick={onReactivate}>
        Reactivate
      </Button>
    );
  }

  const blockedReason = isSelf
    ? "You cannot deactivate yourself"
    : isLastAdmin
      ? "The only admin cannot be deactivated"
      : null;

  if (blockedReason) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0}>
              <Button size="sm" variant="ghost" disabled aria-label={`Deactivate ${member.email}`}>
                Deactivate
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>{blockedReason}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <Button size="sm" variant="ghost" disabled={disabled} onClick={onDeactivate}>
      Deactivate
    </Button>
  );
}
