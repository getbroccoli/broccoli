import { Link } from "@tanstack/react-router";
import { calendarDayOf } from "@getbroccoli/web-sdk/format";
import { Avatar } from "@getbroccoli/web-sdk/people";
import { shortDate } from "@getbroccoli/web-sdk/terms";
import { Button } from "@getbroccoli/web-sdk/ui";

import type { WhoHasItQuery } from "@/__generated__/graphql";
import { personName } from "@/features/employees";
import { authorName } from "@/features/records";
import { t } from "@/i18n";

export type Holder = WhoHasItQuery["employees"]["edges"][number]["node"];

type Props = {
  holder: Holder;
  /** The profile whose holders these are. */
  profileKey: string;
  /** A label for each loaded profile, by key. */
  profileLabels: ReadonlyMap<string, string>;
  /** The signed-in person, so a profile given by them reads as given by you. */
  meId: string;
  busy: boolean;
  onRemove: (holder: Holder) => void;
};

/** One person who holds the profile: who they are, the other profiles they hold, and who gave it when. */
export function HolderRow({ holder, profileKey, profileLabels, meId, busy, onRemove }: Props) {
  const given = holder.permissionProfileGiven;

  return (
    <tr className="border-b border-border last:border-b-0">
      <th scope="row" className="px-2 py-3 text-left font-medium">
        <div className="flex items-center gap-2">
          <Avatar url={holder.avatarUrl} firstName={holder.firstName} lastName={holder.lastName} />
          <span className="truncate">{personName(holder)}</span>
        </div>
      </th>
      <td className="px-2 py-3 text-muted-foreground">{holder.jobTitle}</td>
      <td className="px-2 py-3 text-muted-foreground [overflow-wrap:anywhere]">
        {otherProfiles(holder, profileKey, profileLabels)}
      </td>
      <td className="px-2 py-3 text-muted-foreground">
        {given &&
          t("settings.permissions.who.givenOn", {
            date: shortDate(calendarDayOf(new Date(given.occurredAt))),
            author: authorName(given.author, meId),
          })}
      </td>
      <td className="px-2 py-3">
        <div className="flex items-center justify-end gap-3">
          <Link
            to="/settings/permissions"
            search={{ tab: "test", person: holder.id }}
            className="shrink-0 underline decoration-border underline-offset-3"
          >
            {t("settings.permissions.who.test")}
          </Link>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            disabled={busy}
            aria-label={t("settings.permissions.who.removePerson", { name: personName(holder) })}
            onClick={() => onRemove(holder)}
          >
            {t("settings.permissions.who.remove")}
          </Button>
        </div>
      </td>
    </tr>
  );
}

/** The labels of the holder's other profiles, leaving out this one and any profile no longer loaded. */
function otherProfiles(
  holder: Holder,
  profileKey: string,
  profileLabels: ReadonlyMap<string, string>,
): string {
  return (holder.permissionProfiles ?? [])
    .filter((key) => key !== profileKey)
    .map((key) => profileLabels.get(key))
    .filter((label) => label !== undefined)
    .join(", ");
}
