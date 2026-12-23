import { z } from "zod";

import type {
  DocumentListQueryVariables,
  DocumentPeopleQueryVariables,
} from "@/__generated__/graphql";
import { filterChipsSchema, listSearchSchema } from "@/lib/listPage";

import { documentFilterOf, isFiltering } from "./documentFilter";

/** The API's default page size, so the People tab pages as the other lists do. */
const PAGE_SIZE = 50;

/**
 * The Documents page's search params: its tab, the open category and folder, whether a
 * search there looks in every folder, the People tab's view and the person it opened, and the
 * list's text, cursor and filter chips. The server sorts the lists, so their sort has one choice.
 */
export const documentsListSearch = listSearchSchema(["added"]).extend({
  tab: z.enum(["company", "mine", "people"]).default("mine").catch("mine"),
  category: z.string().min(1).optional().catch(undefined),
  folder: z.string().min(1).optional().catch(undefined),
  everywhere: z.boolean().default(false).catch(false),
  peopleView: z.enum(["people", "documents"]).default("people").catch("people"),
  employeeId: z.string().min(1).optional().catch(undefined),
  filter: filterChipsSchema,
});

export type DocumentsListSearch = z.infer<typeof documentsListSearch>;

/** The Documents page's tabs. */
export type DocumentsTab = DocumentsListSearch["tab"];

/** The defaults, left out of the URL. */
export const DEFAULT_DOCUMENTS_LIST_SEARCH = {
  tab: "mine",
  peopleView: "people",
  everywhere: false,
  sort: "added",
  dir: "asc",
} as const;

/** The All documents list's variables: its page, its cursor and the filters. */
export function toDocumentListVariables({ q, after, filter }: DocumentsListSearch) {
  const chosen = documentFilterOf(filter);
  return {
    first: PAGE_SIZE,
    ...(after && { after }),
    ...((q || isFiltering(chosen)) && { filter: { ...(q && { search: q }), ...chosen } }),
  } satisfies DocumentListQueryVariables;
}

/** The By person list's variables: its page, its cursor and the name searched. */
export function toDocumentPeopleVariables({ q, after }: DocumentsListSearch) {
  return {
    first: PAGE_SIZE,
    ...(after && { after }),
    ...(q && { search: q }),
  } satisfies DocumentPeopleQueryVariables;
}
