import type { Orm } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  addDocuments,
  createRecordHistoryReaderService,
  documentReaders,
  documentRecordTypeFor,
  documentService,
  employeeRecordType,
  expect,
  handbookDocument,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

test("an admin reads a document of any employee", async ({ orm, seed }) => {
  const { ben, anaContract, benContract } = await contracts(orm, seed);
  const admin = signedIn(orm, { employeeId: ben, profiles: ["EMPLOYEE", "ADMIN"] });

  const records = await reader(orm).readRecords(admin, "document", [anaContract, benContract]);

  expect([...records.keys()].sort()).toEqual([anaContract, benContract].sort());
});

test("an employee reads their own contract but not another employee's", async ({ orm, seed }) => {
  const { ana, anaContract, benContract } = await contracts(orm, seed);
  const employee = signedIn(orm, { employeeId: ana, profiles: ["EMPLOYEE"] });

  const records = await reader(orm).readRecords(employee, "document", [anaContract, benContract]);

  expect([...records.keys()]).toEqual([anaContract]);
});

test("Document.history refuses a fit note to Ben", async ({ orm, seed }) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["fit_notes"]);

  await expect(
    reader(orm).readHistory(asBen, "document", ids.fit_notes!, {}),
  ).rejects.toMatchObject({ code: "FORBIDDEN", message: "You cannot read this history." });
});

test("access gives an admin update and delete, and Ben neither", async ({ orm, seed }) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["performance_review"]);
  const review = ids.performance_review!;

  const adminAccess = await reader(orm).readAccess(admin, "document", [review]);
  const benAccess = await reader(orm).readAccess(asBen, "document", [review]);

  expect(adminAccess).toEqual(
    new Map([[review, { canUpdate: true, canDelete: true, editableFields: ["name", "category"] }]]),
  );
  expect(benAccess).toEqual(
    new Map([[review, { canUpdate: false, canDelete: false, editableFields: [] }]]),
  );
});

test("a company document's access lets only a writer on all update or delete it", async ({
  orm,
  seed,
}) => {
  const { asAna, asBen, admin } = await documentReaders(orm, seed);
  const { id } = await documentService(orm).add(admin, handbookDocument());

  const adminAccess = await reader(orm).readAccess(admin, "document", [id]);
  const employeeAccess = await reader(orm).readAccess(asAna, "document", [id]);
  const managerAccess = await reader(orm).readAccess(asBen, "document", [id]);

  expect(adminAccess).toEqual(
    new Map([[id, { canUpdate: true, canDelete: true, editableFields: ["name", "category"] }]]),
  );
  for (const access of [employeeAccess, managerAccess]) {
    expect(access).toEqual(
      new Map([[id, { canUpdate: false, canDelete: false, editableFields: [] }]]),
    );
  }
});

test("document access offers name and category when an update grant reaches both categories", async ({
  orm,
  seed,
}) => {
  const { ana, anaContract } = await contracts(orm, seed);
  const editor = signedIn(orm, {
    employeeId: ana,
    grants: [
      {
        key: "document.update.categories",
        object: "document",
        actions: ["update"],
        scope: "self",
        fields: ["name"],
        onlyRecords: { category: ["contract", "fit_notes"] },
      },
    ],
  });

  const access = await reader(orm).readAccess(editor, "document", [anaContract]);

  expect(access.get(anaContract)).toMatchObject({
    canUpdate: true,
    editableFields: ["name", "category"],
  });
});

function reader(orm: Orm) {
  return createRecordHistoryReaderService(orm, {
    employee: employeeRecordType(orm),
    document: documentRecordTypeFor(orm),
  });
}

async function contracts(orm: Orm, seed: TestSeed) {
  const ana = (await seed.employee({ firstName: "Ana", lastName: "Silva" })).id;
  const ben = (await seed.employee({ firstName: "Ben", lastName: "Okafor" })).id;
  const documents = documentService(orm);
  const add = (employeeId: string) =>
    documents.add(ADMIN, {
      employeeId,
      category: "contract",
      fileName: "contract.pdf",
      bytes: Buffer.from("%PDF-1.7"),
    });
  return { ana, ben, anaContract: (await add(ana)).id, benContract: (await add(ben)).id };
}
