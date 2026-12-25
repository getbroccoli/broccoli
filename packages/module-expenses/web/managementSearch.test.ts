import { expect, test } from "vitest";

import { claimFiltersOf, claimsAreFiltered, managementSearch } from "./managementSearch";

const AISHA = "019b0000-0000-7000-8000-000000000001";

test("keeps a real view, person and day, and drops anything else", () => {
  expect(
    managementSearch({
      tab: "expenses",
      view: "paid",
      employee: `${AISHA},nope`,
      from: "2026-09-01",
      to: "2026-02-31",
      labels: "not-a-label",
      unlabelled: "1",
      sort: "total",
    }),
  ).toEqual({
    tab: "expenses",
    view: "paid",
    employee: AISHA,
    from: "2026-09-01",
    unlabelled: "1",
  });
  expect(managementSearch({})).toEqual({});
  expect(claimFiltersOf({ tab: "expenses", view: "paid", employee: AISHA })).toEqual({
    employee: AISHA,
  });
  expect(claimFiltersOf({ view: "all", noDate: "1", hasEmployee: "1" })).toEqual({
    noDate: "1",
    hasEmployee: "1",
  });
  expect(managementSearch({ after: "cursor" })).toEqual({ after: "cursor" });
  expect(claimFiltersOf({ view: "all", after: "cursor" })).toEqual({});
  expect(claimsAreFiltered({})).toBe(false);
  expect(claimsAreFiltered({ view: "paid" })).toBe(false);
  expect(claimsAreFiltered({ from: "2026-12-19" })).toBe(true);
});
