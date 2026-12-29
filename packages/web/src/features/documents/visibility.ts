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

/** Puts who can see a file in words. */
export type VisibilityText = (visibility: DocumentVisibility | null) => string;

/**
 * "HR and the employee", or "HR and you" to the employee themselves; null reads as left to the
 * permission profiles.
 */
export function visibilityText(visibility: DocumentVisibility | null, own = false): string {
  if (!visibility) return t("documents.visibility.byPermissions");
  return t((own && OWN_VISIBILITY_TEXTS[visibility]) || VISIBILITY_TEXTS[visibility]);
}

/** Sensitive categories exclude general HR grants, even when the visibility reads “Only HR”. */
export function categoryVisibilityText(
  category: {
    visibility: DocumentVisibility | null;
    sensitive: boolean;
  },
  format: VisibilityText = visibilityText,
): string {
  return category.sensitive && category.visibility === HR_ONLY
    ? t("documents.visibility.sensitiveReaders")
    : format(category.visibility);
}

const VISIBILITY_TEXTS: Record<DocumentVisibility, MessageKey> = {
  VISIBLE_TO_EVERYONE: "documents.visibility.everyone",
  VISIBLE_TO_HR_ONLY: "documents.visibility.hrOnly",
  VISIBLE_TO_HR_AND_EMPLOYEE: "documents.visibility.hrAndEmployee",
  VISIBLE_TO_HR_AND_MANAGER: "documents.visibility.hrAndManager",
  VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER: "documents.visibility.hrEmployeeAndManager",
};

const OWN_VISIBILITY_TEXTS: Partial<Record<DocumentVisibility, MessageKey>> = {
  VISIBLE_TO_HR_AND_EMPLOYEE: "documents.visibility.hrAndYou",
  VISIBLE_TO_HR_AND_MANAGER: "documents.visibility.hrAndYourManager",
  VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER: "documents.visibility.hrYouAndYourManager",
};

/** A category before it is saved. */
export type CategoryDraft = {
  name: string;
  kind: DocumentCategoryKind;
  sensitive: boolean;
  visibility: DocumentVisibility;
  /** When sensitive: the profiles shown as not seeing it. */
  confirmedLosingProfileKeys: string[];
};
