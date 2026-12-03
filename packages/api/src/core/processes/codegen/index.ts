/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  TaskProcessRun: "./core/processes/app#StepProgress as StepProgressModel",
  ProcessRunOutcome: "./core/processes/app#RunOutcome as RunOutcomeModel",
};
