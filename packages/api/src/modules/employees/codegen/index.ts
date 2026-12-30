/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  // A mutation namespace holds no data; its field resolves to an empty object.
  EmployeesMutations: "Record<PropertyKey, never>",
  Employee: "@getbroccoli/sdk/employees#Employee as EmployeeModel",
  Location: "./modules/employees/app#LocationWithPeopleCount as LocationModel",
  Department: "./modules/employees/app#DepartmentWithPeopleCount as DepartmentModel",
  EmployeeDepartmentGroup: "./modules/employees/db#DepartmentCount",
  WorkAnniversary: "./modules/employees/db#WorkAnniversary as WorkAnniversaryModel",
  Terms: "./modules/employees/app#TermsOverview as TermsModel",
  WorkingWeekVersion: "./modules/employees/app#DatedWorkingWeek as WorkingWeekVersionModel",
  UnpublishedWorkingWeek:
    "@getbroccoli/sdk/employees#PatternVersion as UnpublishedWorkingWeekModel",
  EmployeeEmploymentTerms:
    "./modules/employees/app#EmploymentTerms as EmployeeEmploymentTermsModel",
  PersonWorkingWeek: "./modules/employees/app#PersonWorkingWeek as PersonWorkingWeekModel",
};
