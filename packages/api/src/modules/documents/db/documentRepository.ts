import { asc, desc, eq, inArray } from "drizzle-orm";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import type { DocumentCategory } from "../domain";
import { documentCategories } from "./documentCategoriesTable";
import { documents } from "./documentsTable";

/** A document row as stored; the service maps it to its own shape, the record type reads it whole. */
export type DocumentRow = typeof documents.$inferSelect;

/** A category as stored, with the kind that says whose documents it holds. */
export type StoredDocumentCategory = typeof documentCategories.$inferSelect;

/** A document to insert, its file already stored. */
export interface NewDocument {
  employeeId: string;
  category: string;
  name: string;
  fileId: string;
  sizeBytes: number;
  mimeType: string;
  addedByEmployeeId: string | null;
  addedAt: Date;
  updatedAt: Date;
}

/** Documents and their categories stored in Postgres, through the pool or inside a transaction. */
export interface DocumentRepository {
  insert(newDocument: NewDocument): Promise<DocumentRow>;
  /** The document with this id, or null. */
  findById(id: string): Promise<DocumentRow | null>;
  /** The documents about an employee, newest first. */
  findByEmployee(employeeId: string): Promise<DocumentRow[]>;
  /** Every document among these ids; none for an empty list. */
  findByIds(ids: readonly string[]): Promise<DocumentRow[]>;
  /** Changes the document's name or category and its update time; null when it is gone. */
  update(
    id: string,
    changes: { name?: string; category?: string; updatedAt: Date },
  ): Promise<DocumentRow | null>;
  /** Deletes the row and returns it as it was; null when it is gone. */
  delete(id: string): Promise<DocumentRow | null>;
  /** Deletes every document and returns their file ids, so their bytes go with the rows. */
  deleteAll(): Promise<string[]>;
  /** Every employee document category in display order. */
  findEmployeeCategories(): Promise<DocumentCategory[]>;
  findCategory(key: string): Promise<StoredDocumentCategory | null>;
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

    findByEmployee: (employeeId) =>
      orm()
        .select()
        .from(documents)
        .where(eq(documents.employeeId, employeeId))
        .orderBy(desc(documents.addedAt), desc(documents.id)),

    findByIds: (ids) =>
      ids.length === 0
        ? Promise.resolve([])
        : orm()
            .select()
            .from(documents)
            .where(inArray(documents.id, [...ids])),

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

    findEmployeeCategories: () =>
      orm()
        .select({ key: documentCategories.key, name: documentCategories.name })
        .from(documentCategories)
        .where(eq(documentCategories.kind, "EMPLOYEE_DOCUMENTS"))
        .orderBy(asc(documentCategories.position)),

    findCategory: async (key) => {
      const [row] = await orm()
        .select()
        .from(documentCategories)
        .where(eq(documentCategories.key, key));
      return row ?? null;
    },
  };
}
