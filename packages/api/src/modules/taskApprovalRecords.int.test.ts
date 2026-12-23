import { parseUuid } from "@getbroccoli/sdk";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { createLogger, expect, OWNER, recordsHandle, test } from "#test/support";

import { createAppPages } from "../core/appPages";
import { createApprovalReadOrm } from "./approvalReadOrm";
import { createTaskApprovalRecords } from "./taskApprovalRecords";

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    "acme.claims.Expense": true;
  }
}

test("an item reads the details its type gives an approver, as plain text", async ({
  orm,
  transact,
}) => {
  const id = "a0000000-0000-4000-8000-000000000001";
  const registry: RecordTypeRegistry = {
    "acme.claims.Expense": {
      graphqlType: "Expense",
      canonicalId: parseUuid,
      loadRecords: (ids) => Promise.resolve(new Map(ids.map((key) => [key, { title: "Taxi" }]))),
      subjectsOf: () => Promise.resolve(new Map()),
      readableIds: (_ctx, ids) => Promise.resolve(new Set(ids)),
      approvalDetails: () =>
        Promise.resolve(new Map([[id, [{ label: "Category", value: "Meals *and* drinks" }]]])),
    },
  };
  const logger = createLogger("silent");
  const { orm: scopedOrm, readIn } = createApprovalReadOrm(orm);
  const { readRecords } = createTaskApprovalRecords({
    orm: scopedOrm,
    readIn,
    registry,
    records: recordsHandle(scopedOrm, registry),
    pages: createAppPages({ transact, logger }, [], registry),
    logger,
  });

  const items = await readRecords(OWNER, "acme.claims.Expense", [id], "ITEM");

  expect(items.get(id)).toMatchObject({
    title: "Taxi",
    descriptionMarkdown: "- Category: Meals \\*and\\* drinks",
    attachments: null,
  });
});
