import { z } from "zod";

// eslint-disable-next-line boundaries/no-unknown-dependencies -- the package's own metadata, outside its source folders.
import packageJson from "../../package.json" with { type: "json" };
import { inputFormPropsSchema } from "./inputForm";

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

/** A text the page holds, or one it reads from its state or from the item a repeat shows. */
const dynamicTextSchema = z.union([
  z.string(),
  z.object({ $state: z.string() }).strict(),
  z.object({ $item: z.string() }).strict(),
  z.object({ $index: z.literal(true) }).strict(),
]);

/** Field names of a record type, each once, as the record port reads at most. */
const fieldNamesSchema = z
  .array(z.string().min(1))
  .min(1)
  .max(MAX_LIST_COLUMNS)
  .refine((names) => new Set(names).size === names.length, "Fields repeat.");

/** One record of a type, by an id the page holds or reads from its state. */
const recordSchema = { recordType: z.string().min(1), recordId: dynamicTextSchema };

/** One field of one record. */
const recordFieldSchema = z.object({ ...recordSchema, field: z.string().min(1) }).strict();

/**
 * The components a page may use, each with its props' schema, whether it holds children, the
 * events it gives, and what it is for. Within a web SDK major version, components and props are
 * only added.
 */
export const PAGE_CATALOG = {
  Page: {
    props: z.object({ title: z.string().min(1) }).strict(),
    takesChildren: true,
    events: [],
    description: "The page's frame: its title as the heading, then its children.",
  },
  Section: {
    props: z.object({ title: z.string().min(1).optional() }).strict(),
    takesChildren: true,
    events: [],
    description: "A group of children under an optional heading.",
  },
  Text: {
    props: z.object({ text: dynamicTextSchema }).strict(),
    takesChildren: false,
    events: [],
    description: "A paragraph of plain text, or of a value the page's state holds.",
  },
  RecordList: {
    props: z
      .object({
        recordType: z.string().min(1),
        columns: fieldNamesSchema,
        filter: z.array(recordListFilterSchema).max(MAX_LIST_FILTERS).optional(),
        selection: z.object({ $bindState: z.string() }).strict().optional(),
      })
      .strict(),
    takesChildren: false,
    events: ["select"],
    description:
      "A table of a record type's records the viewer may read, with the fields in `columns`, filtered on the server as the record port allows. Its rows can be picked when it has a `selection` state path, an `on.select` binding or both: a pick writes the row's id to `selection` when it has one, then runs `on.select`'s action when bound.",
  },
  RecordDetail: {
    props: z.object({ ...recordSchema, fields: fieldNamesSchema }).strict(),
    takesChildren: false,
    events: [],
    description: "One record's `fields`, each under its label, as the viewer may read them.",
  },
  Field: {
    props: recordFieldSchema,
    takesChildren: false,
    events: [],
    description: "One field of one record under its label, as the viewer may read it.",
  },
  Status: {
    props: recordFieldSchema,
    takesChildren: false,
    events: [],
    description: "A record's choice field as a status badge.",
  },
  RecordForm: {
    props: z
      .object({
        recordType: z.string().min(1),
        recordId: dynamicTextSchema.optional(),
        fields: fieldNamesSchema,
        state: z.object({ $bindState: z.string() }).strict(),
      })
      .strict(),
    takesChildren: false,
    events: [],
    description:
      "Inputs for a record type's person `fields`, each writing `<state>/<field>`, starting from the record's values when `recordId` names one; it saves nothing, a step's action does.",
  },
  InputForm: {
    props: inputFormPropsSchema,
    takesChildren: false,
    events: [],
    description:
      "Text, email and long text `inputs` that read no record, each writing `<state>/<name>`; it saves nothing, a step's action does.",
  },
  TaskList: {
    props: z.object({}).strict(),
    takesChildren: false,
    events: [],
    description:
      "The viewer's own open tasks, soonest due first, each opening its page or the task; it reads nothing else.",
  },
  Button: {
    props: z
      .object({
        label: z.string().min(1),
        variant: z.enum(["primary", "secondary"]).optional(),
        requires: z
          .object({ ...recordSchema, access: z.literal("update") })
          .strict()
          .optional(),
      })
      .strict(),
    takesChildren: false,
    events: ["press"],
    description:
      "A button that runs its `on.press` binding's action when pressed, such as `result` to give the step a result; without one it does nothing. With `requires`, it shows only to a viewer who may update that record.",
  },
} as const;

/**
 * What an event may do: give the page step a result with one of its codes, or change the page's
 * own state. Nothing else writes.
 */
export const PAGE_ACTIONS = {
  result: z.object({ code: z.string().min(1) }).strict(),
  setState: z.object({ statePath: z.string(), value: z.unknown() }).strict(),
  pushState: z
    .object({ statePath: z.string(), value: z.unknown(), clearStatePath: z.string().optional() })
    .strict(),
  removeState: z.object({ statePath: z.string(), index: z.number().int().min(0) }).strict(),
  validateForm: z.object({ statePath: z.string().optional() }).strict().optional(),
} as const;

/** The name of a component the page catalog offers. */
export type PageComponent = keyof typeof PAGE_CATALOG;

/** A `RecordForm`'s props: the record type, its record, the fields it takes and the state it writes. */
export type RecordFormProps = z.infer<(typeof PAGE_CATALOG)["RecordForm"]["props"]>;

/** An `InputForm`'s props: its inputs, reading no record, and the state they write. */
export type InputFormProps = z.infer<(typeof PAGE_CATALOG)["InputForm"]["props"]>;

/** A `RecordList`'s props: the record type, the fields it shows, its conditions and its selection. */
export type RecordListProps = z.infer<(typeof PAGE_CATALOG)["RecordList"]["props"]>;

/** The props of a component of the catalog, as its spec holds them. */
export type PagePropsOf<Component extends PageComponent> = z.infer<
  (typeof PAGE_CATALOG)[Component]["props"]
>;

/** The name of an action a page's event may run. */
export type PageActionName = keyof typeof PAGE_ACTIONS;

/** One condition of a `RecordList`. */
export type RecordListFilter = z.infer<typeof recordListFilterSchema>;
