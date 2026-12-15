import { expect, it } from "vitest";

import { fitsPreviewSize, isMarkdownMimeType, MAX_PREVIEW_BYTES } from "./previewText";

it.for(["text/markdown", "text/markdown; charset=utf-8", " TEXT/MARKDOWN ; charset=UTF-8 "])(
  "accepts the Markdown type %j",
  (mimeType) => {
    expect(isMarkdownMimeType(mimeType)).toBe(true);
  },
);

it.for(["text/plain", "application/pdf", "text/markdownish", ""])(
  "rejects the type %j",
  (mimeType) => {
    expect(isMarkdownMimeType(mimeType)).toBe(false);
  },
);

it("accepts a file at the 256 KB preview limit", () => {
  expect(fitsPreviewSize(0)).toBe(true);
  expect(fitsPreviewSize(MAX_PREVIEW_BYTES)).toBe(true);
  expect(MAX_PREVIEW_BYTES).toBe(256 * 1024);
});

it("refuses a file one byte over the preview limit", () => {
  expect(fitsPreviewSize(MAX_PREVIEW_BYTES + 1)).toBe(false);
});
