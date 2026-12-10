import { sql, type Orm } from "@getbroccoli/sdk/db";

import {
  actingAs,
  createRecordHistoryReaderService,
  documentRecordType,
  documentService,
  employeeRecordType,
  employeeServices,
  expect,
  OWNER,
  recordHistory,
  signedIn,
  storedFileIds,
  test,
  type TestSeed,
} from "#test/support";

const PDF = Buffer.from("%PDF-1.7");
const MISSING_EMPLOYEE = "00000000-0000-4000-8000-000000000001";

test("an admin adds a document and the employee's history gets the add line", async ({
  orm,
  seed,
}) => {
  const { ana, ben, admin } = await employees(orm, seed);
  const addedAt = new Date("2026-12-10T09:00:00Z");
  const documents = documentService(orm, () => addedAt);

  const added = await documents.add(admin, contract(ana));

  expect(added).toMatchObject({
    employeeId: ana,
    category: "contract",
    name: "Ana Silva contract.pdf",
    sizeBytes: PDF.length,
    mimeType: "application/pdf",
    addedByEmployeeId: ben,
    addedAt,
    updatedAt: addedAt,
  });
  expect(await documents.readDownload(admin, added.id)).toEqual({
    name: "Ana Silva contract.pdf",
    mimeType: "application/pdf",
    content: PDF,
  });
  expect(await historyOf(orm, ana)).toMatchObject([
    {
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      author: { kind: "SIGNED_IN_USER", id: admin.user!.userId },
      changes: [
        {
          field: "document",
          oldValue: null,
          newValue: added.id,
          newLabel: "Ana Silva contract.pdf",
        },
        { field: "documentCategory", oldValue: null, newValue: added.id, newLabel: "Contract" },
      ],
    },
  ]);
});

test("lists every employee category in order, newest document first, and whether the caller may add", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await employees(orm, seed);
  let now = new Date("2026-12-10T09:00:00Z");
  const documents = documentService(orm, () => now);
  const first = await documents.add(admin, contract(ana));
  now = new Date("2026-12-10T10:00:00Z");
  const second = await documents.add(admin, { ...contract(ana), name: "Signed contract" });

  const listed = await documents.listFor(admin, ana);

  expect(listed!.canAdd).toBe(true);
  expect(listed!.categories.map(({ category }) => category)).toEqual([
    { key: "contract", name: "Contract" },
    { key: "right_to_work", name: "Right to work" },
    { key: "identity", name: "Identity" },
    { key: "payslips", name: "Payslips" },
    { key: "fit_notes", name: "Fit notes" },
    { key: "certificates", name: "Certificates and training" },
    { key: "performance_review", name: "Performance review" },
    { key: "disciplinary", name: "Disciplinary and grievance" },
    { key: "other", name: "Other" },
  ]);
  expect(listed!.categories[0]!.documents.map(({ id, name }) => ({ id, name }))).toEqual([
    { id: second.id, name: "Signed contract" },
    { id: first.id, name: "Ana Silva contract.pdf" },
  ]);
  expect(listed!.categories[1]!.documents).toEqual([]);
});

test("an employee without the grant cannot add, list, rename, move, delete or download, for themselves or another employee", async ({
  orm,
  seed,
}) => {
  const { ana, ben, admin } = await employees(orm, seed);
  const employee = signedIn(orm, { employeeId: ana, profiles: ["EMPLOYEE"] });
  const documents = documentService(orm);
  const own = await documents.add(admin, contract(ana));
  const other = await documents.add(admin, contract(ben));

  for (const employeeId of [ana, ben]) {
    await expect(documents.add(employee, contract(employeeId))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await documents.listFor(employee, employeeId)).toBeNull();
  }
  for (const { id } of [own, other]) {
    await expect(documents.rename(employee, { id, name: "Mine" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(documents.move(employee, { id, category: "other" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(documents.delete(employee, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await documents.readDownload(employee, id)).toBeNull();
  }
  expect(await storedFileIds(orm)).toHaveLength(2);
  expect((await documents.listFor(admin, ana))!.categories[0]!.documents).toMatchObject([
    { id: own.id, name: "Ana Silva contract.pdf", category: "contract" },
  ]);
});

test("acting as an employee without the grant reads and changes nothing; acting as another admin works and history names the signed-in user", async ({
  orm,
  seed,
}) => {
  const { ana, ben, priya, admin } = await employees(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contract(ana));
  const asAna = actingAs(orm, { actor: admin, employeeId: ana });
  const asPriyaAdmin = actingAs(orm, {
    actor: admin,
    employeeId: priya,
    profiles: ["EMPLOYEE", "ADMIN"],
  });

  expect(await documents.listFor(asAna, ana)).toBeNull();
  expect(await documents.readDownload(asAna, added.id)).toBeNull();
  await expect(documents.add(asAna, contract(ana))).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(documents.delete(asAna, added.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  const renamed = await documents.rename(asPriyaAdmin, { id: added.id, name: "Signed contract" });

  expect(renamed.name).toBe("Signed contract");
  expect(await storedFileIds(orm)).toHaveLength(1);
  const [renameLine] = await historyOf(orm, ana);
  expect(renameLine).toMatchObject({ author: { kind: "SIGNED_IN_USER", id: admin.user!.userId } });
  const second = await documents.add(asPriyaAdmin, contract(ana));
  expect(second.addedByEmployeeId).toBe(ben);
});

test("refuses a category that is unknown or a company category", async ({ orm, seed }) => {
  const { ana, admin } = await employees(orm, seed);
  const documents = documentService(orm);

  for (const category of ["policies", "handbook", "custom.x"]) {
    await expect(documents.authorizeAdd(admin, ana, category)).rejects.toMatchObject(
      unknownCategory,
    );
    await expect(documents.add(admin, { ...contract(ana), category })).rejects.toMatchObject(
      unknownCategory,
    );
  }
  expect(await storedFileIds(orm)).toEqual([]);
});

test("refuses adding for an employee that does not exist", async ({ orm, seed }) => {
  const { admin } = await employees(orm, seed);
  const documents = documentService(orm);

  await expect(documents.authorizeAdd(admin, MISSING_EMPLOYEE, "contract")).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await expect(documents.add(admin, contract(MISSING_EMPLOYEE))).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("rename and move write one history line each and change updated_at", async ({ orm, seed }) => {
  const { ana, admin } = await employees(orm, seed);
  let now = new Date("2026-12-10T09:00:00Z");
  const documents = documentService(orm, () => now);
  const added = await documents.add(admin, contract(ana));

  now = new Date("2026-12-10T10:00:00Z");
  const renamed = await documents.rename(admin, { id: added.id, name: "Signed contract" });
  now = new Date("2026-12-10T11:00:00Z");
  const moved = await documents.move(admin, { id: added.id, category: "other" });

  expect(renamed).toMatchObject({
    name: "Signed contract",
    category: "contract",
    updatedAt: new Date("2026-12-10T10:00:00Z"),
  });
  expect(moved).toMatchObject({
    name: "Signed contract",
    category: "other",
    addedAt: new Date("2026-12-10T09:00:00Z"),
    updatedAt: new Date("2026-12-10T11:00:00Z"),
  });
  const [moveLine, renameLine] = await historyOf(orm, ana);
  expect(moveLine!.changes).toEqual([
    {
      field: "documentCategory",
      oldValue: added.id,
      newValue: added.id,
      oldLabel: "Contract",
      newLabel: "Other",
    },
  ]);
  expect(renameLine!.changes).toEqual([
    {
      field: "document",
      oldValue: added.id,
      newValue: added.id,
      oldLabel: "Ana Silva contract.pdf",
      newLabel: "Signed contract",
    },
  ]);
  expect(await historyOf(orm, ana)).toHaveLength(3);
});

test("refuses an empty name and a name over 255 characters on rename", async ({ orm, seed }) => {
  const { ana, admin } = await employees(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contract(ana));

  await expect(documents.rename(admin, { id: added.id, name: " \u0001 " })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "name_required" }],
  });
  await expect(
    documents.rename(admin, { id: added.id, name: "a".repeat(256) }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "name_too_long" }],
  });
  expect(await historyOf(orm, ana)).toHaveLength(1);
});

test("moving to an unknown category is refused and changes nothing", async ({ orm, seed }) => {
  const { ana, admin } = await employees(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contract(ana));

  for (const category of ["policies", "custom.x"]) {
    await expect(documents.move(admin, { id: added.id, category })).rejects.toMatchObject(
      unknownCategory,
    );
  }

  expect((await documents.listFor(admin, ana))!.categories[0]!.documents).toMatchObject([
    { id: added.id, category: "contract" },
  ]);
  expect(await historyOf(orm, ana)).toHaveLength(1);
});

test("delete removes the row and its bytes and the history keeps the name and category", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await employees(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contract(ana));

  expect(await documents.delete(admin, added.id)).toBe(added.id);

  expect(await storedFileIds(orm)).toEqual([]);
  expect(await documents.readDownload(admin, added.id)).toBeNull();
  expect((await documents.listFor(admin, ana))!.categories[0]!.documents).toEqual([]);
  const [deleteLine] = await historyOf(orm, ana);
  expect(deleteLine).toMatchObject({
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    author: { kind: "SIGNED_IN_USER", id: admin.user!.userId },
    changes: [
      { field: "document", oldValue: added.id, newValue: null, oldLabel: "Ana Silva contract.pdf" },
      { field: "documentCategory", oldValue: added.id, newValue: null, oldLabel: "Contract" },
    ],
  });
  await expect(documents.delete(admin, added.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("a failed history append rolls back the delete, and the bytes stay", async ({ orm, seed }) => {
  const { ana, admin } = await employees(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contract(ana));
  await orm.execute(
    sql`alter table record_history add constraint refuse_update check (operation <> 'updated') not valid`,
  );

  await expect(documents.delete(admin, added.id)).rejects.toMatchObject({
    cause: { code: "23514", constraint: "refuse_update" },
  });

  expect(await storedFileIds(orm)).toHaveLength(1);
  expect(await documents.readDownload(admin, added.id)).toMatchObject({ content: PDF });
});

test("a reader without document read sees the history lines with hidden values; an admin sees them after the delete", async ({
  orm,
  seed,
}) => {
  const { ana, priya, admin } = await employees(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contract(ana));
  await documents.delete(admin, added.id);
  const lines = await historyOf(orm, ana);
  const reader = historyReader(orm);
  const employee = signedIn(orm, { employeeId: priya, profiles: ["EMPLOYEE"] });

  const hidden = await reader.hideOutOfScopeReferences(employee, lines);
  const shown = await reader.hideOutOfScopeReferences(admin, lines);

  expect(hidden.map(({ changes }) => changes)).toEqual([
    [
      hiddenChange("document", { oldHidden: true, newHidden: false }),
      hiddenChange("documentCategory", { oldHidden: true, newHidden: false }),
    ],
    [
      hiddenChange("document", { oldHidden: false, newHidden: true }),
      hiddenChange("documentCategory", { oldHidden: false, newHidden: true }),
    ],
  ]);
  expect(shown.map(({ changes }) => changes)).toMatchObject([
    [
      {
        field: "document",
        oldValue: added.id,
        oldLabel: "Ana Silva contract.pdf",
        oldHidden: false,
      },
      { field: "documentCategory", oldValue: added.id, oldLabel: "Contract", oldHidden: false },
    ],
    [
      {
        field: "document",
        newValue: added.id,
        newLabel: "Ana Silva contract.pdf",
        newHidden: false,
      },
      { field: "documentCategory", newValue: added.id, newLabel: "Contract", newHidden: false },
    ],
  ]);
});

test("deleting an employee who has documents is refused with CONFLICT and keeps everything", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await employees(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contract(ana));

  await expect(employeeServices(orm).deleteEmployee(OWNER, { id: ana })).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Delete this employee's documents first.",
  });

  const { rows } = await orm.execute(sql`select id from employees where id = ${ana}`);
  expect(rows).toHaveLength(1);
  expect(await documents.readDownload(admin, added.id)).toMatchObject({ content: PDF });
  expect(await historyOf(orm, ana)).toHaveLength(1);
});

const unknownCategory = {
  code: "INVALID_INPUT",
  fieldErrors: [{ field: "category", code: "unknown_category" }],
};

function contract(employeeId: string) {
  return { employeeId, category: "contract", fileName: "Ana Silva contract.pdf", bytes: PDF };
}

function hiddenChange(field: string, hidden: { oldHidden: boolean; newHidden: boolean }) {
  return { field, oldValue: null, newValue: null, oldLabel: null, newLabel: null, ...hidden };
}

async function historyOf(orm: Orm, employeeId: string) {
  return (await recordHistory.read(orm, "employee", employeeId, {})).edges.map(({ node }) => node);
}

function historyReader(orm: Orm) {
  return createRecordHistoryReaderService(orm, {
    employee: employeeRecordType(orm),
    document: documentRecordType(orm),
  });
}

/** Ana and Priya hold only Employee; Ben is an admin, signed in as himself. */
async function employees(orm: Orm, seed: TestSeed) {
  const ana = (await seed.employee({ firstName: "Ana", lastName: "Silva" })).id;
  const ben = (await seed.employee({ firstName: "Ben", lastName: "Okafor" })).id;
  const priya = (await seed.employee({ firstName: "Priya", lastName: "Shah" })).id;
  const admin = signedIn(orm, { employeeId: ben, profiles: ["EMPLOYEE", "ADMIN"] });
  return { ana, ben, priya, admin };
}
