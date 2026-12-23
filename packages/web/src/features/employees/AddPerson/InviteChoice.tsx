import { useRouteContext } from "@tanstack/react-router";
import { Label, Switch } from "@getbroccoli/web-sdk/ui";

import { LocalAddressNote, PermissionsField } from "@/features/invites";
import { t } from "@/i18n";

type Props = {
  invited: boolean;
  onInvitedChange: (invited: boolean) => void;
  profiles: readonly string[];
  onProfilesChange: (profiles: string[]) => void;
  /** The address invite links open at; none until known. */
  inviteOrigin: string | null | undefined;
  /** The choices are already being sent, so they can't change. */
  saving: boolean;
};

/** Whether the person added is invited too, and the permissions their invite gives. */
export function InviteChoice({
  invited,
  onInvitedChange,
  profiles,
  onProfilesChange,
  inviteOrigin,
  saving,
}: Props) {
  const canGivePermissions = useRouteContext({
    from: "/_authenticated",
    select: ({ me }) => me.operations.includes("MANAGE_PERMISSIONS"),
  });
  return (
    <div inert={saving} className="flex flex-col gap-4 border-t border-border pt-5">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="add-person-invite">{t("people.add.invite")}</Label>
        <Switch id="add-person-invite" checked={invited} onCheckedChange={onInvitedChange} />
      </div>
      {invited && <LocalAddressNote url={inviteOrigin} />}
      {invited && canGivePermissions && (
        <PermissionsField profiles={profiles} onProfilesChange={onProfilesChange} />
      )}
    </div>
  );
}
