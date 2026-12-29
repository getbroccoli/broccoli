import { expect, it } from "vitest";
import {
  type Grant,
  PERMISSION_PROFILES,
  PrincipalSecurityContext,
} from "@getbroccoli/sdk/security";

import { emptyEmployeeDirectory, sharedExampleRegistration, SYSTEM } from "#test/support";

import { readableAmong } from "./readableAmong";

it("a plain read on every record reads an ordinary record but not a sensitive one", async () => {
  const isReadable = await readableAmong(reader([READ_ALL]), registration(), [
    "shared",
    "unshared",
  ]);

  expect(isReadable("shared")).toBe(true);
  expect(isReadable("unshared")).toBe(false);
});

it("reads a sensitive record once its value turns ordinary", async () => {
  const ctx = reader([READ_ALL]);
  const values = new Map([["unshared", "false"]]);
  const records = registration(values);
  const before = await readableAmong(ctx, records, ["unshared"]);

  values.set("unshared", "true");
  const after = await readableAmong(ctx, records, ["unshared"]);

  expect([before("unshared"), after("unshared")]).toEqual([false, true]);
});

it("gives the owner a sensitive record", async () => {
  const isReadable = await readableAmong(owner(), registration(), ["unshared"]);

  expect(isReadable("unshared")).toBe(true);
});

it("allows the owner to read a gone id but excludes a malformed id in the same batch", async () => {
  const records = {
    ...registration(),
    canonicalId: (id: string) => (id === "malformed" ? null : id),
  };
  const ids = ["gone", "malformed"];

  const isReadable = await readableAmong(owner(), records, ids);

  expect(ids.filter(isReadable)).toEqual(["gone"]);
});

it.each([
  ["gone", "gone"],
  ["holding a value its property does not register", "mystery"],
])("reads a record %s only as the owner or system", async (_, id) => {
  const ids = [id];
  const values = new Map([["mystery", "maybe"]]);

  const asReader = await readableAmong(reader([READ_ALL]), registration(values), ids);
  const asOwner = await readableAmong(owner(), registration(values), ids);
  const asSystem = await readableAmong(SYSTEM, registration(values), ids);

  expect([asReader(id), asOwner(id), asSystem(id)]).toEqual([false, true, true]);
});

it("a narrowed grant reads only its value on the subjects it reaches", async () => {
  const ownUnshared: Grant = { ...READ_ALL, scope: "self", onlyRecords: { shared: ["false"] } };
  const values = new Map([
    ["mine-unshared", "false"],
    ["mine-shared", "true"],
    ["theirs-unshared", "false"],
  ]);

  const isReadable = await readableAmong(reader([ownUnshared]), registration(values), [
    ...values.keys(),
  ]);

  expect([...values.keys()].filter(isReadable)).toEqual(["mine-unshared"]);
});

const employeeId = "employee-1";
const READ_ALL: Grant = { key: "custom.read", object: "example", actions: ["read"], scope: "all" };

/** Example records `shared` and `unshared` by default; `mine-…` are the caller's, the others someone else's. */
function registration(
  values = new Map([
    ["shared", "true"],
    ["unshared", "false"],
  ]),
) {
  const subjects = new Map(
    [...values.keys()].map((id) => [id, id.startsWith("mine-") ? employeeId : "employee-2"]),
  );
  return sharedExampleRegistration(values, subjects);
}

/** An employee holding only `grants`. */
function reader(grants: readonly Grant[]) {
  return PrincipalSecurityContext.user(
    {
      userId: "user-1",
      email: "reader@example.com",
      isOwner: false,
      permissionProfiles: ["custom.reader"],
      employeeId,
    },
    emptyEmployeeDirectory,
    {
      profiles: {
        ...PERMISSION_PROFILES,
        "custom.reader": { builtIn: false, grants, operations: [] },
      },
    },
  );
}

/** The owner, not acting as anyone, holding a plain read on every example record. */
function owner() {
  return PrincipalSecurityContext.user(
    {
      userId: "user-9",
      email: "owner@example.com",
      isOwner: true,
      permissionProfiles: ["OWNER"],
      employeeId: null,
    },
    emptyEmployeeDirectory,
    {
      profiles: {
        ...PERMISSION_PROFILES,
        OWNER: { builtIn: true, grants: [READ_ALL], operations: [] },
      },
    },
  );
}
