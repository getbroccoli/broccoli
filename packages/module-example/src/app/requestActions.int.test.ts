import { assert } from "vitest";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import { sql, type Orm } from "@getbroccoli/sdk/db";

import { expect, recordsHandle, SYSTEM, test } from "#test/support";
import { requestRepository } from "../db";
import { requestActions } from "./index";

test("returns the stored request id and records its visitor and action visit", async ({
  orm,
  transact,
}) => {
  const action = registration(orm);
  const author = PrincipalSecurityContext.publicVisitor({
    visitorId: "visitor-1",
    processId: "acme.example/request",
  });
  const run = {
    id: "00000000-0000-4000-8000-000000000001",
    recordType: "public_visitor",
    recordId: "visitor-1",
    subjectEmployeeId: null,
    triggerEvent: null,
  };
  const cause = { kind: "PROCESS_RUN_STEP", ref: `${run.id}/2` } as const;
  const params = action.params.parse({ ...request, name: " Jo ", details: " More supplies " });
  const created = await transact((tx) =>
    action.run(SYSTEM, tx, { author, run, cause, step: { key: "create" }, params }),
  );
  assert(created);
  expect(action.creates).toBe("acme.example.Request");
  expect(created.createdRecord.recordType).toBe("acme.example.Request");
  const { recordId } = created.createdRecord;
  expect(await requestRepository(orm).findByIds([recordId])).toMatchObject([
    { id: recordId, ...request },
  ]);
  const history = await orm.execute<{ changes: unknown[] }>(sql`
    select operation, author_kind, author_id, cause_kind, cause_ref, changes from record_history
    where record_type = 'acme.example.Request' and record_id = ${recordId}
  `);
  expect(history.rows).toMatchObject([
    {
      operation: "created",
      author_kind: "public_visitor",
      author_id: "visitor-1",
      cause_kind: "process_run_step",
      cause_ref: cause.ref,
    },
  ]);
  expect(history.rows[0]!.changes).toHaveLength(3);
  expect(history.rows[0]!.changes).toEqual(
    expect.arrayContaining(
      Object.entries(request).map(([field, newValue]) => ({ field, oldValue: null, newValue })),
    ),
  );
});

test.for([
  { reason: "an unknown parameter", change: { extra: true } },
  { reason: "a malformed email", change: { email: "invalid" } },
  { reason: "details over 4000 characters", change: { details: "a".repeat(4001) } },
])("refuses $reason", ({ change }, { orm }) => {
  expect(registration(orm).params.safeParse({ ...request, ...change }).success).toBe(false);
});

const request = { name: "Jo", email: "jo@example.com", details: "More supplies" };

function registration(orm: Orm) {
  const action = requestActions(recordsHandle(orm))["acme.example.createRequest"];
  assert.isDefined(action, "Example must register acme.example.createRequest");
  return action;
}
