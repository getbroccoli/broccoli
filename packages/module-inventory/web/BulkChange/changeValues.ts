import { PayloadFailure } from "@getbroccoli/web-sdk/data";

import type { AssetCondition, BulkChange } from "../../src/domain";

/** The location choice that clears where the assets are kept. */
export const NO_LOCATION = "NO_LOCATION";

/** What the form holds; a field nobody touched is absent. */
export interface ChangeValues {
  holder?: { id: string; firstName: string; lastName: string };
  from?: string;
  returnBy?: string;
  until?: string;
  condition?: AssetCondition;
  /** A location's id, or `NO_LOCATION`. */
  location?: string;
}

/** The parameters the changes' actions take besides the assets. */
const FIELD_NAMES = [
  "holder",
  "from",
  "returnBy",
  "until",
  "conditionOut",
  "conditionIn",
  "location",
] as const;
type FieldName = (typeof FIELD_NAMES)[number];

/** What is wrong with each field, by the action's name for it. */
export type FieldErrors = Partial<Record<FieldName, string>>;

/** The fields the change can't be made without that nobody filled in. */
export function missingFields(change: BulkChange, values: ChangeValues): FieldName[] {
  if (change === "setLocation") return values.location ? [] : ["location"];
  if (change === "takeBack") return values.condition ? [] : ["conditionIn"];
  return [
    ...(values.holder ? [] : (["holder"] as const)),
    ...(values.condition ? [] : (["conditionOut"] as const)),
  ];
}

/** What the action refused, by field; empty when the refusal names no field of the form. */
export function refusedFields(error: unknown): FieldErrors {
  if (!(error instanceof PayloadFailure)) return {};
  const { fields = [] } = error.payloadError as {
    fields?: readonly { field: string; message: string }[];
  };
  return Object.fromEntries(
    fields
      .filter(({ field, message }) => message && FIELD_NAMES.some((name) => name === field))
      .map(({ field, message }) => [field, message]),
  );
}

/** The form as the change's action takes it, besides the assets. */
export function paramsOf(change: BulkChange, values: ChangeValues) {
  const { holder, from, returnBy, until, condition } = values;
  const location = values.location === NO_LOCATION ? null : (values.location ?? null);
  if (change === "setLocation") return { location };
  if (change === "takeBack") return { until: until || null, conditionIn: condition, location };
  return {
    holder: holder?.id,
    from: from || null,
    returnBy: returnBy || null,
    conditionOut: condition,
  };
}
