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
  recordChangedEvents,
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

test("a move names each folder by its path, and only the folder counts as changed", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const { transact, events } = recordChangedEvents(orm);
  const folders = documentFolderService(orm);
  const documents = documentService(orm, { transact });
  const lastYear = await folders.create(admin, {
    employeeId: ana,
    category: "contract",
    parentId: null,
    name: "2026",
  });
  const from = await folders.create(admin, {
    employeeId: ana,
    category: "contract",
    parentId: lastYear.id,
    name: "Q1",
  });
  const thisYear = await folders.create(admin, {
    employeeId: ana,
    category: "contract",
    parentId: null,
    name: "2027",
  });
  const to = await folders.create(admin, {
    employeeId: ana,
    category: "contract",
    parentId: thisYear.id,
    name: "Q1",
  });
  const { id } = await documents.add(admin, { ...contractDocument(ana), folderId: from.id });

  await documents.move(admin, { id, category: "contract", folderId: to.id });

  const [line] = await employeeHistoryOf(orm, ana);
  expect(line!.changes).toMatchObject([
    { field: "document" },
    { field: "documentFolder", oldLabel: "2026 › Q1", newLabel: "2027 › Q1" },
  ]);
  expect(events.at(-1)!.fields).toEqual(["documentFolder"]);
});

test("a move within a sensitive category leaves the folders above out of history", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const documents = documentService(orm);
  const parent = await folders.create(admin, {
    employeeId: ana,
    category: "disciplinary",
    parentId: null,
    name: "Case 12",
  });
  const folder = await folders.create(admin, {
    employeeId: ana,
    category: "disciplinary",
    parentId: parent.id,
    name: "Letters",
  });
  const { id } = await documents.add(admin, { ...contractDocument(ana), category: "disciplinary" });

  await documents.move(admin, { id, category: "disciplinary", folderId: folder.id });

  const [line] = await employeeHistoryOf(orm, ana);
  expect(line!.changes).toContainEqual(expect.objectContaining({ newLabel: "Letters" }));
});

test("renaming a document to its own name writes no history", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const { id, name } = await documents.add(admin, contractDocument(ana));

  await documents.rename(admin, { id, name });

  expect(await employeeHistoryOf(orm, ana)).toHaveLength(1);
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
