import { expect, it } from "vitest";

import { assembleProfiles } from "./assembleProfiles";

it("puts a module profile's core grants after its own grants", () => {
  const profiles = assembleFinance({ grants: [readThings], coreGrants: [readBankAccounts] });

  expect(profiles["acme.test.FINANCE"]?.grants).toEqual([readThings, readBankAccounts]);
});

it.each(["document", "acme.test.thing"])("refuses a core grant on the object %s", (object) => {
  const coreGrants = [{ ...readBankAccounts, object }];

  expect(() => assembleFinance({ coreGrants })).toThrow(
    new Error(
      `Module acme.test: profile acme.test.FINANCE core grant acme.test.x names object ${object}, which modules cannot be granted: only bank_account, employee.`,
    ),
  );
});

it("refuses a core grant that updates", () => {
  const coreGrants = [{ ...readBankAccounts, actions: ["read", "update"] }];

  expect(() => assembleFinance({ coreGrants })).toThrow(
    new Error("Module acme.test: profile acme.test.FINANCE core grant acme.test.x may only read."),
  );
});

it.each([
  { list: "fields", names: ["accountName"] },
  { list: "sensitiveFields", names: ["accountNumber"] },
])("refuses a core grant naming $list", ({ list, names }) => {
  const coreGrants = [{ ...readBankAccounts, [list]: names }];

  expect(() => assembleFinance({ coreGrants })).toThrow(
    new Error("Module acme.test: profile acme.test.FINANCE core grant acme.test.x names fields."),
  );
});

it("lets a module profile read the module's own sensitive field on people", () => {
  const profiles = assembleFinance({ coreGrants: [readPayrollNumbers] });

  expect(profiles["acme.test.FINANCE"]?.grants).toEqual([readPayrollNumbers]);
});

it.each([
  {
    named: "no field",
    names: { sensitiveFields: undefined },
    reason: "reads people without naming the module's own sensitive fields",
  },
  {
    named: "another module's sensitive field",
    names: { sensitiveFields: ["acme.other.salary"] },
    reason:
      "names field acme.other.salary, which is not one of its own sensitive fields on employee",
  },
  {
    named: "an ordinary field",
    names: { sensitiveFields: ["acme.test.payrollNumber"], fields: ["jobTitle"] },
    reason: "names fields",
  },
])("refuses a core grant on people naming $named", ({ names, reason }) => {
  expect(() => assembleFinance({ coreGrants: [{ ...readPayrollNumbers, ...names }] })).toThrow(
    new Error(`Module acme.test: profile acme.test.FINANCE core grant acme.test.y ${reason}.`),
  );
});

it("refuses a core grant narrowed by onlyRecords", () => {
  const coreGrants = [{ ...readBankAccounts, onlyRecords: { category: ["contract"] } }];

  expect(() => assembleFinance({ coreGrants })).toThrow(
    new Error(
      "Module acme.test: profile acme.test.FINANCE core grant acme.test.x narrows records by onlyRecords.",
    ),
  );
});

it("refuses a core grant keyed outside the module", () => {
  const coreGrants = [{ ...readBankAccounts, key: "other.x" }];

  expect(() => assembleFinance({ coreGrants })).toThrow(
    new Error(
      "Module acme.test: profile acme.test.FINANCE core grant other.x must be keyed acme.test.<name>.",
    ),
  );
});

it("refuses a core grant keyed like one of the profile's own grants", () => {
  const grants = [{ ...readThings, key: readBankAccounts.key }];

  expect(() => assembleFinance({ grants, coreGrants: [readBankAccounts] })).toThrow(
    new Error(
      "Module acme.test: profile acme.test.FINANCE core grant acme.test.x is declared twice.",
    ),
  );
});

it("refuses bank_account among a module profile's own grants", () => {
  expect(() => assembleFinance({ grants: [readBankAccounts] })).toThrow(
    new Error(
      "Module acme.test: profile acme.test.FINANCE grant acme.test.x names object bank_account, which is not one of the module's own objects.",
    ),
  );
});

function assembleFinance(declared: { grants?: unknown[]; coreGrants?: unknown[] }) {
  const finance = { ...financeProfile, grants: [], ...declared };
  return assembleProfiles(
    [{ id: "acme.test", objects: ["acme.test.thing"], permissions: { profiles: [finance] } }],
    [
      { id: "acme.test.payrollNumber", module: "acme.test", object: "employee", sensitive: true },
      { id: "acme.other.salary", module: "acme.other", object: "employee", sensitive: true },
    ],
  );
}

const financeProfile = {
  key: "acme.test.FINANCE",
  label: "Finance",
  description: "Reads everyone's bank details.",
};

const readBankAccounts = {
  key: "acme.test.x",
  object: "bank_account",
  actions: ["read"],
  scope: "all",
};

const readPayrollNumbers = {
  key: "acme.test.y",
  object: "employee",
  actions: ["read"],
  scope: "all",
  sensitiveFields: ["acme.test.payrollNumber"],
};

const readThings = {
  key: "acme.test.thing.read.all",
  object: "acme.test.thing",
  actions: ["read"],
  scope: "all",
};
