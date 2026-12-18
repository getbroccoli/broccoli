import { expect, it } from "vitest";

import { assembleProfiles } from "./assembleProfiles";

it("puts a module profile's core grants after its own grants", () => {
  const profiles = assembleFinance({ grants: [readThings], coreGrants: [readBankAccounts] });

  expect(profiles["acme.test.FINANCE"]?.grants).toEqual([readThings, readBankAccounts]);
});

it.each(["employee", "document", "acme.test.thing"])(
  "refuses a core grant on the object %s",
  (object) => {
    const coreGrants = [{ ...readBankAccounts, object }];

    expect(() => assembleFinance({ coreGrants })).toThrow(
      new Error(
        `Module acme.test: profile acme.test.FINANCE core grant acme.test.x names object ${object}, which modules cannot be granted: only bank_account.`,
      ),
    );
  },
);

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
    [],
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

const readThings = {
  key: "acme.test.thing.read.all",
  object: "acme.test.thing",
  actions: ["read"],
  scope: "all",
};
