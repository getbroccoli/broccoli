import { expect, it } from "vitest";

import type { StoredGrant } from "../../../core/security";
import { mergeGridGrants, type ProfileGrant } from "./profileGrants";

it("keeps a second stored grant's field limits when the grid saves its actions", () => {
  const stored: StoredGrant[] = [
    {
      key: "employee.manage.all",
      object: "employee",
      actions: ["read", "update"],
      scope: "all",
      fields: "*",
    },
    {
      key: "acme.employee.all",
      object: "employee",
      actions: ["read", "update"],
      scope: "all",
      fields: ["mod.f"],
      sensitiveFields: ["mod.s"],
    },
  ];
  const submitted: ProfileGrant[] = [
    { object: "employee", actions: ["read", "update", "delete"], scope: "all", fields: ["*"] },
  ];

  const merged = reachOf(mergeGridGrants(stored, submitted));
  const expected = reachOf([
    { object: "employee", actions: ["read", "update", "delete"], scope: "all", fields: "*" },
    {
      object: "employee",
      actions: ["read", "update"],
      scope: "all",
      fields: ["mod.f"],
      sensitiveFields: ["mod.s"],
    },
  ]);

  expect(merged).toEqual(expected);
});

/** Each action's reach, so grant grouping, action order and the wildcard's form never matter. */
function reachOf(grants: readonly ProfileGrant[]) {
  return grants
    .flatMap(({ object, actions, scope, fields, sensitiveFields }) =>
      actions.map((action) => ({
        object,
        action,
        scope,
        fields: Array.isArray(fields) && fields.join() === "*" ? "*" : fields,
        sensitiveFields: sensitiveFields ?? [],
      })),
    )
    .toSorted((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
}
