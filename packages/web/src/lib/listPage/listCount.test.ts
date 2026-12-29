import { expect, it } from "vitest";

import { listCount } from "./listCount";

const labels = { label: "Issue", labelPlural: "Issues" };

it("shows progress against the filtered total", () => {
  expect(listCount({ ...labels, loaded: 50, more: true, total: 1248 })).toEqual({
    text: "50 of 1,248 issues",
    compact: "50 / 1,248",
  });
});

it("marks a lower bound while more rows are available without a total", () => {
  expect(listCount({ ...labels, loaded: 50, more: true }).text).toBe("50+ issues");
});

it("shows the final count once without a progress fraction", () => {
  expect(listCount({ ...labels, loaded: 1, total: 1 }).text).toBe("1 issue");
});

it("counts empty results", () => {
  expect(listCount({ ...labels, loaded: 0 }).text).toBe("0 issues");
});
