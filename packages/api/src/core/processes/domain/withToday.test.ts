import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import type { PageSpec } from "@getbroccoli/web-sdk/pages";
import { expect, it } from "vitest";

import { withToday } from "./index";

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
