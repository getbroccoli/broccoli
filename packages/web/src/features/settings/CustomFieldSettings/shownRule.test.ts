import { expect, it } from "vitest";

import { shownControllers, shownText, shownValues } from "./shownRule";

it("offers choice fields with options and link fields that have no rule, never the field itself", () => {
  expect(shownControllers(record, "custom.visaExpiry").map(({ id }) => id)).toEqual([
    "categoryId",
    "custom.rightToWork",
  ]);
  expect(shownControllers(record, "custom.rightToWork").map(({ id }) => id)).toEqual([
    "categoryId",
  ]);
});

it("reads a rule as the controlling field and its value labels", () => {
  const rule = { field: "custom.rightToWork", values: ["visa", "settled"] };

  expect(shownText(rule, record, {})).toBe("Right to work is Visa or Settled status");
});

it("names a link value by its record title, or its id until the title loads", () => {
  const rule = { field: "categoryId", values: ["vehicle", "phone"] };

  expect(shownText(rule, record, { vehicle: "Vehicle" })).toBe("Category is Vehicle or phone");
});

it("offers a choice's active options and the inactive ones the rule already names", () => {
  const controller = {
    id: "custom.rightToWork",
    label: "Right to work",
    to: null,
    options: [
      choice("visa", "Visa"),
      { id: "old", label: "Old", active: false },
      { id: "gone", label: "Gone", active: false },
    ],
  };

  expect(shownValues(controller, {}, ["gone"]).map(({ id }) => id)).toEqual(["visa", "gone"]);
});

const choice = (id: string, label: string) => ({ id, label, active: true });

const record = {
  builtInFields: [
    { name: "status", label: "Status", kind: "CHOICE", options: [], to: null, shownWhen: null },
    {
      name: "categoryId",
      label: "Category",
      kind: "LINK",
      options: [],
      to: "inventory.category",
      shownWhen: null,
    },
    { name: "notes", label: "Notes", kind: "TEXT", options: [], to: null, shownWhen: null },
  ],
  fields: [
    {
      id: "custom.rightToWork",
      label: "Right to work",
      type: "CHOICE",
      active: true,
      sensitive: false,
      options: [
        choice("british", "British"),
        choice("visa", "Visa"),
        choice("settled", "Settled status"),
      ],
      shownWhen: null,
    },
    {
      id: "custom.salaryBand",
      label: "Salary band",
      type: "CHOICE",
      active: true,
      sensitive: true,
      options: [choice("a", "A")],
      shownWhen: null,
    },
    {
      id: "custom.visaExpiry",
      label: "Visa expiry",
      type: "DATE",
      active: true,
      sensitive: false,
      options: [],
      shownWhen: { field: "custom.rightToWork", values: ["visa"] },
    },
  ],
};
