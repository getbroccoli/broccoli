import { and, asc, count, eq, sql } from "drizzle-orm";
import { isUniqueViolation, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { DocumentCategoryNameTakenError, type DocumentVisibility } from "../domain";
import {
  DOCUMENT_CATEGORY_NAME_UNIQUE,
  documentCategories,
  type DocumentApprovalProcessKey,
  type DocumentCategoryKind,
} from "./documentCategoriesTable";
import { documents } from "./documentsTable";

/** A category as stored, with the kind that says whose documents it holds. */
export type StoredDocumentCategory = typeof documentCategories.$inferSelect;

/** A document category to insert, its key and position chosen by the service. */
export interface NewDocumentCategory {
  key: string;
  name: string;
  kind: DocumentCategoryKind;
  sensitive: boolean;
  visibility: DocumentVisibility | null;
  approvalProcessKey?: DocumentApprovalProcessKey | null;
  position: number;
}

/** Reads and changes the document categories of both kinds. */
export interface DocumentCategoryRepository {
  /** Every document category of both kinds, whole rows, in display order. */
  findCategories(): Promise<StoredDocumentCategory[]>;
  findCategory(key: string): Promise<StoredDocumentCategory | null>;
  /**
   * Inserts the category; throws `DocumentCategoryNameTakenError` when another category has its
   * name, ignoring case and outer spaces.
   */
  insertCategory(category: NewDocumentCategory): Promise<StoredDocumentCategory>;
  /** Changes the name, sensitivity or who sees new files; throws `DocumentCategoryNameTakenError` alike; null when it is gone. */
  updateCategory(
    key: string,
    changes: { name?: string; sensitive?: boolean; visibility?: DocumentVisibility },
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
  /** Whether a document in the category is shared in another way than this one. */
  holdsOtherVisibility(key: string, visibility: DocumentVisibility): Promise<boolean>;
}

export function documentCategoryRepository(db: Orm | Tx): DocumentCategoryRepository {
  const orm = () => ormOf(db);
  return {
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

    holdsOtherVisibility: async (key, visibility) => {
      const [row] = await orm()
        .select({ id: documents.id })
        .from(documents)
        .where(
          and(
            eq(documents.category, key),
            sql`${documents.visibility} is distinct from ${visibility}`,
          ),
        )
        .limit(1);
      return row !== undefined;
    },
  };
}

function categoryNameTakenOr(error: unknown): unknown {
  return isUniqueViolation(error, DOCUMENT_CATEGORY_NAME_UNIQUE)
    ? new DocumentCategoryNameTakenError()
    : error;
}
