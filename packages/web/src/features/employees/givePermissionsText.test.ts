import { expect, it } from "vitest";

import { givePermissionsText } from "./givePermissionsText";

it.each([
  { selected: 2, expected: "Permissions given to 2 people." },
  { selected: 1, expected: "Permissions given to 1 person." },
])("says permissions went to all $selected selected", ({ selected, expected }) => {
  const text = givePermissionsText({ selected, historyLines: lines(selected), skipped: [] });

  expect(text).toBe(expected);
});

it.each([
  { selected: 3, expected: "Permissions given to 1 person. 2 people already had them." },
  { selected: 2, expected: "Permissions given to 1 person. 1 person already had them." },
])("counts those who already had them among $selected selected", ({ selected, expected }) => {
  const text = givePermissionsText({ selected, historyLines: lines(1), skipped: [] });

  expect(text).toBe(expected);
});

it("names the owner as skipped", () => {
  const text = givePermissionsText({
    selected: 2,
    historyLines: lines(1),
    skipped: [{ employee: { firstName: "Olivia", lastName: "Owen" }, reason: "IS_OWNER" }],
  });

  expect(text).toBe("Permissions given to 1 person. The owner keeps their own: Olivia Owen.");
});

it.each([
  {
    names: [["Carl", "Brown"]],
    expected: "Permissions given to 1 person. Not invited yet: Carl Brown.",
  },
  {
    names: [
      ["Carl", "Brown"],
      ["Dina", "Lee"],
    ],
    expected: "Permissions given to 1 person. Not invited yet: Carl Brown and Dina Lee.",
  },
])("names $names.length not invited yet", ({ names, expected }) => {
  const text = givePermissionsText({
    selected: 1 + names.length,
    historyLines: lines(1),
    skipped: names.map(([firstName, lastName]) => ({
      employee: { firstName: firstName!, lastName: lastName! },
      reason: "NOT_INVITED_YET" as const,
    })),
  });

  expect(text).toBe(expected);
});

it("says no permissions changed when everyone was skipped or had them", () => {
  const text = givePermissionsText({
    selected: 2,
    historyLines: [],
    skipped: [{ employee: { firstName: "Carl", lastName: "Brown" }, reason: "NOT_INVITED_YET" }],
  });

  expect(text).toBe(
    "No permissions changed. 1 person already had them. Not invited yet: Carl Brown.",
  );
});

function lines(count: number) {
  return Array.from({ length: count }, (_, index) => ({ id: String(index + 1) }));
}
