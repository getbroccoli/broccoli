/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  // A mutation namespace holds no data; its field resolves to an empty object.
  TasksMutations: "Record<PropertyKey, never>",
  Task: "@broccoli/sdk/tasks#Task as TaskModel",
  MyTasks: "./core/tasks/domain#MyTasks as MyTasksModel",
  TaskResultForm: "@broccoli/sdk/tasks#TaskResultForm as TaskResultFormModel",
};
