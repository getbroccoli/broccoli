/* eslint-disable broccoliImports/import-rules -- This integration suite lives in the approvals test folder. */

import {
  assembledContexts,
  checkAppPages,
  createAppPageService,
  createRecordPortService,
} from "@getbroccoli/api/testing";
import { itemRecordType } from "@getbroccoli/module-example";
import type { AppPageDeclaration } from "@getbroccoli/sdk/module";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { createLogger, EMPLOYEE, expect, test } from "#test/support";

const example = { id: "acme.example", objects: ["acme.example.item"] };
const { OWNER } = assembledContexts([example]);

test("does not link to a literal page that shadows the record page", async ({ orm, transact }) => {
  const subject = { id: "new", label: "New item" };
  const registry = itemRegistry(orm, subject);
  const pages = approvalPages(registry, [
    detail,
    { ...detail, path: "/approval-items/new", params: {} },
  ]);
  const service = createAppPageService({
    pages,
    actions: {},
    records: createRecordPortService(registry),
    transact,
    logger: createLogger("silent"),
  });

  const links = await service.openRecordPage(OWNER, "acme.example.Item", [subject]);

  expect(links.get(subject.id) ?? null).toBeNull();
});

test("uses one encoded path segment for a readable record id", async ({ orm, transact }) => {
  const subject = { id: "claim/20%", label: "Megan’s claim" };
  const gone = { id: "gone", label: "Gone" };
  const registry = itemRegistry(orm, subject);
  const service = createAppPageService({
    pages: approvalPages(registry, [detail]),
    actions: {},
    records: createRecordPortService(registry),
    transact,
    logger: createLogger("silent"),
  });

  const links = await service.openRecordPage(OWNER, "acme.example.Item", [subject, gone]);

  expect(links).toEqual(
    new Map([[subject.id, { label: "Open item", path: "/approval-items/claim%2F20%25" }]]),
  );
});

test("links to a readable record after a full batch of missing records", async ({
  orm,
  transact,
}) => {
  const subject = { id: "claim", label: "Claim" };
  const registry = itemRegistry(orm, subject);
  const service = createAppPageService({
    pages: approvalPages(registry, [detail]),
    actions: {},
    records: createRecordPortService(registry),
    transact,
    logger: createLogger("silent"),
  });
  const missing = Array.from({ length: 1_000 }, (_, index) => ({ id: `missing-${index}` }));
  const expected = new Map([[subject.id, { label: "Open item", path: "/approval-items/claim" }]]);

  expect(await service.openRecordPage(OWNER, "acme.example.Item", [subject])).toEqual(expected);
  expect(await service.openRecordPage(OWNER, "acme.example.Item", [...missing, subject])).toEqual(
    expected,
  );
});

test("withholds the link when two detail pages address the record type", async ({
  orm,
  transact,
}) => {
  const subject = { id: "claim", label: "Megan’s claim" };
  const registry = itemRegistry(orm, subject);
  const pages = approvalPages(registry, [detail, { ...detail, path: "/review-items/:item" }]);
  const service = createAppPageService({
    pages,
    actions: {},
    records: createRecordPortService(registry),
    transact,
    logger: createLogger("silent"),
  });

  const links = await service.openRecordPage(OWNER, "acme.example.Item", [subject]);

  expect(links.get(subject.id) ?? null).toBeNull();
});

test("withholds the approval link when the viewer cannot read the record type", async ({
  orm,
  transact,
}) => {
  const subject = { id: "claim", label: "Claim" };
  const registry = itemRegistry(orm, subject);
  const service = createAppPageService({
    pages: approvalPages(registry, [detail]),
    actions: {},
    records: createRecordPortService(registry),
    transact,
    logger: createLogger("silent"),
  });

  expect(await service.open(EMPLOYEE, "/approval-items/claim")).toBeNull();
  expect(await service.openRecordPage(EMPLOYEE, "acme.example.Item", [subject])).toEqual(new Map());
});

test("links to the owner's detail page when a dependent module has its own page", async ({
  orm,
  transact,
}) => {
  const subject = { id: "claim", label: "Claim" };
  const registry = itemRegistry(orm, subject);
  const pages = checkAppPages([
    { id: "acme.example", dependsOn: [], recordTypes: registry, appPages: [detail] },
    {
      id: "acme.review",
      dependsOn: ["acme.example"],
      appPages: [{ ...detail, path: "/review-items/:item" }],
    },
  ]);
  const service = createAppPageService({
    pages,
    actions: {},
    records: createRecordPortService(registry),
    transact,
    logger: createLogger("silent"),
  });

  const links = await service.openRecordPage(OWNER, "acme.example.Item", [subject]);

  expect(links.get(subject.id)).toEqual({ label: "Open item", path: "/approval-items/claim" });
});

const detail: AppPageDeclaration = {
  path: "/approval-items/:item",
  frame: "app",
  catalog: "^0.1.7",
  params: { item: { recordType: "acme.example.Item" } },
  spec: {
    root: "page",
    elements: { page: { type: "Page", props: { title: "Item" }, children: [] } },
  },
};

function approvalPages(registry: RecordTypeRegistry, appPages: AppPageDeclaration[]) {
  return checkAppPages([{ id: "acme.example", dependsOn: [], recordTypes: registry, appPages }]);
}

function itemRegistry(
  orm: Parameters<typeof itemRecordType>[0],
  subject: { id: string; label: string },
): RecordTypeRegistry {
  const item = itemRecordType(orm);
  if (!("permissions" in item) || !item.port) throw new Error("Expected a scoped item port");
  return {
    "acme.example.Item": {
      ...item,
      canonicalId: (id) => id,
      port: {
        ...item.port,
        read: (_viewer, ids) =>
          Promise.resolve(
            ids.includes(subject.id)
              ? new Map([[subject.id, { id: subject.id, title: subject.label, values: {} }]])
              : new Map(),
          ),
      },
    },
  };
}
