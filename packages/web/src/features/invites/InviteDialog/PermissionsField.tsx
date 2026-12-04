import { Checkbox, Label } from "@broccoli/web-sdk/ui";

import { t } from "@/i18n";

import { useModuleProfiles } from "../useModuleProfiles";

type Props = {
  /** The profiles chosen beside Employee: `ADMIN` and module profiles' keys. */
  profiles: readonly string[];
  onProfilesChange: (profiles: string[]) => void;
};

/** The permissions an invite gives: always an employee's, and Admin and module profiles when chosen. */
export function PermissionsField({ profiles, onProfilesChange }: Props) {
  const choices = [
    { id: "ADMIN", label: t("invites.dialog.admin"), description: t("invites.dialog.adminHint") },
    ...useModuleProfiles(),
  ];
  const toggle = (id: string, checked: boolean) =>
    onProfilesChange(
      choices.flatMap((choice) =>
        (choice.id === id ? checked : profiles.includes(choice.id)) ? [choice.id] : [],
      ),
    );

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{t("invites.dialog.permissions")}</legend>
      <Label className="font-normal">
        <Checkbox checked disabled />
        {t("invites.dialog.employee")}
        <span className="text-muted-foreground">{t("invites.dialog.employeeHint")}</span>
      </Label>
      {choices.map(({ id, label, description }) => (
        <Label key={id} className="font-normal">
          <Checkbox
            checked={profiles.includes(id)}
            onCheckedChange={(checked: boolean) => toggle(id, checked)}
          />
          {label}
          <span className="text-muted-foreground">{description}</span>
        </Label>
      ))}
    </fieldset>
  );
}
