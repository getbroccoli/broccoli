import { expect, test } from "vitest";

import { type CategoryChoice, ownNameRefusal, setUpInputOf } from "./categoryChoices";

const contract: CategoryChoice = {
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

test.each([
  ["", "required"],
  ["a".repeat(101), "too_long"],
  ["contract", "taken"],
  ["Visa letters", null],
])("the name %j is refused as %j", (name, refusal) => {
  expect(ownNameRefusal(name, [contract])).toBe(refusal);
});
