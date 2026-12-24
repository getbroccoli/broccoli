import { expect, it } from "vitest";

import { MAX_TITLE_HIGHLIGHTS, titleHighlightOf } from "./titleHighlightOf";

it.for(["urgent", undefined])("returns no parts for an empty title with %j search", (search) => {
  expect(titleHighlightOf("", search)).toEqual([]);
});

it.for([undefined, "", "   ", "missing"])("leaves the title unmatched for %j search", (search) => {
  expect(titleHighlightOf("Release notes", search)).toEqual([
    { text: "Release notes", matched: false },
  ]);
});

it("covers the title with unmatched and matched runs", () => {
  expect(titleHighlightOf("The urgent Report", "urgent report")).toEqual([
    { text: "The ", matched: false },
    { text: "urgent", matched: true },
    { text: " ", matched: false },
    { text: "Report", matched: true },
  ]);
});

it("merges consecutive matched occurrences into one part", () => {
  expect(titleHighlightOf("abcabc", "abc")).toEqual([{ text: "abcabc", matched: true }]);
});

it("merges overlapping matches into one part", () => {
  expect(titleHighlightOf("Abracadabra", "abra braca")).toEqual([
    { text: "Abraca", matched: true },
    { text: "d", matched: false },
    { text: "abra", matched: true },
  ]);
});

it("bounds dense matches to MAX_TITLE_HIGHLIGHTS runs without truncating the title", () => {
  const title = `${"ab".repeat(MAX_TITLE_HIGHLIGHTS + 3)}tail`;

  const parts = titleHighlightOf(title, "a");

  expect(parts.filter(({ matched }) => matched)).toHaveLength(MAX_TITLE_HIGHLIGHTS);
  expect(parts.map(({ text }) => text).join("")).toBe(title);
  expect(parts.at(-1)).toEqual({
    text: `b${"ab".repeat(3)}tail`,
    matched: false,
  });
});

it("prefers the longest search word at a position", () => {
  expect(titleHighlightOf("abcd", "ab abc")).toEqual([
    { text: "abc", matched: true },
    { text: "d", matched: false },
  ]);
});

it.for([
  {
    name: "regex metacharacters",
    title: "Cost [a+b]*?",
    search: "[a+b]*?",
    expected: [
      { text: "Cost ", matched: false },
      { text: "[a+b]*?", matched: true },
    ],
  },
  {
    name: "a percent sign",
    title: "Rate 50% off",
    search: "%",
    expected: [
      { text: "Rate 50", matched: false },
      { text: "%", matched: true },
      { text: " off", matched: false },
    ],
  },
  {
    name: "an underscore",
    title: "snake_case",
    search: "_",
    expected: [
      { text: "snake", matched: false },
      { text: "_", matched: true },
      { text: "case", matched: false },
    ],
  },
  {
    name: "a backslash",
    title: "C:\\Temp",
    search: "\\",
    expected: [
      { text: "C:", matched: false },
      { text: "\\", matched: true },
      { text: "Temp", matched: false },
    ],
  },
])("matches $name literally", ({ title, search, expected }) => {
  expect(titleHighlightOf(title, search)).toEqual(expected);
});

it("matches Unicode case-insensitively", () => {
  expect(titleHighlightOf("Café Notes", "CAFÉ")).toEqual([
    { text: "Café", matched: true },
    { text: " Notes", matched: false },
  ]);
});
