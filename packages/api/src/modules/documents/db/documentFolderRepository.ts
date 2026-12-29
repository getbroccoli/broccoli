import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { isUniqueViolation, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { DocumentFolderNameTakenError } from "../domain";
import { DOCUMENT_FOLDER_NAME_UNIQUE, documentFolders } from "./documentFoldersTable";
import { documents } from "./documentsTable";

/** A folder as stored. */
export type DocumentFolderRow = typeof documentFolders.$inferSelect;

/** A folder to insert. */
export type NewDocumentFolder = Omit<DocumentFolderRow, "id">;

export interface DocumentFolderRepository {
  /** Inserts the folder; DocumentFolderNameTakenError when a sibling has its name. */
  insert(folder: NewDocumentFolder): Promise<DocumentFolderRow>;
  findById(id: string): Promise<DocumentFolderRow | null>;
  /** One subject's folders in these categories, by name; a null employee is the company's. */
  findBySubject(
    employeeId: string | null,
    categories: readonly string[],
  ): Promise<DocumentFolderRow[]>;
  /** The folder's name and parent; DocumentFolderNameTakenError when a sibling has the name. */
  update(
    id: string,
    changes: { name?: string; parentId?: string | null; updatedAt: Date },
  ): Promise<DocumentFolderRow | null>;
  /** The ids of the folder and every folder below it. */
  findTreeIds(id: string): Promise<string[]>;
  /** Whether a document or a folder sits directly in the folder. */
  holdsAnything(id: string): Promise<boolean>;
  delete(id: string): Promise<DocumentFolderRow | null>;
  /** Deletes every folder, for a workspace reset after its documents went. */
  deleteAll(): Promise<void>;
}

export function documentFolderRepository(db: Orm | Tx): DocumentFolderRepository {
  const orm = () => ormOf(db);
  return {
    insert: async (folder) => {
      try {
        const [row] = await orm().insert(documentFolders).values(folder).returning();
        return row!;
      } catch (error) {
        throw nameTakenOr(error);
      }
    },

    findById: async (id) => {
      const [row] = await orm().select().from(documentFolders).where(eq(documentFolders.id, id));
      return row ?? null;
    },

    findBySubject: (employeeId, categories) =>
      categories.length === 0
        ? Promise.resolve([])
        : orm()
            .select()
            .from(documentFolders)
            .where(
              and(
                employeeId === null
                  ? isNull(documentFolders.employeeId)
                  : eq(documentFolders.employeeId, employeeId),
                inArray(documentFolders.category, [...categories]),
              ),
            )
            .orderBy(asc(sql`lower(${documentFolders.name})`), asc(documentFolders.id)),

    update: async (id, changes) => {
      try {
        const [row] = await orm()
          .update(documentFolders)
          .set(changes)
          .where(eq(documentFolders.id, id))
          .returning();
        return row ?? null;
      } catch (error) {
        throw nameTakenOr(error);
      }
    },

    findTreeIds: async (id) => {
      const rows = await orm().execute<{ id: string }>(sql`
        with recursive tree(id) as (
          select ${id}::uuid
          union
          select ${documentFolders.id} from ${documentFolders}
          join tree on ${documentFolders.parentId} = tree.id
        )
        select id from tree`);
      return rows.rows.map((row) => row.id);
    },

    holdsAnything: async (id) => {
      const rows = await orm().execute<{ held: boolean }>(sql`
        select exists (select 1 from ${documents} where ${documents.folderId} = ${id})
          or exists (select 1 from ${documentFolders} where ${documentFolders.parentId} = ${id})
          as held`);
      return rows.rows[0]!.held;
    },

    delete: async (id) => {
      const [row] = await orm()
        .delete(documentFolders)
        .where(eq(documentFolders.id, id))
        .returning();
      return row ?? null;
    },

    deleteAll: async () => {
      // One statement: a parent's foreign key is checked once its children went too.
      await orm().delete(documentFolders);
    },
  };
}

function nameTakenOr(error: unknown): unknown {
  return isUniqueViolation(error, DOCUMENT_FOLDER_NAME_UNIQUE)
    ? new DocumentFolderNameTakenError()
    : error;
}
