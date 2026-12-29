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

const FILE = { recordType: "example", recordId: "job", name: "receipt.png", bytes: PNG } as const;
const REASON = "Files stay once the job is billed.";

const SCOPED = sharedExampleRegistration(new Map([["job", "true"]]), new Map([["job", "public"]]));
const WITHOUT_PROPERTY = { ...SCOPED, property: undefined };

test.for([
  { type: "with a property", registration: SCOPED },
  { type: "without a property", registration: WITHOUT_PROPERTY },
])("keeps the files of a record its type keeps, $type", async ({ registration }, { orm }) => {
  const { attachments, ctx, record } = billedJobs(orm, registration);
  const receipt = await attachments.add(ctx, FILE);

  record.billed = true;

  await expect(attachments.delete(ctx, receipt.id)).rejects.toMatchObject({
    code: "CONFLICT",
    message: REASON,
  });
  const late = await attachments.add(ctx, { ...FILE, name: "late.png" });
  expect(await attachments.changeRights(ctx, "example", "job")).toEqual({
    canChange: true,
    keptReason: REASON,
  });

  record.billed = false;

  await attachments.delete(ctx, receipt.id);
  expect((await attachments.list(ctx, "example", "job", {})).edges).toMatchObject([
    { node: { id: late.id } },
  ]);
});

test("has no reason to keep the files of a record that is gone", async ({ orm }) => {
  const { attachments, ctx, record } = billedJobs(orm, {
    ...WITHOUT_PROPERTY,
    loadRecords: () => Promise.resolve(new Map()),
  });
  record.billed = true;

  expect(await attachments.changeRights(ctx, "example", "job")).toMatchObject({ keptReason: null });
});

/** A type whose files stay while its one job is billed, which the test changes on `record`. */
function billedJobs(orm: Orm, registration: RecordTypeRegistration) {
  const record = { billed: false };
  const attachments = recordAttachmentService(orm, {
    example: {
      ...registration,
      keepAttachments: (kept) =>
        record.billed && (kept as { id: string }).id === "job" ? REASON : null,
    },
  });
  const ctx = signedIn(orm, { employeeId: null, grants: [READ_ALL, UPDATE_ALL] });
  return { attachments, ctx, record };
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
