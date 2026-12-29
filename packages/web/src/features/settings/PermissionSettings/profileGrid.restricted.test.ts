import { expect, it } from "vitest";

import { otherGrants, restrictedGrants, ticksOf } from "./profileGrid";
import type { ProfileGrant } from "./profileGrid";

it("gives no tick for a grant restricted to records", () => {
  const restricted: ProfileGrant = {
    object: "document",
    actions: ["read"],
    scope: "all_reports",
    onlyRecords: { category: ["certificates"] },
  };
  const ordinary: ProfileGrant = { object: "document", actions: ["read"], scope: "all" };

  expect(ticksOf("document", [restricted])).toEqual({});
  expect(ticksOf("document", [restricted, ordinary]).all).toEqual(["read"]);
});

it("keeps the grants whose record restriction names one property with values", () => {
  const certificates = restrictedGrant({ category: ["certificates"] });
  const team = restrictedGrant({ team: ["ops"] });
  const ordinary: ProfileGrant = { object: "employee", actions: ["read"], scope: "all" };
  const malformed = [
    restrictedGrant({ category: [] }),
    restrictedGrant({ category: [""] }),
    restrictedGrant({ category: "x" }),
    restrictedGrant({ a: ["x"], b: ["y"] }),
    restrictedGrant([]),
    restrictedGrant({}),
    ordinary,
  ];

  expect(restrictedGrants([certificates, ...malformed, team])).toEqual([certificates, team]);
});

it("lists the grants the grid cannot show as other grants in their order", () => {
  const objects = [
    { object: "employee", actions: ["read", "create", "update"] },
    { object: "document", actions: ["read"] },
  ];
  const offeredRead: ProfileGrant = { object: "employee", actions: ["read"], scope: "all" };
  const offeredCreate: ProfileGrant = { object: "employee", actions: ["create"], scope: "all" };
  const restricted: ProfileGrant = {
    object: "document",
    actions: ["read"],
    scope: "all",
    onlyRecords: { category: ["certificates"] },
  };
  const missingObject: ProfileGrant = {
    object: "acme.example.item",
    actions: ["read"],
    scope: "all",
  };
  const missingAction: ProfileGrant = { object: "employee", actions: ["delete"], scope: "all" };
  const createSelf: ProfileGrant = { object: "employee", actions: ["create"], scope: "self" };
  const createDirect: ProfileGrant = {
    object: "employee",
    actions: ["create"],
    scope: "direct_reports",
  };
  const emptyRestriction = restrictedGrant({ category: [] });
  const twoProperties = restrictedGrant({ a: ["x"], b: ["y"] });

  const others = otherGrants(
    [
      offeredRead,
      missingObject,
      restricted,
      missingAction,
      offeredCreate,
      createSelf,
      createDirect,
      emptyRestriction,
      twoProperties,
    ],
    objects,
  );

  expect(others).toEqual([
    missingObject,
    missingAction,
    createSelf,
    createDirect,
    emptyRestriction,
    twoProperties,
  ]);
});

it("lists grants with an unknown scope, empty actions or an unknown action in their order", () => {
  const objects = [{ object: "employee", actions: ["read"] }];
  const ordinary: ProfileGrant = { object: "employee", actions: ["read"], scope: "all" };
  const unknownScope: ProfileGrant = {
    ...ordinary,
    scope: "workflow" as ProfileGrant["scope"],
  };
  const emptyActions: ProfileGrant = { ...ordinary, actions: [] };
  const unknownAction: ProfileGrant = {
    ...ordinary,
    actions: ["administer" as ProfileGrant["actions"][number]],
  };

  expect(otherGrants([ordinary, unknownScope, emptyActions, unknownAction], objects)).toEqual([
    unknownScope,
    emptyActions,
    unknownAction,
  ]);
});

it("lists grants with a literal wildcard field list as other grants in their order", () => {
  const objects = [{ object: "employee", actions: ["read", "create", "update"] }];
  const ordinaryRead: ProfileGrant = { object: "employee", actions: ["read"], scope: "all" };
  const literalRead: ProfileGrant = { ...ordinaryRead, fields: ["*"] };
  const ordinaryCreate: ProfileGrant = { object: "employee", actions: ["create"], scope: "all" };
  const literalCreate: ProfileGrant = { ...ordinaryCreate, fields: ["*"] };
  const ordinaryUpdate: ProfileGrant = {
    object: "employee",
    actions: ["update"],
    scope: "all",
    fields: ["title"],
  };
  const literalUpdate: ProfileGrant = { ...ordinaryUpdate, fields: ["*"] };
  const literalReadUpdate: ProfileGrant = {
    object: "employee",
    actions: ["read", "update"],
    scope: "all",
    fields: ["*"],
  };

  expect(
    otherGrants(
      [
        ordinaryRead,
        literalRead,
        ordinaryCreate,
        literalCreate,
        ordinaryUpdate,
        literalUpdate,
        literalReadUpdate,
      ],
      objects,
    ),
  ).toEqual([literalRead, literalCreate, literalUpdate, literalReadUpdate]);
});

it("ignores an unknown action and an unknown scope in ticksOf", () => {
  const unknownAction: ProfileGrant = {
    object: "document",
    actions: ["administer" as ProfileGrant["actions"][number]],
    scope: "all",
  };
  const unknownScope: ProfileGrant = {
    object: "document",
    actions: ["read"],
    scope: "workflow" as ProfileGrant["scope"],
  };

  expect(ticksOf("document", [unknownAction])).toEqual({});
  expect(ticksOf("document", [unknownScope])).toEqual({});
});

function restrictedGrant(onlyRecords: unknown): ProfileGrant {
  return {
    object: "document",
    actions: ["read"],
    scope: "all",
    onlyRecords,
  };
}
