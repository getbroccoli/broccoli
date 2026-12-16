import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import type { RecordPort } from "@getbroccoli/sdk/records";
import {
  portFilterOf,
  type RecordListFilter,
  type RecordListProps,
} from "@getbroccoli/web-sdk/pages";

import { parseRecordListArgs } from "../../records";
import type { CanonicalId } from "./checkPageSpec";
import { conditionWithToday, usesToday } from "./withToday";

/** Any day stands in for `$today`, which each run fills; startup checks only that a date fits. */
const SAMPLE_TODAY = parseCalendarDate("2000-01-01")!;

/** Why a list's order or filter does not fit the fields of its record type; null when they fit. */
export function listQueryProblem(
  recordType: string,
  { filter = [], order }: Pick<RecordListProps, "filter" | "order">,
  port: RecordPort,
  fields: ReadonlyMap<string, RecordPort["fields"][number]>,
  canonicalId: CanonicalId,
): string | null {
  if (order && !fields.get(order.field)?.sortable) {
    return `sorts on field ${order.field}, which ${recordType} does not mark sortable`;
  }
  const unfiltered = filter.find(({ field }) => !fields.get(field)?.filterable);
  if (unfiltered) {
    return `filters on field ${unfiltered.field}, which ${recordType} does not mark filterable`;
  }
  const undated = filter.find(
    (condition) => usesToday(condition) && fields.get(condition.field)!.kind !== "date",
  );
  if (undated) return `uses $today on field ${undated.field}, which is not a date`;
  // A value read from the page's state is known only in the browser; the port checks it on each read.
  const refused = filter.find((condition) =>
    conditionReadsState(condition)
      ? !conditionShapeOk(fields.get(condition.field)!, condition)
      : !portTakes(port, condition, canonicalId),
  );
  if (refused) {
    return `filters on field ${refused.field} with an operator or value its kind does not take`;
  }
  return null;
}

/** Whether the port's own list parsing takes the condition, as it will on each run. */
function portTakes(
  port: RecordPort,
  condition: RecordListFilter,
  canonicalId: CanonicalId,
): boolean {
  try {
    // `isMe` needs no one in particular.
    parseRecordListArgs(
      port.fields,
      { filter: [portFilterOf(conditionWithToday(condition, SAMPLE_TODAY))] },
      { employeeId: null, canonicalId },
    );
    return true;
  } catch {
    return false;
  }
}

function readsState(value: unknown): boolean {
  return typeof value === "object" && value !== null && "$state" in value;
}

function conditionReadsState(condition: RecordListFilter): boolean {
  return [
    condition.equals,
    condition.from,
    condition.to,
    ...(condition.in ?? []),
    ...(condition.notIn ?? []),
  ].some(readsState);
}

function conditionShapeOk(
  field: RecordPort["fields"][number],
  condition: RecordListFilter,
): boolean {
  const keys = Object.keys(condition)
    .filter((key) => key !== "field" && condition[key as keyof RecordListFilter] !== undefined)
    .sort();
  const isRange = keys.length > 0 && keys.every((key) => key === "from" || key === "to");
  if (!isRange && keys.length !== 1) return false;
  if (isRange) return field.kind === "number" || field.kind === "date";
  switch (keys[0]) {
    case "contains":
      return field.kind === "text" && typeof condition.contains === "string";
    case "isMe":
      return field.kind === "person" && condition.isMe === true;
    case "isEmpty":
      return typeof condition.isEmpty === "boolean";
    case "in":
      return Array.isArray(condition.in);
    case "notIn":
      return Array.isArray(condition.notIn);
    default:
      return true;
  }
}
