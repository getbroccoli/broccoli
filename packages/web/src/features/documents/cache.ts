import type { ApolloCache } from "@apollo/client";
import { evictRecord } from "@getbroccoli/web-sdk/data";

import {
  CompanyDocumentsDocument,
  DocumentSetupDocument,
  type DocumentSetupStateFragment,
  EmployeeDocumentsDocument,
  type EmployeeDocumentsQuery,
} from "@/__generated__/graphql";

type EmployeeDocuments = NonNullable<NonNullable<EmployeeDocumentsQuery["employee"]>["documents"]>;

/** The employee whose documents a section holds, as its dialogs name them; null for company documents. */
export type DocumentSubject = { id: string; firstName: string; lastName: string } | null;

/** A document as the section's query lists it, and as a change's payload returns it. */
export type DocumentRow = EmployeeDocuments["categories"][number]["documents"][number];

/** A category with its folders and the documents in it, as a section lists them. */
export type DocumentCategorySection = Omit<
  EmployeeDocuments["categories"][number],
  "canChooseVisibility"
> & {
  /** Whether the viewer may choose who sees each document here; company documents have no such choice. */
  canChooseVisibility?: boolean;
};

/** A folder as a section lists it, and as a folder change's payload returns it. */
export type DocumentFolderRow = DocumentCategorySection["folders"][number];

/** Keeps the setup a mutation returned, so the documents open without asking again. */
export function rememberDocumentSetup(
  cache: ApolloCache,
  documentSetup: DocumentSetupStateFragment,
): void {
  cache.writeQuery({ query: DocumentSetupDocument, data: { documentSetup } });
}

/** The sections a folder change reads again, as folders, counts and paths all move with it. */
export const DOCUMENT_SECTIONS = [EmployeeDocumentsDocument, CompanyDocumentsDocument];

/**
 * Puts a renamed or moved document where the server now lists it: out of its old category, and in
 * its new one newest `addedAt` first, so a cached section reads without a reload.
 */
export function placeDocument(
  cache: ApolloCache,
  subject: DocumentSubject,
  document: DocumentRow,
): void {
  updateDocuments(cache, subject, (sections) =>
    sections.map((section) => {
      const { category, documents } = section;
      const others = documents.filter(({ id }) => id !== document.id);
      return category.key === document.category.key
        ? { ...section, documents: newestFirst([...others, document]) }
        : { ...section, documents: others };
    }),
  );
}

/** Drops a deleted document from the cached section and the cache, so both read without it. */
export function forgetDocument(
  cache: ApolloCache,
  subject: DocumentSubject,
  documentId: string,
): void {
  updateDocuments(cache, subject, (sections) =>
    sections.map((section) => ({
      ...section,
      documents: section.documents.filter(({ id }) => id !== documentId),
    })),
  );
  evictRecord(cache, "Document", documentId);
}

/**
 * Drops every cached history after a document change, as its payloads carry no history line; a
 * history tab reloads when next shown.
 */
export function forgetHistoryLines(cache: ApolloCache): void {
  cache.evict({ id: "ROOT_QUERY", fieldName: "recordHistory" });
}

/**
 * Rewrites the cached categories of an employee's or the company's section; a section not in the
 * cache stays out.
 */
function updateDocuments(
  cache: ApolloCache,
  subject: DocumentSubject,
  update: <Section extends DocumentCategorySection>(sections: Section[]) => Section[],
): void {
  if (subject) {
    cache.updateQuery(
      { query: EmployeeDocumentsDocument, variables: { id: subject.id } },
      (data) => {
        const documents = data?.employee?.documents;
        if (!data?.employee || !documents) return data;
        return {
          employee: {
            ...data.employee,
            documents: { ...documents, categories: update(documents.categories) },
          },
        };
      },
    );
  } else {
    cache.updateQuery({ query: CompanyDocumentsDocument }, (data) => {
      const companyDocuments = data?.companyDocuments;
      if (!companyDocuments) return data;
      return {
        companyDocuments: {
          ...companyDocuments,
          categories: update(companyDocuments.categories),
        },
      };
    });
  }
  forgetHistoryLines(cache);
}

/** The documents as the server lists them: newest added first. */
function newestFirst(rows: DocumentRow[]): DocumentRow[] {
  return rows.toSorted((one, other) => other.addedAt.localeCompare(one.addedAt));
}

/** Drops the People tab's lists, so the one on screen reads its counts and pages again. */
export function forgetDocumentList(cache: ApolloCache): void {
  cache.evict({ id: "ROOT_QUERY", fieldName: "documentList" });
}
