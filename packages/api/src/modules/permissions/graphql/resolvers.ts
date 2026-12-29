import { mutationPayload } from "@getbroccoli/sdk/graphql";

import type { Resolvers, ResolversTypes } from "../../../core/graphql";
import type { PermissionProfileService } from "../app";

export function createResolvers(service: PermissionProfileService): Resolvers {
  return {
    Query: {
      permissionProfiles: async (_parent, _args, context) => {
        const [profiles, objects, operations] = await Promise.all([
          service.readProfiles(context.getActor()),
          service.readObjects(context.getActor()),
          service.readOperations(context.getActor()),
        ]);
        return { profiles, objects, operations };
      },
    },
    PermissionGrant: {
      // The editor's `[String!]` spells the service's `"*"`, which means every ordinary editable field.
      fields: ({ fields }) => (fields === undefined ? null : fields === "*" ? ["*"] : [...fields]),
      fieldsWildcard: ({ fields }) => fields === "*",
      hasOnlyRecords: ({ onlyRecords }) => onlyRecords !== undefined,
    },
    PermissionProfile: {
      history: ({ key }, { first, after }, context) =>
        service.readProfileHistory(context.getActor(), { key, first, after }),
    },
    Mutation: {
      permissions: () => ({}),
    },
    PermissionsMutations: {
      createProfile: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["PermissionProfileCreatePayload"]>(
          async () => ({
            profile: await service.createProfile(context.getActor(), {
              label: input.label,
              description: input.description ?? undefined,
              grants: input.grants == null ? undefined : grantsToSave(input.grants),
              operations: input.operations ?? undefined,
            }),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      saveProfile: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["PermissionProfileSavePayload"]>(
          async () => ({
            profile: await service.saveProfile(context.getActor(), {
              key: input.key,
              updatedAt: input.updatedAt,
              label: input.label,
              description: input.description ?? undefined,
              grants: input.grants == null ? undefined : grantsToSave(input.grants),
              operations: input.operations ?? undefined,
            }),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      setProfileActive: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["PermissionProfileSavePayload"]>(
          async () => ({
            profile: await service.setProfileActive(context.getActor(), {
              key: input.key,
              active: input.active,
              updatedAt: input.updatedAt,
            }),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      duplicateProfile: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["PermissionProfileCreatePayload"]>(
          async () => ({ profile: await service.duplicateProfile(context.getActor(), input) }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      deleteProfile: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["PermissionProfileDeletePayload"]>(async () => {
          const { key } = await service.deleteProfile(context.getActor(), input);
          return { deletedProfileId: key };
        }, ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"]),
      removeProfileCoreGrant: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["PermissionProfileSavePayload"]>(
          async () => ({
            profile: await service.removeProfileCoreGrant(context.getActor(), {
              key: input.key,
              updatedAt: input.updatedAt,
              grantKey: input.grantKey,
            }),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
    },
  };
}

/** The editor's grants as the service takes them: its single `["*"]` is the service's `"*"`; any other list goes to validation as is. */
function grantsToSave(
  grants: readonly {
    readonly object: string;
    readonly actions: readonly string[];
    readonly scope: string;
    readonly fields?: readonly string[] | null;
    readonly fieldsWildcard?: boolean | null;
    readonly sensitiveFields?: readonly string[] | null;
    readonly onlyRecords?: unknown;
  }[],
): unknown {
  return grants.map(
    ({ object, actions, scope, fields, fieldsWildcard, sensitiveFields, onlyRecords }) => {
      const wildcard =
        fields != null && fields.length === 1 && fields[0] === "*" && fieldsWildcard !== false;
      return {
        object,
        actions,
        scope,
        ...(fields == null ? {} : { fields: wildcard ? "*" : fields }),
        ...(sensitiveFields == null ? {} : { sensitiveFields }),
        ...(onlyRecords === undefined ? {} : { onlyRecords }),
      };
    },
  );
}
