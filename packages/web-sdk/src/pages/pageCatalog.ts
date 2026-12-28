import { z } from "zod";

import packageJson from "../../package.json" with { type: "json" };
import { inputFormPropsSchema } from "./inputForm";
import {
  dynamicText,
  menuPropsSchema,
  phosphorIcon,
  stateReadSchema,
  tabPropsSchema,
} from "./textSchema";

/** The page catalog's version: the web SDK's, since the catalog ships with it. A page names the range it was written for. */
export const PAGE_CATALOG_VERSION: string = packageJson.version;

/** The field a `RecordDetail`, `Field` or `RecordList` names to show who created the record. */
export const CREATED_BY_FIELD = "createdBy";

/** What a `RecordDetail` or an app page's `RecordForm` names to show every field admins added to the record type in Settings. */
export const SETTINGS_FIELDS = "custom.*";

/** Most conditions a `RecordList` may filter on, as the record port takes at most. */
export const MAX_LIST_FILTERS = 20;

/** Most fields a `RecordList` may show, as the record port reads at most. */
const MAX_LIST_COLUMNS = 100;

/** A condition on one filterable field, as the record port takes it; a date bound may be `$today`. */
const recordListFilterSchema = z
  .object({
    field: z.string().min(1),
    equals: z.unknown().optional(),
    in: z.array(z.unknown()).optional(),
    notIn: z.array(z.unknown()).optional(),
    isEmpty: z.boolean().optional(),
    from: z.unknown().optional(),
    to: z.unknown().optional(),
    contains: z.string().optional(),
    isMe: z.literal(true).optional(),
  })
  .strict();

/** A page state path to read and write. */
const stateBindingSchema = z.object({ $bindState: z.string() }).strict();

const dynamicTextSchema = dynamicText(z.string());

/** Field names of a record type, each once, as the record port reads at most. */
const fieldNamesSchema = z
  .array(z.string().min(1))
  .min(1)
  .max(MAX_LIST_COLUMNS)
  .refine((names) => new Set(names).size === names.length, "Fields repeat.");

const recordListQuery = {
  columns: fieldNamesSchema,
  filter: z.array(recordListFilterSchema).max(MAX_LIST_FILTERS).optional(),
  order: z
    .object({ field: z.string().min(1), direction: z.enum(["ASC", "DESC"]) })
    .strict()
    .optional(),
};

const recordListViewSchema = z
  .object({
    ...recordListQuery,
    columns: fieldNamesSchema.optional(),
    name: z.string().trim().min(1).max(40),
  })
  .strict();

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
    props: z
      .object({
        title: dynamicText(z.string().min(1)),
        subtitle: dynamicTextSchema.optional(),
        titleField: z.string().min(1).optional(),
      })
      .strict(),
    takesChildren: true,
    slots: { actions: ["Button", "Menu"], side: null },
    events: [],
    description:
      "The page's frame: its title as the heading, an optional subtitle under it that adds information, then its children. Slot `actions` holds Buttons and Menus (`^0.1.24`) right of the title, wrapping below it on a phone. A nested app page links to shorter paths in the same module with matching leading segments, param names and record lookups. Each link uses the terminal record param's title when available, then the parent root Page's literal title. It is omitted if neither is available. Slot `side` holds a side column beside the children from wide screens up, and above them on narrow ones. With titleField, a text field, the RecordForm outside a Dialog that lists that field shows it as the title, edited in place and saved as that form saves; until it loads, and on a page without such a form, title shows.",
  },
  Section: {
    props: z.object({ title: z.string().min(1).optional() }).strict(),
    takesChildren: true,
    events: [],
    description: "A group of children under an optional heading.",
  },
  Tabs: {
    props: z.object({}).strict(),
    takesChildren: true,
    events: [],
    description:
      "Tabs over parts of the page, one `Tab` child per tab. The open tab is in the page address as `?tab=` and its label in lowercase with dashes, so a link or a reload opens it; without one, or when that tab is hidden, the first shown tab opens. A page has at most one Tabs.",
  },
  Tab: {
    props: tabPropsSchema,
    takesChildren: true,
    events: [],
    description:
      "One tab of a Tabs, with its plain `label`. With `count`, the label shows the first RecordList inside the tab's count: a grouped list sums its group counts; an ungrouped list uses the port's full total without a + when the record type counts its records (`^0.1.38`), otherwise the first page's rows with a + only when another page follows; with `hideWhenEmpty`, the tab is hidden while that list has no rows. With `page` (`^0.1.88`), the tab holds no parts and opens the tab with the same label on that page of the module, a path without params, so one row of tabs runs across pages; `requiresProfile` then names one of the module's own profiles, such as `\"HR\"` for `<module id>.HR`, so only its holders, Admins and Owners see the tab, while the page keeps its own checks. Only a Tabs holds a Tab.",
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
        ...recordListQuery,
        views: z.array(recordListViewSchema).min(2).max(6).optional(),
        toolbar: z.boolean().optional(),
        filterBar: z.literal(true).optional(),
        optionalColumns: fieldNamesSchema.optional(),
        fold: z.strictObject({ title: z.string().min(1) }).optional(),
        checkField: z.string().min(1).optional(),
        checkState: stateBindingSchema.optional(),
        bulkSelection: stateBindingSchema.optional(),
        bulkSetFields: fieldNamesSchema.max(8).optional(),
        selection: stateBindingSchema.optional(),
        selectionField: z.string().min(1).optional(),
        empty: z.string().trim().min(1).max(80).optional(),
      })
      .strict(),
    takesChildren: false,
    slots: { actions: ["Button", "Menu"], bulkActions: ["Button", "Menu"] },
    events: ["select", "check", "change"],
    description:
      "A table of a record type's records the viewer may read, with the fields in `columns`, filtered on the server as the record port allows; a filter's `equals` may read the page's state. Its rows can be picked when it has a `selection` state path, an `on.select` binding or both: a pick writes the row's id, or the value of its field `selectionField` when named, to `selection` when it has one, then runs `on.select`'s action when bound. `order` sorts the rows by one sortable field, empty values last. `fold` shows the list folded under its `title` and its first page's row count, with a + when more pages follow, opening on a press; a folded list with no rows shows nothing. `checkField` names a boolean field shown before each row's columns: a read-only checkbox, or an editable one when the list has a `checkState` path, whose tick writes `{ id, value }` there and then runs `on.check`'s action when bound. On a narrow screen each row shows as a line of its values. With no rows it shows one line, `empty` or \"Nothing here yet.\", without column headers. Slot `actions` holds Buttons and Menus (`^0.1.24`) above the list, below its empty text when empty, or beside its fold title when folded. `bulkSelection` (`^0.1.24`) stores checked row ids as a string[] and gives the list checkboxes, including one to select the page. Give each list's bulkSelection and its ordinary row selection separate, non-overlapping state paths. It takes the place of `checkField`. While rows are selected, the `bulkActions` slot (`^0.1.24`) shows Buttons and Menus with the count and a Clear button in place of the toolbar. A successful call from a bulk action clears the checked ids in bulkSelection. `bulkSetFields` (`^0.1.30`) names choice, person, date, checkbox and link (`^0.1.38`) fields registered in the record type's `editableFields` that `saveField` could change in place; with it the bulk bar starts with a \"Set <field>\" menu for each, whose values open with it (`^0.1.34`), so one click changes that field on every checked row the viewer may update, and it says how many rows it could not change. A link field's menu searches the linked type's records the viewer may read; an optional link starts with \"No <field>\" to clear the link. It needs `bulkSelection` and a record type whose port holds a `storage`. Give one list per page `views` (2–6 named views with optional `filter`, `order` and `columns`) or `toolbar: true` to let the viewer sort by a sortable column. Views switch as tabs in the list's toolbar row and keep the list's own filter as a base; from `^0.1.31` that row also holds a Filter pill, a Sort menu and a \"…\" menu to reset columns or the whole view. From `^0.1.40`, on a list with `filterBar: true`, the Filter pill's first entry searches the title and the fields whose record type marks `searchable` for every word, ignoring case as a literal substring, and shows the query as a search chip kept in the address as `?q=`; matched words are highlighted in the title, and a searched list with no rows names its active filters from applied chips, offering Search all when it can broaden the results while keeping the query and base filter, and Clear search. The toolbar adds a column menu when `optionalColumns` names extra fields and, from `^0.1.86`, includes everything `filterBar: true` gives. A view's filter holds fixed values, so a condition that reads the page's state belongs on the list's own `filter`. The open view, sort, filters, chips and shown columns live in the page address. From `^0.1.39`, a filter condition may also exclude values with `notIn`, which matches records without a value unless another condition narrows them and, on labels, records carrying none of the listed labels; with `filterBar: true`, exclusions show as editable \"is not any of\" chips only on choice, person, labels and link fields, while other filterable fields apply the exclusion without a chip. From `^0.1.39`, every list with `views` gives each person their own saved views: module views can be edited, renamed, hidden and restored per person, people add their own views with `+ New view` (up to three own views beside the module tabs, the rest under More), chips save to the account, and sort, shown columns, order, group, folded groups and widths stay in the browser per view. Reselecting a view clears the address's overrides but keeps its saved chips; Reset view clears browser layout; Restore built-in views discards saved built-in changes. A list without `views` keeps the browser-remembered view. Give one list per page `filterBar: true` (`^0.1.27`) for editable viewer filter chips on its filterable text, number, date, boolean, choice, person, labels and link fields, without the toolbar's column menu; from `^0.1.87` it leaves out a field the list's own `filter` holds to one value, except labels; a chip on `labels` picks from the shared labels and one on a `link` field picks the linked type's records (`^0.1.32`). A view's conditions on chip fields show as its chips, so the open view reads as a saved filter. Chips narrow the list and active view, with up to 20 conditions total; they live in the page address, come back on the next visit, and for a list without personal saved views the open view puts its own back when picked again. Bind `change` to `saveField` (`^0.1.23`) on an app page, with a record type whose port holds a `storage`, to let a viewer who may update a row change its choice, person, people, labels (`^0.1.34`), date and checkbox cells in place, each saving its own field through Broccoli; a labels cell follows the record's update right and needs no column in the storage; a refused save shows the reason and Undo on the cell. Text, number and Markdown cells and the title stay read-only, and so does the first column of a list whose rows can be picked: it picks the row, so put editable fields after it. Show `createdBy` (`^0.1.23`) as a column for who created the row. When the record type's port counts its records (`^0.1.38`), the list asks for a total on its first page and keeps it while paging, and an ungrouped list with a nonzero total shows \"N <labelPlural>\" in its footer for the current view, filters and chips beside the pager; a Tab's `count` then shows that total without a +, and grouped lists keep their group counts and no footer total. Without a port count, ungrouped lists stay as they are and a Tab shows + only when another page follows; a grouped Tab sums its group counts.",
  },
  Progress: {
    props: z
      .object({ ...recordSchema, done: z.string().min(1), total: z.string().min(1) })
      .strict(),
    takesChildren: false,
    events: [],
    description:
      "One record's number field `done` as a share of its number field `total`: a bar under the label of `done`, with `done` of `total` as text. An empty or negative value counts as 0. It is hidden while its total is 0.",
  },
  RecordDetail: {
    props: z.object({ ...recordSchema, fields: fieldNamesSchema }).strict(),
    takesChildren: false,
    events: [],
    description:
      "One record's `fields`, each under its label, as the viewer may read them. `createdBy` (`^0.1.23`) shows who created the record, as its history names them; empty when the viewer may not read its history. `custom.*` (`^0.1.67`) stands for every field admins added to the record type in Settings, in their order.",
  },
  Field: {
    props: recordFieldSchema,
    takesChildren: false,
    events: [],
    description:
      "One field of one record under its label, as the viewer may read it. `createdBy` (`^0.1.23`) shows who created the record, as its history names them; empty when the viewer may not read its history.",
  },
  Status: {
    props: recordFieldSchema,
    takesChildren: false,
    events: [],
    description: "A record's choice field as a status badge.",
  },
  Markdown: {
    props: recordFieldSchema,
    takesChildren: false,
    events: [],
    description:
      "One record's Markdown `field` as formatted text, as the viewer may read it; nothing while it loads, when it is empty or when the viewer cannot read it. To paste, drop or pick an image in a Markdown form, enable attachments on the record type and edit an existing record.",
  },
  RecordForm: {
    props: z.strictObject({
      recordType: z.string().min(1),
      recordId: dynamicTextSchema.optional(),
      fields: fieldNamesSchema,
      state: stateBindingSchema,
      save: z.enum(["as_you_go", "on_button"]).optional(),
      hints: z.record(z.string().min(1), z.string().trim().min(1).max(120)).optional(),
      images: z.boolean().optional(),
    }),
    takesChildren: false,
    events: ["change", "save"],
    description:
      "Inputs for a record type's `fields`, each writing `<state>/<field>`, starting from the record's values when `recordId` names one; a process page's form shows a person or Markdown field, an app page's form every kind of field, a date too (`YYYY-MM-DD`, `null` once cleared), so a Dialog with a blank form and a Button calling a create action creates a record with its title, pickers and dates; a blank form starts a choice field at its `default`; it saves nothing, a step's action does. Bind `change` to `saveField` (`^0.1.21`) on an app page, with the record's `recordId` and a record type whose port holds a `storage`: each change saves its own field through Broccoli, and the form may hold several fields; a choice, person or flag saves when it changes, text or a number on Enter or when it loses focus, Markdown when it loses focus, and a refused save shows the reason and Undo under the field. Bind `change` to `call` instead to save through a page action, such as a computed change; such a form holds exactly one field. With save \"on_button\", the form shows Save and Cancel; Save fills <state> with every field and runs on.save, usually a call that receives the whole values map. Inside a Dialog the Dialog's Buttons save, and the form adds none. In a Page's side slot it shows as label and value rows. `hints` maps a field to a line shown under its label. On an app page `custom.*` (`^0.1.67`) stands for every field admins added to the record type in Settings, in their order, so a form that saves with `saveField` or its Save button lets people fill them. Pasting, dropping or picking an image in a Markdown field needs an existing record of a type with attachments enabled; the image joins the record's attachments, which everyone who reads the record sees, so set `images` to false (`^0.1.63`) for a field some of them may not read.",
  },
  InputForm: {
    props: inputFormPropsSchema,
    takesChildren: false,
    events: [],
    description:
      "Text, email, long text and date `inputs` that read no record, each writing `<state>/<name>`; a date is `YYYY-MM-DD`. It saves nothing, a step's action does. An input's `hint` shows under its label.",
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
        icon: phosphorIcon.optional(),
        variant: z.enum(["primary", "secondary", "destructive"]).optional(),
        requires: z
          .discriminatedUnion("access", [
            z.object({ ...recordSchema, access: z.literal("update") }).strict(),
            z.object({ ...recordSchema, access: z.literal("delete") }).strict(),
            z.object({ recordType: z.string().min(1), access: z.literal("create") }).strict(),
          ])
          .optional(),
        // Its values, such as option ids, are texts named once each, as field names are.
        shownWhen: recordFieldSchema.extend({ values: fieldNamesSchema }).optional(),
      })
      .strict(),
    takesChildren: false,
    events: ["press"],
    description:
      'A button that runs its `on.press` binding\'s action when pressed, such as `result` to give the step a result, or `call` and `navigate` on a page with an address; without one it does nothing. With `requires`, it shows only to a viewer who may update that record (`access: "update"` with `recordId`) or add a record of that type (`access: "create"`). Use `access: "delete"` with `recordId` for a viewer who may delete the record (`^0.1.24`). The `destructive` variant (`^0.1.24`) marks an action such as deletion. An optional `icon` (`^0.1.50`) is a Phosphor component name drawn before the label. While the call its press runs is under way, it shows a spinner. With `shownWhen` (`^0.1.49`), it shows only while the record\'s field `field` holds one of `values`, as the viewer reads it; give the page action it calls the same `shownWhen`, so the server refuses a call while the button is hidden.',
  },
  Note: {
    props: z.object({ text: dynamicText(z.string().trim().min(1).max(500)) }).strict(),
    takesChildren: false,
    events: [],
    description:
      "An info line (`^0.1.50`): an information icon and the text, such as who is told when the page acts. It changes nothing. The text may be literal or read from the page's state.",
  },
  Menu: {
    props: menuPropsSchema,
    takesChildren: true,
    events: [],
    description:
      'An overflow menu (`^0.1.24`) of Button children, or of sub-menus one level deep (`^0.1.50`), in the Page actions or RecordList actions and bulkActions slots. Its screen-reader label defaults to "More actions". Each shown Button is a menu item with its own press action. A Menu child is a sub-menu: its label is the item, with a ›, and its Buttons open beside it. A sub-menu needs a label and holds only Buttons. Its `icon` (`^0.1.50`), a Phosphor component name, is drawn before that label.',
  },
  Dialog: {
    props: z
      .object({
        title: dynamicText(z.string().min(1)),
        open: stateBindingSchema,
        form: stateBindingSchema.optional(),
      })
      .strict(),
    takesChildren: true,
    slots: { actions: ["Button"] },
    events: [],
    description:
      "A form over the page, on a page with an address: its children, then Cancel and the Buttons of slot `actions`; Enter in a one-line text field presses the first primary Button of `actions`. A Button opens it with `setState` true on `open`'s state path. Closing it puts `form`'s state back as it was when it opened, and a successful `call` from it closes it. A RecordForm inside saves with these Buttons, not its own.",
  },
  Attachments: {
    props: z.object({ ...recordSchema, preview: z.enum(["sheet", "side"]).optional() }).strict(),
    takesChildren: false,
    events: [],
    description:
      "A record's attachments as the viewer may see them: picking a file opens its preview over the page, with Add file and Delete shown only to a viewer who may update the record. `preview` (`^0.1.37`) sets where it opens: `sheet` (default) opens it over the page; `side` opens it over the page below viewport width 64rem, and at wider viewports shows an inline preview beside the list when the section is at least 42rem wide, stacking it below the list in narrower containers. Its record type turns attachments on.",
  },
  History: {
    props: z.object({ ...recordSchema }).strict(),
    takesChildren: false,
    events: [],
    description:
      "One record's history, newest first: who changed what and when. Shows nothing to a viewer who may not read the record.",
  },
  Labels: {
    props: z.object({ ...recordSchema }).strict(),
    takesChildren: false,
    events: [],
    description:
      "A record's labels, including archived ones. A viewer who may update the record can assign and remove labels, or create one from the search with a colour of its own (`^0.1.34`). Its record type turns labels on.",
  },
} as const;

/** A page with an address: its path pattern, such as `/assets/:asset`, and a value per `:name`. */
function navigateSchema(value: z.ZodType) {
  return z
    .object({ page: z.string().min(1), params: z.record(z.string(), value).optional() })
    .strict();
}

/** A literal address part, or one read from the page's state. */
const addressValueSchema = z.union([z.string(), z.number(), stateReadSchema]);

/**
 * What an event may do: give the page step a result with one of its codes, call the module's page
 * action or open another page of the module on a page with an address, or change the page's own
 * state. Nothing else writes.
 */
export const PAGE_ACTIONS = {
  result: z.object({ code: z.string().min(1) }).strict(),
  call: z
    .object({
      name: z.string().min(1),
      values: z.record(z.string(), z.unknown()),
      then: z
        .object({
          navigate: navigateSchema(
            z.union([addressValueSchema, z.object({ $result: z.string().min(1) }).strict()]),
          ),
        })
        .strict()
        .optional(),
    })
    .strict(),
  navigate: navigateSchema(addressValueSchema),
  /** A RecordForm's change: Broccoli saves the field the viewer changed, so it takes no params. */
  saveField: z.undefined(),
  setState: z.object({ statePath: z.string(), value: z.unknown() }).strict(),
  pushState: z
    .object({ statePath: z.string(), value: z.unknown(), clearStatePath: z.string().optional() })
    .strict(),
  removeState: z.object({ statePath: z.string(), index: z.number().int().min(0) }).strict(),
  validateForm: z.object({ statePath: z.string().optional() }).strict().optional(),
} as const;

/** The name of a component the page catalog offers. */
export type PageComponent = keyof typeof PAGE_CATALOG;

/** A `RecordForm`'s props: the record type, its record, the fields it takes, the state it writes and how it saves. */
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

/** Which page a spec is: a process's page step, or a page with its own address in the main layout. */
export type PageKind = "process" | "app";

/** The components only a page with an address offers. */
export const APP_COMPONENTS: readonly PageComponent[] = ["Dialog"];

/** The actions only one kind of page offers; the state actions every page offers. */
export const KIND_ACTIONS: Record<PageKind, readonly PageActionName[]> = {
  process: ["result"],
  app: ["call", "navigate", "saveField"],
};

/** One condition of a `RecordList`. */
export type RecordListFilter = z.infer<typeof recordListFilterSchema>;
