import type { Orm } from "@getbroccoli/sdk/db";

import { documentRepository } from "../db";
import type { DocumentCategory } from "../domain";

/** Every employee document category in display order, empty ones included. */
export function employeeCategories(orm: Orm): Promise<DocumentCategory[]> {
  return documentRepository(orm).findEmployeeCategories();
}
