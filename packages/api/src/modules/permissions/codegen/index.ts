/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  // A mutation namespace holds no data; its field resolves to an empty object.
  PermissionsMutations: "Record<PropertyKey, never>",
  PermissionProfile: "./modules/permissions/app#EditableProfile as EditableProfileModel",
  PermissionGrant: "@getbroccoli/sdk/security#Grant as GrantModel",
};
