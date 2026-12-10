import { parseUuid, type Logger } from "@getbroccoli/sdk";
import { paginate, type Connection, type Orm } from "@getbroccoli/sdk/db";
import type { RecordScope, SecurityContext } from "@getbroccoli/sdk/security";

import { parseSearch } from "../../../core/pagination";
import { DOCUMENT_SORT_VALUES, documentRepository } from "../db";
import type { Document, DocumentCategory } from "../domain";
import type { DocumentAccess } from "./documentAccess";
import { documentOf } from "./documentOf";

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

/** The documents the caller reads beyond their own, and the categories they reach them in. */
export interface DocumentListing {
  /** The employee categories the caller reads for someone other than themselves, by position; null when none. */
  listCategories(ctx: SecurityContext): Promise<DocumentCategory[] | null>;
  /** The documents of other employees the caller reads, newest first; empty when none. */
  list(ctx: SecurityContext, input: ListDocumentsInput): Promise<Connection<Document>>;
}

export function createDocumentListing({
  orm,
  access,
  logger,
}: {
  orm: Orm;
  access: DocumentAccess;
  logger: Logger;
}): DocumentListing {
  return {
    listCategories: async (ctx) => {
      const [categories, readScopes] = await Promise.all([
        employeeCategories(orm),
        access.categoryScopes(ctx, "read"),
      ]);
      const callerEmployeeId = ctx.user?.employeeId;
      const reached = categories.filter(({ key }) =>
        reachesAnother(readScopes.get(key) ?? "none", callerEmployeeId),
      );
      return reached.length === 0 ? null : reached;
    },

    list: async (ctx, { first, after, filter }) => {
      const search = parseSearch(filter?.search);
      const askedEmployeeId = filter?.employeeId;
      const employeeId = askedEmployeeId == null ? undefined : parseUuid(askedEmployeeId);
      const reach = await access.categoryScopes(ctx, "read");
      const page = await paginate(
        { first, after },
        {
          order: { field: "ADDED", direction: "DESC" },
          keysetValues: { ADDED: DOCUMENT_SORT_VALUES },
          fetch: ({ after: afterValues, limit }) =>
            documentRepository(orm).findPage({
              after: afterValues,
              limit,
              reach,
              category: filter?.category ?? undefined,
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
  };
}

/** Whether a read scope reaches anyone but this employee: `all` does, a subject other than them does. */
function reachesAnother(scope: RecordScope, employeeId: string | null | undefined): boolean {
  if (scope === "none") return false;
  if (scope === "all") return true;
  return scope.some((subject) => subject !== "public" && subject !== employeeId);
}

/** The employee document categories in display order, without the company's. */
export async function employeeCategories(orm: Orm): Promise<DocumentCategory[]> {
  const categories = await documentRepository(orm).findCategories();
  return categories
    .filter(({ kind }) => kind === "EMPLOYEE_DOCUMENTS")
    .map(({ key, name }) => ({ key, name }));
}
