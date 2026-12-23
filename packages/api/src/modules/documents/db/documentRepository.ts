import { and, desc, eq, ilike, inArray, isNotNull, isNull, ne, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  afterKeyset,
  containsPattern,
  keysetOrder,
  type KeysetRow,
  type Orm,
  ormOf,
  orderByKeyset,
  type Tx,
} from "@getbroccoli/sdk/db";

import type { EmployeeDocumentVisibility } from "../domain";
import { documents } from "./documentsTable";

/** A document row as stored; the service maps it to its own shape, the record type reads it whole. */
export type DocumentRow = typeof documents.$inferSelect;

/** A document to insert, its file already stored. */
export interface NewDocument {
  /** Null for a company document. */
  employeeId: string | null;
  category: string;
  visibility: EmployeeDocumentVisibility | null;
  /** Null at the category's top level. */
  folderId: string | null;
  name: string;
  fileId: string;
  sizeBytes: number;
  mimeType: string;
  addedByEmployeeId: string | null;
  addedAt: Date;
  updatedAt: Date;
}

/** A document's sort values in a cursor: its added time, then its id. */
export type DocumentSortValues = [Date, string];

export const DOCUMENT_SORT_VALUES = z.tuple([z.coerce.date(), z.uuid()]);

/** What a page of the documents a reader reaches asks for. */
export interface DocumentPageQuery {
  after: DocumentSortValues | null;
  limit: number;
  /** The condition selecting the categories and subjects the caller may read, before paging. */
  readableCondition: SQL;
  /** What the list's filter by category and labels asks for. */
  filterConditions: readonly SQL[];
  /** Only this employee; absent lists everyone, null is an id that is no uuid, which lists none. */
  employeeId?: string | null;
  /** Trimmed and non-blank, or null for no filter. */
  search: string | null;
  /** The caller's own employee, whose documents a list never holds; null holds everyone. */
  excludedEmployeeId: string | null;
}

/** Documents and their categories stored in Postgres, through the pool or inside a transaction. */
export interface DocumentRepository {
  insert(newDocument: NewDocument): Promise<DocumentRow>;
  /** The document with this id, or null. */
  findById(id: string): Promise<DocumentRow | null>;
  /** The documents about an employee in these categories, newest first. */
  findByEmployee(employeeId: string, categories: readonly string[]): Promise<DocumentRow[]>;
  /** Every company document, newest first. */
  findCompanyDocuments(): Promise<DocumentRow[]>;
  /** Every document among these ids; none for an empty list. */
  findByIds(ids: readonly string[], lock?: "update"): Promise<DocumentRow[]>;
  /** Up to `limit` employee documents the reader's reach and the filter allow, newest first. */
  findPage(query: DocumentPageQuery): Promise<KeysetRow<DocumentRow, DocumentSortValues>[]>;
  /** The categories holding an employee document that meets the condition and is not this employee's. */
  findCategoryKeys(condition: SQL, excludedEmployeeId: string | null): Promise<Set<string>>;
  /** Changes the document's own facts and its update time; null when it is gone. */
  update(
    id: string,
    changes: Partial<Pick<DocumentRow, "name" | "category" | "folderId" | "visibility">> & {
      updatedAt: Date;
    },
  ): Promise<DocumentRow | null>;
  /** Deletes the row and returns it as it was; null when it is gone. */
  delete(id: string): Promise<DocumentRow | null>;
  /** Deletes every document; returns their file ids too, so their bytes go with the rows. */
  deleteAll(): Promise<{ id: string; fileId: string }[]>;
}

export function documentRepository(db: Orm | Tx): DocumentRepository {
  const orm = () => ormOf(db);
  return {
    insert: async (newDocument) => {
      const [row] = await orm().insert(documents).values(newDocument).returning();
      return row!;
    },

    findById: async (id) => {
      const [row] = await orm().select().from(documents).where(eq(documents.id, id));
      return row ?? null;
    },

    findByEmployee: (employeeId, categories) =>
      categories.length === 0
        ? Promise.resolve([])
        : orm()
            .select()
            .from(documents)
            .where(
              and(
                eq(documents.employeeId, employeeId),
                inArray(documents.category, [...categories]),
              ),
            )
            .orderBy(desc(documents.addedAt), desc(documents.id)),

    findCompanyDocuments: () =>
      orm()
        .select()
        .from(documents)
        .where(isNull(documents.employeeId))
        .orderBy(desc(documents.addedAt), desc(documents.id)),

    findByIds: (ids, lock) => {
      if (ids.length === 0) return Promise.resolve([]);
      const query = orm()
        .select()
        .from(documents)
        .where(inArray(documents.id, [...ids]));
      return lock ? query.for(lock) : query;
    },

    findPage: async ({
      after,
      limit,
      readableCondition,
      filterConditions,
      employeeId,
      search,
      excludedEmployeeId,
    }) => {
      const conditions = [
        isNotNull(documents.employeeId),
        readableCondition,
        ...filterConditions,
        ...(search ? [ilike(documents.name, containsPattern(search))] : []),
        ...employeeCondition(employeeId),
        ...(excludedEmployeeId ? [ne(documents.employeeId, excludedEmployeeId)] : []),
        ...(after ? [afterKeyset(NEWEST_FIRST, after)] : []),
      ];
      const rows = await orm()
        .select()
        .from(documents)
        .where(and(...conditions))
        .orderBy(...orderByKeyset(NEWEST_FIRST))
        .limit(limit);
      return rows.map((node) => ({ node, values: [node.addedAt, node.id] }));
    },

    findCategoryKeys: async (condition, excludedEmployeeId) => {
      const rows = await orm()
        .selectDistinct({ category: documents.category })
        .from(documents)
        .where(
          and(
            isNotNull(documents.employeeId),
            condition,
            excludedEmployeeId ? ne(documents.employeeId, excludedEmployeeId) : undefined,
          ),
        );
      return new Set(rows.map(({ category }) => category));
    },

    update: async (id, changes) => {
      const [row] = await orm()
        .update(documents)
        .set(changes)
        .where(eq(documents.id, id))
        .returning();
      return row ?? null;
    },

    delete: async (id) => {
      const [row] = await orm().delete(documents).where(eq(documents.id, id)).returning();
      return row ?? null;
    },

    deleteAll: () =>
      orm().delete(documents).returning({ id: documents.id, fileId: documents.fileId }),
  };
}

/** The person's newest document first, the id breaking ties. */
const NEWEST_FIRST = keysetOrder(
  [{ expression: sql`${documents.addedAt}`, descending: true }],
  sql`${documents.id}`,
  true,
);

/** The employee filter, if any: absent filters nothing, null matches nobody. */
function employeeCondition(employeeId: string | null | undefined): SQL[] {
  if (employeeId === undefined) return [];
  return [employeeId === null ? sql`false` : eq(documents.employeeId, employeeId)];
}
