import { Input, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  label: string;
  description: string;
  /** A save in flight, or a built-in profile, keeps both inputs read-only. */
  readOnly: boolean;
  /** A new profile takes the name first. */
  autoFocus: boolean;
  onLabelChange: (label: string) => void;
  onDescriptionChange: (description: string) => void;
};

/** A profile's name and description, which Rename shows and a save writes with its grants. */
export function ProfileNameFields({
  label,
  description,
  readOnly,
  autoFocus,
  onLabelChange,
  onDescriptionChange,
}: Props) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor="profile-name">{t("settings.permissions.name")}</Label>
        <Input
          id="profile-name"
          value={label}
          autoFocus={autoFocus}
          readOnly={readOnly}
          onChange={(event) => onLabelChange(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="profile-description">{t("settings.permissions.descriptionField")}</Label>
        <Input
          id="profile-description"
          value={description}
          readOnly={readOnly}
          aria-describedby="profile-description-hint"
          onChange={(event) => onDescriptionChange(event.target.value)}
        />
        <p id="profile-description-hint" className="text-[13px] text-muted-foreground">
          {t("settings.permissions.descriptionHint")}
        </p>
      </div>
    </>
  );
}
