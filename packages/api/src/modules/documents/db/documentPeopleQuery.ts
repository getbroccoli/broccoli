import { and, count, eq, ilike, max, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  afterKeyset,
  containsPattern,
  keysetOrder,
  keysetText,
  type KeysetRow,
  type Orm,
  orderByKeyset,
} from "@getbroccoli/sdk/db";

import { employees } from "../../employees/db";
import { documents } from "./documentsTable";

/** A person whose documents the caller reads, with how many they read and the newest one's time. */
export interface DocumentPersonRow {
  employeeId: string;
  documentCount: number;
  lastAddedAt: Date | null;
}

/** A person's sort values in a cursor: first and last name in lower case, then the id. */
export const DOCUMENT_PERSON_SORT_VALUES = z.tuple([keysetText, keysetText, z.uuid()]);

export interface DocumentPeoplePageQuery {
  after: [string, string, string] | null;
  limit: number;
  /** The people the caller reads new documents of; anyone holding a document they read is listed too. */
  peopleCondition: SQL;
  /** The documents the caller reads, counted per person. */
  readableCondition: SQL;
  /** Trimmed and non-blank, or null for no filter. */
  search: string | null;
  excludedEmployeeId: string | null;
}

const BY_NAME = keysetOrder(
  [
    { expression: sql`lower(${employees.firstName})`, descending: false },
    { expression: sql`lower(${employees.lastName})`, descending: false },
  ],
  sql`${employees.id}`,
  false,
);

/** A page of the people the caller reads documents of, people without documents included. */
export async function findDocumentPeoplePage(
  orm: Orm,
  query: DocumentPeoplePageQuery,
): Promise<KeysetRow<DocumentPersonRow, [string, string, string]>[]> {
  const { after, limit, peopleCondition, readableCondition, search, excludedEmployeeId } = query;
  const pattern = search && containsPattern(search);
  const rows = await orm
    .select({
      employeeId: employees.id,
      firstName: sql<string>`lower(${employees.firstName})`,
      lastName: sql<string>`lower(${employees.lastName})`,
      documentCount: count(documents.id),
      lastAddedAt: max(documents.addedAt),
    })
    .from(employees)
    .leftJoin(documents, and(eq(documents.employeeId, employees.id), readableCondition))
    .where(
      and(
        or(
          peopleCondition,
          sql`exists (select 1 from ${documents}
            where ${documents.employeeId} = ${employees.id} and ${readableCondition})`,
        ),
        ...(excludedEmployeeId ? [ne(employees.id, excludedEmployeeId)] : []),
        ...(pattern
          ? [
              or(
                ilike(employees.firstName, pattern),
                ilike(employees.lastName, pattern),
                ilike(sql`${employees.firstName} || ' ' || ${employees.lastName}`, pattern),
              ),
            ]
          : []),
        ...(after ? [afterKeyset(BY_NAME, after)] : []),
      ),
    )
    .groupBy(employees.id)
    .orderBy(...orderByKeyset(BY_NAME))
    .limit(limit);
  return rows.map(({ employeeId, firstName, lastName, documentCount, lastAddedAt }) => ({
    node: { employeeId, documentCount, lastAddedAt },
    values: [firstName, lastName, employeeId],
  }));
}
