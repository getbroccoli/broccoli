import { Link, useNavigate } from "@tanstack/react-router";
import { cn } from "@getbroccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import {
  isCustomProfile,
  isEditableProfile,
  isModuleProfile,
  type PermissionProfile,
} from "../cache";
import { profileCoverage } from "./profileCoverage";
import { ProfileMenu } from "./ProfileMenu";

type Props = {
  profile: PermissionProfile;
  objects: PermissionSettingsQuery["permissionProfiles"]["objects"];
  operations: PermissionSettingsQuery["permissionProfiles"]["operations"];
  /** Reloads the list after a refused action. */
  onRefresh: () => void;
};

/** One profile row: its name and kind, what it covers, how many people hold it and its menu. */
export function ProfileRow({ profile, objects, operations, onRefresh }: Props) {
  const navigate = useNavigate();
  const openable = isEditableProfile(profile) || isModuleProfile(profile);

  return (
    <tr
      className={cn(
        "border-b border-border last:border-0",
        openable && "cursor-pointer hover:bg-muted/50",
      )}
      onClick={(event) => {
        if (!openable) return;
        // A portalled menu click still bubbles here, but not through the row's DOM.
        if (!event.currentTarget.contains(event.target as Node)) return;
        // The name's link navigates itself, the menu handles itself, and Ctrl-click stays the browser's.
        if ((event.target as Element).closest("a, button")) return;
        void navigate({
          to: "/settings/permissions/$profileKey",
          params: { profileKey: profile.key },
        });
      }}
    >
      <th scope="row" className="px-4 py-3 text-left font-semibold">
        <div className="flex flex-wrap items-center gap-1.5">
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
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {t(
              isCustomProfile(profile)
                ? "settings.permissions.status.custom"
                : "settings.permissions.status.builtIn",
            )}
          </span>
          {!profile.active && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {t("settings.permissions.status.deactivated")}
            </span>
          )}
        </div>
      </th>
      <td className="px-4 py-3 text-[13px] text-muted-foreground">
        <p className="[overflow-wrap:anywhere]">{profileCoverage(profile, objects, operations)}</p>
        {profile.description && (
          <p className="mt-1 text-xs [overflow-wrap:anywhere]">{profile.description}</p>
        )}
      </td>
      <td className="px-4 py-3 text-right text-[13px] whitespace-nowrap tabular-nums">
        {profile.key === "EMPLOYEE"
          ? t("settings.permissions.everyoneCount", { count: String(profile.peopleCount) })
          : profile.peopleCount}
      </td>
      <td className="px-2 py-2 text-right">
        <ProfileMenu profile={profile} onRefresh={onRefresh} />
      </td>
    </tr>
  );
}
