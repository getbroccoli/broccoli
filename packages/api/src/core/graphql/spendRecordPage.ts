import { invalidInput } from "@getbroccoli/sdk";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";

import { perRequest } from "./perRequest";

export function spendRecordPage(context: GraphqlContext): void {
  const allowance = recordPages(context);
  if (allowance.left === 0) throw invalidInput([{ field: "records", code: "too_many" }]);
  allowance.left -= 1;
}

/** A screen shows a few lists. Bound the work aliases can multiply across records, groups and views. */
const RECORD_PAGES_MAX = 20;
const recordPages = perRequest(() => ({ left: RECORD_PAGES_MAX }));
