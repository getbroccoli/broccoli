import { z } from "zod";

import type { DocumentListQueryVariables } from "@/__generated__/graphql";
import { listSearchSchema } from "@/lib/listPage";

/** The API's default page size, so the People tab pages as the other lists do. */
const PAGE_SIZE = 50;

/**
 * The Documents page's search params: its tab, the list's text and cursor, and the category the
 * People tab narrows to. The server sorts the list newest first, so its sort has one choice.
 */
export const documentsListSearch = listSearchSchema(["added"]).extend({
  tab: z.enum(["company", "mine", "people"]).default("mine").catch("mine"),
  category: z.string().min(1).optional().catch(undefined),
  employeeId: z.string().min(1).optional().catch(undefined),
});

export type DocumentsListSearch = z.infer<typeof documentsListSearch>;

/** The Documents page's tabs. */
export type DocumentsTab = DocumentsListSearch["tab"];

/** The defaults, left out of the URL. */
export const DEFAULT_DOCUMENTS_LIST_SEARCH = { tab: "mine", sort: "added", dir: "asc" } as const;

/** The People tab's variables: its page, its cursor and the filters. */
export function toDocumentListVariables({ q, after, category, employeeId }: DocumentsListSearch) {
  return {
    first: PAGE_SIZE,
    ...(after && { after }),
    ...((q || category || employeeId) && {
      filter: {
        ...(q && { search: q }),
        ...(category && { category }),
        ...(employeeId && { employeeId }),
      },
    }),
  } satisfies DocumentListQueryVariables;
}
