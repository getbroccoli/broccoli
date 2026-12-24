import { expect, it } from "vitest";

import { byteSizeText } from "./byteSizeText";

it.each([
  [0, "0 B"],
  [1023, "1023 B"],
  [1024, "1 KB"],
  [15_200, "15 KB"],
  [1024 * 1024 - 1, "1.0 MB"],
  [2.5 * 1024 * 1024, "2.5 MB"],
])("shows %d bytes as %s", (bytes, text) => {
  expect(byteSizeText(bytes)).toBe(text);
});
