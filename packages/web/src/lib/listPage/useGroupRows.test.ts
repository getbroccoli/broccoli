import { expect, it } from "vitest";

import { type LoadedGroups, withGroupRows } from "./useGroupRows";

const page = (rows: string[]) => ({ rows, endCursor: null, hasNextPage: false });
const groupRows = (rows: string[]) => ({ ...page(rows), loading: false, failed: false });
const loaded = (queryKey: string, epoch: number): LoadedGroups<string> => ({
  queryKey,
  epoch,
  byGroup: new Map([["a", groupRows(["kept"])]]),
});

it("adds a group's rows beside the others of the same query", () => {
  const next = withGroupRows(
    loaded("q1", 0),
    { queryKey: "q1", epoch: 0 },
    "b",
    groupRows(["new"]),
  );

  expect([...next.byGroup.keys()]).toEqual(["a", "b"]);
});

it("drops rows read for a query the list no longer shows", () => {
  const current = loaded("q2", 0);

  expect(withGroupRows(current, { queryKey: "q1", epoch: 0 }, "b", groupRows(["old"]))).toBe(
    current,
  );
});

it("drops rows read before the groups were reset", () => {
  const current = loaded("q1", 1);

  expect(withGroupRows(current, { queryKey: "q1", epoch: 0 }, "b", groupRows(["old"]))).toBe(
    current,
  );
});
