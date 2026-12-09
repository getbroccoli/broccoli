import { expect, it } from "vitest";

import { customFieldRows } from "./customFieldRows";

it("lists built-in and custom fields together from A to Z, ignoring case", () => {
  const labels = customFieldRows(people, { hideBuiltIn: false }).map(({ label }) => label);

  expect(labels).toEqual(["First name", "Job title", "T-shirt size", "territory"]);
});

it("says who added each field", () => {
  expect(customFieldRows(people, { hideBuiltIn: false })).toEqual([
    { id: "firstName", label: "First name", addedBy: { kind: "builtIn" }, inactive: false },
    { id: "jobTitle", label: "Job title", addedBy: { kind: "builtIn" }, inactive: false },
    {
      id: "custom.tShirtSize",
      label: "T-shirt size",
      addedBy: { kind: "settings" },
      inactive: true,
    },
    {
      id: "example.territory",
      label: "territory",
      addedBy: { kind: "module", module: "example" },
      inactive: false,
    },
  ]);
});

it("leaves out built-in fields when they are hidden", () => {
  const ids = customFieldRows(people, { hideBuiltIn: true }).map(({ id }) => id);

  expect(ids).toEqual(["custom.tShirtSize", "example.territory"]);
});

const people = {
  builtInFields: [
    { name: "jobTitle", label: "Job title" },
    { name: "firstName", label: "First name" },
  ],
  fields: [
    {
      id: "example.territory",
      module: "example",
      label: "territory",
      active: true,
      addedInSettings: false,
    },
    {
      id: "custom.tShirtSize",
      module: "custom",
      label: "T-shirt size",
      active: false,
      addedInSettings: true,
    },
  ],
};
