export { COMPANY_DOCUMENT_SUBJECT } from "./document";
export type { Document, DocumentCategory } from "./document";
export {
  DOCUMENT_VISIBILITIES,
  EMPLOYEE_DOCUMENT_VISIBILITIES,
  fitsCategoryKind,
  isEmployeeDocumentVisibility,
} from "./documentVisibility";
export type { DocumentVisibility, EmployeeDocumentVisibility } from "./documentVisibility";
export { checkDocumentType, documentNameOf, downloadNameOf } from "./documentFile";
export {
  categoryReach,
  DocumentCategoryNameTakenError,
  GENERAL_CATEGORY_KEYS,
  gainsIfOrdinary,
  isGeneralCategory,
  keepsCategories,
  losesIfSensitive,
  parseFolderName,
} from "./documentCategory";
export type { DocumentCategoryReach, DocumentCategoryValue } from "./documentCategory";
export type { DocumentFolder } from "./documentFolder";
export { DocumentFolderNameTakenError } from "./documentFolder";
export {
  GENERAL_DOCUMENT_CATEGORIES,
  GENERAL_EMPLOYEE_CATEGORY,
  SUGGESTED_DOCUMENT_CATEGORIES,
  type SuggestedDocumentCategory,
} from "./suggestedCategories";
