import { expect, it } from "vitest";

import { grantInputsOf, ticksOfProfile } from "./profileDraft";

it("omits grants from a draft that changes only the label", () => {
  const key = "custom.00000000-0000-4000-8000-000000000000";
  const profile = {
    key,
    id: key,
    label: "HR",
    description: null,
    builtIn: false,
    active: true,
    peopleCount: 0,
    operations: [],
    updatedAt: "2026-12-07T00:00:00.000Z",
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
