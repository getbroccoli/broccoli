import { expect, it } from "vitest";

import { nextMounted } from "./orgChartBatch";

it("mounts the first batch of shown cards in shown order", () => {
  const shown = ["ada", "ben", "cal", "dan"];

  expect(nextMounted(shown, new Set(), 2)).toEqual(["ada", "ben"]);
});

it("keeps mounted cards and adds the next batch in shown order", () => {
  const shown = ["ada", "ben", "cal", "dan", "eve"];
  const mounted = new Set(["cal", "ada"]);

  expect(nextMounted(shown, mounted, 2)).toEqual(["ada", "ben", "cal", "dan"]);
});

it("drops mounted cards that are no longer shown", () => {
  const shown = ["ada", "ben"];
  const mounted = new Set(["gone", "ada"]);

  expect(nextMounted(shown, mounted, 1)).toEqual(["ada", "ben"]);
});
