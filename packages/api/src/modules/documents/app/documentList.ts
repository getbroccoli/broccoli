import { parseUuid, type Logger } from "@getbroccoli/sdk";
import { paginate, sql, type Connection, type Orm } from "@getbroccoli/sdk/db";
import { or } from "drizzle-orm";
import { type RecordProperty, recordPropertyReach } from "@getbroccoli/sdk/records";
import {
  isInRecordScope,
  inRecordScope,
  type RecordScope,
  type SecurityContext,
  type Subject,
} from "@getbroccoli/sdk/security";

import { parseSearch } from "../../../core/pagination";
import {
  DOCUMENT_PERSON_SORT_VALUES,
  DOCUMENT_SORT_VALUES,
  documentRepository,
  documents,
  findDocumentPeoplePage,
  type DocumentFolderRow,
  type DocumentPersonRow,
  type DocumentRow,
} from "../db";
import { employees } from "../../employees/db";
import type { Document, DocumentCategory, DocumentFolder } from "../domain";
import { documentOf } from "./documentOf";
import { documentProperty } from "./documentRecordType";

/** Which of the documents the caller reaches to list. */
export interface ListDocumentsFilter {
  employeeId?: string | null;
  category?: string | null;
  search?: string | null;
}

/** A page of the documents other employees hold in the categories the caller reads. */
export interface ListDocumentsInput {
  first?: number;
  after?: string | null;
  filter?: ListDocumentsFilter | null;
}

/** A page of the people whose documents the caller reads. */
export interface ListDocumentPeopleInput {
  first?: number;
  after?: string | null;
  search?: string | null;
}

/** A person whose documents the caller reads, with the count and newest time of those they read. */
export type DocumentPerson = DocumentPersonRow;

/** The documents the caller reads beyond their own, and the categories they reach them in. */
export interface DocumentListing {
  /** The employee categories the caller reads for someone other than themselves, by position; null when none. */
  listCategories(ctx: SecurityContext): Promise<DocumentCategory[] | null>;
  /** The documents of other employees the caller reads, newest first; empty when none. */
  list(ctx: SecurityContext, input: ListDocumentsInput): Promise<Connection<Document>>;
  /**
   * The people other than the caller whose documents the caller reads in some employee category,
   * by name, those without documents included; empty when none.
   */
  listPeople(
    ctx: SecurityContext,
    input: ListDocumentPeopleInput,
  ): Promise<Connection<DocumentPerson>>;
}

/** The documents of one subject by category, and whether the caller may add one. */
export interface DocumentSections {
  categories: {
    category: DocumentCategory;
    documents: Document[];
    /** The subject's folders in the category, by name. */
    folders: DocumentFolder[];
    /** Whether the caller may add a document or a folder here. */
    canAdd: boolean;
  }[];
  canAdd: boolean;
}

export function createDocumentListing({
  orm,
  logger,
}: {
  orm: Orm;
  logger: Logger;
}): DocumentListing {
  const property = documentProperty(orm);
  return {
    listCategories: async (ctx) => {
      const [categories, reach] = await Promise.all([
        employeeCategories(orm),
        recordPropertyReach(ctx, property, "document", "read"),
      ]);
      const callerEmployeeId = ctx.user?.employeeId;
      const reached = categories.filter(({ key }) =>
        reachesAnother(reach.scopeOf(key), callerEmployeeId),
      );
      return reached.length === 0 ? null : reached;
    },

    list: async (ctx, { first, after, filter }) => {
      const search = parseSearch(filter?.search);
      const askedEmployeeId = filter?.employeeId;
      const employeeId = askedEmployeeId == null ? undefined : parseUuid(askedEmployeeId);
      const reach = await recordPropertyReach(ctx, property, "document", "read");
      const category = filter?.category ?? undefined;
      const readableCondition =
        category === undefined
          ? reach.condition(property.expression, documents.employeeId)
          : inCategoryScope(reach.scopeOf(category));
      const page = await paginate(
        { first, after },
        {
          order: { field: "ADDED", direction: "DESC" },
          keysetValues: { ADDED: DOCUMENT_SORT_VALUES },
          fetch: ({ after: afterValues, limit }) =>
            documentRepository(orm).findPage({
              after: afterValues,
              limit,
              readableCondition,
              category,
              employeeId,
              search,
              excludedEmployeeId: ctx.user?.employeeId ?? null,
            }),
        },
      );
      logger.debug(
        { count: page.edges.length, hasNextPage: page.pageInfo.hasNextPage },
        "Documents listed",
      );
      return {
        edges: page.edges.map(({ cursor, node }) => ({ cursor, node: documentOf(node) })),
        pageInfo: page.pageInfo,
      };
    },

    listPeople: async (ctx, { first, after, search }) => {
      const [categories, reach] = await Promise.all([
        employeeCategories(orm),
        recordPropertyReach(ctx, property, "document", "read"),
      ]);
      const scopes = categories
        .map(({ key }) => reach.scopeOf(key))
        .filter((scope) => scope !== "none");
      const page = await paginate(
        { first, after },
        {
          order: { field: "NAME", direction: "ASC" },
          keysetValues: { NAME: DOCUMENT_PERSON_SORT_VALUES },
          fetch: ({ after: afterValues, limit }) =>
            findDocumentPeoplePage(orm, {
              after: afterValues,
              limit,
              peopleCondition:
                or(...scopes.map((scope) => inRecordScope(scope, employees.id))) ?? sql`false`,
              readableCondition: reach.condition(property.expression, documents.employeeId),
              search: parseSearch(search),
              excludedEmployeeId: ctx.user?.employeeId ?? null,
            }),
        },
      );
      logger.debug(
        { count: page.edges.length, hasNextPage: page.pageInfo.hasNextPage },
        "Document people listed",
      );
      return page;
    },
  };
}

/** The documents of the filtered category the reader reaches: none, not a refusal, when no grant reaches it. */
function inCategoryScope(scope: RecordScope) {
  return scope === "none" ? sql`false` : inRecordScope(scope, documents.employeeId);
}

/** Whether a read scope reaches anyone but this employee: `all` does, a subject other than them does. */
function reachesAnother(scope: RecordScope, employeeId: string | null | undefined): boolean {
  if (scope === "none") return false;
  if (scope === "all") return true;
  return scope.some((subject) => subject !== "public" && subject !== employeeId);
}

/** The employee document categories in display order, without the company's. */
export function employeeCategories(orm: Orm): Promise<DocumentCategory[]> {
  return categoriesOfKind(orm, "EMPLOYEE_DOCUMENTS");
}

/** The company document categories in display order, without the employees'. */
export function companyCategories(orm: Orm): Promise<DocumentCategory[]> {
  return categoriesOfKind(orm, "COMPANY_DOCUMENTS");
}

/**
 * The categories the caller reads for a subject, each with its documents in the order found, and
 * whether the caller may add one; null when their grants reach no category.
 */
export async function listDocumentSections(
  ctx: SecurityContext,
  property: RecordProperty,
  categories: DocumentCategory[],
  subject: Subject,
  findDocuments: (categories: string[]) => Promise<DocumentRow[]>,
  findFolders: (categories: string[]) => Promise<DocumentFolderRow[]>,
): Promise<DocumentSections | null> {
  const [readReach, createReach] = await Promise.all([
    recordPropertyReach(ctx, property, "document", "read"),
    recordPropertyReach(ctx, property, "document", "create"),
  ]);
  const reached = categories.filter(({ key }) => isInRecordScope(readReach.scopeOf(key), subject));
  if (reached.length === 0) return null;
  const keys = reached.map(({ key }) => key);
  const [rows, folders] = await Promise.all([findDocuments(keys), findFolders(keys)]);
  const canAddIn = (key: string) => isInRecordScope(createReach.scopeOf(key), subject);
  return {
    categories: reached.map((category) => ({
      category,
      documents: rows.filter((row) => row.category === category.key).map(documentOf),
      folders: folders.filter((folder) => folder.category === category.key),
      canAdd: canAddIn(category.key),
    })),
    canAdd: categories.some(({ key }) => canAddIn(key)),
  };
}

/** The categories of one kind in display order, as the key and name the API shows. */
async function categoriesOfKind(
  orm: Orm,
  kind: "EMPLOYEE_DOCUMENTS" | "COMPANY_DOCUMENTS",
): Promise<DocumentCategory[]> {
  const categories = await documentRepository(orm).findCategories();
  return categories
    .filter((category) => category.kind === kind)
    .map(({ key, name, sensitive }) => ({ key, name, sensitive }));
}
