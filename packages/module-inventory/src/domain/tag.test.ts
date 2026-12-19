import { expect, it } from "vitest";

import { numberedTag } from "./tag";

it.each([
  [1, "00001"],
  [42, "00042"],
  [123456, "123456"],
])("numbers tag %d as %s", (next, tag) => {
  expect(numberedTag(next)).toBe(tag);
});
