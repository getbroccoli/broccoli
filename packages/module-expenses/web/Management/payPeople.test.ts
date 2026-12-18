import { expect, it } from "vitest";

import { type PayPerson, toPayGroupLabel } from "./payPeople";

const cara: PayPerson = {
  id: "emp-cara",
  firstName: "Cara",
  lastName: "Employee",
  avatarUrl: null,
  bank: null,
};

it("hides a to-pay group name while employee names are still loading", () => {
  expect(toPayGroupLabel(undefined, false)).toBeUndefined();
  expect(toPayGroupLabel(cara, false)).toBeUndefined();
});

it("names a to-pay group with the employee once names have loaded", () => {
  expect(toPayGroupLabel(cara, true)).toBe("Cara Employee");
});

it("leaves a to-pay group unnamed when the employee was not returned", () => {
  expect(toPayGroupLabel(undefined, true)).toBeUndefined();
});
