import { expect, it } from "vitest";

import { idsToRead, stillPicked } from "./listRows";

it("leaves out a ticked row that was claimed or deleted since", () => {
  const rows = new Map([
    ["lunch", { id: "lunch", claimed: false }],
    ["taxi", { id: "taxi", claimed: true }],
  ]);

  const picked = stillPicked(["lunch", "taxi", "deleted"], rows, ({ claimed }) => !claimed);

  expect(picked.map(({ id }) => id)).toEqual(["lunch"]);
});

it("reads the same rows when one on screen is ticked", () => {
  expect(idsToRead(["b", "a"], ["b"])).toEqual(idsToRead(["b", "a"], []));
});

it("reads the ticked rows and the last ones shown when there are more than one read answers", () => {
  const shown = Array.from(
    { length: 1_002 },
    (_, index) => `row-${String(index).padStart(4, "0")}`,
  );

  const ids = idsToRead(shown, ["row-0000"]);

  expect(ids).toHaveLength(1_000);
  expect(ids).toContain("row-0000");
  expect(ids).toContain("row-1001");
  expect(ids).not.toContain("row-0001");
});
