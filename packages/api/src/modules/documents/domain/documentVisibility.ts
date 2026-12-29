/**
 * Who sees an employee's file. HR is whoever a grant lets read the category for everyone; the
 * employee is the one the file is about, the manager their direct one.
 */
export const EMPLOYEE_DOCUMENT_VISIBILITIES = [
  "VISIBLE_TO_HR_ONLY",
  "VISIBLE_TO_HR_AND_EMPLOYEE",
  "VISIBLE_TO_HR_AND_MANAGER",
  "VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER",
] as const;

export type EmployeeDocumentVisibility = (typeof EMPLOYEE_DOCUMENT_VISIBILITIES)[number];

/** Any way a document or a category is shared; only a company category is visible to everyone. */
export const DOCUMENT_VISIBILITIES = [
  ...EMPLOYEE_DOCUMENT_VISIBILITIES,
  "VISIBLE_TO_EVERYONE",
] as const;

export type DocumentVisibility = (typeof DOCUMENT_VISIBILITIES)[number];

export function isEmployeeDocumentVisibility(value: unknown): value is EmployeeDocumentVisibility {
  return EMPLOYEE_DOCUMENT_VISIBILITIES.some((visibility) => visibility === value);
}

/** Whether a category of this kind may start its files with this visibility. */
export function fitsCategoryKind(
  visibility: DocumentVisibility,
  kind: "EMPLOYEE_DOCUMENTS" | "COMPANY_DOCUMENTS",
): boolean {
  return kind === "EMPLOYEE_DOCUMENTS"
    ? visibility !== "VISIBLE_TO_EVERYONE"
    : visibility === "VISIBLE_TO_EVERYONE" || visibility === "VISIBLE_TO_HR_ONLY";
}
