import { expect, it } from "vitest";

import * as profileGrid from "./profileGrid";
import type { ProfileGrant, Ticks } from "./profileGrid";

const { grantsOf, isCovered, SCOPES, ticksOf } = profileGrid;

it("Everyone View covers Direct reports and All reports View but not Direct reports Edit", () => {
  const ticks: Ticks = { all: ["read"] };

  expect(isCovered(ticks, "direct_reports", "read")).toBe(true);
  expect(isCovered(ticks, "all_reports", "read")).toBe(true);
  expect(isCovered(ticks, "direct_reports", "update")).toBe(false);
});

it("All reports Edit covers Direct reports Edit", () => {
  expect(isCovered({ all_reports: ["update"] }, "direct_reports", "update")).toBe(true);
});

it("a row never covers itself", () => {
  expect(isCovered({ all: ["read"] }, "all", "read")).toBe(false);
  expect(isCovered({ all_reports: ["read"] }, "all_reports", "read")).toBe(false);
});

it("does not save a tick a wider row covers", () => {
  expect(grantsOf("employee", { all: ["read"], direct_reports: ["read"] })).toEqual([
    { object: "employee", actions: ["read"], scope: "all" },
  ]);
});

it("offers Add only on the Everyone row", () => {
  const isAvailable = Reflect.get(profileGrid, "isAvailable");

  expect(isAvailable).toBeTypeOf("function");
  expect(SCOPES.filter((scope) => isAvailable(scope, "create"))).toEqual(["all"]);
});

it("does not save a tick on Direct reports Add", () => {
  expect(grantsOf("employee", { direct_reports: ["create"] })).toEqual([]);
});

it("saves the Done-when grid as read on all and update and delete on direct reports", () => {
  const grants = grantsOf("employee", {
    all: ["read"],
    direct_reports: ["read", "update", "delete"],
  });

  expect(grants).toHaveLength(3);
  expect(grants).toEqual(
    expect.arrayContaining([
      { object: "employee", actions: ["read"], scope: "all" },
      { object: "employee", actions: ["update"], scope: "direct_reports", fields: "*" },
      { object: "employee", actions: ["delete"], scope: "direct_reports" },
    ]),
  );
});

it("round-trips an uncovered grid through grantsOf and ticksOf", () => {
  const ticks: Ticks = {
    self: ["read", "update"],
    direct_reports: ["update", "delete"],
    all_reports: ["act_as"],
  };
  const grants = grantsOf("employee", ticks).map((grant) => ({ ...grant, key: "draft" }));
  const roundTripped = ticksOf("employee", grants);

  expect([...(roundTripped.self ?? [])].sort()).toEqual(["read", "update"]);
  expect([...(roundTripped.direct_reports ?? [])].sort()).toEqual(["delete", "update"]);
  expect([...(roundTripped.all_reports ?? [])].sort()).toEqual(["act_as"]);
  expect(roundTripped.managers).toBeUndefined();
  expect(roundTripped.all).toBeUndefined();
});

it("saves HR's All reports row as a View grant and an Edit grant with their field limits", () => {
  const ticks: Ticks = {
    all_reports: ["read", "update"],
    fields: {
      all_reports: { edit: ["jobTitle", "locationId"], sensitiveView: [NI], sensitiveEdit: [NI] },
    },
  };

  expect(grantsOf("employee", ticks)).toEqual([
    { object: "employee", actions: ["read"], scope: "all_reports", sensitiveFields: [NI] },
    {
      object: "employee",
      actions: ["read", "update"],
      scope: "all_reports",
      fields: ["jobTitle", "locationId"],
      sensitiveFields: [NI],
    },
  ]);
});

it("saves Add on its own grant with every field beside a narrowed Edit", () => {
  const ticks: Ticks = {
    all: ["create", "update"],
    fields: { all: { edit: ["jobTitle"], sensitiveView: [], sensitiveEdit: [] } },
  };

  expect(grantsOf("employee", ticks)).toEqual([
    { object: "employee", actions: ["update"], scope: "all", fields: ["jobTitle"] },
    { object: "employee", actions: ["create"], scope: "all", fields: "*" },
  ]);
});

it("Everyone Edit on Job title does not cover All reports Edit on Job title and Location", () => {
  const ticks: Ticks = {
    all: ["update"],
    all_reports: ["update"],
    fields: {
      all: { edit: ["jobTitle"], sensitiveView: [], sensitiveEdit: [] },
      all_reports: { edit: ["jobTitle", "locationId"], sensitiveView: [], sensitiveEdit: [] },
    },
  };

  expect(isCovered(ticks, "all_reports", "update")).toBe(false);
});

it("Everyone Edit on every field covers All reports Edit on Job title", () => {
  const ticks: Ticks = {
    all: ["update"],
    all_reports: ["update"],
    fields: { all_reports: { edit: ["jobTitle"], sensitiveView: [], sensitiveEdit: [] } },
  };

  expect(isCovered(ticks, "all_reports", "update")).toBe(true);
});

it("Everyone View does not cover All reports View on a sensitive field", () => {
  const ticks: Ticks = {
    all: ["read"],
    all_reports: ["read"],
    fields: { all_reports: { edit: "*", sensitiveView: [NI], sensitiveEdit: [] } },
  };

  expect(isCovered(ticks, "all_reports", "read")).toBe(false);
});

it("round-trips a copy of Employee's grants without widening them", () => {
  const grants: ProfileGrant[] = [
    {
      object: "employee",
      actions: ["update"],
      scope: "self",
      fields: ["firstName", "lastName", "avatar"],
    },
    { object: "employee", actions: ["act_as"], scope: "direct_reports" },
    {
      object: "employee",
      actions: ["update"],
      scope: "all_reports",
      fields: ["firstName", "lastName", "avatar", "jobTitle"],
    },
    { object: "employee", actions: ["read"], scope: "all" },
  ];

  expect(grantsOf("employee", ticksOf("employee", grants))).toEqual(grants);
});

it("ticking a sensitive Edit ticks its View and the row's View and Edit", () => {
  const ticks = profileGrid.toggleSensitiveField({}, "all_reports", "sensitiveEdit", NI, true);

  expect(ticks.all_reports).toEqual(expect.arrayContaining(["read", "update"]));
  expect(ticks.fields?.all_reports).toMatchObject({
    sensitiveView: [NI],
    sensitiveEdit: [NI],
  });
});

it("unticking a sensitive View unticks its Edit", () => {
  const ticks: Ticks = {
    all_reports: ["read", "update"],
    fields: { all_reports: { edit: "*", sensitiveView: [NI], sensitiveEdit: [NI] } },
  };

  const next = profileGrid.toggleSensitiveField(ticks, "all_reports", "sensitiveView", NI, false);

  expect(next.fields?.all_reports).toEqual({ edit: "*", sensitiveView: [], sensitiveEdit: [] });
});

it("unticking the row's Edit clears its sensitive Edit but keeps its View", () => {
  const ticks: Ticks = {
    all_reports: ["read", "update"],
    fields: { all_reports: { edit: "*", sensitiveView: [NI], sensitiveEdit: [NI] } },
  };

  const next = profileGrid.clearSensitiveFields(ticks, "all_reports", "update");

  expect(next.fields?.all_reports).toEqual({
    edit: "*",
    sensitiveView: [NI],
    sensitiveEdit: [],
  });
});

it("unticking the row's View clears both sensitive columns", () => {
  const ticks: Ticks = {
    all_reports: ["read", "update"],
    fields: { all_reports: { edit: "*", sensitiveView: [NI], sensitiveEdit: [NI] } },
  };

  const next = profileGrid.clearSensitiveFields(ticks, "all_reports", "read");

  expect(next.fields?.all_reports).toEqual({ edit: "*", sensitiveView: [], sensitiveEdit: [] });
});

it("ticking every ordinary Edit field gives All fields, and unticking one names the rest", () => {
  const ordinary = ["firstName", "jobTitle", "locationId"];
  const partial: Ticks = {
    fields: { all_reports: { edit: ["firstName"], sensitiveView: [], sensitiveEdit: [] } },
  };

  const every = ordinary.reduce(
    (ticks, field) => profileGrid.toggleEditField(ticks, "all_reports", field, true, ordinary),
    partial,
  );
  const oneOff = profileGrid.toggleEditField(every, "all_reports", "jobTitle", false, ordinary);

  expect(every.all_reports).toContain("update");
  expect(every.fields?.all_reports?.edit).toBe("*");
  expect(oneOff.fields?.all_reports?.edit).toEqual(["firstName", "locationId"]);
});

it("saves only the first ordinary field ticked on a row without Edit", () => {
  const ticks = profileGrid.toggleEditField(
    { all_reports: ["read"] },
    "all_reports",
    "jobTitle",
    true,
    ["jobTitle", "locationId"],
  );

  expect(grantsOf("employee", ticks)).toContainEqual({
    object: "employee",
    scope: "all_reports",
    actions: ["update"],
    fields: ["jobTitle"],
  });
});

it("saves no ordinary fields for the first sensitive Edit on a row without Edit", () => {
  const ticks = profileGrid.toggleSensitiveField({}, "all_reports", "sensitiveEdit", NI, true);

  expect(grantsOf("employee", ticks)).toContainEqual({
    object: "employee",
    scope: "all_reports",
    actions: ["read", "update"],
    fields: [],
    sensitiveFields: [NI],
  });
});

it("offers Fields on an unticked row covered by Everyone View", () => {
  expect(profileGrid.rowOffersFields({ all: ["read"] }, "all_reports")).toBe(true);
});

it("a row matching code's ticks and fields is not edited, whatever their order", () => {
  const ticks = ticksOf("employee", [
    { ...REPORTS_EDIT, fields: ["jobTitle", "avatar", "lastName", "firstName"] },
  ]);

  expect(profileGrid.isRowEdited(ticks, CODE_EMPLOYEE, "all_reports")).toBe(false);
});

it("a row with code's Edit unticked is edited", () => {
  expect(profileGrid.isRowEdited({ all: ["read"] }, CODE_EMPLOYEE, "all_reports")).toBe(true);
});

it("a row with a narrowed field list is edited", () => {
  const ticks = ticksOf("employee", [{ ...REPORTS_EDIT, fields: ["jobTitle"] }]);

  expect(profileGrid.isRowEdited(ticks, CODE_EMPLOYEE, "all_reports")).toBe(true);
});

it("Reset to built-in gives the row code's ticks and fields", () => {
  const ticks = ticksOf("employee", [{ ...REPORTS_EDIT, fields: ["jobTitle"] }]);

  const reset = profileGrid.resetRow(ticks, CODE_EMPLOYEE, "all_reports");

  expect(profileGrid.isRowEdited(reset, CODE_EMPLOYEE, "all_reports")).toBe(false);
});

it("Reset to built-in leaves the other rows alone", () => {
  const ticks: Ticks = { all: ["read", "delete"] };

  const reset = profileGrid.resetRow(ticks, CODE_EMPLOYEE, "all_reports");

  expect(reset.all).toEqual(["read", "delete"]);
});

const NI = "example.nationalInsuranceNumber";

const REPORTS_EDIT: ProfileGrant = {
  object: "employee",
  actions: ["update"],
  scope: "all_reports",
  fields: ["firstName", "lastName", "avatar", "jobTitle"],
};

/** Employee's code grants on the employee object, as the grid shows them. */
const CODE_EMPLOYEE: Ticks = ticksOf("employee", [
  { object: "employee", actions: ["read"], scope: "all" },
  REPORTS_EDIT,
]);
