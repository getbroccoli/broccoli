import type { Orm } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  createRecordHistoryReaderService,
  documentRecordType,
  documentService,
  employeeRecordType,
  expect,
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

test("an employee without a document grant reads none, their own included", async ({
  orm,
  seed,
}) => {
  const { ana, anaContract, benContract } = await contracts(orm, seed);
  const employee = signedIn(orm, { employeeId: ana, profiles: ["EMPLOYEE"] });

  const records = await reader(orm).readRecords(employee, "document", [anaContract, benContract]);

  expect(records).toEqual(new Map());
});

function reader(orm: Orm) {
  return createRecordHistoryReaderService(orm, {
    employee: employeeRecordType(orm),
    document: documentRecordType(orm),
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
