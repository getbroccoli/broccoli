import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import {
  contractDocument,
  documentLabels,
  documentReaders,
  documentRecords,
  documentService,
  expect,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

test("filters documents by label, without a label and with none at all", async ({ orm, seed }) => {
  const { ana, admin } = await labelReaders(orm, seed);
  const documents = documentService(orm);
  const probation = await documents.add(admin, contractDocument(ana));
  const plain = await documents.add(admin, contractDocument(ana));
  const labelId = await label(orm, admin, "Probation", probation.id);
  const idsOf = async (filter: object) =>
    (await documents.list(admin, { filter })).edges.map(({ node }) => node.id);

  expect(await idsOf({ labelIds: [labelId] })).toEqual([probation.id]);
  expect(await idsOf({ excludedLabelIds: [labelId] })).toEqual([plain.id]);
  expect(await idsOf({ unlabelled: true })).toEqual([plain.id]);
  expect(await idsOf({ unlabelled: false })).toEqual([probation.id]);
});

test("reads no labels of a document the caller may not open", async ({ orm, seed }) => {
  const { ana, asAna, admin } = await labelReaders(orm, seed);
  const { id } = await documentService(orm).add(admin, {
    ...contractDocument(ana),
    visibility: "VISIBLE_TO_HR_ONLY",
  });
  await label(orm, admin, "Probation", id);

  const read = await documentRecords(orm).listLabels(asAna, "document", [id]);

  expect(read.get(id) ?? []).toEqual([]);
});

test("a deleted document takes its label links with it", async ({ orm, seed }) => {
  const { ana, admin } = await labelReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, contractDocument(ana));
  await label(orm, admin, "Probation", id);

  await documents.delete(admin, id);

  expect([...(await documentLabels(orm).countByLabel(admin)).values()]).toEqual([]);
});

test("a label id that is none matches no document and leaves none out", async ({ orm, seed }) => {
  const { ana, admin } = await labelReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, contractDocument(ana));

  const labelled = await documents.list(admin, { filter: { labelIds: ["probation"] } });
  const others = await documents.list(admin, { filter: { excludedLabelIds: ["probation"] } });

  expect(labelled.edges).toEqual([]);
  expect(others.edges.map(({ node }) => node.id)).toEqual([id]);
});

test("whoever may change a file shared with them labels it without a read grant", async ({
  orm,
  seed,
}) => {
  const { ana, ben, admin } = await labelReaders(orm, seed);
  const { id } = await documentService(orm).add(admin, {
    ...contractDocument(ana),
    visibility: "VISIBLE_TO_HR_AND_MANAGER",
  });
  const labelId = await label(orm, admin, "Probation", id);
  const changesReports = signedIn(orm, {
    employeeId: ben,
    grants: [
      {
        key: "document.update.reports",
        object: "document",
        actions: ["update"],
        scope: "direct_reports",
      },
    ],
  });

  const labels = await documentRecords(orm).setLabels(changesReports, "document", id, [labelId]);

  expect(labels.map(({ name }) => name)).toEqual(["Probation"]);
});

/** Creates the label and puts it on this document; returns its id. */
async function label(orm: Orm, ctx: SecurityContext, name: string, recordId: string) {
  const created = await documentLabels(orm).create(ctx, {
    name,
    record: { recordType: "document", recordId },
  });
  await documentRecords(orm).setLabels(ctx, "document", recordId, [created.id]);
  return created.id;
}

/** The usual readers, the admin with a stored account: a label keeps who created it. */
async function labelReaders(orm: Orm, seed: TestSeed) {
  const readers = await documentReaders(orm, seed);
  const { userId, email } = readers.admin.user!;
  await seed.user({ id: userId, email });
  return readers;
}
