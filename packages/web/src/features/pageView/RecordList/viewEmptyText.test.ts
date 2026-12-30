import type { FilterField } from "@getbroccoli/web-sdk/ui";
import { expect, it } from "vitest";

import { viewEmptyTextOf } from "./viewEmptyText";

const TO_PAY = {
  name: "To pay",
  filter: [{ field: "status", in: ["to_pay"] }],
  empty: "Nothing to pay.",
};
const STATUS: FilterField = {
  name: "status",
  label: "Status",
  kind: "choice",
  options: [
    { id: "to_pay", label: "To pay" },
    { id: "paid", label: "Paid" },
  ],
};
const TO_PAY_CHIP = { value: ["to_pay"], operator: "isAnyOf" as const, field: "status" };
const PAID_CHIP = { ...TO_PAY_CHIP, value: ["paid"] };

it("says the view's own words while its filter is as declared", () => {
  expect(viewEmptyTextOf(TO_PAY, { chips: [TO_PAY_CHIP] }, [STATUS])).toBe("Nothing to pay.");
});

it.for([
  { change: "searched", query: { chips: [TO_PAY_CHIP], search: "taxi" } },
  { change: "filtered further", query: { chips: [PAID_CHIP] } },
  { change: "unfiltered", query: { chips: [] } },
])("leaves the view's own words out once the list is $change", ({ query }) => {
  expect(viewEmptyTextOf(TO_PAY, query, [STATUS])).toBeUndefined();
});
