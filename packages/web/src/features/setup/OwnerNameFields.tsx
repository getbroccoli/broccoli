import { Input, Label } from "@broccoli/web-sdk/ui";

import type { SetupOwnerNameInput } from "@/__generated__/graphql";
import { t } from "@/i18n";

// The API's limit for each part of the owner's name.
const OWNER_NAME_MAX_LENGTH = 100;

type Props = {
  value: SetupOwnerNameInput;
  onChange: (value: SetupOwnerNameInput) => void;
  readOnly: boolean;
};

/** The owner's first and last name, asked when the company starts with them alone. */
export function OwnerNameFields({ value, onChange, readOnly }: Props) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="flex flex-col gap-2">
        <Label htmlFor="owner-first-name">{t("setup.owner.firstName")}</Label>
        <Input
          id="owner-first-name"
          autoComplete="given-name"
          required
          maxLength={OWNER_NAME_MAX_LENGTH}
          readOnly={readOnly}
          className="h-12 rounded-xl bg-muted/30 px-4"
          value={value.firstName ?? ""}
          onChange={(event) => onChange({ ...value, firstName: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="owner-last-name">{t("setup.owner.lastName")}</Label>
        <Input
          id="owner-last-name"
          autoComplete="family-name"
          required
          maxLength={OWNER_NAME_MAX_LENGTH}
          readOnly={readOnly}
          className="h-12 rounded-xl bg-muted/30 px-4"
          value={value.lastName ?? ""}
          onChange={(event) => onChange({ ...value, lastName: event.target.value })}
        />
      </div>
    </div>
  );
}
