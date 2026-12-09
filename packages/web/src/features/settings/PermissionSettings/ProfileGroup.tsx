import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import type { PermissionProfile } from "../cache";
import { ProfileRow } from "./ProfileRow";

type Props = {
  title: string;
  hint?: string;
  profiles: readonly PermissionProfile[];
  objects: PermissionSettingsQuery["permissionProfiles"]["objects"];
  operations: PermissionSettingsQuery["permissionProfiles"]["operations"];
  empty: string;
  /** Reloads the list after a refused action. */
  onRefresh: () => void;
};

/** One group of profiles: each one's kind, what it covers and how many people hold it. */
export function ProfileGroup({
  title,
  hint,
  profiles,
  objects,
  operations,
  empty,
  onRefresh,
}: Props) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {hint && <p className="max-w-[62ch] text-[13px] text-muted-foreground">{hint}</p>}
      {profiles.length === 0 ? (
        <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
          {empty}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[38rem] table-fixed text-sm">
            <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
              <tr className="border-b border-border">
                <th scope="col" className="w-[28%] px-4 py-3 font-medium">
                  {t("settings.permissions.column.profile")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("settings.permissions.column.whatItCovers")}
                </th>
                <th scope="col" className="w-24 px-4 py-3 text-right font-medium">
                  {t("settings.permissions.column.people")}
                </th>
                <th scope="col" className="w-12 px-2 py-3">
                  <span className="sr-only">{t("settings.permissions.column.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {profiles.map((profile) => (
                <ProfileRow
                  key={profile.key}
                  profile={profile}
                  objects={objects}
                  operations={operations}
                  onRefresh={onRefresh}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
