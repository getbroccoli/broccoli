import { expect, it, vi } from "vitest";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { recordProcessActions } from "./recordProcessActions";

it("refuses params naming a record type with custom fields that no module record port serves", () => {
  const recordTypes = {
    employee: { customFields: { label: "People" }, permissions: { object: "employee" } },
  } as unknown as RecordTypeRegistry;
  const action = recordProcessActions({ setFields: vi.fn(), recordTypes })["records.setFields"];

  const parsed = action.params.safeParse({
    recordType: "employee",
    recordId: "01900000-0000-7000-8000-000000000000",
    values: { "custom.startBonus": "100" },
  });

  expect(parsed.success).toBe(false);
});
