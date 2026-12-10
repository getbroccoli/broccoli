import { randomUUID } from "node:crypto";

import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES, type SecurityContext } from "@getbroccoli/sdk/security";

import { createLogger } from "../../src/core/logger";
import {
  createDocumentAccess,
  createDocumentCategoryService,
  createDocumentService,
  documentRecordType,
} from "../../src/modules/documents";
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

/** A Handbook upload of `Employee handbook.pdf`: a company document, about no employee. */
export function handbookDocument() {
  return {
    employeeId: null,
    category: "handbook",
    fileName: "Employee handbook.pdf",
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

/** The document category service with test defaults; pass `newId` to fix the id in a new category's key. */
export function documentCategoryService(orm: Orm, newId: () => string = randomUUID) {
  return createDocumentCategoryService({
    orm,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    profiles: PERMISSION_PROFILES,
    newId,
  });
}

/**
 * Ben manages Ana and Priya is unrelated; the three hold only Employee. Chris is an admin, signed in
 * as himself.
 */
export async function documentReaders(orm: Orm, seed: TestSeed) {
  const ana = (await seed.employee({ firstName: "Ana", lastName: "Silva" })).id;
  const ben = (await seed.employee({ firstName: "Ben", lastName: "Okafor" })).id;
  const priya = (await seed.employee({ firstName: "Priya", lastName: "Shah" })).id;
  const chris = (await seed.employee({ firstName: "Chris", lastName: "Hale" })).id;
  await seed.manager(ana, ben);
  return {
    ana,
    ben,
    priya,
    chris,
    asAna: signedIn(orm, { employeeId: ana, profiles: ["EMPLOYEE"] }),
    asBen: signedIn(orm, { employeeId: ben, profiles: ["EMPLOYEE"] }),
    asPriya: signedIn(orm, { employeeId: priya, profiles: ["EMPLOYEE"] }),
    admin: signedIn(orm, { employeeId: chris, profiles: ["EMPLOYEE", "ADMIN"] }),
  };
}

/** Adds one document per category for the employee, named `<category>.pdf`; returns ids by category. */
export async function addDocuments(
  orm: Orm,
  ctx: SecurityContext,
  employeeId: string,
  categories: readonly string[],
) {
  const ids: Record<string, string> = {};
  for (const category of categories) {
    const added = await documentService(orm).add(ctx, {
      employeeId,
      category,
      fileName: `${category}.pdf`,
      bytes: CONTRACT_PDF,
    });
    ids[category] = added.id;
  }
  return ids;
}

/** The document record type over the real category-aware access. */
export function documentRecordTypeFor(orm: Orm) {
  return documentRecordType(orm, createDocumentAccess({ orm, logger: createLogger("silent") }));
}
