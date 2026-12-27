import { expect, it } from "vitest";

import { filledTokens, shownText, storedText, tokensOf } from "./fieldTokens";

const tokens = tokensOf([
  { name: "field_1", label: "App" },
  { name: "field_2", label: "Role" },
  { name: "field_3", label: "Role" },
]);

it("shows a stored text with the fields' own names and stores it back", () => {
  const stored = "Give {firstName} {event.field_2} in {event.field_1}?";
  const shown = "Give {First name} {Role} in {App}?";
  expect(shownText(stored, tokens)).toBe(shown);
  expect(storedText(shown, tokens)).toBe(stored);
});

it("leaves a second field of the same name, and names nobody knows, as they are", () => {
  expect(shownText("{event.field_3} {event.gone}", tokens)).toBe("{event.field_3} {event.gone}");
  expect(storedText("{Unknown} {App", tokens)).toBe("{Unknown} {App");
});

it("reads as the values of a case, keeping the name of a value it lacks", () => {
  const filled = filledTokens(
    [
      { stored: "{firstName}", shown: "{First name}" },
      { stored: "{event.app}", shown: "{App}" },
      { stored: "{event.role}", shown: "{Role}" },
    ],
    { firstName: "Alex", values: { app: "Payroll", role: null } },
  );

  expect(shownText("{firstName}: {event.role} in {event.app}", filled)).toBe(
    "Alex: {Role} in Payroll",
  );
});
