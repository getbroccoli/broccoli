import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";

import type { Resolvers } from "../graphql";
import type { CustomFields } from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { createCustomFields } from "./app";
export { CustomFieldDefinitionsRefused, parseFilters, parseOrderField } from "./domain";

// Public types.
export type { CustomFieldReading, CustomFields, CustomFieldValueInput } from "./app";
export type { CustomField, CustomFieldCondition, CustomFieldFilterInput } from "./domain";

/** The custom field types in the API; the record types that hold fields add `fields` themselves. */
export function customFieldsManifest(customFields: CustomFields): {
  name: string;
  typeDefs: string;
  resolvers: Resolvers;
} {
  return {
    name: "customFields",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(customFields),
  };
}
