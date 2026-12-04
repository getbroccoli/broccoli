import { toEnum } from "@broccoli/sdk/graphql";

import type { Resolvers } from "../../graphql";

/** How custom fields and their values read; the record types that hold them resolve `fields`. */
export function createResolvers(): Resolvers {
  return {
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
