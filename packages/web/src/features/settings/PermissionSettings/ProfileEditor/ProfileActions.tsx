import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  /** Whether Rename shows: a stored custom profile. */
  renamable: boolean;
  /** A save in flight keeps every button out of reach. */
  busy: boolean;
  onRename: () => void;
  onCancel: () => void;
};

/** The profile page header's controls on the Permissions tab, whose save they finish. */
export function ProfileActions({ renamable, busy, onRename, onCancel }: Props) {
  return (
    <>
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
    </>
  );
}
