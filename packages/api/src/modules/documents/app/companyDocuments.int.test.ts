import { PERMISSION_PROFILES, type Grant } from "@getbroccoli/sdk/security";

import {
  actingAs,
  CONTRACT_PDF,
  contractDocument,
  createRecordHistoryReaderService,
  documentReaders,
  documentRecordTypeFor,
  documentService,
  expect,
  handbookDocument,
  signedIn,
  storedFileIds,
  test,
} from "#test/support";

const EVERY_EMPLOYEE_CATEGORY = [
  "contract",
  "right_to_work",
  "identity",
  "payslips",
  "fit_notes",
  "certificates",
  "performance_review",
  "disciplinary",
  "other",
];

test("an admin adds the Employee handbook to Handbook", async ({ orm, seed }) => {
  const { chris, admin } = await documentReaders(orm, seed);
  const addedAt = new Date("2026-12-10T09:00:00Z");
  const documents = documentService(orm, { clock: () => addedAt });

  const added = await documents.add(admin, handbookDocument());

  expect(added).toMatchObject({
    employeeId: null,
    category: "handbook",
    name: "Employee handbook.pdf",
    sizeBytes: CONTRACT_PDF.length,
    mimeType: "application/pdf",
    addedByEmployeeId: chris,
    addedAt,
    updatedAt: addedAt,
  });
  expect(await documents.readDownload(admin, added.id)).toEqual({
    name: "Employee handbook.pdf",
    mimeType: "application/pdf",
    content: CONTRACT_PDF,
  });
});

test("every employee reads a handbook document through document.read.self", async ({
  orm,
  seed,
}) => {
  const { asAna, asBen, asPriya, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, handbookDocument());

  for (const employee of [asAna, asBen, asPriya]) {
    expect(await documents.readDownload(employee, id)).toMatchObject({ content: CONTRACT_PDF });
  }
});

test("a read grant on self that does not name handbook does not read it", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, handbookDocument());
  const readsPolicies = signedIn(orm, {
    employeeId: ana,
    grants: [readGrant("self", ["policies"])],
  });

  expect(await documents.readDownload(readsPolicies, id)).toBeNull();
});

test("document.read.reports alone reads no company document", async ({ orm, seed }) => {
  const { ben, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, handbookDocument());
  const readsReports = signedIn(orm, {
    employeeId: ben,
    grants: PERMISSION_PROFILES.EMPLOYEE.grants.filter(
      ({ key }) => key === "document.read.reports",
    ),
  });

  expect(await documents.readDownload(readsReports, id)).toBeNull();
});

test("a grant on direct_reports naming handbook reads it, even with no reports", async ({
  orm,
  seed,
}) => {
  const { priya, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, handbookDocument());
  const readsReportsHandbook = signedIn(orm, {
    employeeId: priya,
    grants: [readGrant("direct_reports", ["handbook"])],
  });

  expect(await documents.readDownload(readsReportsHandbook, id)).toMatchObject({
    content: CONTRACT_PDF,
  });
});

test("a reader of handbook only reads no employee's document", async ({ orm, seed }) => {
  const { ana, priya, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  await documents.add(admin, handbookDocument());
  const anas = await documents.add(admin, contractDocument(ana));
  const priyas = await documents.add(admin, contractDocument(priya));
  const readsHandbook = signedIn(orm, {
    employeeId: ana,
    grants: [readGrant("all", ["handbook"])],
  });

  expect(await documents.readDownload(readsHandbook, anas.id)).toBeNull();
  expect(await documents.readDownload(readsHandbook, priyas.id)).toBeNull();
  expect((await documents.list(readsHandbook, {})).edges).toEqual([]);
});

test("acting as Ana reads no company document; acting as another admin does", async ({
  orm,
  seed,
}) => {
  const { ana, priya, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, handbookDocument());
  const asAna = actingAs(orm, { actor: admin, employeeId: ana });
  const asPriyaAdmin = actingAs(orm, {
    actor: admin,
    employeeId: priya,
    profiles: ["EMPLOYEE", "ADMIN"],
  });

  expect(await documents.readDownload(asAna, id)).toBeNull();
  expect(await documents.readDownload(asPriyaAdmin, id)).toMatchObject({ content: CONTRACT_PDF });
});

test("Document.history refuses a company document to a reader of every employee category whose grant narrows handbook away", async ({
  orm,
  seed,
}) => {
  const { priya, admin } = await documentReaders(orm, seed);
  const { id } = await documentService(orm).add(admin, handbookDocument());
  const readsEmployeeCategories = signedIn(orm, {
    employeeId: priya,
    grants: [readGrant("all", EVERY_EMPLOYEE_CATEGORY)],
  });

  const history = createRecordHistoryReaderService(orm, { document: documentRecordTypeFor(orm) });

  await expect(
    history.readHistory(readsEmployeeCategories, "document", id, {}),
  ).rejects.toMatchObject({ code: "FORBIDDEN", message: "You cannot read this history." });
});

test("a create grant on self naming handbook cannot add a company document", async ({
  orm,
  seed,
}) => {
  const { ana } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const addsOwnHandbook = signedIn(orm, {
    employeeId: ana,
    grants: [
      {
        key: "document.handbook.self",
        object: "document",
        actions: ["create", "read"],
        scope: "self",
        onlyRecords: { category: ["handbook"] },
      },
    ],
  });

  await expect(documents.authorizeAdd(addsOwnHandbook, null, "handbook")).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(documents.add(addsOwnHandbook, handbookDocument())).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("a company upload naming contract is refused as unknown_category", async ({ orm, seed }) => {
  const { admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);

  await expect(documents.authorizeAdd(admin, null, "contract")).rejects.toMatchObject(
    unknownCategory,
  );
  await expect(
    documents.add(admin, { ...handbookDocument(), category: "contract" }),
  ).rejects.toMatchObject(unknownCategory);
  expect(await storedFileIds(orm)).toEqual([]);
});

test("an admin renames, moves to Policies and deletes a company document", async ({
  orm,
  seed,
}) => {
  const { admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, handbookDocument());

  const renamed = await documents.rename(admin, { id, name: "Handbook 2027" });
  const moved = await documents.move(admin, { id, category: "policies" });
  const deletedId = await documents.delete(admin, id);

  expect(renamed).toMatchObject({ employeeId: null, name: "Handbook 2027", category: "handbook" });
  expect(moved).toMatchObject({ employeeId: null, name: "Handbook 2027", category: "policies" });
  expect(deletedId).toBe(id);
  expect(await storedFileIds(orm)).toEqual([]);
});

test("an employee cannot rename, move or delete a company document, even with write grants on self naming it", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, handbookDocument());
  const writesOwnCompanyCategories = signedIn(orm, {
    employeeId: ana,
    grants: [
      {
        key: "document.company.self",
        object: "document",
        actions: ["read", "update", "delete"],
        scope: "self",
        onlyRecords: { category: ["policies", "handbook"] },
      },
    ],
  });

  await expect(
    documents.rename(writesOwnCompanyCategories, { id, name: "Mine" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(
    documents.move(writesOwnCompanyCategories, { id, category: "policies" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(documents.delete(writesOwnCompanyCategories, id)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(await documents.readDownload(admin, id)).toMatchObject({
    name: "Employee handbook.pdf",
  });
});

test("a company document cannot move to an employee category", async ({ orm, seed }) => {
  const { admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, handbookDocument());

  await expect(documents.move(admin, { id, category: "contract" })).rejects.toMatchObject(
    unknownCategory,
  );
});

test("companyDocuments lists Policies and Handbook with their documents, newest first, and canAdd for an admin", async ({
  orm,
  seed,
}) => {
  const { admin } = await documentReaders(orm, seed);
  let now = new Date("2026-12-10T09:00:00Z");
  const documents = documentService(orm, { clock: () => now });
  const first = await documents.add(admin, handbookDocument());
  now = new Date("2026-12-10T10:00:00Z");
  const second = await documents.add(admin, { ...handbookDocument(), name: "Handbook 2027" });

  const listed = await documents.listCompanyDocuments(admin);

  expect(listed).toEqual({
    categories: [
      { category: { key: "policies", name: "Policies" }, documents: [] },
      { category: { key: "handbook", name: "Handbook" }, documents: [second, first] },
    ],
    canAdd: true,
  });
});

test("companyDocuments gives an employee both categories without canAdd", async ({ orm, seed }) => {
  const { asAna, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const handbook = await documents.add(admin, handbookDocument());

  const listed = await documents.listCompanyDocuments(asAna);

  expect(listed).toEqual({
    categories: [
      { category: { key: "policies", name: "Policies" }, documents: [] },
      { category: { key: "handbook", name: "Handbook" }, documents: [handbook] },
    ],
    canAdd: false,
  });
});

test("companyDocuments is null for a caller who reads no company category", async ({
  orm,
  seed,
}) => {
  const { priya, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  await documents.add(admin, handbookDocument());
  const readsCertificates = signedIn(orm, {
    employeeId: priya,
    grants: [readGrant("all", ["certificates"])],
  });

  expect(await documents.listCompanyDocuments(readsCertificates)).toBeNull();
});

test("Ana's Documents section never holds a company document", async ({ orm, seed }) => {
  const { ana, asAna, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  await documents.add(admin, handbookDocument());
  const contract = await documents.add(admin, contractDocument(ana));

  for (const reader of [asAna, admin]) {
    const listed = await documents.listFor(reader, ana);
    expect(listed!.categories.flatMap(({ documents }) => documents)).toEqual([contract]);
  }
});

/** A read grant narrowed to these categories. */
function readGrant(scope: Grant["scope"], categories: string[]): Grant {
  return {
    key: "document.read.narrowed",
    object: "document",
    actions: ["read"],
    scope,
    onlyRecords: { category: categories },
  };
}

const unknownCategory = {
  code: "INVALID_INPUT",
  fieldErrors: [{ field: "category", code: "unknown_category" }],
};
