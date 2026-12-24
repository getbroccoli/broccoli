import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  contractDocument,
  documentCategoryService,
  documentFolderService,
  documentReaders,
  documentService,
  employeeHistoryOf,
  expect,
  handbookDocument,
  hrHolder,
  recordChangedEvents,
  signedIn,
  test,
  VISA_CATEGORY_ID,
  VISA_CATEGORY_KEY,
} from "#test/support";

test("add stores a document in its folder and returns its folderId", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const documents = documentService(orm);
  const folder = await make(folders, admin, ana, "contract", "2026");

  const inFolder = await documents.add(admin, {
    ...contractDocument(ana),
    folderId: folder.id,
  });
  const atTopLevel = await documents.add(admin, {
    ...contractDocument(ana),
    name: "Top level contract.pdf",
  });

  expect(inFolder.folderId).toBe(folder.id);
  expect(atTopLevel.folderId).toBeNull();
  const listed = await documents.listFor(admin, ana);
  expect(documentsIn(listed, "contract").map(({ id, folderId }) => ({ id, folderId }))).toEqual([
    { id: atTopLevel.id, folderId: null },
    { id: inFolder.id, folderId: folder.id },
  ]);
});

test("add refuses a folder of another category or person", async ({ orm, seed }) => {
  const { ana, priya, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const documents = documentService(orm);
  const inPayslips = await make(folders, admin, ana, "payslips", "2026");
  const forPriya = await make(folders, admin, priya, "contract", "2026");

  for (const folderId of [inPayslips.id, forPriya.id]) {
    await expect(
      documents.add(admin, { ...contractDocument(ana), folderId }),
    ).rejects.toMatchObject(invalidFolderId);
  }
});

test("move puts a document in a folder and records the folder names in history", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const documents = documentService(orm);
  const first = await make(folders, admin, ana, "contract", "2026");
  const second = await make(folders, admin, ana, "contract", "2027");
  const added = await documents.add(admin, contractDocument(ana));

  const intoFirst = await documents.move(admin, {
    id: added.id,
    category: "contract",
    folderId: first.id,
  });
  const intoSecond = await documents.move(admin, {
    id: added.id,
    category: "contract",
    folderId: second.id,
  });

  expect(intoFirst.folderId).toBe(first.id);
  expect(intoSecond.folderId).toBe(second.id);
  const [secondLine, firstLine] = await employeeHistoryOf(orm, ana);
  expect(secondLine!.changes).toContainEqual({
    field: "documentFolder",
    oldValue: added.id,
    newValue: added.id,
    oldLabel: "2026",
    newLabel: "2027",
  });
  expect(firstLine!.changes).toContainEqual({
    field: "documentFolder",
    oldValue: added.id,
    newValue: added.id,
    oldLabel: "Contract",
    newLabel: "2026",
  });
});

test("a move names each folder by its path, and only the folder counts as changed", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const { transact, events } = recordChangedEvents(orm);
  const folders = documentFolderService(orm);
  const documents = documentService(orm, { transact });
  const lastYear = await make(folders, admin, ana, "contract", "2026");
  const from = await make(folders, admin, ana, "contract", "Q1", lastYear.id);
  const thisYear = await make(folders, admin, ana, "contract", "2027");
  const to = await make(folders, admin, ana, "contract", "Q1", thisYear.id);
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
  const parent = await make(folders, admin, ana, "disciplinary", "Case 12");
  const folder = await make(folders, admin, ana, "disciplinary", "Letters", parent.id);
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

test("moving with a null or omitted folderId puts a document at the top level, named by its category", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const documents = documentService(orm);
  const folder = await make(folders, admin, ana, "contract", "2026");
  const added = await documents.add(admin, {
    ...contractDocument(ana),
    folderId: folder.id,
  });

  const toTop = await documents.move(admin, {
    id: added.id,
    category: "contract",
    folderId: null,
  });
  await documents.move(admin, { id: added.id, category: "contract", folderId: folder.id });
  const omitted = await documents.move(admin, { id: added.id, category: "contract" });

  expect([toTop.folderId, omitted.folderId]).toEqual([null, null]);
  const [omittedLine, , toTopLine] = await employeeHistoryOf(orm, ana);
  for (const line of [toTopLine, omittedLine]) {
    expect(line!.changes).toContainEqual({
      field: "documentFolder",
      oldValue: added.id,
      newValue: added.id,
      oldLabel: "2026",
      newLabel: "Contract",
    });
  }
});

test("moving to another category leaves the old folder's name out of history", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const old = await make(folders, admin, ana, "other", "Final warning");
  const target = await make(folders, admin, ana, "contract", "2026");
  const documents = documentService(orm);
  const added = await documents.add(admin, {
    ...contractDocument(ana),
    category: "other",
    folderId: old.id,
  });

  await documents.move(admin, { id: added.id, category: "contract", folderId: target.id });

  const [line] = await employeeHistoryOf(orm, ana);
  expect(line!.changes).toContainEqual({
    field: "documentFolder",
    oldValue: added.id,
    newValue: added.id,
    oldLabel: "Other",
    newLabel: "2026",
  });
});

test("moving out of a folder to another category's top level writes the category change alone", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const folder = await make(documentFolderService(orm), admin, ana, "contract", "2026");
  const documents = documentService(orm);
  const added = await documents.add(admin, { ...contractDocument(ana), folderId: folder.id });

  await documents.move(admin, { id: added.id, category: "other", folderId: null });

  const [line] = await employeeHistoryOf(orm, ana);
  expect(line!.changes.map((change) => change.field)).toEqual(["document", "documentCategory"]);
});

test("move refuses a folder of another category than the target", async ({ orm, seed }) => {
  const { ana, priya, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const documents = documentService(orm);
  const inContract = await make(folders, admin, ana, "contract", "2026");
  const forPriya = await make(folders, admin, priya, "contract", "2026");
  const added = await documents.add(admin, contractDocument(ana));

  await expect(
    documents.move(admin, { id: added.id, category: "other", folderId: inContract.id }),
  ).rejects.toMatchObject(invalidFolderId);
  await expect(
    documents.move(admin, { id: added.id, category: "contract", folderId: forPriya.id }),
  ).rejects.toMatchObject(invalidFolderId);
});

test("listFor includes each category's folders by name", async ({ orm, seed }) => {
  const { ana, priya, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const alpha = await make(folders, admin, ana, "contract", "Alpha");
  const beta = await make(folders, admin, ana, "contract", "Beta", alpha.id);
  const zeta = await make(folders, admin, ana, "contract", "Zeta");
  await make(folders, admin, ana, "payslips", "Payslips");
  await make(folders, admin, priya, "contract", "Priya");

  const listed = await documentService(orm).listFor(admin, ana);

  expect(foldersIn(listed, "contract").map(({ id }) => id)).toEqual([alpha.id, beta.id, zeta.id]);
  expect(foldersIn(listed, "payslips").map(({ name }) => name)).toEqual(["Payslips"]);
  expect(foldersIn(listed, "identity")).toEqual([]);
});

test("listFor says which categories the caller may add to", async ({ orm, seed }) => {
  const { ana, ben, admin } = await documentReaders(orm, seed);
  const readsAllCreatesContract = signedIn(orm, {
    employeeId: ben,
    grants: [
      { key: "employee.read.all", object: "employee", actions: ["read"], scope: "all" },
      { key: "document.read.all", object: "document", actions: ["read"], scope: "all" },
      {
        key: "document.contract.create",
        object: "document",
        actions: ["create"],
        scope: "all",
        onlyRecords: { category: ["contract"] },
      },
    ],
  });
  await make(documentFolderService(orm), admin, ana, "contract", "2026");

  const listed = await documentService(orm).listFor(readsAllCreatesContract, ana);
  const adminListed = await documentService(orm).listFor(admin, ana);

  expect(listed!.categories.map(({ category, canAdd }) => ({ key: category.key, canAdd }))).toEqual(
    [
      { key: "contract", canAdd: true },
      { key: "payslips", canAdd: false },
      { key: "certificates", canAdd: false },
      { key: "performance_review", canAdd: false },
      { key: "other", canAdd: false },
    ],
  );
  expect(adminListed!.categories.every(({ canAdd }) => canAdd)).toBe(true);
  expect(foldersIn(listed, "contract").map(({ name }) => name)).toEqual(["2026"]);
});

test("listCompanyDocuments includes the company's folders and canAdd", async ({ orm, seed }) => {
  const { ana, asAna, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const alpha = await make(folders, admin, null, "handbook", "Alpha");
  const beta = await make(folders, admin, null, "handbook", "Beta", alpha.id);
  await make(folders, admin, null, "policies", "Policies 2026");
  await make(folders, admin, ana, "contract", "Not company");
  const documents = documentService(orm);
  await documents.add(admin, { ...handbookDocument(), folderId: beta.id });

  const adminListed = await documents.listCompanyDocuments(admin);
  const anaListed = await documents.listCompanyDocuments(asAna);

  expect(adminListed!.canAdd).toBe(true);
  expect(adminListed!.categories.map(({ canAdd }) => canAdd)).toEqual([true, true]);
  expect(foldersIn(adminListed, "handbook").map(({ id }) => id)).toEqual([alpha.id, beta.id]);
  expect(foldersIn(adminListed, "policies").map(({ name }) => name)).toEqual(["Policies 2026"]);
  expect(anaListed!.canAdd).toBe(false);
  expect(anaListed!.categories.map(({ canAdd }) => canAdd)).toEqual([false, false]);
  expect(foldersIn(anaListed, "handbook").map(({ name }) => name)).toEqual(["Alpha", "Beta"]);
  expect(foldersIn(anaListed, "policies")).toEqual([]);
});

test("deleting a category removes the empty folders in it", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const { ana, admin } = await documentReaders(orm, seed);
  const categories = documentCategoryService(orm, () => VISA_CATEGORY_ID);
  await categories.create(hr, { name: "Visa letters", kind: "EMPLOYEE_DOCUMENTS" });
  const folders = documentFolderService(orm);
  const parent = await make(folders, admin, ana, VISA_CATEGORY_KEY, "2026");
  const child = await make(folders, admin, ana, VISA_CATEGORY_KEY, "Q1", parent.id);

  expect(await categories.delete(hr, VISA_CATEGORY_KEY)).toBe(VISA_CATEGORY_KEY);

  const listed = await documentService(orm).listFor(admin, ana);
  expect(listed!.categories.map(({ category }) => category.key)).not.toContain(VISA_CATEGORY_KEY);
  await expect(folders.delete(admin, child.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
});

const invalidFolderId = {
  code: "INVALID_INPUT",
  fieldErrors: [{ field: "folderId", code: "invalid_folder" }],
};

type ListedDocuments = Awaited<ReturnType<ReturnType<typeof documentService>["listFor"]>>;

function make(
  folders: ReturnType<typeof documentFolderService>,
  ctx: SecurityContext,
  employeeId: string | null,
  category: string,
  name: string,
  parentId: string | null = null,
) {
  return folders.create(ctx, { employeeId, category, parentId, name });
}

function foldersIn(listed: ListedDocuments, categoryKey: string) {
  return listed!.categories.find(({ category }) => category.key === categoryKey)!.folders;
}

function documentsIn(listed: ListedDocuments, categoryKey: string) {
  return listed!.categories.find(({ category }) => category.key === categoryKey)!.documents;
}
