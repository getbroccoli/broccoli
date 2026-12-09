/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  // A mutation namespace holds no data; its field resolves to an empty object.
  SandboxMutations: "Record<PropertyKey, never>",
  ApprovedSandboxBuild: "./core/sandboxes#ModuleBuild",
  SandboxBuildContents: "./core/sandboxes#SandboxBuild",
  SandboxReleaseRevertPreview: "./core/sandboxes#ReleaseRevertPreview",
  SandboxesOverview: "./modules/sandboxes/graphql/resolvers#SandboxesOverviewParent",
};
