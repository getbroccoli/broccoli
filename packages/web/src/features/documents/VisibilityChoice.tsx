import { useId } from "react";
import { useViewer } from "@getbroccoli/web-sdk/people";

import type { DocumentCategoryKind, DocumentVisibility } from "@/__generated__/graphql";
import { type MessageKey, t } from "@/i18n";

import type { DocumentSubject } from "./cache";
import { useVisibilityText } from "./useVisibilityText";
import { COMPANY_VISIBILITIES, EMPLOYEE_VISIBILITIES } from "./visibility";

type Props = {
  /** Employees' documents unless said. */
  kind?: DocumentCategoryKind;
  /** Null picks none, as while the permission profiles decide. */
  value: DocumentVisibility | null;
  /** The employee one file is about, for what each choice means to them. */
  employee?: NonNullable<DocumentSubject>;
  onChange: (visibility: DocumentVisibility) => void;
};

/** Who can see one employee's file, or a category's files, one to pick. */
export function VisibilityChoice({ kind, value, employee, onChange }: Props) {
  const group = useId();
  // "HR and you" already says what each choice means to them.
  const own = employee?.id === useViewer().employee?.id;
  const visibilityText = useVisibilityText(employee);
  const options = kind === "COMPANY_DOCUMENTS" ? COMPANY_VISIBILITIES : EMPLOYEE_VISIBILITIES;
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-2 text-sm font-medium">{t("documents.visibility.label")}</legend>
      {options.map((visibility) => (
        <label key={visibility} className="flex cursor-pointer items-start gap-2.5">
          <input
            type="radio"
            name={group}
            className="mt-0.5 size-4 accent-primary"
            checked={visibility === value}
            onChange={() => onChange(visibility)}
          />
          <span>
            <span className="block text-sm">{visibilityText(visibility)}</span>
            {employee && !own && (
              <span className="block text-[13px] text-muted-foreground">
                {t(HINTS[visibility], { name: employee.firstName })}
              </span>
            )}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

const HINTS: Record<DocumentVisibility, MessageKey> = {
  VISIBLE_TO_EVERYONE: "documents.visibility.companyHint",
  VISIBLE_TO_HR_ONLY: "documents.visibility.hrOnlyHint",
  VISIBLE_TO_HR_AND_EMPLOYEE: "documents.visibility.hrAndEmployeeHint",
  VISIBLE_TO_HR_AND_MANAGER: "documents.visibility.hrAndManagerHint",
  VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER: "documents.visibility.hrEmployeeAndManagerHint",
};
