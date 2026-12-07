import { Link, useNavigate } from "@tanstack/react-router";

import { t } from "@/i18n";

import type { PermissionProfile } from "../cache";

type Props = {
  title: string;
  hint?: string;
  profiles: readonly PermissionProfile[];
  empty: string;
  /** Whether a row opens the profile's editor. */
  openable: boolean;
};

/** One group of profiles: a table of names and descriptions, whose rows open the editor when they may. */
export function ProfileGroup({ title, hint, profiles, empty, openable }: Props) {
  const navigate = useNavigate();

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
          <table className="w-full min-w-[24rem] table-fixed text-sm">
            <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
              <tr className="border-b border-border">
                <th scope="col" className="w-[40%] px-4 py-3 font-medium">
                  {t("settings.permissions.column.profile")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("settings.permissions.column.description")}
                </th>
              </tr>
            </thead>
            <tbody>
              {profiles.map((profile) => (
                <tr
                  key={profile.key}
                  className={
                    openable
                      ? "cursor-pointer border-b border-border last:border-0 hover:bg-muted/50"
                      : "border-b border-border last:border-0"
                  }
                  onClick={(event) => {
                    if (!openable) return;
                    // The name's link navigates itself, and leaves Ctrl-click to the browser.
                    if ((event.target as Element).closest("a")) return;
                    void navigate({
                      to: "/settings/permissions/$profileKey",
                      params: { profileKey: profile.key },
                    });
                  }}
                >
                  <th scope="row" className="px-4 py-3 text-left font-semibold">
                    {openable ? (
                      <Link
                        to="/settings/permissions/$profileKey"
                        params={{ profileKey: profile.key }}
                        className="[overflow-wrap:anywhere] hover:underline"
                      >
                        {profile.label}
                      </Link>
                    ) : (
                      <span className="[overflow-wrap:anywhere]">{profile.label}</span>
                    )}
                  </th>
                  <td className="px-4 py-3 text-muted-foreground [overflow-wrap:anywhere]">
                    {profile.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
