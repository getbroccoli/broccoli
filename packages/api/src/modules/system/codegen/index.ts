/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  // A mutation namespace holds no data; its field resolves to an empty object.
  SystemMutations: "Record<PropertyKey, never>",
  // Core reads the instance's setup state; modules add fields and resolve them.
  Setup: "./modules/system/graphql/resolvers#SetupView as SetupViewModel",
};
