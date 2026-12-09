/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  // A mutation namespace holds no data; its field resolves to an empty object.
  ModuleOptionsMutations: "Record<PropertyKey, never>",
  ModuleOptions: "./core/moduleOptions/app#ModuleOptionsView as ModuleOptionsViewModel",
  ModuleOption: "./core/moduleOptions/app#ModuleOptionView as ModuleOptionViewModel",
  TextModuleOption: "./core/moduleOptions/app#TextModuleOptionView as TextModuleOptionModel",
  IntegerModuleOption:
    "./core/moduleOptions/app#IntegerModuleOptionView as IntegerModuleOptionModel",
};
