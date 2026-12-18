import { expect, it } from "vitest";

import {
  describeGrants,
  hiddenStoredOperations,
  parseOperations,
  sameGrants,
  type ProfileGrant,
} from "./profileGrants";

it("returns the submitted operations the catalog offers", () => {
  expect(parseOperations(["timeOff.MANAGE_SETTINGS"], CATALOG)).toEqual([
    "timeOff.MANAGE_SETTINGS",
  ]);
});

it.each(["RESET_WORKSPACE", "DEVELOP_MODULES", "gone.MANAGE_X"])(
  "refuses the operation %s, which the catalog does not offer",
  (operation) => {
    expect(() => parseOperations(["MANAGE_WORKSPACE", operation], CATALOG)).toThrowError(
      expect.objectContaining({
        code: "INVALID_INPUT",
        fieldErrors: [{ field: "operations", code: "not_allowed" }],
      }),
    );
  },
);

it("keeps the stored operations the catalog no longer offers", () => {
  expect(
    hiddenStoredOperations(
      ["MANAGE_WORKSPACE", "gone.MANAGE_X", "timeOff.MANAGE_SETTINGS"],
      CATALOG,
    ),
  ).toEqual(["gone.MANAGE_X"]);
});

const CATALOG = [
  "MANAGE_WORKSPACE",
  "MANAGE_PERMISSIONS",
  "MANAGE_MODULE_OPTIONS",
  "employees.MANAGE_TERMS",
  "timeOff.MANAGE_SETTINGS",
];

const NI = "example.nationalInsuranceNumber";

it("describes a read document grant restricted by onlyRecords", () => {
  const grant: ProfileGrant = {
    object: "document",
    actions: ["read"],
    scope: "all_reports",
    onlyRecords: { category: ["performance_review", "certificates"] },
  };

  expect(describeGrants([grant])).toBe(
    "View document (all reports): onlyRecords category: certificates, performance_review",
  );
});

it("describes an edit grant with a sensitive field and onlyRecords", () => {
  const grant: ProfileGrant = {
    object: "document",
    actions: ["update"],
    scope: "all",
    fields: "*",
    sensitiveFields: [NI],
    onlyRecords: { category: ["certificates"] },
  };

  expect(describeGrants([grant])).toBe(
    "Edit document (all): sensitive: example.nationalInsuranceNumber; onlyRecords category: certificates",
  );
});

it("sameGrants ignores onlyRecords key and value order", () => {
  const left: ProfileGrant[] = [
    {
      object: "document",
      actions: ["read"],
      scope: "all",
      onlyRecords: { status: ["open", "closed"], category: ["certificates", "contract"] },
    },
  ];
  const right: ProfileGrant[] = [
    {
      object: "document",
      actions: ["read"],
      scope: "all",
      onlyRecords: { category: ["contract", "certificates"], status: ["closed", "open"] },
    },
  ];

  expect(sameGrants(left, right)).toBe(true);
});

const RESTRICTIONS: readonly { name: string; onlyRecords: ProfileGrant["onlyRecords"] }[] = [
  { name: "value", onlyRecords: { category: ["contract"] } },
  { name: "property", onlyRecords: { shared: ["certificates"] } },
];
it.each(RESTRICTIONS)("sameGrants tells apart a different onlyRecords $name", ({ onlyRecords }) => {
  const base: ProfileGrant = {
    object: "document",
    actions: ["read"],
    scope: "all",
    onlyRecords: { category: ["certificates"] },
  };

  expect(sameGrants([base], [{ ...base, onlyRecords }])).toBe(false);
});
