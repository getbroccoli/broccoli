import { expect, it } from "vitest";

import { closeOutcome } from "./newExpenseClose";

it.each([true, false])("closes an unchanged form without a draft when valid is %s", (valid) => {
  expect(closeOutcome({ changed: false, valid })).toBe("nothing");
});

it("saves a draft when the changed form is valid", () => {
  expect(closeOutcome({ changed: true, valid: true })).toBe("draft");
});

it("stays open when the changed form is invalid", () => {
  expect(closeOutcome({ changed: true, valid: false })).toBe("stay");
});
