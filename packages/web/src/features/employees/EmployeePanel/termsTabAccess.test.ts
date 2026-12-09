import { expect, it } from "vitest";

import { termsTabAccess } from "./termsTabAccess";

it("lets a holder of terms change terms and the week, and link to Settings", () => {
  expect(termsTabAccess(["employees.MANAGE_TERMS"])).toEqual({
    linksToSettings: true,
    change: true,
    weekEdit: true,
    partEdits: false,
  });
});

it("lets a holder of time off settings edit only the person's own time off rules", () => {
  expect(termsTabAccess(["timeOff.MANAGE_SETTINGS"])).toEqual({
    linksToSettings: false,
    change: false,
    weekEdit: false,
    partEdits: true,
  });
});

it("gives nothing to a holder of the workspace alone", () => {
  expect(termsTabAccess(["MANAGE_WORKSPACE"])).toEqual({
    linksToSettings: false,
    change: false,
    weekEdit: false,
    partEdits: false,
  });
});

it("gives everything to a holder of terms and time off settings", () => {
  expect(termsTabAccess(["employees.MANAGE_TERMS", "timeOff.MANAGE_SETTINGS"])).toEqual({
    linksToSettings: true,
    change: true,
    weekEdit: true,
    partEdits: true,
  });
});
