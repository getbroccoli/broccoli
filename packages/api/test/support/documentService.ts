import type { Orm } from "@getbroccoli/sdk/db";

import { createLogger } from "../../src/core/logger";
import { createDocumentService } from "../../src/modules/documents";
import { createEmployeesHandle } from "../../src/modules/employees";
import { signedIn } from "./signedIn";
import { fileStorage } from "./statelessServices";
import { testTransactor } from "./testTransactor";
import type { TestSeed } from "./testSeed";

/** A small PDF an employee document test uploads. */
export const CONTRACT_PDF = Buffer.from("%PDF-1.7");

/** A Contract upload of `contract.pdf` for the employee. */
export function contractDocument(employeeId: string) {
  return {
    employeeId,
    category: "contract",
    fileName: "Ana Silva contract.pdf",
    bytes: CONTRACT_PDF,
  };
}

/** Ana and Priya hold only Employee; Ben is an admin, signed in as himself. */
export async function documentPeople(orm: Orm, seed: TestSeed) {
  const ana = (await seed.employee({ firstName: "Ana", lastName: "Silva" })).id;
  const ben = (await seed.employee({ firstName: "Ben", lastName: "Okafor" })).id;
  const priya = (await seed.employee({ firstName: "Priya", lastName: "Shah" })).id;
  const admin = signedIn(orm, { employeeId: ben, profiles: ["EMPLOYEE", "ADMIN"] });
  return { ana, ben, priya, admin };
}

/** The documents service with test defaults; pass `clock` to fix its timestamps. */
export function documentService(orm: Orm, clock?: () => Date) {
  return createDocumentService({
    orm,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    employees: createEmployeesHandle({ orm }),
    files: fileStorage,
    clock,
  });
}
