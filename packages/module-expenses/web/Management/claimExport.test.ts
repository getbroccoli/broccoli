import { expect, test } from "vitest";

import { claimExportOf } from "./claimExport";

const AISHA = "019b0000-0000-7000-8000-000000000001";
const SAM = "019b0000-0000-7000-8000-000000000002";
const CLIENT = "019b0000-0000-7000-8000-000000000003";

test("the export keeps the list's view, people, submitted range and label", () => {
  const search = {
    employee: `${AISHA},${SAM}`,
    from: "2026-09-01",
    to: "2026-12-01",
    labels: CLIENT,
  };

  expect(claimExportOf(search, "paid").filter).toEqual([
    { field: "status", inJson: ["paid"] },
    { field: "employee", inJson: [AISHA, SAM] },
    { field: "submitted", fromJson: "2026-09-01", toJson: "2026-12-01" },
    { field: "labels", inJson: [CLIENT] },
  ]);
});

test("an unfiltered list exports every claim", () => {
  expect(claimExportOf({}, "all").filter).toEqual([]);
});
