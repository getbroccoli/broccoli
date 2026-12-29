import { sql } from "drizzle-orm";
import type { Orm } from "@getbroccoli/sdk/db";
import type { DomainEvents } from "@getbroccoli/sdk/events";
import type { ApprovalRequest } from "@getbroccoli/sdk/approvals";

import {
  approvalParticipants,
  approvalRequest,
  approvalService,
  approvalToday,
  itemApprovalRequest,
  transactWithApprovals,
  test,
  expect,
} from "#test/support";

test("stores the items of a request in the order they were asked", async ({ orm, seed }) => {
  const { sam } = await approvalParticipants(orm, seed);
  const { request, lines } = await itemApprovalRequest(seed, sam.id);

  await requestApprovalOf(orm, request);

  expect(await runItems(orm)).toEqual(
    lines.map((line, index) => ({ position: index + 1, recordType: "task", recordId: line.id })),
  );
});

test("announces the items and the reject reason rule", async ({ orm, seed }) => {
  const { sam } = await approvalParticipants(orm, seed);
  const { request, lines } = await itemApprovalRequest(seed, sam.id);

  const requested = await requestApprovalOf(orm, request);

  expect(requested).toMatchObject([
    {
      items: lines.map((line) => ({ recordType: "task", recordId: line.id })),
      requireRejectReason: true,
    },
  ]);
});

test("a request without items announces none and needs no reject reason", async ({ orm, seed }) => {
  const { sam } = await approvalParticipants(orm, seed);

  const requested = await requestApprovalOf(orm, approvalRequest(sam.id));

  expect(requested).toMatchObject([{ items: [], requireRejectReason: false }]);
  expect(await runItems(orm)).toEqual([]);
});

test.for([
  { name: "no items", count: 0 },
  { name: "101 items", count: 101 },
])("refuses a request with $name", async ({ count }, { orm, seed }) => {
  const { sam } = await approvalParticipants(orm, seed);
  const item = { record: { recordType: "employee", recordId: sam.id } };
  const request = { ...approvalRequest(sam.id), items: Array.from({ length: count }, () => item) };

  await expect(requestApprovalOf(orm, request)).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "An approval request takes 1 to 100 items.",
    fieldErrors: [{ field: "items", code: "out_of_range" }],
  });
  expect(await runItems(orm)).toEqual([]);
});

test.for([
  { name: "null for items", items: () => null },
  { name: "an item that is not in a list", items: (record: object) => ({ record }) },
])("refuses a request with $name", async ({ items }, { orm, seed }) => {
  const { sam } = await approvalParticipants(orm, seed);
  const record = { recordType: "employee", recordId: sam.id };
  // The decoded caller boundary can still pass what the type rules out.
  const request = {
    ...approvalRequest(sam.id),
    items: items(record) as unknown as ApprovalRequest["items"],
  };

  await expect(requestApprovalOf(orm, request)).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "items", code: "invalid" }],
  });
  expect(await runItems(orm)).toEqual([]);
});

test("refuses a request that lists an item twice, even in another letter case", async ({
  orm,
  seed,
}) => {
  const { sam } = await approvalParticipants(orm, seed);
  const { request, lines } = await itemApprovalRequest(seed, sam.id);
  const twice = { record: { recordType: "task", recordId: lines[0]!.id.toUpperCase() } };

  await expect(
    requestApprovalOf(orm, { ...request, items: [...request.items!, twice] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "An approval request lists each item once.",
    fieldErrors: [{ field: "items", code: "duplicate" }],
  });
});

test.for([
  { name: "an id that names no record", record: { recordType: "task", recordId: "train" } },
  {
    name: "an unknown record type",
    record: { recordType: "acme.unknown", recordId: "6f1c2b9e-1d2f-4a6b-9c3e-0a1b2c3d4e5f" },
  },
])("refuses an item with $name", async ({ record }, { orm, seed }) => {
  const { sam } = await approvalParticipants(orm, seed);
  const request = { ...approvalRequest(sam.id), items: [{ record }] };

  await expect(requestApprovalOf(orm, request)).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "An item names no record.",
    fieldErrors: [{ field: "items", code: "unknown" }],
  });
});

async function requestApprovalOf(orm: Orm, request: ApprovalRequest) {
  const requested: DomainEvents["approvals.approval_requested"][] = [];
  const transact = transactWithApprovals(orm, { today: approvalToday }, (_tx, events) => {
    for (const event of events) {
      if (event.type === "approvals.approval_requested") requested.push(event.payload);
    }
    return Promise.resolve();
  });
  await transact((tx) => approvalService(orm).trusted(tx).requestApproval(request));
  return requested;
}

async function runItems(orm: Orm) {
  const { rows } = await orm.execute<{ position: number; recordType: string; recordId: string }>(
    sql`select position, record_type as "recordType", record_id as "recordId"
        from process_run_items order by position`,
  );
  return rows;
}
