import { expect, it } from "vitest";

import type { PermissionProfile } from "../cache";
import {
  changedCount,
  extraGrantsOf,
  grantInputsOf,
  ticksOfProfile,
  withoutGrant,
} from "./profileDraft";
import type { ProfileGrant } from "./profileGrid";

it("lists restricted grants before other grants", () => {
  const profile = {
    ...BASE,
    grants: [
      stored({ key: "item", object: "acme.example.item", onlyRecords: null }),
      stored({
        key: "document",
        actions: ["read"],
        scope: "all",
        onlyRecords: { category: ["certificates"] },
      }),
      stored({ key: "empty", scope: "all_reports", onlyRecords: { category: [] } }),
    ],
  };

  expect(extraGrantsOf(profile, OBJECTS)).toEqual([
    {
      object: "document",
      actions: ["read"],
      scope: "all",
      onlyRecords: { category: ["certificates"] },
    },
    { object: "acme.example.item", actions: ["read"], scope: "all" },
    {
      object: "document",
      actions: ["read"],
      scope: "all_reports",
      onlyRecords: { category: [] },
    },
  ]);
});

it("lists no extra grants for a new profile", () => {
  expect(extraGrantsOf(null, OBJECTS)).toEqual([]);
});

it("removes a grant matching another ignoring list orders", () => {
  const target: ProfileGrant = {
    object: "document",
    actions: ["read", "delete"],
    scope: "all",
    fields: ["title", "category"],
    sensitiveFields: ["salary", "notes"],
    onlyRecords: { category: ["certificates", "contract"], status: ["open", "closed"] },
  };
  const reordered: ProfileGrant = {
    object: "document",
    actions: ["delete", "read"],
    scope: "all",
    fields: ["category", "title"],
    sensitiveFields: ["notes", "salary"],
    onlyRecords: { status: ["closed", "open"], category: ["contract", "certificates"] },
  };
  const other: ProfileGrant = { object: "employee", actions: ["read"], scope: "all" };

  expect(withoutGrant([reordered, other], target)).toEqual([other]);
});

it("keeps a grant whose wildcard fields or restriction differs when removing another", () => {
  const target: ProfileGrant = {
    object: "document",
    actions: ["read"],
    scope: "all",
    fields: ["title"],
    onlyRecords: { category: ["certificates"] },
  };
  const wildcard: ProfileGrant = { ...target, fields: "*" };
  const otherValue: ProfileGrant = { ...target, onlyRecords: { category: ["contract"] } };
  const noRestriction: ProfileGrant = {
    object: "document",
    actions: ["read"],
    scope: "all",
    fields: ["title"],
  };
  const noFields: ProfileGrant = {
    object: "document",
    actions: ["read"],
    scope: "all",
    onlyRecords: { category: ["certificates"] },
  };

  expect(withoutGrant([wildcard, otherValue, noRestriction, noFields], target)).toEqual([
    wildcard,
    otherValue,
    noRestriction,
    noFields,
  ]);
});

it("sends the complete list without a removed extra grant and omits an unchanged one", () => {
  const ticks = ticksOfProfile(PROFILE, OBJECTS);
  const extra = extraGrantsOf(PROFILE, OBJECTS);
  const remaining = withoutGrant(extra, DOCUMENT_RESTRICTED);

  expect(grantInputsOf(OBJECTS, ticks, PROFILE)).toBeUndefined();
  expect(grantInputsOf(OBJECTS, ticks, PROFILE, remaining)).toEqual([EMPLOYEE_READ, ITEM_OTHER]);
});

it("counts removing an extra grant as one change and restoring it as none", () => {
  const ticks = ticksOfProfile(PROFILE, OBJECTS);
  const extra = extraGrantsOf(PROFILE, OBJECTS);
  const removed = withoutGrant(extra, DOCUMENT_RESTRICTED);
  const count = (extraGrants: readonly ProfileGrant[]) =>
    changedCount({
      profile: PROFILE,
      objects: OBJECTS,
      label: PROFILE.label,
      description: "",
      ticks,
      extraGrants,
    });

  expect(count(extra)).toBe(0);
  expect(count(removed)).toBe(1);
  expect(grantInputsOf(OBJECTS, ticks, PROFILE, removed)).toEqual([EMPLOYEE_READ, ITEM_OTHER]);
  expect(grantInputsOf(OBJECTS, ticks, PROFILE, extra)).toBeUndefined();
});

it("compares a code restricted document grant as an extra grant of a built-in profile", () => {
  const builtIn = {
    ...BASE,
    key: "EMPLOYEE",
    id: "EMPLOYEE",
    label: "Employee",
    builtIn: true,
    grants: [
      stored({ key: "employee.read.all", object: "employee" }),
      stored({
        key: "document.read.reports",
        scope: "all_reports",
        onlyRecords: { category: ["certificates"] },
      }),
    ],
    codeGrants: [
      stored({ key: "employee.read.all", object: "employee" }),
      stored({
        key: "document.read.reports",
        scope: "all_reports",
        onlyRecords: { category: ["certificates"] },
      }),
    ],
  };
  const ticks = ticksOfProfile(builtIn, OBJECTS);
  const extra = extraGrantsOf(builtIn, OBJECTS);
  const removed = withoutGrant(extra, DOCUMENT_RESTRICTED);

  expect(extra).toEqual([DOCUMENT_RESTRICTED]);
  expect(
    changedCount({
      profile: builtIn,
      objects: OBJECTS,
      label: builtIn.label,
      description: "",
      ticks,
      extraGrants: removed,
    }),
  ).toBe(1);
  expect(grantInputsOf(OBJECTS, ticks, builtIn, removed)).toEqual([EMPLOYEE_READ]);
});

function stored(
  overrides: Partial<Omit<StoredGrant, "onlyRecords">> & { onlyRecords?: unknown } = {},
): StoredGrant {
  return {
    key: "grant",
    object: "document",
    actions: ["read"],
    scope: "all",
    fields: null,
    sensitiveFields: null,
    ...overrides,
    onlyRecords: (overrides.onlyRecords ?? null) as StoredGrant["onlyRecords"],
  };
}

type StoredGrant = PermissionProfile["grants"][number];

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
  codeGrants: [],
  codeOperations: [],
};

const EMPLOYEE_READ: ProfileGrant = {
  object: "employee",
  actions: ["read"],
  scope: "all",
};

const DOCUMENT_RESTRICTED: ProfileGrant = {
  object: "document",
  actions: ["read"],
  scope: "all_reports",
  onlyRecords: { category: ["certificates"] },
};

const ITEM_OTHER: ProfileGrant = {
  object: "acme.example.item",
  actions: ["read"],
  scope: "all",
};

const PROFILE = {
  ...BASE,
  grants: [
    stored({ key: "employee.read", object: "employee" }),
    stored({
      key: "document.read",
      scope: "all_reports",
      onlyRecords: { category: ["certificates"] },
    }),
    stored({ key: "item.read", object: "acme.example.item", onlyRecords: null }),
  ],
};

const DOCUMENT_OBJECT = {
  object: "document",
  actions: ["read"],
  fields: [],
  property: null,
};

const EMPLOYEE_OBJECT = {
  object: "employee",
  actions: ["read"],
  fields: [],
  property: null,
};

const OBJECTS = [DOCUMENT_OBJECT, EMPLOYEE_OBJECT];
