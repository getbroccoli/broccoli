import type { Orm, Transact } from "@getbroccoli/sdk/db";
import { type Grant, PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  createLogger,
  expect,
  recordsHandle,
  securityForWrite,
  sharedExampleRegistration,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

import { createLabelService } from "./app";

test("hides an unshared record's labels from a plain reader until it is shared", async ({
  orm,
  seed,
  transact,
}) => {
  const { labels, bug, values } = await labelledUnshared(orm, seed, transact);
  const ctx = signedIn(orm, { employeeId: null, grants: [READ_ALL] });

  expect(await labels.listLabels(ctx, "example", ["unshared"])).toEqual(new Map());
  values.set("unshared", "true");
  expect(await labels.listLabels(ctx, "example", ["unshared"])).toEqual(
    new Map([["unshared", [bug]]]),
  );
});

test.for([
  { grant: "a plain update grant", narrowed: false, canChange: false },
  { grant: "an update grant narrowed to unshared records", narrowed: true, canChange: true },
])(
  "lets $grant change an unshared record's labels: $canChange",
  async ({ narrowed, canChange }, { orm, seed, transact }) => {
    const { labels } = await labelledUnshared(orm, seed, transact);
    const update = narrowed ? { ...UPDATE_ALL, onlyRecords: UNSHARED } : UPDATE_ALL;
    const ctx = signedIn(orm, {
      employeeId: null,
      grants: [{ ...READ_ALL, onlyRecords: UNSHARED }, update],
    });

    const record = await labels.readRecord(ctx, { recordType: "example", recordId: "unshared" });

    expect(record.canChange).toBe(canChange);
  },
);

test("label usage counts only the assignments the label manager can read", async ({
  orm,
  seed,
  transact,
}) => {
  const { labels, bug, values } = await labelledUnshared(orm, seed, transact);
  const manager = signedIn(orm, {
    employeeId: null,
    profiles: ["ADMIN"],
    definitions: {
      ...PERMISSION_PROFILES,
      ADMIN: { ...PERMISSION_PROFILES.ADMIN, grants: [READ_ALL] },
    },
  });

  const unsharedCount = (await labels.countByLabel(manager)).get(bug.id) ?? 0;
  values.set("unshared", "true");
  const sharedCount = (await labels.countByLabel(manager)).get(bug.id) ?? 0;

  expect([unsharedCount, sharedCount]).toEqual([0, 1]);
});

test("a field-limited update grant can change labels when it reaches the unshared record", async ({
  orm,
  seed,
  transact,
}) => {
  const { labels, bug } = await labelledUnshared(orm, seed, transact);
  const ctx = signedIn(orm, {
    employeeId: null,
    grants: [
      { ...READ_ALL, onlyRecords: UNSHARED },
      { ...UPDATE_ALL, onlyRecords: UNSHARED, fields: ["notes"] },
    ],
  });

  expect(
    (await labels.readRecord(ctx, { recordType: "example", recordId: "unshared" })).labels,
  ).toEqual([bug]);
  await labels.setLabels(ctx, "example", "unshared", []);
  expect(
    (await labels.readRecord(ctx, { recordType: "example", recordId: "unshared" })).labels,
  ).toEqual([]);
});

const UNSHARED = { shared: ["false"] };
const READ_ALL: Grant = {
  key: "example.read.all",
  object: "example",
  actions: ["read"],
  scope: "all",
};
const UPDATE_ALL: Grant = {
  key: "example.update.all",
  object: "example",
  actions: ["update"],
  scope: "all",
  fields: "*",
};

/** The label service over a public unshared example record labelled Bug, whose value a test may change. */
async function labelledUnshared(orm: Orm, seed: TestSeed, transact: Transact) {
  const values = new Map([["unshared", "false"]]);
  const recordTypes = {
    example: sharedExampleRegistration(values, new Map([["unshared", "public"]])),
  };
  const owner = await seed.owner();
  const labels = createLabelService({
    orm,
    recordTypes,
    logger: createLogger("silent"),
    transact,
    securityForWrite,
  });
  const bug = await labels.create(owner, { name: "Bug" });
  await transact((tx) =>
    recordsHandle(orm, recordTypes).trusted(tx).setLabels(owner, "example", "unshared", [bug.id]),
  );
  return { labels, bug, values };
}
