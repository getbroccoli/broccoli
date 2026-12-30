import { useRouteContext } from "@tanstack/react-router";
import { Label, Switch } from "@getbroccoli/web-sdk/ui";

import { LocalAddressNote, PermissionsField } from "@/features/invites";
import { t } from "@/i18n";

import type { useInviteOnAdd } from "./useInviteOnAdd";

type Props = { invite: ReturnType<typeof useInviteOnAdd> };

/** Whether the person added is invited too, and the permissions their invite gives. */
export function InviteChoice({ invite }: Props) {
  const canGivePermissions = useRouteContext({
    from: "/_authenticated",
    select: ({ me }) => me.operations.includes("MANAGE_PERMISSIONS"),
  });
  return (
    <div className="flex flex-col gap-4 border-t border-border pt-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="add-person-invite">{t("people.add.invite")}</Label>
          <p id="add-person-invite-hint" className="text-xs text-muted-foreground">
            {t("people.add.inviteHint")}
          </p>
        </div>
        <Switch
          id="add-person-invite"
          aria-describedby="add-person-invite-hint"
          checked={invite.wanted}
          onCheckedChange={invite.setWanted}
        />
      </div>
      {invite.wanted && <LocalAddressNote url={invite.inviteOrigin} />}
      {invite.wanted && canGivePermissions && (
        <PermissionsField profiles={invite.profiles} onProfilesChange={invite.setProfiles} />
      )}
    </div>
  );
}
