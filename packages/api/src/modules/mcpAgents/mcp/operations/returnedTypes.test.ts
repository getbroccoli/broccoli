import { expect, it } from "vitest";

import { library } from "#test/support";
import { FULL_RETURNS_LENGTH, returnedTypesOf } from "./returnedTypes";

it("prints the types an operation answers with, nearest first", () => {
  const types = returnedTypesOf(library.operation("book"), FULL_RETURNS_LENGTH);

  expect(types.split("\n").filter((line) => /^(Returns|type)/.test(line))).toEqual([
    "Returns Book",
    "type Book {",
    "type Author {",
    "type ReviewPage {",
    "type ReviewEdge {",
    "type Review {",
  ]);
});

it("names the types it has no room for", () => {
  expect(returnedTypesOf(library.operation("book"), 200)).toContain(
    "# Not shown: ReviewPage, ReviewEdge, Review. Call find_operations with the exact name to see them.",
  );
});
