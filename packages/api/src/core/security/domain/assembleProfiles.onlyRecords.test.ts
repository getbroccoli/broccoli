import { expect, it } from "vitest";
import type { Grant, ModuleGrant, PermissionObject } from "@getbroccoli/sdk/security";

import { assembleProfiles } from "./assembleProfiles";

it("keeps a root grant narrowing its own object to a registered value", () => {
  const profiles = assembleProfiles([{ ...fleet, grants: [ownUnshared] }], []);

  expect(profiles.EMPLOYEE.grants).toContainEqual(narrowedJobs);
});

it("keeps a module profile grant narrowing its own object to a registered value", () => {
  const profiles = assembleProfiles(
    [{ ...fleet, permissions: { profiles: [{ ...jobOwner, grants: [narrowedJobs] }] } }],
    [],
  );

  expect(profiles["acme.fleet.JOB_OWNER"]?.grants).toEqual([narrowedJobs]);
});

it("refuses a grant narrowing an object that is not the module's own", () => {
  const documents: ModuleGrant = {
    profile: "ADMIN",
    key: "acme.fleet.documents",
    object: "document",
    actions: ["read"],
    scope: "all",
    onlyRecords: { category: ["contract"] },
  };

  expect(() => assembleProfiles([{ ...fleet, grants: [documents] }], [])).toThrow(
    new Error(
      "Module acme.fleet: grant acme.fleet.documents narrows records by onlyRecords on document, which is not one of the module's own objects.",
    ),
  );
});

it("refuses a grant narrowing its own object that registers no property", () => {
  const trucks = { ...ownUnshared, object: "acme.fleet.truck" as PermissionObject };

  expect(() => assembleProfiles([{ ...fleet, grants: [trucks] }], [])).toThrow(
    new Error(
      "Module acme.fleet: grant acme.fleet.own_unshared narrows records by onlyRecords on acme.fleet.truck, which registers no property.",
    ),
  );
});

it.each([
  ["no property", {}],
  ["two properties", { shared: ["false"], status: ["open"] }],
])("refuses a grant narrowing by %s", (_, onlyRecords) => {
  const grant = { ...ownUnshared, onlyRecords };

  expect(() => assembleProfiles([{ ...fleet, grants: [grant] }], [])).toThrow(
    new Error(
      "Module acme.fleet: grant acme.fleet.own_unshared narrows records by onlyRecords, which must name one property.",
    ),
  );
});

it("refuses a grant narrowing by a property its object does not register", () => {
  const grant = { ...ownUnshared, onlyRecords: { status: ["open"] } };

  expect(() => assembleProfiles([{ ...fleet, grants: [grant] }], [])).toThrow(
    new Error(
      "Module acme.fleet: grant acme.fleet.own_unshared narrows records by onlyRecords on a property other than shared.",
    ),
  );
});

it("refuses a grant narrowing to a value the property does not register, without naming it", () => {
  const grant = { ...ownUnshared, onlyRecords: { shared: ["false", "maybe"] } };

  expect(() => assembleProfiles([{ ...fleet, grants: [grant] }], [])).toThrow(
    new Error(
      "Module acme.fleet: grant acme.fleet.own_unshared narrows records by onlyRecords to a value property shared does not register.",
    ),
  );
});

it("refuses a module profile grant narrowing to a value the property does not register", () => {
  const grant = { ...narrowedJobs, onlyRecords: { shared: ["maybe"] } };

  expect(() =>
    assembleProfiles(
      [{ ...fleet, permissions: { profiles: [{ ...jobOwner, grants: [grant] }] } }],
      [],
    ),
  ).toThrow(
    new Error(
      "Module acme.fleet: profile acme.fleet.JOB_OWNER grant acme.fleet.own_unshared narrows records by onlyRecords to a value property shared does not register.",
    ),
  );
});

it.each([
  ["null", null],
  ["a list", [{ shared: ["false"] }]],
  ["a string", "shared"],
  ["a value that is not a list", { shared: "false" }],
])("refuses a grant whose onlyRecords is %s as invalid", (_, onlyRecords) => {
  const grant = { ...ownUnshared, onlyRecords };

  expect(() => assembleProfiles([{ ...fleet, grants: [grant] }], [])).toThrow(
    /^Module acme\.fleet: grant acme\.fleet\.own_unshared has an invalid onlyRecords/,
  );
});

it("refuses a module Employee grant on document beyond its narrowed built-in grants", () => {
  const reports: ModuleGrant = {
    profile: "EMPLOYEE",
    key: "example.documents",
    object: "document",
    actions: ["read"],
    scope: "all_reports",
  };

  expect(() => assembleProfiles([{ id: "example", grants: [reports] }], [])).toThrow(
    new Error(
      "Module example: grant example.documents gives read on document with scope all_reports, beyond what EMPLOYEE holds.",
    ),
  );
});

const narrowedJobs: Grant = {
  key: "acme.fleet.own_unshared",
  object: "acme.fleet.job" as PermissionObject,
  actions: ["read"],
  scope: "self",
  onlyRecords: { shared: ["false"] },
};
const ownUnshared: ModuleGrant = { ...narrowedJobs, profile: "EMPLOYEE" };
const jobOwner = {
  key: "acme.fleet.JOB_OWNER",
  label: "Job owner",
  description: "Changes their own jobs.",
};
const fleet = {
  id: "acme.fleet",
  objects: ["acme.fleet.job", "acme.fleet.truck"],
  properties: {
    "acme.fleet.job": {
      name: "shared",
      values: [
        { value: "false", label: "Unshared", sensitive: true },
        { value: "true", label: "Shared", sensitive: false },
      ],
    },
  },
};
