import { parseUuid, type Logger } from "@getbroccoli/sdk";
import { paginate, sql, type Connection, type Orm } from "@getbroccoli/sdk/db";
import { eq, inArray, notInArray, or, type SQL } from "drizzle-orm";
import {
  labelConditions,
  type RecordProperty,
  recordPropertyReach,
} from "@getbroccoli/sdk/records";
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
  documentCategoryRepository,
  documentRepository,
  documents,
  findDocumentPeoplePage,
  type DocumentFolderRow,
  type DocumentPersonRow,
  type DocumentRow,
} from "../db";
import { employees } from "../../employees/db";
import type { Document, DocumentCategory, DocumentFolder, DocumentVisibility } from "../domain";
import { documentCategoriesOf, documentOf } from "./documentOf";
import { DOCUMENT_RECORD_TYPE, documentProperty } from "./documentRecordType";
import { visibilityIn } from "./documentSharing";

/** Which of the documents the caller reaches to list. */
export interface ListDocumentsFilter {
  /** With any of these labels. */
  labelIds?: readonly string[] | null;
  /** Without any of these labels. */
  excludedLabelIds?: readonly string[] | null;
  /** True keeps those without labels, false those with one. */
  unlabelled?: boolean | null;
  employeeId?: string | null;
  category?: string | null;
  /** In any of these categories. */
  categories?: readonly string[] | null;
  /** In none of these categories. */
  excludedCategories?: readonly string[] | null;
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
    /** The subject's folders the caller sees in the category, by name. */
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
      const holding = await documentRepository(orm).findCategoryKeys(
        reach.condition(property.expression, documents.employeeId),
        callerEmployeeId ?? null,
      );
      const reached = categories.filter(
        ({ key, visibility }) =>
          reachesAnother(reach.sharedScopeOf(key, visibility), callerEmployeeId) ||
          holding.has(key),
      );
      return reached.length === 0 ? null : reached;
    },

    list: async (ctx, { first, after, filter }) => {
      const search = parseSearch(filter?.search);
      const askedEmployeeId = filter?.employeeId;
      const employeeId = askedEmployeeId == null ? undefined : parseUuid(askedEmployeeId);
      const reach = await recordPropertyReach(ctx, property, "document", "read");
      const page = await paginate(
        { first, after },
        {
          order: { field: "ADDED", direction: "DESC" },
          keysetValues: { ADDED: DOCUMENT_SORT_VALUES },
          fetch: ({ after: afterValues, limit }) =>
            documentRepository(orm).findPage({
              after: afterValues,
              limit,
              readableCondition: reach.condition(property.expression, documents.employeeId),
              filterConditions: filterConditionsOf(filter),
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
        .map(({ key, visibility }) => reach.sharedScopeOf(key, visibility))
        .filter((scope) => scope !== "none");
      const readableCondition = reach.condition(property.expression, documents.employeeId);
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
              readableCondition,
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

/** The category and label filters as SQL; none for what the filter leaves out. */
function filterConditionsOf(filter: ListDocumentsFilter | null | undefined): SQL[] {
  const { category, categories, excludedCategories } = filter ?? {};
  return [
    ...(category == null ? [] : [eq(documents.category, category)]),
    ...(categories ? [inArray(documents.category, [...categories])] : []),
    ...(excludedCategories ? [notInArray(documents.category, [...excludedCategories])] : []),
    ...labelConditionsOf(filter),
  ];
}

function labelConditionsOf(filter: ListDocumentsFilter | null | undefined): SQL[] {
  const { labelIds, excludedLabelIds, unlabelled } = filter ?? {};
  if (!labelIds && !excludedLabelIds && unlabelled == null) return [];
  const condition = labelConditions(documents.id, {
    recordType: DOCUMENT_RECORD_TYPE,
    anyOf: labelIds ?? undefined,
    none: unlabelled === true || undefined,
    noneOf: excludedLabelIds ?? undefined,
    mustHaveLabels: unlabelled === false || undefined,
  });
  return condition ? [condition] : [];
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
  const [readReach, createReach, updateReach] = await Promise.all([
    recordPropertyReach(ctx, property, "document", "read"),
    recordPropertyReach(ctx, property, "document", "create"),
    recordPropertyReach(ctx, property, "document", "update"),
  ]);
  const keys = categories.map(({ key }) => key);
  const [found, folders] = await Promise.all([findDocuments(keys), findFolders(keys)]);
  const reads = (key: string, visibility: DocumentVisibility | null) =>
    isInRecordScope(readReach.sharedScopeOf(key, visibility), subject);
  const rows = found.filter((row) => reads(row.category, visibilityIn(categories, row)));
  const opens = new Set(
    categories.filter(({ key, visibility }) => reads(key, visibility)).map(({ key }) => key),
  );
  const reached = categories.filter(
    ({ key }) => opens.has(key) || rows.some(({ category }) => category === key),
  );
  if (reached.length === 0) return null;
  const canAddIn = (key: string) => isInRecordScope(createReach.scopeOf(key), subject);
  const canUpdateIn = (key: string) => isInRecordScope(updateReach.scopeOf(key), subject);
  // A folder's name can give away the private files in it, so who only reads sees the folders
  // above their files; who puts files in folders sees them all.
  const holding = foldersAbove(rows, folders);
  const filesIn = (key: string) => opens.has(key) && (canAddIn(key) || canUpdateIn(key));
  const shown = folders.filter(({ id, category }) => holding.has(id) || filesIn(category));
  return {
    categories: reached.map((category) => ({
      category,
      documents: rows.filter((row) => row.category === category.key).map(documentOf),
      folders: shown.filter((folder) => folder.category === category.key),
      canAdd: canAddIn(category.key),
    })),
    canAdd: categories.some(({ key }) => canAddIn(key)),
  };
}

/** The folders these documents sit in, up to the top level. */
function foldersAbove(
  rows: readonly DocumentRow[],
  folders: readonly DocumentFolderRow[],
): Set<string> {
  const parents = new Map(folders.map(({ id, parentId }) => [id, parentId]));
  const above = new Set<string>();
  for (const { folderId } of rows) {
    for (let id = folderId; id && !above.has(id); id = parents.get(id) ?? null) above.add(id);
  }
  return above;
}

/** The categories of one kind in display order, as the key and name the API shows. */
async function categoriesOfKind(
  orm: Orm,
  kind: "EMPLOYEE_DOCUMENTS" | "COMPANY_DOCUMENTS",
): Promise<DocumentCategory[]> {
  const categories = await documentCategoryRepository(orm).findCategories();
  return documentCategoriesOf(categories.filter((category) => category.kind === kind));
}
