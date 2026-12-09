import { Checkbox } from "@broccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { operationDescription, operationLabel } from "../operationLabels";
import { operationEdited } from "../profileDraft";
import { ResetToBuiltIn } from "../ResetToBuiltIn";

type OperationEntry = PermissionSettingsQuery["permissionProfiles"]["operations"][number];

type Props = {
  entry: OperationEntry;
  /** The draft's allowed operations. */
  operations: readonly string[];
  /** Code's operations for a built-in, to mark a row that differs; a custom profile has none. */
  codeProfile: { builtIn: boolean; codeOperations: readonly string[] };
  disabled: boolean;
  onToggle: (allowed: boolean) => void;
  onReset: () => void;
};

/** One Allowed row: what the operation allows and its checkbox, with Edited and Reset to built-in when it differs from code. */
export function AllowedRow({ entry, operations, codeProfile, disabled, onToggle, onReset }: Props) {
  const label = operationLabel(entry);
  const description = operationDescription(entry);

  return (
    <div className="flex items-start gap-4 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm font-semibold">{label}</span>
        {description && <span className="text-[13px] text-muted-foreground">{description}</span>}
        {operationEdited(codeProfile, operations, entry.key) && (
          <ResetToBuiltIn
            label={t("settings.permissions.resetOperation", { operation: label })}
            disabled={disabled}
            onReset={onReset}
          />
        )}
      </div>
      <Checkbox
        checked={operations.includes(entry.key)}
        disabled={disabled}
        aria-label={t("settings.permissions.allowedCheckbox", { operation: label })}
        onCheckedChange={(checked: boolean) => onToggle(checked)}
      />
    </div>
  );
}
