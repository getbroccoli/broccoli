import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { Grant } from "@getbroccoli/sdk/security";

import {
  expect,
  PNG,
  recordAttachmentService,
  sharedExampleRegistration,
  signedIn,
  test,
} from "#test/support";

test("finds the other records that hold the same file, in both directions", async ({ orm }) => {
  const { attachments, admin, attach } = examples(orm);
  await attach("first", PNG);
  await attach("second", PNG);
  await attach("hidden", Buffer.concat([PNG, Buffer.from("other")]));

  expect(await attachments.findSameFiles(admin, "example", ["first", "second", "hidden"])).toEqual(
    new Map([
      ["first", ["second"]],
      ["second", ["first"]],
    ]),
  );
});

test("leaves out a match on either side that the caller may not read", async ({ orm }) => {
  const { attachments, admin, sharedReader, attach } = examples(orm);
  await attach("first", PNG);
  await attach("hidden", PNG);

  expect(await attachments.findSameFiles(admin, "example", ["first"])).toEqual(
    new Map([["first", ["hidden"]]]),
  );
  expect(await attachments.findSameFiles(sharedReader, "example", ["first", "hidden"])).toEqual(
    new Map(),
  );
});

test("names a record once however many files the two share", async ({ orm }) => {
  const { attachments, admin, attach } = examples(orm);
  await attach("first", PNG);
  await attach("first", PNG);
  await attach("second", PNG);

  expect(await attachments.findSameFiles(admin, "example", ["first"])).toEqual(
    new Map([["first", ["second"]]]),
  );
});

test("leaves out a match on either side whose file is older than the caller may see", async ({
  orm,
}) => {
  const later = new Date("2100-01-01T00:00:00Z");
  const { attachments, admin, attach } = examples(orm, () =>
    Promise.resolve(new Map([["second", later]])),
  );
  await attach("first", PNG);
  await attach("second", PNG);

  expect(await attachments.findSameFiles(admin, "example", ["first", "second"])).toEqual(new Map());
});

/** Three records: two shared ones and a hidden one that only `admin` reads. */
function examples(
  orm: Orm,
  attachmentsReadableSince?: RecordTypeRegistration["attachmentsReadableSince"],
) {
  const ids = ["first", "second", "hidden"];
  const attachments = recordAttachmentService(orm, {
    example: {
      ...sharedExampleRegistration(
        new Map(ids.map((id) => [id, id === "hidden" ? "false" : "true"])),
        new Map(ids.map((id) => [id, "public"])),
      ),
      attachmentsReadableSince,
    },
  });
  const admin = signedIn(orm, { employeeId: null, grants: [READ_ALL, UPDATE_ALL] });
  const sharedReader = signedIn(orm, { employeeId: null, grants: [READ_SHARED] });
  const attach = (recordId: string, bytes: Buffer) =>
    attachments.add(admin, { recordType: "example", recordId, name: "receipt.png", bytes });
  return { attachments, admin, sharedReader, attach };
}

const EVERY_VALUE = { shared: ["false", "true"] };
const READ_ALL: Grant = {
  key: "example.read.all",
  object: "example",
  actions: ["read"],
  scope: "all",
  onlyRecords: EVERY_VALUE,
};
const READ_SHARED: Grant = { ...READ_ALL, onlyRecords: { shared: ["true"] } };
const UPDATE_ALL: Grant = {
  key: "example.update.all",
  object: "example",
  actions: ["update"],
  scope: "all",
  fields: "*",
  onlyRecords: EVERY_VALUE,
};
