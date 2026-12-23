import { expect, test } from "vitest";

import { claimExportOf } from "./claimExport";
import { chipsOf, claimQueryOf, filterSearchOf, pendingChipsOf } from "./claimFilters";

const AISHA = "019b0000-0000-7000-8000-000000000001";
const SAM = "019b0000-0000-7000-8000-000000000002";
const CLIENT = "019b0000-0000-7000-8000-000000000003";

test("a person, a submitted range and a label narrow the list and both exports", () => {
  const search = filterSearchOf(
    [
      { field: "employee", operator: "isAnyOf", value: [AISHA, SAM] },
      { field: "submitted", operator: "between", value: ["2026-09-01", "2026-12-01"] },
      { field: "labels", operator: "is", value: CLIENT },
    ],
    null,
  );

  expect(claimQueryOf(search, "to_pay")).toMatchObject({
    statuses: ["TO_PAY"],
    employeeIds: [AISHA, SAM],
    submittedFrom: "2026-09-01",
    submittedTo: "2026-12-01",
    labelIds: [CLIENT],
  });
  expect(claimExportOf(search, "paid").filter).toEqual([
    { field: "status", inJson: ["paid"] },
    { field: "employee", inJson: [AISHA, SAM] },
    { field: "submitted", fromJson: "2026-09-01", toJson: "2026-12-01" },
    { field: "labels", inJson: [CLIENT] },
  ]);
  expect(chipsOf(search)).toEqual([
    { field: "employee", operator: "isAnyOf", value: [AISHA, SAM] },
    { field: "submitted", operator: "between", value: ["2026-09-01", "2026-12-01"] },
    { field: "labels", operator: "isAnyOf", value: [CLIENT] },
  ]);
});

test("one person, one label and a single day stay chips the bar offers", () => {
  const search = filterSearchOf(
    [
      { field: "employee", operator: "isAnyOf", value: [AISHA] },
      { field: "labels", operator: "isAnyOf", value: [CLIENT] },
      { field: "submitted", operator: "is", value: "2026-09-01" },
    ],
    null,
  );

  expect(chipsOf(search)).toEqual([
    { field: "employee", operator: "isAnyOf", value: [AISHA] },
    { field: "submitted", operator: "is", value: "2026-09-01" },
    { field: "labels", operator: "isAnyOf", value: [CLIENT] },
  ]);
  expect(claimQueryOf(search, "all")).toMatchObject({
    employeeIds: [AISHA],
    labelIds: [CLIENT],
    submittedFrom: "2026-09-01",
    submittedTo: "2026-09-01",
  });
});

test("an empty submitted day matches nothing", () => {
  expect(filterSearchOf([{ field: "submitted", operator: "isEmpty", value: null }], null)).toEqual({
    noDate: "1",
  });
  expect(claimQueryOf({ noDate: "1" }, "all")).toMatchObject({
    submittedFrom: "9999-12-31",
    submittedTo: "0001-01-01",
  });
  expect(chipsOf({ noDate: "1" })).toEqual([
    { field: "submitted", operator: "isEmpty", value: null },
  ]);
});

test("a present employee stays a chip and filters nobody out", () => {
  expect(
    filterSearchOf([{ field: "employee", operator: "isNotEmpty", value: null }], null),
  ).toEqual({ hasEmployee: "1" });
  expect(chipsOf({ hasEmployee: "1" })).toEqual([
    { field: "employee", operator: "isNotEmpty", value: null },
  ]);
  expect(claimQueryOf({ hasEmployee: "1" }, "all").employeeIds).toBeNull();
});

test("an empty employee stays a chip", () => {
  expect(chipsOf({ noEmployee: "1" })).toEqual([
    { field: "employee", operator: "isEmpty", value: null },
  ]);
});

test("a date chip with no day stays on the bar and off the address", () => {
  const unfinished = { field: "submitted", operator: "atLeast" as const, value: null };
  const chips = [unfinished, { field: "labels", operator: "isAnyOf" as const, value: [CLIENT] }];
  expect(pendingChipsOf(chips, null)).toEqual([unfinished]);
  expect(filterSearchOf(chips, null)).toEqual({ labels: CLIENT });
});

test("is me becomes that employee", () => {
  expect(filterSearchOf([{ field: "employee", operator: "isMe", value: true }], AISHA)).toEqual({
    employee: AISHA,
  });
});

test("an empty label becomes unlabelled", () => {
  expect(filterSearchOf([{ field: "labels", operator: "isEmpty", value: true }], null)).toEqual({
    unlabelled: "1",
  });
});

test("a cleared bar filters nothing", () => {
  expect(filterSearchOf([], null)).toEqual({});
  expect(claimQueryOf({}, "all").statuses).toBeNull();
  expect(claimExportOf({}, "all").filter).toEqual([]);
});
