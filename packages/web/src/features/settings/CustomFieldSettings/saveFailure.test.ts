import { expect, it } from "vitest";

import { footerErrorMessage, unsentProfileMessage } from "./saveFailure";

it("says why the field was refused when the server names its reason", () => {
  const message = footerErrorMessage(
    {
      __typename: "ConflictError",
      message: "Records or their history hold values of this field, so it stays sensitive.",
    },
    null,
    { label: "Salary band", record: "People" },
  );

  expect(message).toBe(
    "Records or their history hold values of this field, so it stays sensitive.",
  );
});

it("says an active profile's Edit rows are wider than its View rows when its Edit tick changes nothing", () => {
  const message = unsentProfileMessage({ label: "HR", active: true }, true);

  expect(message).toBe(
    "HR can't edit this field yet: its Edit rows are wider than the rows that view it. Give View and Edit on the same rows in Permissions.",
  );
});

it("says the profile is deactivated or the field inactive when either is", () => {
  const inactive =
    "Profile HR is deactivated, or the field is inactive. Make the field active, or activate the profile.";

  expect(unsentProfileMessage({ label: "HR", active: false }, true)).toBe(inactive);
  expect(unsentProfileMessage({ label: "HR", active: true }, false)).toBe(inactive);
});
