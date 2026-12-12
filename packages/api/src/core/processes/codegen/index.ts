/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  // A mutation namespace holds no data; its field resolves to an empty object.
  ProcessesMutations: "Record<PropertyKey, never>",
  TaskProcessRun: "./core/processes/app#StepProgress as StepProgressModel",
  TaskApproval: "./core/processes/app#TaskApprovalSubject as TaskApprovalSubjectModel",
  ManualProcess: "./core/processes/app#ManualProcess as ManualProcessModel",
  ManualProcessRun: "./core/processes/app#ManualProcessRun as ManualProcessRunModel",
  ManualProcessRunVisit: "./core/processes/app#ManualProcessRunVisit as ManualProcessRunVisitModel",
  ProcessRunOutcome: "./core/processes/app#RunOutcome as RunOutcomeModel",
  RecordChangeProcessRun: "./core/processes/app#RunCause as RunCauseModel",
};
