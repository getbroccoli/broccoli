import type { DocumentCategoryKind, DocumentVisibility } from "@/__generated__/graphql";
import { type MessageKey, t } from "@/i18n";

/** Who besides HR sees an employee's file; HR always does. */
type EmployeeFileReaders = { employee: boolean; manager: boolean };

/** What an employee's file may be set to, fewest readers first. */
export const EMPLOYEE_VISIBILITIES = [
  "VISIBLE_TO_HR_ONLY",
  "VISIBLE_TO_HR_AND_EMPLOYEE",
  "VISIBLE_TO_HR_AND_MANAGER",
  "VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER",
] as const satisfies readonly DocumentVisibility[];

/** What a company category may be set to, fewest readers first. */
export const COMPANY_VISIBILITIES = [
  "VISIBLE_TO_HR_ONLY",
  "VISIBLE_TO_EVERYONE",
] as const satisfies readonly DocumentVisibility[];

/** The visibility a new category of each kind starts with. */
export const HR_ONLY: DocumentVisibility = "VISIBLE_TO_HR_ONLY";

export function employeeVisibility({ employee, manager }: EmployeeFileReaders): DocumentVisibility {
  if (employee)
    return manager ? "VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER" : "VISIBLE_TO_HR_AND_EMPLOYEE";
  return manager ? "VISIBLE_TO_HR_AND_MANAGER" : HR_ONLY;
}

export function employeeFileReaders(visibility: DocumentVisibility): EmployeeFileReaders {
  return {
    employee:
      visibility === "VISIBLE_TO_HR_AND_EMPLOYEE" ||
      visibility === "VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER",
    manager:
      visibility === "VISIBLE_TO_HR_AND_MANAGER" ||
      visibility === "VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER",
  };
}

/** "HR and the employee"; null reads as left to the permission profiles. */
export function visibilityText(visibility: DocumentVisibility | null): string {
  return t(visibility ? VISIBILITY_TEXTS[visibility] : "documents.visibility.byPermissions");
}

const VISIBILITY_TEXTS: Record<DocumentVisibility, MessageKey> = {
  VISIBLE_TO_EVERYONE: "documents.visibility.everyone",
  VISIBLE_TO_HR_ONLY: "documents.visibility.hrOnly",
  VISIBLE_TO_HR_AND_EMPLOYEE: "documents.visibility.hrAndEmployee",
  VISIBLE_TO_HR_AND_MANAGER: "documents.visibility.hrAndManager",
  VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER: "documents.visibility.hrEmployeeAndManager",
};

/** A category before it is saved. */
export type CategoryDraft = {
  name: string;
  kind: DocumentCategoryKind;
  sensitive: boolean;
  visibility: DocumentVisibility;
};
