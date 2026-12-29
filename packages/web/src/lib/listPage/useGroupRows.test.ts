import { expect, it } from "vitest";

import {
  appendGroupRows,
  countsReadAgain,
  groupsToRead,
  type LoadedGroups,
  outdated,
  readFirstRows,
  withGroupRows,
} from "./useGroupRows";

const page = (rows: string[]) => ({ rows, endCursor: null, hasNextPage: false });
const groupRows = (rows: string[]) => ({ ...page(rows), loading: false, failed: false });
const loaded = (queryKey: string, epoch: number): LoadedGroups<string> => ({
  queryKey,
  epoch,
  byGroup: new Map([["a", { ...groupRows(["kept"]), epoch }]]),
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

it("keeps the shown rows while the same query reads again, and reads the open groups", () => {
  const next = outdated(loaded("q1", 0), "q1");

  expect(next.byGroup.get("a")?.rows).toEqual(["kept"]);
  expect(groupsToRead(next, ["a", "b", "folded"], ["folded"])).toEqual(["a", "b"]);
});

it("reads the groups again when the counts do, and for a change during that", () => {
  const idle = { refetching: false, revision: 1 };
  const reading = { refetching: true, revision: 1 };

  expect(countsReadAgain(idle, reading)).toBe(true);
  expect(countsReadAgain(reading, reading)).toBe(false);
  expect(countsReadAgain(reading, { refetching: true, revision: 2 })).toBe(true);
  expect(countsReadAgain(reading, idle)).toBe(false);
});

it("reads a group once per change", () => {
  const next = outdated(loaded("q1", 0), "q1");
  const read = withGroupRows(next, next, "a", groupRows(["new"]));

  expect(groupsToRead(read, ["a"], [])).toEqual([]);
});

it("drops the shown rows when the list shows another query", () => {
  expect(outdated(loaded("q1", 0), "q2").byGroup.size).toBe(0);
});

it("reads as many rows again as Show more had loaded", async () => {
  const pages = new Map([
    [null, { rows: ["1", "2"], endCursor: "2", hasNextPage: true }],
    ["2", { rows: ["3", "4"], endCursor: "4", hasNextPage: true }],
  ]);

  expect(
    await readFirstRows(
      (after) => Promise.resolve(pages.get(after)!),
      3,
      (id) => id,
    ),
  ).toEqual({
    rows: ["1", "2", "3", "4"],
    endCursor: "4",
    hasNextPage: true,
  });
});

it("appends only new rows when a group overlaps the previous page", () => {
  const next = appendGroupRows(
    page(["a", "b"]),
    { rows: ["b", "c"], endCursor: "c", hasNextPage: true },
    (id) => id,
  );
  expect(next.rows).toEqual(["a", "b", "c"]);
});

it("stops a group whose next page does not advance", () => {
  const repeated = { rows: ["a"], endCursor: "a", hasNextPage: true };
  expect(appendGroupRows(repeated, repeated, (id) => id).hasNextPage).toBe(false);
});
