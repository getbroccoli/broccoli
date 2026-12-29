import { expect, test } from "vitest";

import {
  type CategoryChoice,
  ownNameRefusal,
  setUpInputOf,
  withOwnChoice,
} from "./categoryChoices";

const contract: CategoryChoice = {
  rowId: 0,
  suggestionKey: "contract",
  name: "Contract",
  kind: "EMPLOYEE_DOCUMENTS",
  sensitive: false,
  visibility: "VISIBLE_TO_HR_AND_EMPLOYEE",
  confirmedLosingProfileKeys: [],
  chosen: true,
};
const visaLetters: CategoryChoice = {
  ...contract,
  rowId: 1,
  suggestionKey: null,
  name: "Visa letters",
  sensitive: true,
  confirmedLosingProfileKeys: ["ADMIN"],
};

test("only the ticked categories are set up", () => {
  const input = setUpInputOf([
    contract,
    { ...contract, suggestionKey: "payslips", name: "Payslips", chosen: false },
    visaLetters,
    { ...visaLetters, name: "Board papers", chosen: false },
  ]);

  expect(input).toEqual({
    suggestionKeys: ["contract"],
    ownCategories: [
      {
        name: "Visa letters",
        kind: "EMPLOYEE_DOCUMENTS",
        sensitive: true,
        visibility: "VISIBLE_TO_HR_AND_EMPLOYEE",
        confirmedLosingProfileKeys: ["ADMIN"],
      },
    ],
  });
});

test("an unticked own category gives way to a new one with its name", () => {
  const unticked = { ...visaLetters, chosen: false };
  const again = { ...visaLetters, confirmedLosingProfileKeys: ["ADMIN", "MANAGERS"] };

  expect(ownNameRefusal("visa letters", [contract, unticked])).toBeNull();
  expect(withOwnChoice(again, [contract, unticked])).toEqual([contract, again]);
});

test("a ticked own category keeps its name", () => {
  expect(ownNameRefusal("visa letters", [contract, visaLetters])).toBe("taken");
});

test.each([
  ["", "required"],
  ["a".repeat(101), "too_long"],
  ["contract", "taken"],
  ["Visa letters", null],
])("the name %j is refused as %j", (name, refusal) => {
  expect(ownNameRefusal(name, [contract])).toBe(refusal);
});

test("editing Policies replaces the suggestion with the confirmed sensitive category", () => {
  const policies: CategoryChoice = {
    ...contract,
    rowId: 1,
    name: "Policies",
    kind: "COMPANY_DOCUMENTS",
    suggestionKey: "policies",
    visibility: "VISIBLE_TO_EVERYONE",
    chosen: false,
  };
  const draft = {
    name: policies.name,
    kind: policies.kind,
    sensitive: true,
    visibility: "VISIBLE_TO_HR_ONLY" as const,
    confirmedLosingProfileKeys: ["ADMIN"],
  };
  const choices = [policies, contract];

  expect(ownNameRefusal(draft.name, choices, policies)).toBeNull();
  const edited = withOwnChoice(draft, choices, policies);
  expect(edited).toEqual([
    { ...draft, rowId: policies.rowId, suggestionKey: null, chosen: true },
    contract,
  ]);
  expect(setUpInputOf(edited)).toEqual({ suggestionKeys: ["contract"], ownCategories: [draft] });
});
