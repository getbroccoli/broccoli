import {
  contractDocument,
  createRecordHistoryReaderService,
  documentFolderService,
  documentReaders,
  documentRecordTypeFor,
  documentService,
  employeeHistoryOf,
  employeeRecordType,
  expect,
  handbookDocument,
  recordHistory,
  test,
} from "#test/support";

test("Ana sees Hidden for the folders her shared file moved between; Admin sees their names", async ({
  orm,
  seed,
}) => {
  const { ana, asAna, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const folders = documentFolderService(orm);
  const place = { employeeId: ana, category: "contract", parentId: null };
  const secret = await folders.create(admin, { ...place, name: "Disciplinary" });
  const shared = await folders.create(admin, { ...place, name: "2026" });
  const { id } = await documents.add(admin, {
    ...contractDocument(ana),
    folderId: secret.id,
    visibility: "VISIBLE_TO_HR_AND_EMPLOYEE",
  });
  await documents.move(admin, { id, category: "contract", folderId: shared.id });
  const [moveLine] = await employeeHistoryOf(orm, ana);
  const reader = createRecordHistoryReaderService(orm, {
    employee: employeeRecordType(orm),
    document: documentRecordTypeFor(orm),
  });

  const [toAna] = await reader.hideOutOfScopeReferences(asAna, [moveLine!]);
  const [toAdmin] = await reader.hideOutOfScopeReferences(admin, [moveLine!]);

  expect(toAna!.changes).toEqual([expect.objectContaining({ field: "document" }), HIDDEN_MOVE]);
  expect(toAdmin!.changes).toMatchObject([
    { newLabel: "Ana Silva contract.pdf" },
    { oldLabel: "Disciplinary", newLabel: "2026" },
  ]);
});

test("Ana sees Hidden for the folders a company document moved between", async ({ orm, seed }) => {
  const { asAna, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, handbookDocument());
  const folder = await documentFolderService(orm).create(admin, {
    employeeId: null,
    category: "handbook",
    parentId: null,
    name: "Drafts",
  });
  await documents.move(admin, { id, category: "handbook", folderId: folder.id });
  const [moveLine] = (await recordHistory.read(orm, "document", id, {})).edges;
  const reader = createRecordHistoryReaderService(orm, { document: documentRecordTypeFor(orm) });

  const [toAna] = await reader.hideOutOfScopeReferences(asAna, [moveLine!.node]);

  expect(toAna!.changes).toEqual([expect.objectContaining({ field: "document" }), HIDDEN_MOVE]);
});

const HIDDEN_MOVE = {
  field: "documentFolder",
  oldValue: null,
  newValue: null,
  oldLabel: null,
  newLabel: null,
  oldHidden: true,
  newHidden: true,
};
