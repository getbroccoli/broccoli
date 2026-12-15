import { expect, it } from "vitest";
import type { Employees } from "@getbroccoli/sdk/employees";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import { normalizeFieldValue, storedFieldValue } from "./recordFieldValue";

it.for([null, "2026-12-15T14:32:00.000Z"])(
  "refuses normalizing a date-time field value %j",
  async (value) => {
    await expect(
      normalizeFieldValue(
        PrincipalSecurityContext.system(),
        {},
        {} as Employees,
        { name: "createdAt", label: "Created", kind: "datetime" },
        value,
      ),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "createdAt", code: "invalid" }],
    });
  },
);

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
