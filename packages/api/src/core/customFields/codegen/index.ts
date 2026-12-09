/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  CustomField: "./core/customFields/domain#CustomField as CustomFieldModel",
  CustomFieldValue: "./core/customFields/app#CustomFieldReading as CustomFieldValueModel",
  CustomFieldRecord: "./core/customFields/app#CustomFieldRecord as CustomFieldRecordModel",
  CustomFieldMutations: "Record<PropertyKey, never>",
};
