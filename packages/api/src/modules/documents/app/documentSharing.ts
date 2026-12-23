import { type Orm, sql, type Tx } from "@getbroccoli/sdk/db";
import type { RecordPropertySharing } from "@getbroccoli/sdk/records";
import type { RecordScope, SecurityContext } from "@getbroccoli/sdk/security";

import { employeeDirectory } from "../../employees";
import { documentCategories, documentCategoryRepository, documents, type DocumentRow } from "../db";
import type { DocumentCategory, DocumentVisibility } from "../domain";

/**
 * Who reads a shared document besides HR: the employee it is about, their direct manager, or
 * everyone. A company document is shared as its category says today, an employee's as it says itself.
 */
export function documentSharing(orm: Orm): RecordPropertySharing {
  return {
    expression: sql`case when ${documents.employeeId} is null
      then (select ${documentCategories.visibility} from ${documentCategories}
        where ${documentCategories.key} = ${documents.category})
      else ${documents.visibility} end`,
    scopesOf: (ctx) => scopesOf(orm, ctx),
  };
}

/** How each of these documents is shared, by its id; null for one read by permission profile. */
export async function findVisibilities(
  db: Orm | Tx,
  rows: readonly DocumentRow[],
): Promise<Map<string, DocumentVisibility | null>> {
  const holdsCompanyDocument = rows.some(({ employeeId }) => employeeId === null);
  const categories = holdsCompanyDocument
    ? await documentCategoryRepository(db).findCategories()
    : [];
  return new Map(rows.map((row) => [row.id, visibilityIn(categories, row)]));
}

/** How a document is shared: its own way, or for a company document its category's. */
export function visibilityIn(
  categories: readonly Pick<DocumentCategory, "key" | "visibility">[],
  row: Pick<DocumentRow, "employeeId" | "category" | "visibility">,
): DocumentVisibility | null {
  if (row.employeeId !== null) return row.visibility;
  return categories.find(({ key }) => key === row.category)?.visibility ?? null;
}

async function scopesOf(
  orm: Orm,
  ctx: SecurityContext,
): Promise<ReadonlyMap<DocumentVisibility, RecordScope>> {
  if (!ctx.user) return new Map();
  // Someone acting for an employee does not read what is shared with that employee in person.
  const employeeId = ctx.actor === null ? ctx.user.employeeId : null;
  const own = employeeId === null ? [] : [employeeId];
  const reports =
    employeeId === null
      ? []
      : (await employeeDirectory(orm).reportsBelow(employeeId))
          .filter(({ depth }) => depth === 1)
          .map(({ id }) => id);
  return new Map<DocumentVisibility, RecordScope>([
    ["VISIBLE_TO_HR_ONLY", "none"],
    ["VISIBLE_TO_HR_AND_EMPLOYEE", scopeOf(own)],
    ["VISIBLE_TO_HR_AND_MANAGER", scopeOf(reports)],
    ["VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER", scopeOf([...own, ...reports])],
    ["VISIBLE_TO_EVERYONE", ["public"]],
  ]);
}

function scopeOf(subjects: string[]): RecordScope {
  return subjects.length === 0 ? "none" : subjects;
}
