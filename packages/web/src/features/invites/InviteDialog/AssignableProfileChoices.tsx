import { Checkbox, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { useDeactivatedProfiles } from "../useDeactivatedProfiles";
import { useModuleProfiles } from "../useModuleProfiles";

type Props = {
  /** The profiles chosen beside Employee: `ADMIN` and module profiles' keys. */
  profiles: readonly string[];
  onProfilesChange: (profiles: string[]) => void;
};

/** The profiles an admin may add beside Employee: Admin, then the build's module and custom ones. */
export function AssignableProfileChoices({ profiles, onProfilesChange }: Props) {
  const deactivated = useDeactivatedProfiles();
  const choices = [
    { id: "ADMIN", label: t("invites.dialog.admin"), description: t("invites.dialog.adminHint") },
    ...useModuleProfiles(),
  ].filter(({ id }) => !deactivated.has(id));
  const toggle = (id: string, checked: boolean) =>
    onProfilesChange(
      choices.flatMap((choice) =>
        (choice.id === id ? checked : profiles.includes(choice.id)) ? [choice.id] : [],
      ),
    );

  return (
    <>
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
    </>
  );
}
