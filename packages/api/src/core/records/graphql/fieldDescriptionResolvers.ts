import type { CompanyCurrency } from "@getbroccoli/sdk/money";

import { perRequest, type Resolvers } from "../../graphql";
import { publicRecordType, type FieldDescription, type RecordType } from "@getbroccoli/sdk/records";
import { maxLengthOf } from "../domain";

/** How a record type's fields read through `FieldDescriptionInfo`, with absent flags as false. */
export function fieldDescriptionResolvers(
  companyCurrency: CompanyCurrency,
): Pick<Resolvers, "FieldDescriptionInfo"> {
  const currentCurrency = perRequest((context) => companyCurrency.read(context.getActor()));
  return {
    FieldDescriptionInfo: {
      kind: ({ kind }) => FIELD_KINDS[kind],
      options: ({ options }) =>
        (options ?? []).map((option) => ({ ...option, active: option.active ?? true })),
      required: ({ required }) => required ?? false,
      default: (field) => field.default ?? null,
      maxLength: (field) => maxLengthOf(field),
      min: ({ min }) => min ?? null,
      max: ({ max }) => max ?? null,
      integer: ({ integer }) => integer ?? false,
      currency: (field, _args, context) =>
        field.kind === "money" && field.currency === "company"
          ? currentCurrency(context)
          : (field.currency ?? null),
      anyCurrency: (field) => moneyAllowsAnyCurrency(field),
      to: ({ to }) => (to ? publicRecordType(to as RecordType) : null),
      filterable: ({ filterable }) => filterable ?? false,
      sortable: ({ sortable }) => sortable ?? false,
      searchable: ({ searchable }) => searchable ?? false,
      groupable: ({ groupable }) => groupable ?? false,
      formula: ({ formula }) => formula ?? null,
      pastTone: ({ pastTone }) => pastTone ?? null,
    },
  };
}

function moneyAllowsAnyCurrency(field: FieldDescription): boolean {
  return field.kind === "money" && (field.currency === undefined || field.currency === "company");
}

const FIELD_KINDS = {
  text: "TEXT",
  number: "NUMBER",
  money: "MONEY",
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
