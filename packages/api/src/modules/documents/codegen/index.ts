/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  // A mutation namespace holds no data; its field resolves to an empty object.
  DocumentsMutation: "Record<PropertyKey, never>",
  // The list holds no data; its fields resolve from the service.
  DocumentList: "Record<PropertyKey, never>",
  Document: "./modules/documents/domain#Document as DocumentModel",
  DocumentCategory: "./modules/documents/domain#DocumentCategory as DocumentCategoryModel",
  DocumentFolder: "./modules/documents/domain#DocumentFolder as DocumentFolderModel",
  DocumentPerson: "./modules/documents/app#DocumentPerson as DocumentPersonModel",
  DocumentSetup: "./modules/documents/app#DocumentSetup as DocumentSetupModel",
  DocumentCategorySetting:
    "./modules/documents/app#DocumentCategorySetting as DocumentCategorySettingModel",
  EmployeeDocuments: "./modules/documents/app#EmployeeDocuments as EmployeeDocumentsModel",
  CompanyDocuments: "./modules/documents/app#CompanyDocuments as CompanyDocumentsModel",
};
