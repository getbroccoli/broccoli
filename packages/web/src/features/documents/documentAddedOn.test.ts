process.env.TZ = "Europe/London";

import { expect, it } from "vitest";
import { formatCalendarDate } from "@getbroccoli/web-sdk/format";

import { documentAddedOn } from "./documentAddedOn";

it("shows the day a document was added in the viewer's time zone, not the UTC day", () => {
  expect(documentAddedOn("2026-06-14T23:30:00.000Z")).toBe(formatCalendarDate("2026-06-15"));
});
