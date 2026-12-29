import { sql } from "drizzle-orm";
import type { Grant } from "@getbroccoli/sdk/security";

import {
  expect,
  PNG,
  recordAttachmentService,
  sharedExampleRegistration,
  signedIn,
  SYSTEM,
  test,
} from "#test/support";

const PNG_SHA256 = "e878950f8091ec010cf5cc723bdea027a8539cf7147cfea199c2f666232dcd4e";
const TRUSTED_BYTES = Buffer.from("trusted attachment bytes\n");
const TRUSTED_SHA256 = "4cb19200f38977d777d71cec7c86ad44da7ce924389b5b3691236adb6ce33df8";

test("stores an uploaded attachment's SHA-256 and returns it in lists and reads", async ({
  orm,
}) => {
  const attachments = service(orm);
  const ctx = signedIn(orm, { employeeId: null, grants: [READ_ALL, UPDATE_ALL] });

  const added = await attachments.add(ctx, {
    recordType: "example",
    recordId: "shared",
    name: "receipt.png",
    bytes: PNG,
  });

  expect(added.sha256).toBe(PNG_SHA256);
  expect(await storedSha256(orm, added.id)).toBe(PNG_SHA256);
  expect((await attachments.list(ctx, "example", "shared", {})).edges).toMatchObject([
    { node: { id: added.id, sha256: PNG_SHA256 } },
  ]);
  expect(await attachments.readByIds(ctx, "example", "shared", [added.id])).toMatchObject([
    { id: added.id, sha256: PNG_SHA256 },
  ]);
});

test("stores a trusted attachment's SHA-256", async ({ orm, transact }) => {
  const attachments = service(orm);

  const added = await transact((tx) =>
    attachments.addTrusted(SYSTEM, tx, {
      recordType: "example",
      recordId: "shared",
      name: "trusted.txt",
      bytes: TRUSTED_BYTES,
    }),
  );

  expect(added.sha256).toBe(TRUSTED_SHA256);
  expect(await storedSha256(orm, added.id)).toBe(TRUSTED_SHA256);
});

test("keeps the same SHA-256 when the same bytes are added again after a delete", async ({
  orm,
}) => {
  const attachments = service(orm);
  const ctx = signedIn(orm, { employeeId: null, grants: [READ_ALL, UPDATE_ALL] });
  const input = {
    recordType: "example",
    recordId: "shared",
    name: "receipt.png",
    bytes: PNG,
  } as const;
  const first = await attachments.add(ctx, input);
  await attachments.delete(ctx, first.id);

  const again = await attachments.add(ctx, input);

  expect(again.sha256).toBe(PNG_SHA256);
  expect(again.id).not.toBe(first.id);
  expect(await storedSha256(orm, again.id)).toBe(PNG_SHA256);
});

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

function service(orm: Parameters<typeof recordAttachmentService>[0]) {
  const registry = {
    example: sharedExampleRegistration(
      new Map([
        ["shared", "true"],
        ["unshared", "false"],
      ]),
      new Map([
        ["shared", "public"],
        ["unshared", "public"],
      ]),
    ),
  };
  return recordAttachmentService(orm, registry);
}

async function storedSha256(
  orm: Parameters<typeof recordAttachmentService>[0],
  id: string,
): Promise<string> {
  const { rows } = await orm.execute<{ sha256: string }>(
    sql`select sha256 from record_attachments where id = ${id}`,
  );
  return rows[0]!.sha256;
}
