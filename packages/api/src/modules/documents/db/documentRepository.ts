import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { z } from "zod";
import {
  afterKeyset,
  containsPattern,
  isUniqueViolation,
  keysetOrder,
  type KeysetRow,
  type Orm,
  ormOf,
  orderByKeyset,
  type Tx,
} from "@getbroccoli/sdk/db";
import { inRecordScope, type RecordScope } from "@getbroccoli/sdk/security";

import { DocumentCategoryNameTakenError } from "../domain";
import {
  DOCUMENT_CATEGORY_NAME_UNIQUE,
  documentCategories,
  type DocumentCategoryKind,
} from "./documentCategoriesTable";
import { documents } from "./documentsTable";

/** A document row as stored; the service maps it to its own shape, the record type reads it whole. */
export type DocumentRow = typeof documents.$inferSelect;

/** A category as stored, with the kind that says whose documents it holds. */
export type StoredDocumentCategory = typeof documentCategories.$inferSelect;

/** A document to insert, its file already stored. */
export interface NewDocument {
  /** Null for a company document. */
  employeeId: string | null;
  category: string;
  name: string;
  fileId: string;
  sizeBytes: number;
  mimeType: string;
  addedByEmployeeId: string | null;
  addedAt: Date;
  updatedAt: Date;
}

/** A document category to insert, its key and position chosen by the service. */
export interface NewDocumentCategory {
  key: string;
  name: string;
  kind: DocumentCategoryKind;
  position: number;
}

/** A document's sort values in a cursor: its added time, then its id. */
export type DocumentSortValues = [Date, string];

export const DOCUMENT_SORT_VALUES = z.tuple([z.coerce.date(), z.uuid()]);

/** What a page of the documents a reader reaches asks for. */
export interface DocumentPageQuery {
  after: DocumentSortValues | null;
  limit: number;
  /** Each category's read scope; a category it does not name or that reaches none lists nothing. */
  reach: ReadonlyMap<string, RecordScope>;
  /** Only this category; absent lists every reached one. */
  category?: string;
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
  findByIds(ids: readonly string[]): Promise<DocumentRow[]>;
  /** Up to `limit` employee documents the reader's reach and the filter allow, newest first. */
  findPage(query: DocumentPageQuery): Promise<KeysetRow<DocumentRow, DocumentSortValues>[]>;
  /** Changes the document's name or category and its update time; null when it is gone. */
  update(
    id: string,
    changes: { name?: string; category?: string; updatedAt: Date },
  ): Promise<DocumentRow | null>;
  /** Deletes the row and returns it as it was; null when it is gone. */
  delete(id: string): Promise<DocumentRow | null>;
  /** Deletes every document and returns their file ids, so their bytes go with the rows. */
  deleteAll(): Promise<string[]>;
  /** Every document category of both kinds, whole rows, in display order. */
  findCategories(): Promise<StoredDocumentCategory[]>;
  findCategory(key: string): Promise<StoredDocumentCategory | null>;
  /**
   * Inserts the category; throws `DocumentCategoryNameTakenError` when another category has its
   * name, ignoring case and outer spaces.
   */
  insertCategory(category: NewDocumentCategory): Promise<StoredDocumentCategory>;
  /** Changes the name or sensitivity; throws `DocumentCategoryNameTakenError` alike; null when it is gone. */
  updateCategory(
    key: string,
    changes: { name?: string; sensitive?: boolean },
  ): Promise<StoredDocumentCategory | null>;
  /** Puts the kind's categories at positions 1 to n, in the order given. */
  reorderCategories(kind: DocumentCategoryKind, keys: readonly string[]): Promise<void>;
  deleteCategory(key: string): Promise<void>;
  /** The kind's categories, or the one with this key, held until the caller commits. */
  lockCategories(
    selector: { kind: DocumentCategoryKind } | { key: string },
  ): Promise<StoredDocumentCategory[]>;
  /** How many documents each category holds, in every status, by category key. */
  findDocumentCounts(): Promise<Map<string, number>>;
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

    findByIds: (ids) =>
      ids.length === 0
        ? Promise.resolve([])
        : orm()
            .select()
            .from(documents)
            .where(inArray(documents.id, [...ids])),

    findPage: async ({ after, limit, reach, category, employeeId, search, excludedEmployeeId }) => {
      const reached = reachedCategories(reach, category);
      const conditions = [
        isNotNull(documents.employeeId),
        reached.length === 0 ? sql`false` : or(...reached)!,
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

    deleteAll: async () =>
      (await orm().delete(documents).returning({ fileId: documents.fileId })).map(
        ({ fileId }) => fileId,
      ),

    findCategories: () =>
      orm().select().from(documentCategories).orderBy(asc(documentCategories.position)),

    findCategory: async (key) => {
      const [row] = await orm()
        .select()
        .from(documentCategories)
        .where(eq(documentCategories.key, key));
      return row ?? null;
    },

    insertCategory: async (category) => {
      try {
        const [row] = await orm().insert(documentCategories).values(category).returning();
        return row!;
      } catch (error) {
        throw categoryNameTakenOr(error);
      }
    },

    updateCategory: async (key, changes) => {
      try {
        const [row] = await orm()
          .update(documentCategories)
          .set(changes)
          .where(eq(documentCategories.key, key))
          .returning();
        return row ?? null;
      } catch (error) {
        throw categoryNameTakenOr(error);
      }
    },

    reorderCategories: async (kind, keys) => {
      for (const [index, key] of keys.entries()) {
        await orm()
          .update(documentCategories)
          .set({ position: index + 1 })
          .where(and(eq(documentCategories.kind, kind), eq(documentCategories.key, key)));
      }
    },

    deleteCategory: async (key) => {
      await orm().delete(documentCategories).where(eq(documentCategories.key, key));
    },

    lockCategories: (selector) =>
      orm()
        .select()
        .from(documentCategories)
        .where(
          "kind" in selector
            ? eq(documentCategories.kind, selector.kind)
            : eq(documentCategories.key, selector.key),
        )
        .orderBy(asc(documentCategories.position), asc(documentCategories.key))
        .for("update"),

    findDocumentCounts: async () => {
      const rows = await orm()
        .select({ category: documents.category, documentCount: count() })
        .from(documents)
        .groupBy(documents.category);
      return new Map(rows.map(({ category, documentCount }) => [category, documentCount]));
    },
  };
}

function categoryNameTakenOr(error: unknown): unknown {
  return isUniqueViolation(error, DOCUMENT_CATEGORY_NAME_UNIQUE)
    ? new DocumentCategoryNameTakenError()
    : error;
}

/** The person's newest document first, the id breaking ties. */
const NEWEST_FIRST = keysetOrder(
  [{ expression: sql`${documents.addedAt}`, descending: true }],
  sql`${documents.id}`,
  true,
);

/** One term per category the reader reaches: the document is in it and about someone that scope holds. */
function reachedCategories(
  reach: ReadonlyMap<string, RecordScope>,
  category: string | undefined,
): SQL[] {
  const keys = category === undefined ? [...reach.keys()] : [category];
  return keys.flatMap((key) => {
    const scope = reach.get(key);
    return scope === undefined || scope === "none"
      ? []
      : [and(eq(documents.category, key), inRecordScope(scope, documents.employeeId))!];
  });
}

/** The employee filter, if any: absent filters nothing, null matches nobody. */
function employeeCondition(employeeId: string | null | undefined): SQL[] {
  if (employeeId === undefined) return [];
  return [employeeId === null ? sql`false` : eq(documents.employeeId, employeeId)];
}
