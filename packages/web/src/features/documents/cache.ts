import type { ApolloCache } from "@apollo/client";
import { evictRecord } from "@getbroccoli/web-sdk/data";

import type { EmployeeDocumentsQuery } from "@/__generated__/graphql";

import { EmployeeDocumentsDocument } from "@/__generated__/graphql";

type EmployeeDocuments = NonNullable<NonNullable<EmployeeDocumentsQuery["employee"]>["documents"]>;

/** A document as the section's query lists it, and as a change's payload returns it. */
export type DocumentRow = EmployeeDocuments["categories"][number]["documents"][number];

/** A category a document may go in, by its key and name. */
export type DocumentCategoryChoice = EmployeeDocuments["categories"][number]["category"];

/**
 * Puts a renamed or moved document where the server now lists it: out of its old category, and in
 * its new one newest `addedAt` first, so a cached section reads without a reload.
 */
export function placeDocument(cache: ApolloCache, employeeId: string, document: DocumentRow): void {
  updateDocuments(cache, employeeId, (categories) =>
    categories.map(({ category, documents }) => {
      const others = documents.filter(({ id }) => id !== document.id);
      return category.key === document.category.key
        ? { category, documents: newestFirst([...others, document]) }
        : { category, documents: others };
    }),
  );
}

/** Drops a deleted document from the cached section and the cache, so both read without it. */
export function forgetDocument(cache: ApolloCache, employeeId: string, documentId: string): void {
  updateDocuments(cache, employeeId, (categories) =>
    categories.map(({ category, documents }) => ({
      category,
      documents: documents.filter(({ id }) => id !== documentId),
    })),
  );
  evictRecord(cache, "Document", documentId);
}

/**
 * Drops every cached history of an employee's record after a document change, as its payloads
 * carry no history line; a history tab reloads when next shown.
 */
export function forgetHistoryLines(cache: ApolloCache): void {
  cache.evict({ id: "ROOT_QUERY", fieldName: "recordHistory" });
}

/** Rewrites the cached categories of an employee's section; a section not in the cache stays out. */
function updateDocuments(
  cache: ApolloCache,
  employeeId: string,
  categories: (categories: EmployeeDocuments["categories"]) => EmployeeDocuments["categories"],
): void {
  cache.updateQuery({ query: EmployeeDocumentsDocument, variables: { id: employeeId } }, (data) => {
    const documents = data?.employee?.documents;
    if (!data?.employee || !documents) return data;
    return {
      employee: {
        ...data.employee,
        documents: { ...documents, categories: categories(documents.categories) },
      },
    };
  });
  forgetHistoryLines(cache);
}

/** The documents as the server lists them: newest added first. */
function newestFirst(rows: DocumentRow[]): DocumentRow[] {
  return rows.toSorted((one, other) => other.addedAt.localeCompare(one.addedAt));
}
