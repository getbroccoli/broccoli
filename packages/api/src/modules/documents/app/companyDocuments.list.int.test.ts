import type { Grant } from "@getbroccoli/sdk/security";

import {
  contractDocument,
  documentReaders,
  documentService,
  expect,
  handbookDocument,
  signedIn,
  test,
} from "#test/support";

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
      section("policies", "Policies", [], true),
      section("handbook", "Handbook", [second, first], true),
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
      section("policies", "Policies", [], false),
      section("handbook", "Handbook", [handbook], false),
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

/** A company category's section as companyDocuments lists it, with no folders. */
function section(key: string, name: string, documents: unknown[], canAdd: boolean) {
  return {
    category: { key, name, sensitive: false, visibility: null, general: false },
    documents,
    folders: [],
    canAdd,
  };
}
