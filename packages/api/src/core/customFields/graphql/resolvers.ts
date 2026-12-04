import { toEnum } from "@broccoli/sdk/graphql";

import type { Resolvers } from "../../graphql";
import type { CustomFields } from "../app";

/** How custom fields and their values read; the record types that hold them resolve `fields`. */
export function createResolvers(customFields: CustomFields): Resolvers {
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
    },
    CustomField: {
      module: ({ module }) => module,
      type: ({ type }) => toEnum(type),
    },
    CustomFieldValue: {
      customFieldType: ({ field }) => toEnum(field.type),
      valueJson: ({ value }) => value,
    },
  };
}
