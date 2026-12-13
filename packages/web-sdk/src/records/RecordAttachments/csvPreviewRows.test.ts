import { expect, it } from "vitest";

import { csvPreviewRows } from "./csvPreviewRows";

it("reads quoted commas, escaped quotes and multiline cells as text", () => {
  expect(csvPreviewRows('name,note\r\n"Megan, Fox","A ""quote""\r\nthen <b>text</b>"')).toEqual({
    rows: [
      ["name", "note"],
      ["Megan, Fox", 'A "quote"\r\nthen <b>text</b>'],
    ],
    truncated: false,
  });
});

it.each([
  { count: 50, truncated: false },
  { count: 51, truncated: true },
])("previews $count rows with truncated=$truncated", ({ count, truncated }) => {
  const rows = Array.from({ length: count }, (_, index) => [String(index + 1)]);

  expect(csvPreviewRows(rows.join("\n"))).toEqual({ rows: rows.slice(0, 50), truncated });
});

it("refuses malformed quoting and cells or rows wider than the preview allows", () => {
  expect(csvPreviewRows('"unterminated')).toBeNull();
  expect(csvPreviewRows("x".repeat(1_001))).toBeNull();
  expect(csvPreviewRows(Array(51).fill("x").join(","))).toBeNull();
});
