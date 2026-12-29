import { invalidInput } from "@getbroccoli/sdk";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";

import { perRequest } from "./perRequest";

// Aliases across records, groups and saved views share one allowance per request.
const recordPages = perRequest(() => ({ left: 20 }));

export function spendRecordPage(context: GraphqlContext): void {
  const allowance = recordPages(context);
  if (allowance.left === 0) throw invalidInput([{ field: "records", code: "too_many" }]);
  allowance.left -= 1;
}
