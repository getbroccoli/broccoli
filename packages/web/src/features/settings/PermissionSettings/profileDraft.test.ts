import { expect, it } from "vitest";

import { grantInputsOf, ticksOfProfile, toggleTick } from "./profileDraft";

it("omits grants from a draft that changes only the label", () => {
  const profile = {
    ...COPY,
    label: "HR",
    grants: [
      {
        key: "custom.00000000-0000-4000-8000-000000000001",
        object: "employee",
        actions: ["update"],
        scope: "direct_reports",
        fields: ["jobTitle"],
        sensitiveFields: ["example.salary"],
      },
    ],
  };
  const objects = [{ object: "employee", actions: ["update"] }];
  const ticks = ticksOfProfile(profile, objects);

  const draft = { label: "People ops", grants: grantInputsOf(objects, ticks, profile) };

  expect(draft.grants).toBeUndefined();
});

it("omits a saved action the catalog hides when another object's grid changes", () => {
  const object = "acme.example.item";
  const profile = {
    ...COPY,
    grants: [
      {
        key: "item",
        object,
        actions: ["read", "act_as"],
        scope: "all",
        fields: null,
        sensitiveFields: [],
      },
    ],
  };
  const objects = [
    { object, actions: ["read"] },
    { object: "employee", actions: ["read"] },
  ];
  const ticks = ticksOfProfile(profile, objects);
  ticks.employee = toggleTick(ticks.employee!, "all", "read", true);

  expect(grantInputsOf(objects, ticks, profile)).toEqual([
    { object, actions: ["read"], scope: "all" },
    { object: "employee", actions: ["read"], scope: "all" },
  ]);
});

const COPY = {
  key: "custom.00000000-0000-4000-8000-000000000000",
  id: "custom.00000000-0000-4000-8000-000000000000",
  label: "Admin copy",
  description: null,
  builtIn: false,
  active: true,
  peopleCount: 0,
  operations: [],
  updatedAt: "2026-12-07T00:00:00.000Z",
};
