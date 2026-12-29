import type { Orm } from "@getbroccoli/sdk/db";
import type { Grant } from "@getbroccoli/sdk/security";

import {
  expect,
  PNG,
  recordAttachmentService,
  sharedExampleRegistration,
  signedIn,
  test,
} from "#test/support";

const HANDED_OVER = new Date("2026-03-01T09:00:00Z");

test("hides the files added before a reader's time on every path", async ({ orm }) => {
  const { attachments, reader, before, during } = await handedOverJob(orm);

  const { edges } = await attachments.list(reader, "example", "job", {});
  expect(edges.map(({ node }) => node.id)).toEqual([during.id]);
  const byRecord = await attachments.listMany(reader, "example", ["job"]);
  expect(byRecord.get("job")?.map(({ id }) => id)).toEqual([during.id]);
  const named = await attachments.readByIds(reader, "example", "job", [before.id, during.id]);
  expect(named.map(({ id }) => id)).toEqual([during.id]);
  expect(await attachments.readDownload(reader, before.id)).toBeNull();
  expect(await attachments.readDownload(reader, during.id)).toMatchObject({ name: "during.png" });
});

test("shows every file to a reader without a limit", async ({ orm }) => {
  const { attachments, owner, before, during } = await handedOverJob(orm);

  const { edges } = await attachments.list(owner, "example", "job", {});
  expect(edges.map(({ node }) => node.id)).toEqual([before.id, during.id]);
  expect(await attachments.readDownload(owner, before.id)).toMatchObject({ name: "before.png" });
});

/** One job with a file from before it was handed over and one from after; only `reader` is limited. */
async function handedOverJob(orm: Orm) {
  let now = new Date("2026-02-01T09:00:00Z");
  const owner = signedIn(orm, { employeeId: null, grants: [READ_ALL, UPDATE_ALL] });
  const reader = signedIn(orm, { employeeId: null, grants: [READ_ALL] });
  const registration = sharedExampleRegistration(
    new Map([["job", "true"]]),
    new Map([["job", "public"]]),
  );
  const attachments = recordAttachmentService(
    orm,
    {
      example: {
        ...registration,
        attachmentsReadableSince: (ctx) =>
          Promise.resolve(new Map(ctx === reader ? [["job", HANDED_OVER]] : [])),
      },
    },
    () => now,
  );
  const add = (name: string) =>
    attachments.add(owner, { recordType: "example", recordId: "job", name, bytes: PNG });
  const before = await add("before.png");
  now = HANDED_OVER;
  const during = await add("during.png");
  return { attachments, owner, reader, before, during };
}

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
