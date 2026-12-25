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
