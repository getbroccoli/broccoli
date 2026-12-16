import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import type { PageSpec } from "@getbroccoli/web-sdk/pages";
import { expect, it } from "vitest";

import { usesToday, withToday } from "./index";

it("fills $today in a view when the list has no base filter", () => {
  const today = parseCalendarDate("2026-03-17")!;
  const spec: PageSpec = {
    root: "list",
    elements: {
      list: {
        type: "RecordList",
        children: [],
        props: {
          recordType: "acme.fleet.Job",
          columns: ["date"],
          views: [
            { name: "All" },
            { name: "Upcoming", filter: [{ field: "date", from: "$today" }] },
          ],
        },
      },
    },
  };

  expect(withToday(spec, today).elements.list).toMatchObject({
    props: {
      views: [{ name: "All" }, { name: "Upcoming", filter: [{ field: "date", from: today }] }],
    },
  });
});

it("fills $today in a view condition's notIn list", () => {
  const today = parseCalendarDate("2026-03-17")!;
  const spec: PageSpec = {
    root: "list",
    elements: {
      list: {
        type: "RecordList",
        children: [],
        props: {
          recordType: "acme.fleet.Job",
          columns: ["date"],
          views: [
            { name: "All" },
            {
              name: "Not today",
              filter: [{ field: "date", notIn: ["$today", "2026-01-01"] }],
            },
          ],
        },
      },
    },
  };

  expect(withToday(spec, today).elements.list).toMatchObject({
    props: {
      views: [
        { name: "All" },
        {
          name: "Not today",
          filter: [{ field: "date", notIn: [today, "2026-01-01"] }],
        },
      ],
    },
  });
});

it.each([
  { name: "when the condition excludes $today", notIn: ["$today"], expected: true },
  { name: "when the condition excludes a plain date", notIn: ["2026-03-17"], expected: false },
])("says whether the condition uses today $name", ({ notIn, expected }) => {
  expect(usesToday({ field: "date", notIn })).toBe(expected);
});
