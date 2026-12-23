import { sql } from "@getbroccoli/sdk/db";

import {
  actingAs,
  CONTRACT_PDF,
  contractDocument,
  documentPeople,
  documentService,
  employeeHistoryOf,
  employeeServices,
  expect,
  OWNER,
  signedIn,
  storedFileIds,
  test,
} from "#test/support";

const MISSING_EMPLOYEE = "00000000-0000-4000-8000-000000000001";

test("an admin adds a document and the employee's history gets the add line", async ({
  orm,
  seed,
}) => {
  const { ana, ben, admin } = await documentPeople(orm, seed);
  const addedAt = new Date("2026-12-10T09:00:00Z");
  const documents = documentService(orm, { clock: () => addedAt });

  const added = await documents.add(admin, contractDocument(ana));

  expect(added).toMatchObject({
    employeeId: ana,
    category: "contract",
    name: "Ana Silva contract.pdf",
    sizeBytes: CONTRACT_PDF.length,
    mimeType: "application/pdf",
    addedByEmployeeId: ben,
    addedAt,
    updatedAt: addedAt,
  });
  expect(await documents.readDownload(admin, added.id)).toEqual({
    name: "Ana Silva contract.pdf",
    mimeType: "application/pdf",
    content: CONTRACT_PDF,
  });
  expect(await employeeHistoryOf(orm, ana)).toMatchObject([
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
  const { ana, admin } = await documentPeople(orm, seed);
  let now = new Date("2026-12-10T09:00:00Z");
  const documents = documentService(orm, { clock: () => now });
  const first = await documents.add(admin, contractDocument(ana));
  now = new Date("2026-12-10T10:00:00Z");
  const second = await documents.add(admin, { ...contractDocument(ana), name: "Signed contract" });

  const listed = await documents.listFor(admin, ana);

  expect(listed!.canAdd).toBe(true);
  expect(listed!.categories.map(({ category: { key, name } }) => ({ key, name }))).toEqual([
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

test("an employee cannot add for anyone, nor list, rename, move, delete or download another employee's documents", async ({
  orm,
  seed,
}) => {
  const { ana, ben, admin } = await documentPeople(orm, seed);
  const employee = signedIn(orm, { employeeId: ana, profiles: ["EMPLOYEE"] });
  const documents = documentService(orm);
  const other = await documents.add(admin, contractDocument(ben));

  for (const employeeId of [ana, ben]) {
    await expect(documents.add(employee, contractDocument(employeeId))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  }
  expect(await documents.listFor(employee, ben)).toBeNull();
  await expect(documents.rename(employee, { id: other.id, name: "Mine" })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await expect(documents.move(employee, { id: other.id, category: "other" })).rejects.toMatchObject(
    { code: "NOT_FOUND" },
  );
  await expect(documents.delete(employee, other.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(await documents.readDownload(employee, other.id)).toBeNull();
  expect(await storedFileIds(orm)).toHaveLength(1);
  expect((await documents.listFor(admin, ben))!.categories[0]!.documents).toMatchObject([
    { id: other.id, name: "Ana Silva contract.pdf", category: "contract" },
  ]);
});

test("acting as an employee reads none of their own documents and changes nothing; acting as another admin works and history names the signed-in user", async ({
  orm,
  seed,
}) => {
  const { ana, ben, priya, admin } = await documentPeople(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contractDocument(ana));
  const asAna = actingAs(orm, { actor: admin, employeeId: ana });
  const asPriyaAdmin = actingAs(orm, {
    actor: admin,
    employeeId: priya,
    profiles: ["EMPLOYEE", "ADMIN"],
  });

  expect(await documents.listFor(asAna, ana)).toBeNull();
  expect(await documents.readDownload(asAna, added.id)).toBeNull();
  await expect(documents.add(asAna, contractDocument(ana))).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(documents.delete(asAna, added.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  const renamed = await documents.rename(asPriyaAdmin, { id: added.id, name: "Signed contract" });

  expect(renamed.name).toBe("Signed contract");
  expect(await storedFileIds(orm)).toHaveLength(1);
  const [renameLine] = await employeeHistoryOf(orm, ana);
  expect(renameLine).toMatchObject({ author: { kind: "SIGNED_IN_USER", id: admin.user!.userId } });
  const second = await documents.add(asPriyaAdmin, contractDocument(ana));
  expect(second.addedByEmployeeId).toBe(ben);
});

test("refuses a category that is unknown or a company category", async ({ orm, seed }) => {
  const { ana, admin } = await documentPeople(orm, seed);
  const documents = documentService(orm);

  for (const category of ["policies", "handbook", "custom.x"]) {
    await expect(
      documents.authorizeAdd(admin, { employeeId: ana, category }),
    ).rejects.toMatchObject(unknownCategory);
    await expect(
      documents.add(admin, { ...contractDocument(ana), category }),
    ).rejects.toMatchObject(unknownCategory);
  }
  expect(await storedFileIds(orm)).toEqual([]);
});

test("a create grant on all narrowed to contract adds a contract for Ana", async ({
  orm,
  seed,
}) => {
  const { ana, ben } = await documentPeople(orm, seed);
  const addsContracts = signedIn(orm, {
    employeeId: ben,
    grants: [
      { key: "employee.read.all", object: "employee", actions: ["read"], scope: "all" },
      {
        key: "document.contract.all",
        object: "document",
        actions: ["create", "read"],
        scope: "all",
        onlyRecords: { category: ["contract"] },
      },
    ],
  });

  const added = await documentService(orm).add(addsContracts, contractDocument(ana));

  expect(added).toMatchObject({ employeeId: ana, category: "contract", addedByEmployeeId: ben });
});

test("refuses adding for an employee that does not exist", async ({ orm, seed }) => {
  const { admin } = await documentPeople(orm, seed);
  const documents = documentService(orm);

  await expect(
    documents.authorizeAdd(admin, { employeeId: MISSING_EMPLOYEE, category: "contract" }),
  ).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await expect(documents.add(admin, contractDocument(MISSING_EMPLOYEE))).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("refuses an empty name and a name over 255 characters on rename", async ({ orm, seed }) => {
  const { ana, admin } = await documentPeople(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contractDocument(ana));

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
  expect(await employeeHistoryOf(orm, ana)).toHaveLength(1);
});

test("moving to an unknown category is refused and changes nothing", async ({ orm, seed }) => {
  const { ana, admin } = await documentPeople(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contractDocument(ana));

  for (const category of ["policies", "custom.x"]) {
    await expect(documents.move(admin, { id: added.id, category })).rejects.toMatchObject(
      unknownCategory,
    );
  }

  expect((await documents.listFor(admin, ana))!.categories[0]!.documents).toMatchObject([
    { id: added.id, category: "contract" },
  ]);
  expect(await employeeHistoryOf(orm, ana)).toHaveLength(1);
});

test("delete removes the row and its bytes and the history keeps the name and category", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentPeople(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contractDocument(ana));

  expect(await documents.delete(admin, added.id)).toBe(added.id);

  expect(await storedFileIds(orm)).toEqual([]);
  expect(await documents.readDownload(admin, added.id)).toBeNull();
  expect((await documents.listFor(admin, ana))!.categories[0]!.documents).toEqual([]);
  const [deleteLine] = await employeeHistoryOf(orm, ana);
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
  const { ana, admin } = await documentPeople(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contractDocument(ana));
  await orm.execute(
    sql`alter table record_history add constraint refuse_update check (operation <> 'updated') not valid`,
  );

  await expect(documents.delete(admin, added.id)).rejects.toMatchObject({
    cause: { code: "23514", constraint: "refuse_update" },
  });

  expect(await storedFileIds(orm)).toHaveLength(1);
  expect(await documents.readDownload(admin, added.id)).toMatchObject({ content: CONTRACT_PDF });
});

test("deleting an employee who has documents is refused with CONFLICT and keeps everything", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentPeople(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contractDocument(ana));

  await expect(employeeServices(orm).deleteEmployee(OWNER, { id: ana })).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Delete this employee's documents first.",
  });

  const { rows } = await orm.execute(sql`select id from employees where id = ${ana}`);
  expect(rows).toHaveLength(1);
  expect(await documents.readDownload(admin, added.id)).toMatchObject({ content: CONTRACT_PDF });
  expect(await employeeHistoryOf(orm, ana)).toHaveLength(1);
});

const unknownCategory = {
  code: "INVALID_INPUT",
  fieldErrors: [{ field: "category", code: "unknown_category" }],
};
