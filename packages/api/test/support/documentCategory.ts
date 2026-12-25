import { randomUUID } from "node:crypto";

import { sql, type Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import { createLogger } from "../../src/core/logger";
import { readProfileDefinitions } from "../../src/core/security";
import {
  createDocumentCategoryService,
  createFirstDocumentCategoriesService,
} from "../../src/modules/documents";
import { signedIn } from "./signedIn";
import { testTransactor } from "./testTransactor";
import type { TestSeed } from "./testSeed";

/** The id the category tests fix for the category they add, so its key stays the same. */
export const VISA_CATEGORY_ID = "0193f5e2-8a4b-7c3d-9e1f-2a3b4c5d6e7f";

/** The key a category added with `VISA_CATEGORY_ID` gets. */
export const VISA_CATEGORY_KEY = `custom.${VISA_CATEGORY_ID}`;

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

/** Setting documents up in a company that has no category yet. */
export async function firstDocumentCategories(orm: Orm, newId: () => string = randomUUID) {
  await orm.execute(sql`delete from document_categories`);
  return createFirstDocumentCategoriesService({
    orm,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    profiles: PERMISSION_PROFILES,
    newId,
  });
}

/** Signed in with Employee and a custom "HR" profile that holds only the manage-categories operation. */
export async function hrHolder(orm: Orm, seed: TestSeed) {
  const hr = await seed.permissionProfile({
    label: "HR",
    operations: ["documents.MANAGE_CATEGORIES"],
  });
  const priya = (await seed.employee({ firstName: "Priya", lastName: "Shah" })).id;
  return signedIn(orm, {
    employeeId: priya,
    profiles: ["EMPLOYEE", hr.key],
    definitions: await readProfileDefinitions(orm, PERMISSION_PROFILES),
  });
}
