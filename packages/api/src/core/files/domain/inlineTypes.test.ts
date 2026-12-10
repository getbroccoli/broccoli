import { expect, it } from "vitest";

import { opensInline } from "./inlineTypes";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

it("opens only PDF, PNG and JPEG inline", () => {
  expect(
    ["application/pdf", "image/png", "image/jpeg", "image/heic", DOCX, XLSX, "text/plain"].map(
      opensInline,
    ),
  ).toEqual([true, true, true, false, false, false, false]);
});
