import type { CustomFieldType } from "@getbroccoli/sdk/customFields";
import { mutationPayload, toEnum } from "@getbroccoli/sdk/graphql";

import type { Resolvers, ResolversTypes } from "../../graphql";
import type { CustomFields } from "../app";
import { SETTINGS_MODULE } from "../domain";

const EXPECTED_ERRORS = ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"] as const;

/** How custom fields and their values read; the record types that hold them resolve `fields`. */
export function createResolvers(customFields: CustomFields): Resolvers {
  const settings = customFields.settings;
  return {
    Query: {
      // People is the only list that shows custom fields; a task's fields come with the task.
      customFields: async (_parent, { on }, context) => {
        if (on !== "Employee") return [];
        const ctx = context.getActor();
        return customFields.readableCustomFields(
          ctx,
          "employee",
          await ctx.recordScope("employee", "read"),
        );
      },
      customFieldRecords: (_parent, _args, context) =>
        settings.listCustomFieldRecords(context.getActor()),
    },
    Mutation: {
      customFields: () => ({}),
    },
    CustomFieldMutations: {
      create: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["CustomFieldPayload"]>(
          async () => ({
            field: await settings.createCustomField(context.getActor(), {
              recordType: input.recordType,
              type: input.type.toLowerCase() as CustomFieldType,
              label: input.label,
              inList: input.inList ?? undefined,
              sensitive: input.sensitive ?? false,
              options: input.options?.map(({ label }) => ({ label })),
              shownWhen: input.shownWhen ?? undefined,
            }),
          }),
          EXPECTED_ERRORS,
        ),
      update: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["CustomFieldPayload"]>(
          async () => ({
            field: await settings.updateCustomField(context.getActor(), {
              id: input.id,
              label: input.label ?? undefined,
              position: input.position ?? undefined,
              inList: input.inList ?? undefined,
              sensitive: input.sensitive ?? undefined,
              active: input.active ?? undefined,
              shownWhen: input.shownWhen,
              options: input.options?.map(({ id, label, active }) => ({
                id: id ?? undefined,
                label,
                active: active ?? undefined,
              })),
            }),
          }),
          EXPECTED_ERRORS,
        ),
      delete: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["CustomFieldDeletePayload"]>(
          () => settings.deleteCustomField(context.getActor(), { id: input.id }),
          EXPECTED_ERRORS,
        ),
    },
    CustomField: {
      module: ({ module }) => module,
      type: ({ type }) => toEnum(type),
      addedInSettings: ({ module }) => module === SETTINGS_MODULE,
    },
    CustomFieldValue: {
      customFieldType: ({ field }) => toEnum(field.type),
      valueJson: ({ value }) => value,
    },
  };
}
