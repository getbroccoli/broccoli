/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  // A mutation namespace holds no data; its field resolves to an empty object.
  OptionalModulesMutations: "Record<PropertyKey, never>",
  OptionalModule: "./core/moduleOff/app#OptionalModuleView as OptionalModuleModel",
  ModuleOff: "./core/moduleOff/app#ModuleOffView as ModuleOffModel",
};
