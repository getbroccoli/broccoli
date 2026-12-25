import type { DocumentVisibility } from "./documentVisibility";
import { GENERAL_CATEGORY_KEYS } from "./documentCategory";

/** A category Broccoli offers when a company sets documents up. */
export interface SuggestedDocumentCategory {
  key: string;
  name: string;
  kind: "EMPLOYEE_DOCUMENTS" | "COMPANY_DOCUMENTS";
  sensitive: boolean;
  visibility: DocumentVisibility;
}

/** The UK list to choose from. The keys are the ones built-in grants name, so they stay as they are. */
export const SUGGESTED_DOCUMENT_CATEGORIES: readonly SuggestedDocumentCategory[] = [
  company("policies", "Policies"),
  company("handbook", "Handbook"),
  employee("contract", "Contract", "VISIBLE_TO_HR_AND_EMPLOYEE"),
  sensitive("right_to_work", "Right to work", "VISIBLE_TO_HR_ONLY"),
  sensitive("identity", "Identity", "VISIBLE_TO_HR_ONLY"),
  employee("payslips", "Payslips", "VISIBLE_TO_HR_AND_EMPLOYEE"),
  sensitive("fit_notes", "Fit notes", "VISIBLE_TO_HR_AND_EMPLOYEE"),
  employee("certificates", "Certificates and training", "VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER"),
  employee("performance_review", "Performance review", "VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER"),
  sensitive("disciplinary", "Disciplinary and grievance", "VISIBLE_TO_HR_ONLY"),
];

/** Where employees' files are kept without categories, and the one way they are all shared then. */
export const GENERAL_EMPLOYEE_CATEGORY = employee(
  GENERAL_CATEGORY_KEYS.EMPLOYEE_DOCUMENTS,
  "Employee files",
  "VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER",
);

/** What a setup without categories creates: one place for each kind, which the app shows no category for. */
export const GENERAL_DOCUMENT_CATEGORIES: readonly SuggestedDocumentCategory[] = [
  company(GENERAL_CATEGORY_KEYS.COMPANY_DOCUMENTS, "Company files"),
  GENERAL_EMPLOYEE_CATEGORY,
];

function company(key: string, name: string): SuggestedDocumentCategory {
  return {
    key,
    name,
    kind: "COMPANY_DOCUMENTS",
    sensitive: false,
    visibility: "VISIBLE_TO_EVERYONE",
  };
}

function employee(
  key: string,
  name: string,
  visibility: DocumentVisibility,
): SuggestedDocumentCategory {
  return {
    key,
    name,
    kind: "EMPLOYEE_DOCUMENTS",
    sensitive: false,
    visibility,
  };
}

function sensitive(
  key: string,
  name: string,
  visibility: DocumentVisibility,
): SuggestedDocumentCategory {
  return { ...employee(key, name, visibility), sensitive: true };
}
