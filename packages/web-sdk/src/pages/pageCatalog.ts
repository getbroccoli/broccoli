import { z } from "zod";

// eslint-disable-next-line boundaries/no-unknown-dependencies -- the package's own metadata, outside its source folders.
import packageJson from "../../package.json" with { type: "json" };

/** The page catalog's version: the web SDK's, since the catalog ships with it. A page names the range it was written for. */
export const PAGE_CATALOG_VERSION: string = packageJson.version;

/** Most conditions a `RecordList` may filter on, as the record port takes at most. */
const MAX_LIST_FILTERS = 20;

/** Most fields a `RecordList` may show, as the record port reads at most. */
const MAX_LIST_COLUMNS = 100;

/** A condition on one filterable field, as the record port takes it; a date bound may be `$today`. */
const recordListFilterSchema = z
  .object({
    field: z.string().min(1),
    equals: z.unknown().optional(),
    in: z.array(z.unknown()).optional(),
    isEmpty: z.boolean().optional(),
    from: z.unknown().optional(),
    to: z.unknown().optional(),
    contains: z.string().optional(),
    isMe: z.literal(true).optional(),
  })
  .strict();

/**
 * The components a page may use, each with its props' schema, whether it holds children, and what
 * it is for. Within a web SDK major version, components and props are only added.
 */
export const PAGE_CATALOG = {
  Page: {
    props: z.object({ title: z.string().min(1) }).strict(),
    takesChildren: true,
    description: "The page's frame: its title as the heading, then its children.",
  },
  Section: {
    props: z.object({ title: z.string().min(1).optional() }).strict(),
    takesChildren: true,
    description: "A group of children under an optional heading.",
  },
  Text: {
    props: z.object({ text: z.string() }).strict(),
    takesChildren: false,
    description: "A paragraph of plain text.",
  },
  RecordList: {
    props: z
      .object({
        recordType: z.string().min(1),
        columns: z
          .array(z.string().min(1))
          .min(1)
          .max(MAX_LIST_COLUMNS)
          .refine((columns) => new Set(columns).size === columns.length, "Columns repeat."),
        filter: z.array(recordListFilterSchema).max(MAX_LIST_FILTERS).optional(),
      })
      .strict(),
    takesChildren: false,
    description:
      "A table of a record type's records the viewer may read, with the fields in `columns`, filtered on the server as the record port allows.",
  },
} as const;

/** The name of a component the page catalog offers. */
export type PageComponent = keyof typeof PAGE_CATALOG;

/** A `RecordList`'s props: the record type, the fields it shows and its conditions. */
export type RecordListProps = z.infer<(typeof PAGE_CATALOG)["RecordList"]["props"]>;

/** One condition of a `RecordList`. */
export type RecordListFilter = z.infer<typeof recordListFilterSchema>;
