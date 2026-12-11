import { expect, it } from "vitest";

import { sameOriginPath } from "./sameOriginPath";

it("keeps a page's path with its query", () => {
  expect(sameOriginPath("/app/bikes?tab=open")).toBe("/app/bikes?tab=open");
});

it.each([
  ["a protocol-relative path", "//elsewhere.example.com/x"],
  ["a backslash", "/\\elsewhere.example.com/x"],
  ["a tab", "/\t/elsewhere.example.com/x"],
  ["a newline", "/\n/elsewhere.example.com/x"],
  ["a carriage return", "/\r/elsewhere.example.com/x"],
  ["a host a URL cannot parse", "//["],
])("returns to the start for %s", (_kind, value) => {
  expect(sameOriginPath(value)).toBe("/");
});
