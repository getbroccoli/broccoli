import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  /** The profile's name: its draft one, or the words for an unnamed new profile. */
  label: string;
  /** Whether the profile is built in, which the header marks in place of Custom. */
  builtIn: boolean;
  /** The profile's description, shown on one muted line when it has one. */
  description: string;
  /** Whether Rename shows: a stored custom profile, on the tab whose save keeps the name. */
  renamable: boolean;
  /** Whether Cancel and Save changes show: the Permissions tab, whose save they finish. */
  onPermissionsTab: boolean;
  /** A save in flight keeps both buttons out of reach. */
  busy: boolean;
  onRename: () => void;
  onCancel: () => void;
};

/** A profile page's header: its name and kind, its description, and the ways out or to save. */
export function ProfileHeader({
  label,
  builtIn,
  description,
  renamable,
  onPermissionsTab,
  busy,
  onRename,
  onCancel,
}: Props) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="permission-profile-title" className="truncate text-lg font-semibold">
            {label}
          </h2>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {t(
              builtIn
                ? "settings.permissions.status.builtIn"
                : "settings.permissions.status.custom",
            )}
          </span>
        </div>
        {description && <p className="truncate text-[13px] text-muted-foreground">{description}</p>}
      </div>
      {onPermissionsTab && (
        <div className="flex flex-wrap items-center gap-3">
          {renamable && (
            <Button type="button" variant="outline" disabled={busy} onClick={onRename}>
              {t("settings.permissions.rename")}
            </Button>
          )}
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
            {t("settings.permissions.cancel")}
          </Button>
          <Button type="submit" form="profile-form" disabled={busy}>
            {t("settings.permissions.save")}
          </Button>
        </div>
      )}
    </header>
  );
}
