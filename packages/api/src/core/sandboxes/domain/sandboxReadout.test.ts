import { expect, it } from "vitest";
import { readMailCursor } from "../domain";

const id = "691af964-4146-4cee-8b5a-d41c7c28b6aa";

it.each([
  "2026-02-30T00:00:00.000000Z",
  "2025-02-29T00:00:00Z",
  "2026-01-15T25:00:00Z",
  "2026-01-15T24:00:00Z",
])("rejects a mail cursor with the impossible timestamp %s", (timestamp) => {
  expect(readMailCursor(`${timestamp}_${id}`)).toBeNull();
});

it("keeps all six fractional digits in a leap-day mail cursor", () => {
  const capturedAt = "2024-02-29T10:00:00.123456Z";
  expect(readMailCursor(`${capturedAt}_${id}`)).toEqual({ capturedAt, id });
});
