import { expect, it } from "vitest";

import type { PermissionProfile } from "../cache";
import { otherGrants } from "./grantExtras";
import {
  extraGrantsOf,
  grantInputsOf,
  gridGrants,
  ticksOfProfile,
  toggleTick,
} from "./profileDraft";

it.each([
  {
    name: "an unknown scope",
    grant: stored({ object: "document", actions: ["read"], scope: "workflow" }),
    changed: "employee",
    expected: [
      { object: "employee", actions: ["read"], scope: "all" },
      { object: "document", actions: ["read"], scope: "workflow" },
    ],
  },
  {
    name: "an unknown action",
    grant: stored({ object: "employee", actions: ["administer"], scope: "all" }),
    changed: "document",
    expected: [
      { object: "document", actions: ["read"], scope: "all" },
      { object: "employee", actions: ["administer"], scope: "all" },
    ],
  },
  {
    name: "empty actions",
    grant: stored({ object: "document", actions: [], scope: "all" }),
    changed: "employee",
    expected: [
      { object: "employee", actions: ["read"], scope: "all" },
      { object: "document", actions: [], scope: "all" },
    ],
  },
])(
  "keeps a stored grant with $name as an other grant when another object's grid changes",
  ({ grant, changed, expected }) => {
    const profile = { ...BASE, grants: [grant] };
    const parsed = gridGrants(profile.grants);
    const ticks = ticksOfProfile(profile, OBJECTS);

    expect(parsed).toEqual([{ object: grant.object, actions: grant.actions, scope: grant.scope }]);
    expect(otherGrants(parsed, OBJECTS)).toEqual(parsed);
    expect(extraGrantsOf(profile, OBJECTS)).toEqual(parsed);
    expect(ticks).toEqual({ document: {}, employee: {} });
    expect(grantInputsOf(OBJECTS, ticks, profile)).toBeUndefined();

    ticks[changed] = toggleTick(ticks[changed]!, "all", "read", true);

    expect(grantInputsOf(OBJECTS, ticks, profile)).toEqual(expected);
  },
);

function stored(
  overrides: Partial<PermissionProfile["grants"][number]> = {},
): PermissionProfile["grants"][number] {
  return {
    key: "grant",
    object: "document",
    actions: ["read"],
    scope: "all",
    fields: null,
    fieldsWildcard: false,
    sensitiveFields: null,
    onlyRecords: null,
    hasOnlyRecords: false,
    ...overrides,
  };
}

const BASE = {
  key: "custom.00000000-0000-4000-8000-000000000000",
  id: "custom.00000000-0000-4000-8000-000000000000",
  label: "Ops",
  description: null,
  builtIn: false,
  active: true,
  peopleCount: 0,
  operations: [],
  updatedAt: "2026-12-07T00:00:00.000Z",
  coreGrants: [],
  codeGrants: [],
  codeOperations: [],
};

const OBJECTS = [
  { object: "document", actions: ["read"], fields: [], property: null },
  { object: "employee", actions: ["read"], fields: [], property: null },
];
