import { expect, it } from "vitest";

import { storedFieldValue } from "./recordFieldValue";

it("keeps a stored date-time field's ISO instant text", () => {
  expect(storedFieldValue("datetime", "2026-12-15T14:32:00.000Z")).toBe("2026-12-15T14:32:00.000Z");
});

it("stores a date-time field's Date as its UTC instant", () => {
  expect(storedFieldValue("datetime", new Date("2026-12-15T14:32:00.000Z"))).toBe(
    "2026-12-15T14:32:00.000Z",
  );
});

it("stores invalid date-time field text as null", () => {
  expect(storedFieldValue("datetime", "TBD")).toBeNull();
});
