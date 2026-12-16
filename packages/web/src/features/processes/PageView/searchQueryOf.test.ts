import { expect, it } from "vitest";

import { MAX_SEARCH_LENGTH, MAX_SEARCH_WORDS, searchQueryOf, searchWordsOf } from "./searchQueryOf";

it("trims a search and keeps its internal whitespace", () => {
  expect(searchQueryOf("  urgent\t  two  ")).toBe("urgent\t  two");
});

it.for([undefined, null, 42, {}, [], "", "   \t\n"])("returns no query for %j", (raw) => {
  expect(searchQueryOf(raw)).toBeUndefined();
});

it.for([
  { name: "NUL", raw: "a\u0000b" },
  { name: "a lone surrogate", raw: "A\uD800B" },
])("returns no query for $name", ({ raw }) => {
  expect(searchQueryOf(raw)).toBeUndefined();
});

it("accepts a search of exactly the maximum length and words", () => {
  const long = "a".repeat(MAX_SEARCH_LENGTH);
  const words = Array.from({ length: MAX_SEARCH_WORDS }, (_, index) => `w${index}`).join(" ");

  expect(searchQueryOf(` ${long} `)).toBe(long);
  expect(searchQueryOf(words)).toBe(words);
});

it.for([
  { name: "one character over the maximum length", raw: "a".repeat(MAX_SEARCH_LENGTH + 1) },
  {
    name: "one word over the maximum",
    raw: Array.from({ length: MAX_SEARCH_WORDS + 1 }, (_, index) => `w${index}`).join(" "),
  },
])("returns no query for $name", ({ raw }) => {
  expect(searchQueryOf(raw)).toBeUndefined();
});

it("splits search words on whitespace", () => {
  expect(searchWordsOf("  one\t two\nthree  ")).toEqual(["one", "two", "three"]);
});

it.for([undefined, "", "   \t\n"])("returns no search words for %j", (search) => {
  expect(searchWordsOf(search)).toEqual([]);
});
