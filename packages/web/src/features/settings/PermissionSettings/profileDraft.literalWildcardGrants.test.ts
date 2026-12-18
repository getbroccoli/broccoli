import { expect, it } from "vitest";

import type { PermissionProfile } from "../cache";
import {
  extraGrantsOf,
  grantInputsOf,
  gridGrants,
  ticksOfProfile,
  toggleTick,
  withoutGrant,
} from "./profileDraft";
import type { ProfileGrant, RecordAction } from "./profileGrid";

it.each([
  { name: "create", actions: ["create"] as RecordAction[] },
  { name: "read", actions: ["read"] as RecordAction[] },
  { name: "read and update", actions: ["read", "update"] as RecordAction[] },
])(
  "keeps a stored literal wildcard grant with $name as an other grant when another object's grid changes",
  ({ actions }) => {
    const profile = {
      ...BASE,
      grants: [
        stored({
          key: "employee.grant",
          object: "employee",
          actions,
          scope: "all",
          fields: ["*"],
          fieldsWildcard: false,
          sensitiveFields: null,
          onlyRecords: null,
          hasOnlyRecords: false,
        }),
      ],
    };
    const grant: ProfileGrant = { object: "employee", actions, scope: "all", fields: ["*"] };
    const parsed = gridGrants(profile.grants);
    const extra = extraGrantsOf(profile, OBJECTS);
    const ticks = ticksOfProfile(profile, OBJECTS);

    expect(parsed).toEqual([grant]);
    expect(extra).toEqual([grant]);
    expect(ticks).toEqual({ document: {}, employee: {} });
    expect(grantInputsOf(OBJECTS, ticks, profile)).toBeUndefined();

    ticks.document = toggleTick(ticks.document!, "all", "read", true);

    expect(grantInputsOf(OBJECTS, ticks, profile)).toEqual([
      DOCUMENT_READ,
      { object: "employee", actions, scope: "all", fields: ["*"], fieldsWildcard: false },
    ]);
    expect(grantInputsOf(OBJECTS, ticks, profile, withoutGrant(extra, grant))).toEqual([
      DOCUMENT_READ,
    ]);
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

const DOCUMENT_READ = {
  object: "document",
  actions: ["read"],
  scope: "all",
};

const OBJECTS = [
  { object: "document", actions: ["read"], fields: [], property: null },
  {
    object: "employee",
    actions: ["read", "create", "update"],
    fields: [],
    property: null,
  },
];
