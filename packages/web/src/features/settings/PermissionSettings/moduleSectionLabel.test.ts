import { expect, it } from "vitest";

import { moduleSectionLabel } from "./moduleSectionLabel";

it("calls the employees section People", () => {
  expect(moduleSectionLabel("employees")).toBe("People");
});

it("names another module's section after its id in words", () => {
  expect(moduleSectionLabel("timeOff")).toBe("Time off");
});
