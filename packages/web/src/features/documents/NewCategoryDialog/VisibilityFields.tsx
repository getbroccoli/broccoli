import type { DocumentCategoryKind, DocumentVisibility } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { employeeFileReaders, employeeVisibility, HR_ONLY } from "../visibility";
import { CheckboxField } from "./CheckboxField";

type Props = {
  kind: DocumentCategoryKind;
  value: DocumentVisibility;
  /** A sensitive category reaches no profile until one names it. */
  sensitive: boolean;
  onChange: (visibility: DocumentVisibility) => void;
};

/** Who can see a category's files: HR always, and whoever else is ticked. */
export function VisibilityFields({ kind, value, sensitive, onChange }: Props) {
  const readers = employeeFileReaders(value);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-sm font-medium">{t("documents.visibility.label")}</legend>
      <CheckboxField
        label={t("documents.visibility.hr")}
        hint={t(sensitive ? "documents.visibility.hrSensitiveHint" : "documents.visibility.hrHint")}
        checked
        disabled
      />
      {kind === "COMPANY_DOCUMENTS" ? (
        <CheckboxField
          label={t("documents.visibility.company")}
          hint={t("documents.visibility.companyHint")}
          checked={value === "VISIBLE_TO_EVERYONE"}
          onChange={(everyone) => onChange(everyone ? "VISIBLE_TO_EVERYONE" : HR_ONLY)}
        />
      ) : (
        <>
          <CheckboxField
            label={t("documents.visibility.employee")}
            hint={t("documents.visibility.employeeHint")}
            checked={readers.employee}
            onChange={(employee) => onChange(employeeVisibility({ ...readers, employee }))}
          />
          <CheckboxField
            label={t("documents.visibility.manager")}
            hint={t("documents.visibility.managerHint")}
            checked={readers.manager}
            onChange={(manager) => onChange(employeeVisibility({ ...readers, manager }))}
          />
          <p className="text-[13px] text-muted-foreground">
            {t("documents.visibility.startingChoice")}
          </p>
        </>
      )}
    </fieldset>
  );
}
