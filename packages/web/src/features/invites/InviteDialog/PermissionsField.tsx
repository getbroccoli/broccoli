import { Checkbox, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { AssignableProfileChoices } from "./AssignableProfileChoices";

type Props = {
  /** The profiles chosen beside Employee: `ADMIN` and module profiles' keys. */
  profiles: readonly string[];
  onProfilesChange: (profiles: string[]) => void;
};

/** The permissions an invite gives: always an employee's, and Admin and module profiles when chosen. */
export function PermissionsField({ profiles, onProfilesChange }: Props) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{t("invites.dialog.permissions")}</legend>
      <Label className="items-start font-normal">
        <Checkbox checked disabled />
        <span className="leading-snug">
          {t("invites.dialog.employee")}{" "}
          <span className="ml-1 text-muted-foreground">{t("invites.dialog.employeeHint")}</span>
        </span>
      </Label>
      <AssignableProfileChoices profiles={profiles} onProfilesChange={onProfilesChange} />
    </fieldset>
  );
}
