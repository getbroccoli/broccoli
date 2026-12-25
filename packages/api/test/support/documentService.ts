import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createLabelService } from "../../src/core/labels";
import { createLogger } from "../../src/core/logger";
import {
  createDocumentFolderService,
  createDocumentService,
  createDocumentSetupService,
  createDocumentVisibilityService,
  documentRecordType,
} from "../../src/modules/documents";
import { createEmployeesHandle, securityForWrite } from "../../src/modules/employees";
import { recordsHandle } from "./recordsHandle";
import { signedIn } from "./signedIn";
import { fileStorage } from "./statelessServices";
import { registeredProfiles } from "./testProfiles";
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

/** The documents service with test defaults; pass `clock` to fix its timestamps or `transact` to wrap its transactions. */
export function documentService(
  orm: Orm,
  overrides: { clock?: () => Date; transact?: Transact } = {},
) {
  return createDocumentService({
    orm,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    employees: createEmployeesHandle({ orm, profiles: registeredProfiles }),
    files: fileStorage,
    records: documentRecords(orm),
    ...overrides,
  });
}

/** Clears the documents as a workspace reset does. */
export function documentSetupService(orm: Orm) {
  return createDocumentSetupService({ records: documentRecords(orm) });
}

/** The records handle over documents: their history and labels. */
export function documentRecords(orm: Orm) {
  return recordsHandle(orm, { document: documentRecordType(orm) });
}

/** The labels of documents, with test defaults. */
export function documentLabels(orm: Orm) {
  return createLabelService({
    orm,
    logger: createLogger("silent"),
    recordTypes: { document: documentRecordType(orm) },
    securityForWrite,
  });
}

/** Who sees each document, with test defaults. */
export function documentVisibilityService(orm: Orm) {
  return createDocumentVisibilityService({
    orm,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
  });
}

/** The document folder service with test defaults; pass `clock` to fix its timestamps or `transact` to wrap its transactions. */
export function documentFolderService(
  orm: Orm,
  overrides: { clock?: () => Date; transact?: Transact } = {},
) {
  return createDocumentFolderService({
    orm,
    employees: createEmployeesHandle({ orm, profiles: registeredProfiles }),
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    ...overrides,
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

/** The document record type over the real category-aware registration. */
export function documentRecordTypeFor(orm: Orm) {
  return documentRecordType(orm);
}
