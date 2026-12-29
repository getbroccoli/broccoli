import { expect, it } from "vitest";

import { refusalTextOf } from "./downloadExport";

it.each([
  [
    "the module's sentence when it blocks",
    { code: "blocked", error: "Oliver Bennett has no bank details." },
    "Oliver Bennett has no bank details.",
  ],
  [
    "which records are gone",
    { code: "not_found", error: "Some of these records are gone." },
    "Some of these records are gone.",
  ],
  [
    "what to do when the server failed",
    { code: "failed", error: "Something went wrong." },
    "The file could not be made. Try again.",
  ],
  ["what to do when there is no answer", null, "The file could not be made. Try again."],
])("shows %s", (_what, body, text) => {
  expect(refusalTextOf(body)).toBe(text);
});
