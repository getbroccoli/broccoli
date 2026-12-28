import { expect, it } from "vitest";

import { fieldMessage } from "./useEmployeeDraft";

it("explains an end date before the start", () => {
  expect(fieldMessage("endDate", "before_start")).toBe("End date can’t be before the start date.");
});

it("explains a start date after the end", () => {
  expect(fieldMessage("startDate", "after_end")).toBe("Start date can’t be after the end date.");
});

it("uses the server's message naming the manager who left", () => {
  const message = "Sam left on 30 Jun 2027.";

  expect(fieldMessage("managerId", "left", message)).toBe(message);
});
