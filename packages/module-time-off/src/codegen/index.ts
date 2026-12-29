/** Resolver parent types for codegen; paths are relative to `graphql/resolvers.gen.ts`. */
export const codegenMappers = {
  // A mutation namespace holds no data; its field resolves to an empty object.
  TimeOffMutations: "Record<PropertyKey, never>",
  UnpublishedTimeOffRules: "../domain#PolicyVersion as UnpublishedTimeOffRulesModel",
  TimeOffWithPolicies: "../app#TimeOffWithPolicies as TimeOffWithPoliciesModel",
  PersonTimeOff: "../app#PersonTimeOff as PersonTimeOffModel",
  LeaveYearBalance: "../app#LeaveYearBalance as LeaveYearBalanceModel",
  TimeOff: "../app#WhosOutTimeOff as TimeOffModel",
  TimeOffDecision: "../app#RequestDecision as TimeOffDecisionModel",
  TimeOffCancellation: "../app#TimeOffCancellation as TimeOffCancellationModel",
  AllowanceChange: "../domain#AllowanceChange as AllowanceChangeModel",
  // The types time off extends or returns from its hosts, as the SDK describes them.
  Employee: "@getbroccoli/sdk/employees#Employee as EmployeeModel",
  EmployeeEmploymentTerms:
    "@getbroccoli/sdk/employees#EmploymentTermsBase as EmployeeEmploymentTermsModel",
  Terms: "@getbroccoli/sdk/employees#TermsBase as TermsModel",
  Task: "@getbroccoli/sdk/tasks#Task as TaskModel",
  RecordChange: "@getbroccoli/sdk/records#HistoryLine",
  RecordChangeAuthor: "@getbroccoli/sdk/records#HistoryAuthor",
};
