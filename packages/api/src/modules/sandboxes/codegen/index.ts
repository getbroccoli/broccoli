/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  // A mutation namespace holds no data; its field resolves to an empty object.
  SandboxMutations: "Record<PropertyKey, never>",
  SandboxBuildReleaseAttempt:
    "./modules/sandboxes/graphql/buildApprovalResolvers#ReleaseAttemptParent",
  SandboxBuildContents: "./core/sandboxes#SandboxBuild",
  SandboxReleaseRevertPreview: "./core/sandboxes#ReleaseRevertPreview",
  SandboxesOverview: "./modules/sandboxes/graphql/resolvers#SandboxesOverviewParent",
};
