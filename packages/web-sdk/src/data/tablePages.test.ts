import { expect, it } from "vitest";

import { appendPage, heldPage, nextCursor } from "./tablePages";

const page = (cursor: string | null, ...ids: string[]) => ({
  edges: ids.map((id) => ({ node: { id } })),
  pageInfo: { hasNextPage: cursor !== null, endCursor: cursor },
});

it("keeps the first occurrence of overlapping rows in server order", () => {
  const next = appendPage(page("a", "3", "1"), page("b", "1", "2", "2"), (row) => row.id);
  expect(next).toEqual(page("b", "3", "1", "2"));
});

it("stops when the server repeats a cursor", () => {
  expect(nextCursor(page("a", "1"), ["a", "b"])).toBeUndefined();
});

it("stops on an empty page even if the server advertises more", () => {
  expect(nextCursor(page("b"), ["a"])).toBeUndefined();
});

it("accepts a final page without a cursor", () => {
  const next = appendPage(page("a", "1"), page(null, "2"), (row) => row.id);
  expect(next).toEqual(page(null, "1", "2"));
});

it("keeps the loaded range visible until a refresh reaches the old row count", () => {
  const previous = page(null, "1", "2");
  expect(heldPage(previous, page("a", "1"))).toBe(previous);
  expect(heldPage(previous, page("b", "1", "changed"))).toBeUndefined();
});

it("releases the old range when the refreshed list is shorter", () => {
  expect(heldPage(page(null, "1", "2"), page(null, "1"))).toBeUndefined();
});
