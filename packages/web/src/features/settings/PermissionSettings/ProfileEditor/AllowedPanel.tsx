import { Checkbox, Label } from "@getbroccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import type { PermissionProfile } from "../../cache";
import { operationDeclaredBy, operationDescription, operationLabel } from "../operationLabels";
import { operationEdited } from "../profileDraft";
import { ResetToBuiltIn } from "../ResetToBuiltIn";

type OperationEntry = PermissionSettingsQuery["permissionProfiles"]["operations"][number];

type Props = {
  entry: OperationEntry;
  /** The profile as stored, for the operations code gives a built-in, to mark one that differs. */
  profile: PermissionProfile | null;
  /** The draft's allowed operations. */
  operations: readonly string[];
  disabled: boolean;
  onToggle: (allowed: boolean) => void;
  onReset: () => void;
};

/** One operation's panel: its Allowed checkbox and what it allows, with Edited and Reset to built-in when it differs from code. */
export function AllowedPanel({ entry, profile, operations, disabled, onToggle, onReset }: Props) {
  const label = operationLabel(entry);
  const description = [operationDescription(entry), operationDeclaredBy(entry)]
    .filter(Boolean)
    .join(" ");
  const codeProfile = {
    builtIn: profile?.builtIn ?? false,
    codeOperations: profile?.codeOperations ?? [],
  };
  const id = `allowed-${entry.key}`;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Checkbox
          id={id}
          checked={operations.includes(entry.key)}
          disabled={disabled}
          aria-label={t("settings.permissions.allowedCheckbox", { operation: label })}
          onCheckedChange={(checked: boolean) => onToggle(checked)}
        />
        <Label htmlFor={id}>{t("settings.permissions.allowed")}</Label>
      </div>
      <div className="flex flex-col gap-1 pl-6">
        {description && <p className="text-[13px] text-muted-foreground">{description}</p>}
        {operationEdited(codeProfile, operations, entry.key) && (
          <ResetToBuiltIn
            label={t("settings.permissions.resetOperation", { operation: label })}
            disabled={disabled}
            onReset={onReset}
          />
        )}
      </div>
    </div>
  );
}
