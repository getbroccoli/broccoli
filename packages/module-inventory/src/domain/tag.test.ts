import { expect, it } from "vitest";

import { importedTag, numberedTag } from "./tag";

it.each([
  [1, "00001"],
  [42, "00042"],
  [123456, "123456"],
])("numbers tag %d as %s", (next, tag) => {
  expect(numberedTag(next)).toBe(tag);
});

it.each([
  ["42", "00042"],
  ["7", "00007"],
  ["0042", "00042"],
  ["00042", "00042"],
  ["12345", "12345"],
  ["LAP-7", "LAP-7"],
])("keeps an imported tag %s as %s", (typed, saved) => {
  expect(importedTag(typed)).toBe(saved);
});
