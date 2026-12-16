import type { Resolvers } from "../../graphql";

/** How a record type's fields read through `FieldDescriptionInfo`, with absent flags as false. */
export const fieldDescriptionResolvers: Pick<Resolvers, "FieldDescriptionInfo"> = {
  FieldDescriptionInfo: {
    kind: ({ kind }) => FIELD_KINDS[kind],
    options: ({ options }) => [...(options ?? [])],
    required: ({ required }) => required ?? false,
    default: (field) => field.default ?? null,
    currency: (field) => field.currency ?? null,
    to: ({ to }) => to ?? null,
    filterable: ({ filterable }) => filterable ?? false,
    sortable: ({ sortable }) => sortable ?? false,
    searchable: ({ searchable }) => searchable ?? false,
    groupable: ({ groupable }) => groupable ?? false,
  },
};

const FIELD_KINDS = {
  text: "TEXT",
  number: "NUMBER",
  date: "DATE",
  datetime: "DATETIME",
  boolean: "BOOLEAN",
  choice: "CHOICE",
  person: "PERSON",
  people: "PEOPLE",
  link: "LINK",
  markdown: "MARKDOWN",
  labels: "LABELS",
} as const;
