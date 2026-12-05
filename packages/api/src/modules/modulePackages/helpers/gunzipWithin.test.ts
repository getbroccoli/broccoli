import { gzipSync } from "node:zlib";

import { expect, test } from "vitest";

import { gunzipWithin } from "./gunzipWithin";

test("refuses a package whose unpacked bytes exceed the limit", () => {
  expect(() => gunzipWithin(gzipSync(Buffer.alloc(11)), 10)).toThrow(
    "The package unpacks to more than 10 bytes.",
  );
});

test("returns the unpacked bytes at the limit", () => {
  const bytes = Buffer.alloc(10);

  expect(gunzipWithin(gzipSync(bytes), 10)).toEqual(bytes);
});
