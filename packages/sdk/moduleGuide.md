---
name: broccoli-module
version: 1
description: Use when building a Broccoli module, or packing one into a module package, in a Broccoli source checkout.
---

# Build a Broccoli module

A module adds to Broccoli through the server SDK, `@getbroccoli/sdk`, and the web SDK, `@getbroccoli/web-sdk`. This guide builds one in a Broccoli source checkout and packs it into one package file. Broccoli serves this guide at `/api/module-guide`; save it as a skill to keep it at hand.

## The versions this Broccoli runs

- `@getbroccoli/sdk {{sdkVersion}}`
- `@getbroccoli/web-sdk {{webSdkVersion}}`

A module states the versions it accepts as semver ranges in its manifest: `sdk` for the SDK, `webSdk` for the web SDK. Use caret ranges of the versions above, `^{{sdkVersion}}` and `^{{webSdkVersion}}`. Build in a checkout whose `packages/sdk/package.json` and `packages/web-sdk/package.json` versions fall in those ranges.

## Where a module lives

A module is a workspace package, `packages/module-<name>`, beside the built-in ones.

- Dependencies: `@getbroccoli/sdk` as `workspace:*`, and `zod`.
- Dev dependencies: `@getbroccoli/web-sdk` as `workspace:*`, `tsdown` and `typescript`.
- Pin `zod`, `tsdown` and `typescript` to the versions `packages/module-time-off/package.json` pins, so `pnpm install` needs nothing new.
- Server code, under `src/`, imports only `@getbroccoli/sdk`, `@getbroccoli/sdk/<subpath>` and `zod`. Web code, under `web/`, imports only `@getbroccoli/web-sdk/<subpath>`, such as `@getbroccoli/web-sdk/module`. Broccoli provides these packages; the built code shares its copies. `pnpm lint` checks these rules in a package with an `eslint.config.js` and an `importRules.json`, as the built-in modules have.

## The manifest

`broccoli-module.json` describes the module without running its code:

- `id`: the module's id, namespaced to avoid clashes, such as `acme.parking`.
- `version`: the module's own version.
- `sdk` and `webSdk`: the ranges above.
- `dependsOn`: the ids of the modules it needs, not npm packages: optional modules this Broccoli runs, whose `exports` it receives, or the built-in `employees`, `bankHolidays`, `approvals`, `tasks` and `records`, whose handles every module receives anyway.
- `server` and `web`: the entries' paths inside the package, `server/index.mjs` and `web/index.js`.

For build approval, every package in the sandbox build declares its migrations in the manifest. Use `"migrations": { "formatVersion": 1, "journal": { "root": "drizzle", "table": "__parking_migrations" } }` for a journal. The package includes the journal index and its SQL files. Use `"migrations": { "formatVersion": 1, "journal": null }` when the module has no migrations. Builds containing packages that omit the declaration are eligible for sandbox review only.

Both definitions read their fields from the manifest, so the ids always match.

## The server entry

`defineModule` from `@getbroccoli/sdk/module` (`packages/sdk/src/module/defineModule.ts`) takes:

- `id`, `version`, `sdkRange` and `dependsOn`, read from the manifest's `id`, `version`, `sdk` and `dependsOn`.
- `create(dependencies)`, called once at start; it returns what the module adds.

The entry's default export is `{ definition, migrations }`. `migrations` is `{ folder, table }`: `folder` is the URL of the module's `drizzle/` folder, and `table` its own journal table, `__<name>_migrations`.

`create` receives the core services and Broccoli's handles; `OptionalModuleDependencies` in `packages/api/src/modules/optionalModule/optionalModule.ts` lists them. Each module it depends on adds its `exports` under that module's id. Type the parameter with only what the module uses, such as `Pick<ModuleDependencies, "orm"> & { records: Records }`.

What `create` may return; each key is optional except `name`:

- `name`: the module's id.
- `typeDefs` and `resolvers`: its GraphQL schema as a string and its resolvers, `Resolvers` from `@getbroccoli/sdk/graphql`. Keep the schema in the code: a package holds only the built entries.
- `events` and `eventsBeforeCommit`: handlers for other modules' events, from `@getbroccoli/sdk/events` and `@getbroccoli/sdk/db`.
- `jobs`: background jobs, from `@getbroccoli/sdk/jobs`.
- `fields`: custom fields on other modules' records, from `@getbroccoli/sdk/customFields`.
- `grants` and `permissions`: grants and permission profiles, from `@getbroccoli/sdk/security`.
- `options`: settings admins change in Settings, from `@getbroccoli/sdk/module`; see "Settings admins change".
- `recordTypes`: its record types, from `@getbroccoli/sdk/records`. A record type offered to screens through the record port describes each field's kind: `text`, `number`, `date`, `boolean`, `choice`, `person`, `people`, `link` or `markdown`. A `markdown` field is text written in Markdown: the page catalog's `Markdown` shows it formatted, a `RecordForm` edits it, and it is never `sortable` or `filterable`. A page returns at most `MAX_MARKDOWN_LENGTH` (20,000) characters. A person's edit sends the whole text in the editor's normal form: padded table cells, `<url>` autolinks, `\` hard breaks, ATX headings and fenced code. The text goes to the action step that saves it, never back to a viewer on the page or in the run's visits. An agent that writes in that form sees only the person's change. Store the text exactly as given, write images as `![alt](attachment:<attachmentId>)`, and never render Markdown or HTML yourself.
- `exports`: the handles it gives the modules that depend on it.
- `processes`, `pages`, `processActions` and `triggeringEvents`: manual processes and their pages, actions and starting events, from `@getbroccoli/sdk/processes`.
- `emailTemplates`: the emails its process steps send, from `@getbroccoli/sdk/notifications`; see "Processes that email people".
- `appPages` and `pageActions`: pages in the main layout and the actions their buttons call, from `@getbroccoli/sdk/module`; see "Pages in the main layout".
- `parts`: its parts of other modules: `setup`, `demo` (its `fill(ctx, tx, people)` writes the demo company's rows; see "Demo data"), `reset`, `termsPart` (from `@getbroccoli/sdk/employees`) and `agentTools` (from `@getbroccoli/sdk/agents`).

The exact types of what `create` returns, unrelated to `broccoli-module.json`, are `ModuleManifest` in `packages/sdk/src/module/moduleManifest.ts`, and `OptionalModuleContribution` and `ModuleParts` in `packages/api/src/modules/optionalModule/optionalModule.ts`. `packages/sdk/package.json` lists every subpath.

## Settings admins change

A module declares its options in `create`'s `options`, `ModuleOptionsContribution` in `packages/sdk/src/module/moduleOptions.ts`: `label`, the Settings page's title, and `declared`, each option by key in the order Settings shows them.

- Kinds: `text` (`pattern`, matched against the whole value with the `u` flag, and `maxLength` up to 200; never repeat a group that repeats, such as `(?:[A-Z]+)+`, since its matching can stall the server) and `integer` (`min`, `max`). Each has a `label`, an optional `description` and a `default` that passes its own rules.
- Keys are a lowercase letter, then letters or digits; at most 20 options. Options are only added: never rename, retype or remove a key. A new key reads its default until someone changes it; a stored value the declaration no longer allows reads its default.
- Admins change every module's options. `changedBy` names the module's own profiles whose holders may change them too, such as `acme.issues.MANAGER`.
- `refuseChange(tx, { previous, next })` returns a short reason to refuse, shown to the person as written, or null. It runs in the change's transaction after Broccoli locks the options, so a check of the module's own rows holds.
- `create` receives `options`, the module's own reader; type it from the declaration, `ModuleOptionsReader<typeof DECLARED>`, with `DECLARED` written `as const satisfies ModuleOptionDeclarations`. Call `options.read(tx)` when the value is used, never in `create`, and before locking the module's own rows: the read holds the options until the transaction ends, so a change waits for it and then sees what it wrote.

## Pages in the main layout

An app page is a page spec with its own address, shown in the main layout, with an optional menu entry and no process. `create` returns them as `appPages`, `AppPageDeclaration` in `packages/sdk/src/module/appPages.ts`; Broccoli checks them at start and refuses to start on a bad one. The parking example's `src/parkingPage.ts` is a whole page.

```json
{
  "path": "/assets/:asset",
  "frame": "app",
  "params": { "asset": { "recordType": "acme.example.Asset", "field": "name" } },
  "catalog": "^0.1.5",
  "spec": {
    "root": "page",
    "elements": {
      "page": {
        "type": "Page",
        "props": { "title": { "$state": "/route/asset/title" }, "subtitle": "Asset" },
        "slots": { "side": ["details"] },
        "children": ["items"]
      },
      "items": {
        "type": "RecordList",
        "props": {
          "recordType": "acme.example.Item",
          "columns": ["reference", "status"],
          "filter": [{ "field": "asset", "equals": { "$state": "/route/asset/id" } }]
        }
      },
      "details": { "type": "Section", "props": { "title": "Details" } }
    }
  }
}
```

- `path`: 1 to 5 segments after `/`, each static (lowercase letters, digits and dashes) or a param `:name`; the first static, no trailing slash, unique in the installation. A static segment beats a param at the same place, so `/assets/new` wins over `/assets/:asset`. Core's addresses always win over a module's.
- `frame`: `"app"`, the main layout with its menu.
- `menu`: `{ label, position }`, only on a page without params; entries show after the manual processes, by position, then path.
- `params`: a `:name` that addresses a record names its `recordType`, and `field` when the address holds that field's value, a filterable text field, rather than the record's id. The page reads the record as the viewer: none, one they can't read, or two with that value, and the page is not found.
- State: `/me`, the viewer's employee id, and `/route/<name>`: a plain param's text, or a record param's `{ "id", "title" }`. A page reads them and never writes them.
- Slots: `Page` takes `actions`, Buttons right of the title, and `side`, a side column beside the children on wide screens and above them on narrow ones.
- `Button.requires` with `{ "recordType", "access": "create" }` shows the button only to a viewer who may add a record of that type.
- `RecordList.selectionField` writes the picked row's field, such as its name, rather than its id, to `selection`, to build an address.
- From catalog `^0.1.7`, process and app pages alike: `RecordList.order` `{ "field", "direction" }` sorts on a sortable field; `fold` `{ "title" }` folds the list under its title and row count; `checkField` shows a boolean field as a read-only checkbox before each row. `Progress` shows one record's number field `done` as a share of its number field `total`. The Example module's `checklist.ts` uses them all.

Buttons and rows run two actions, besides the state actions:

- `navigate`, `{ "page": "/assets/:asset", "params": { "asset": { "$state": "/selected/asset" } } }`: opens another app page of the same module, each param encoded into the address. A missing or empty param does nothing.
- `call`, `{ "name": "acme.example.addAsset", "values": { "name": { "$state": "/form/name" } }, "then": { "navigate": { "page": "/assets/:asset", "params": { "asset": { "$result": "name" } } } } }`: runs a page action with the values; `then.navigate` opens a page after it succeeds, `{ "$result": key }` reading the action's result. Without `then`, the page reads again and says "Saved.".

A `Dialog` (catalog `^0.1.7`, app pages only) is a form over the page: its children, then Cancel and the Buttons of its `actions` slot. `open` binds the state that shows it, and a Button opens it with `setState`. Closing it in any way puts `form`'s state back as it was when it opened, and a successful `call` from it closes it, so the next one starts empty. Its `open` and `form` states may not hold one another. In `spec.elements`, put the opening Button in `Page`'s `actions` slot and the Dialog last among `Page`'s children:

```json
"new": { "type": "Button", "props": { "label": "New asset" },
         "on": { "press": { "action": "setState", "params": { "statePath": "/dialog/newAsset", "value": true } } } },
"newAsset": { "type": "Dialog",
              "props": { "title": "New asset", "open": { "$bindState": "/dialog/newAsset" }, "form": { "$bindState": "/form" } },
              "slots": { "actions": ["save"] }, "children": ["form"] },
"form": { "type": "InputForm",
          "props": { "state": { "$bindState": "/form" }, "inputs": [{ "name": "name", "label": "Name", "kind": "text" }] } },
"save": { "type": "Button", "props": { "label": "Save" },
          "on": { "press": { "action": "call", "params": { "name": "acme.example.addAsset", "values": { "name": { "$state": "/form/name" } } } } } }
```

Fields that save on change (catalog `^0.1.7`) bind a one-field `RecordForm`'s `on.change` to `call`, so each change saves at once and the page reads again. The form holds exactly one field, so each call sends only that field's value, read from the form's own state path: two people changing different fields never overwrite each other. The action takes exactly one field, checks the record's update right first with `ctx.requireEveryRecord(object, "update")`, locks the record within the viewer's read scope, writes it and appends one history line; an unchanged value writes nothing. A Markdown field cannot save on change, because its editor changes on every keystroke; bind it to a form that saves on a button instead.

```json
"points": { "type": "RecordForm",
            "props": { "recordType": "acme.example.Item", "recordId": { "$state": "/route/item/id" },
                       "fields": ["points"], "state": { "$bindState": "/edit/points" } },
            "on": { "change": { "action": "call",
                    "params": { "name": "acme.example.updateItem",
                                "values": { "itemId": { "$state": "/route/item/id" },
                                            "points": { "$state": "/edit/points/points" } } } } } }
```

An app page's form may also save a `people` field or a `link` field. A `people` field holds several employees: its value is an array of distinct employee ids, empty when nobody, which the page shows as a row per person with a remove button and adds through a people search; it is neither filterable nor sortable, and one history line records each person added or removed. A `link` field holds one other record's id, which the page picks through a search of that record type and shows by its title.

A `RecordList` with `checkField` and a `checkState` path shows an editable checkbox before each row: a tick writes `{ "id", "value" }` there, then runs `on.check`, so the same action can save the boolean:

```json
"items": { "type": "RecordList",
           "props": { "recordType": "acme.example.Item", "columns": ["reference", "points"],
                      "checkField": "done", "checkState": { "$bindState": "/checked" } },
           "on": { "check": { "action": "call",
                   "params": { "name": "acme.example.updateItem",
                               "values": { "itemId": { "$state": "/checked/id" },
                                           "done": { "$state": "/checked/value" } } } } } }
```

A page action, in `pageActions` by its full name `<module id>.<name>`, is `PageActionRegistration`: a zod `params` schema the values must match, and `run(ctx, tx, params)`.

- `ctx` is the signed-in person who pressed the button, or the employee they act as: check their rights in `run`, as any use case does. `ctx.recordScope(object, action)` only reads a scope; refuse yourself when it does not reach the record, such as with `isInRecordScope(scope, subject)`, or call `ctx.requireWrite(object, subjects, fields)`. A record about nobody has the subject `"public"`, which only a scope holding it, such as `"all"`, reaches. Any signed-in person may call an action by name, not only from its page; a connected agent also needs write scope.
- `run` writes in `tx` only, one transaction, with no outside calls. Throwing rolls it back. An `ApplicationError` with code `NOT_FOUND`, `CONFLICT` or `INVALID_INPUT` shows its message on the page; `FORBIDDEN` shows too.
- It returns nothing or a flat object of at most 20 keys, each a text of at most 200 characters, a number, a boolean or null; anything else rolls the call back.

## Keeping history

Broccoli keeps each change to a record as a history line, and a page shows it with the catalog's `History`.

- A module declares the record types whose history it keeps by merging into `RecordTypes` (`packages/sdk/src/records/recordHistory.ts`), one key per type it registers, such as `acme.example.Item`.
- Write each change's line in the change's own transaction with `records.trusted(tx).appendHistory(ctx, append)`, passing the acting `ctx` from a page action. A process action runs with Broccoli's own `ctx`: there pass the `author` and `cause` from `run`'s third argument instead (see `packages/module-example/src/app/setItemStatus.ts`), or the line is credited to Broccoli. The line's author comes from what you pass: a connected agent's change is attributed to its person, worded "… through their agent".
- An `append` names `recordType`, `operation`, `cause` and `records`; each record lists its `changes`. A change's `field` is the record port's field name, so the page labels it, and `oldLabel` and `newLabel` show a value that is an id by name, such as a person's.
- History's readers are the record's readers: reading follows the record's read rule, and `History` shows nothing to a viewer who may not read the record.
- Add a `History` element with `recordType` and `recordId` to a page to show one record's history, newest first: who changed what and when.

## Demo data

A module with records fills them for a sandbox created from demo data through `parts.demo`. Its `fill` gets the demo company's people, so its screens open with sample rows. The parking example uses these two files; `drizzle/0000_parking.sql` creates the table in `src/parkingSpaces.ts`, and its record type's port lists the rows:

```ts
import { pgTable, sql, text, timestamp, uuid } from "@getbroccoli/sdk/db";

/** The module's own table, which its migration creates. */
export const parkingSpaces = pgTable("parking_spaces", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  label: text("label").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
```

`src/demo.ts`, the demo part:

```ts
import { ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { parkingSpaces } from "./parkingSpaces";

/** The demo company's rows, written into the module's own table. */
export const parkingDemo = {
  fill: async (_ctx: SecurityContext, tx: Tx, people: readonly Employee[]) => {
    await ormOf(tx)
      .insert(parkingSpaces)
      .values(people.slice(0, 3).map(({ firstName }) => ({ label: `${firstName}'s space` })));
  },
};
```

`create` returns it as `parts: { demo: parkingDemo }`. Its arguments:

- `ctx`: the `SecurityContext`; the fill runs as Broccoli, so it checks no rights.
- `tx`: its transaction; a throw rolls back every row the module wrote in it.
- `people`: every employee of the demo company, read before the part runs. Their `id` goes into an employee column, and their names, email and job title into a screen.

Write the module's own tables through `ormOf(tx)`, as above, or call the module's own repositories with `tx`. A demo part writes rows, not events: no process starts and no mail is captured, so a new sandbox's captured mail starts empty. It also runs on live whenever someone starts the demo company (setup's demo, or the import step's demo when the package runs there), in that single transaction, so a throw fails the whole demo start.

A package's demo part runs after its migrations, at the first server start in a sandbox database, and not again on a later start. It runs again after `sandbox_reset`, which prepares a fresh database, and on a demo start in that sandbox. It does not run on `sandbox_update`, on a restart of the same sandbox, or for a package added to a sandbox later; rows already written stay. If it throws, its rows are rolled back, the start continues, and `sandbox_logs` shows "Module demo data not written" with the module's id and the error. It is not retried: fix the part, build the package again and call `sandbox_reset`.

## Processes that email people

A process step of kind `action` emails the people of the run's record by running `notifications.notify`. Its params name the record field to read and the template to send. The Example module's `email_coordinator` step is the model:

```json
{
  "key": "email_coordinator",
  "kind": "action",
  "after": [{ "step": "review", "when": { "result": "problem" } }],
  "action": {
    "name": "notifications.notify",
    "params": {
      "recipient": { "kind": "record_employee", "field": "coordinator" },
      "emailTemplateKey": "acme.example.item_problem"
    }
  }
}
```

- `recipient`: `{ "kind": "record_employee", "field": "assignee" }` names one employee field of the run's record; `{ "kind": "record_employees", "field": "members" }` names a person-list field.
- The record type's `processes` lists those fields as `employeeFields` and `employeeListFields`, and reads them in the run's transaction with `readEmployees(tx, id, fields?)`, which returns each named field's employee id or null, and `readEmployeeLists(tx, id, fields?)`, which returns each named list's employee ids; both return null when the record is gone. A step naming a field the type does not list is refused.
- `emailTemplateKey` is one of this module's own template keys, written literally, such as `acme.example.item_problem`; a core or another module's key, a key no module registers, or a template about another record type is refused at start. Broccoli's `tasks.task_assigned` and `tasks.task_done` are about task records only: a module's step cannot name them, and one sent for a module's record reads no task and drops the email, with the drop logged by ids.
- Nobody is emailed about their own change: each person equal to the triggering event's `byEmployeeId`, else the step's author, gets nothing. When neither names anyone, everyone else gets it.
- A `record_employees` list queues one email job per person, each keyed by the run, the step and the person; `record_employee` queues one, keyed by the run and the step. Each job reads the record as it is when it runs, and drops the email when the recipient may no longer see it.
- A step that would email more than 200 people other than the change author fails, and queues nothing. An empty employee field or list emails nobody and completes the step.

### A module's own email template

`create` returns `emailTemplates`, each key starting with the module id and one name after it, and the step names that key. The Example module registers `acme.example.item_problem` as `emailTemplates: { "acme.example.item_problem": itemProblemEmail(orm, employees) }`; its `src/app/itemProblemEmail.ts` is the model:

```ts
import type { NotificationEmailTemplate } from "@getbroccoli/sdk/notifications";

/** What the email says about the item; readValues fills it for one recipient. */
interface ItemProblemValues {
  assigneeName: string;
  reference: string;
}

/** Emails an item's coordinator when its assignee reports a problem. */
export function itemProblemEmail(
  orm: Orm,
  employees: Employees,
): NotificationEmailTemplate<ItemProblemValues> {
  const items = itemRepository(orm);
  return {
    recordType: "acme.example.Item",
    readValues: async (recipient, recordId) => {
      const id = parseUuid(recordId);
      const [item] = id ? await items.findByIds([id]) : [];
      if (!item?.assigneeId) return null;
      const assignee = (await employees.read(recipient, [item.assigneeId])).get(item.assigneeId);
      if (!assignee) return null;
      const assigneeName = `${assignee.firstName} ${assignee.lastName}`;
      return {
        values: { assigneeName, reference: item.reference },
        senderName: assigneeName,
      };
    },
    render: ({ assigneeName, reference }) => ({
      subject: `${assigneeName} reported a problem with ${reference}`,
      blocks: [{ type: "paragraph", text: `A problem was reported with ${reference}.` }],
      action: {
        label: "Open the item",
        path: `/items/${encodeURIComponent(reference)}`,
        hint: "See the item.",
      },
      reason: "you coordinate this item",
    }),
  };
}
```

- `recordType`: one of the module's own record types, and the same as the subject record type of each process whose step names the key. The start refuses a template on another record type, and a step on a process of another record type.
- `readValues(recipient, recordId)`: runs once per email, when its job runs, with the recipient's own `SecurityContext` and the record's id. Core checks first that the recipient may read the record, so `readValues` never sees one they cannot. Read the record as it is then and return `{ values, senderName }`, where `senderName` is the person the email comes from, or null for the company; return null to send nothing, such as when the record is gone or they lost the right.
- `render(values)`: gets the values from `readValues` and `recipientEmail`, `linkOrigin` (empty in a sandbox, so links stay root-relative) and `companyName`. It returns:
  - `subject`: one line; core collapses its whitespace.
  - `blocks`: `{ "type": "heading", "text" }`, `{ "type": "paragraph", "text" }` or `{ "type": "note", "text", "author" }`, in order. Values are drawn as text, never HTML or Markdown; another block type drops the email.
  - `action`: `{ "label", "path", "hint" }`, a button and a paste link, or null for none. `path` starts with `/` and stays on this instance; a link off it, such as `//host` or an absolute URL, drops the email.
  - `reason`: ends the footer "Sent to <email> because <reason>.".
- Core adds the company line, the action's button and the footer. A drop is logged with the key and record id and is not retried.

## The web entry

`defineWebModule` from `@getbroccoli/web-sdk/module` (`packages/web-sdk/src/module/defineWebModule.ts`) takes:

- `id`: the manifest's `id`.
- `webSdkRange`: the manifest's `webSdk`.
- `parts`: what it adds to the app's extension points, each optional: `appMenu`, `settingsMenu`, `personOverview`, `personCache`, `personHistory`, `employmentTerms`, `termsSettings`, `historyCauses`, `today`, `setup` and `agent` (`WebModuleParts`).
- `cache`, optional: its Apollo cache settings.
- `pages`, optional: pages under the `app`, `settings` or `setup` frame (`WebModulePage`); a `setup` page needs the module's `setup` part.

The entry's default export is the `defineWebModule` value. An `appMenu` entry (`{ to: "/parking", label: "Parking" }`) opens an `app` page at the same path; load the page's component with `lazyRouteComponent` from `@getbroccoli/web-sdk/router`, so its code loads only when the page opens. Give the page's `h1` `tabIndex={-1}`: the app moves focus to it after each navigation.

The web entry and its chunks import only these by name, which the app shares with them, and contain everything else they use:

- `react` and `react/jsx-runtime`;
- `@apollo/client` and `@apollo/client/react`;
- `@tanstack/react-router`;
- `@getbroccoli/web-sdk/…`, any of its subpaths but `codegen`, `package.json` and `styles.css`, which are for builds.

For React pages, `@getbroccoli/web-sdk/markdown` has `<Markdown text attachments />`, which shows Markdown formatted, and `<MarkdownField />`, its WYSIWYG editor. Pass the record's own attachments (`MarkdownAttachment`, `{ id, mimeType, url }`) as `attachments`; an image names one as `![alt](attachment:<attachmentId>)`, and no other image loads. Text too complex to format, such as quotes nested very deep or a long run of emphasis delimiters, shows escaped as plain text, and the field shows it without an editor so it cannot be saved over. The module stores the Markdown exactly as given and never renders Markdown or HTML itself.

## Attachments on records

A record type turns attachments on in its registration with `attachments: true`:

```ts
recordTypes: {
  "acme.fleet.Job": {
    // graphqlType, canonicalId, loadRecords and the rest of the registration.
    attachments: true,
  },
}
```

Core then owns every attachment path and checks it against the record: listing and downloading need read on the record, adding and deleting need update. A type without the flag refuses every path as if nobody registered it. A type with no editable field never reports update, so nobody can add or delete its files. Because a history line changes the field `attachments`, a type that turns attachments on may not name a field `attachments`: start refuses it.

The rules for one file: at most 10 MB; `.pdf`, `.png`, `.jpg`, `.jpeg`, `.heic`, `.docx`, `.xlsx`, `.txt`, `.md`, `.csv` or `.json`, in any case; the MIME type comes from the extension, and the first bytes must match it; an empty file, a name with nothing before its extension and any other extension are refused. The name is cleaned (NFC, no control characters or path separators, at most 255 characters keeping the extension) and is only a label. Each add and delete appends one history line that keeps the file's name; a delete removes the bytes.

### A record's files on a screen

`RecordAttachments` from `@getbroccoli/web-sdk/records` lists a record's files, each name a download, and shows **Add file** and **Delete** only to a viewer who may update the record:

```tsx
import { RecordAttachments } from "@getbroccoli/web-sdk/records";

export function JobFiles({ jobId }: { jobId: string }) {
  return <RecordAttachments recordType="acme.fleet.Job" recordId={jobId} />;
}
```

A viewer who may not read the record sees nothing; an empty list says "No attachments yet".

A page spec uses the `Attachments` component, with only `recordType` and `recordId`:

```json
{
  "type": "Attachments",
  "props": {
    "recordType": "acme.fleet.Job",
    "recordId": { "$state": "/steps/board/values/jobId" }
  }
}
```

It takes no children and no events. Its record type must offer the record port and turn attachments on; start otherwise refuses the page, naming it:

- "Module acme.fleet: page board element list names record type acme.garage.Truck, which has no record port in the module or a module it depends on."
- "Module acme.fleet: page board element list shows attachments of record type acme.fleet.Job, which does not turn attachments on."

The page declaration's `catalog` range must include this build's page catalog, `^{{webSdkVersion}}`.

### Agents attach the files

In a get tool's answer, where `ctx` is the call's security context, `listAttachments` reads a record's files and leaves out records the caller may not read:

```ts
const attachments =
  (await records.listAttachments(ctx, "acme.fleet.Job", [input.recordId])).get(input.recordId) ??
  [];
```

An attach tool, named `<prefix>_attach_file` with the module's own prefix, asks for a one-time link and never receives bytes:

```ts
import type { AgentToolPart } from "@getbroccoli/sdk/agents";
import type { Records } from "@getbroccoli/sdk/records";
import { z } from "zod";

/** The job's files: a link the agent's shell uploads one file with. */
export function jobAttachFileTool(records: Records): AgentToolPart {
  return {
    scopes: { acme_fleet_attach_file: { scope: "broccoli:write" } },
    register(server, ctx, run, call) {
      server.registerTool(
        "acme_fleet_attach_file",
        {
          title: "Attach a file to a job",
          description:
            "A one-time link to upload one file to a job you may change, for ten minutes. Run the returned command in your shell from the folder that holds the file; it answers with the attachment. Never put the file's bytes in a tool call.",
          inputSchema: {
            recordId: z.string().describe("The job's id."),
            fileName: z.string().describe("The file's name, whose extension gives its type."),
          },
          outputSchema: { uploadUrl: z.string(), expiresAt: z.string(), command: z.string() },
        },
        (input) =>
          run({
            tool: "acme_fleet_attach_file",
            answer: () =>
              records.attachmentUploadLink(ctx, {
                recordType: "acme.fleet.Job",
                recordId: input.recordId,
                fileName: input.fileName,
                origin: call.origin,
              }),
          }),
      );
    },
  };
}
```

`call.origin` makes `uploadUrl` absolute for the agent's shell, and the command sends the ticket on standard input. The link works once, for ten minutes, while the agent's connection stays and its person may still change the record; running it again answers "This upload link has expired or was already used." The caller must be a connected agent with write scope.

### Deleting records and demo files

When a module deletes or resets its records, delete their files in the same transaction with `deleteAttachments`, which removes the rows and bytes without a history line:

```ts
await records.trusted(tx).deleteAttachments("acme.fleet.Job", jobIds);
```

A record deleted without that call leaves files readable only to readers who reach every record. A demo part adds a file with `addAttachment`, which applies the file rules and appends a history line, without a rights check because the module already checked the write; `ctx` names the change author:

```ts
await records.trusted(tx).addAttachment(ctx, {
  recordType: "acme.fleet.Job",
  recordId,
  name: "welcome.pdf",
  bytes,
});
```

`trusted` runs as the system in `tx`: never call it from a resolver, an MCP tool or an agent tool.

## The module stylesheet

A module styles its own screens with Tailwind classes under its own prefix, such as `acmeparking:text-sm` or `acmeparking:md:flex-row`, so they never change the app's classes of the same name; the web SDK's components keep their classes. The prefix is lowercase ASCII letters, your publisher's name and the module's together, and no other module on the installation may use it. Its own stylesheet, `web/styles.css` in the package, holds only those prefixed utilities, built against the web SDK's theme so they use the app's colours and sizes. It holds no reset, no base styles and no theme of its own; the only rule for every element is Tailwind's fallback for older browsers, in `@layer properties`, which sets `--tw-…` properties alone. A module without screens leaves it out.

## Migrations

A module's tables come from its own migrations: SQL files in `drizzle/` and the journal `drizzle/meta/_journal.json`, which lists them in order. Only the SQL files the journal lists are packed and run. Separate statements in one file with a line `--> statement-breakpoint`. Prefix table names with the module's name.

Migrations only add: a new table, or a new nullable column. Never drop or rename a table, column or journal entry in a release; wait for a later release, once nothing reads the old shape. Fix a bad migration forward with a new one through the sandbox loop; the backup taken by **Back up and release** is the last resort. A sandbox that already applied a migration refuses a changed copy of it, so a fix is always a new migration.

## The package

The package is one gzip-compressed tar file, `dist/broccoli-module.tgz`, with these entries at its root:

- `broccoli-module.json`, the manifest.
- `server/index.mjs`, the built server entry.
- `web/index.js`, the built web entry, with any chunks it loads beside it and the module stylesheet `web/styles.css` when the module has screens.
- `drizzle/`, the journal `meta/_journal.json` and the SQL files it lists.

The built server entry imports `@getbroccoli/sdk` and `zod`, and the web entry the libraries the app shares, where they use them, by name instead of containing them. The build prints the file's path and its digest, `sha256:` and the lowercase hex SHA-256 of the file's bytes. The same sources give the same bytes, so building needs GNU tar as `tar`.

## Example: a parking module

A module with one table of parking spaces, its record type and port, two pages, one migration and demo rows. Write these files in `packages/module-parking/`.

`package.json`; replace each `<version>` with the version `packages/module-time-off/package.json` pins for that package:

```json
{
  "name": "@acme/module-parking",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "package": "./package.sh"
  },
  "dependencies": {
    "@getbroccoli/sdk": "workspace:*",
    "zod": "<version>"
  },
  "devDependencies": {
    "@getbroccoli/web-sdk": "workspace:*",
    "@tailwindcss/cli": "4.3.3",
    "@types/react": "<version>",
    "tsdown": "<version>",
    "typescript": "<version>"
  }
}
```

`broccoli-module.json`:

```json
{
  "id": "acme.parking",
  "version": "0.1.0",
  "sdk": "^{{sdkVersion}}",
  "webSdk": "^{{webSdkVersion}}",
  "dependsOn": [],
  "server": "server/index.mjs",
  "web": "web/index.js",
  "migrations": {
    "formatVersion": 1,
    "journal": { "root": "drizzle", "table": "__parking_migrations" }
  }
}
```

`src/parkingSpaces.ts` and `src/demo.ts` are the table and the demo part from "Demo data". `src/registrations.ts` adds the module's ids to the SDK's types, with no runtime code:

```ts
declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    /** A parking space; the record id is the space's. */
    "acme.parking.Space": true;
  }
}

declare module "@getbroccoli/sdk/security" {
  interface PermissionObjects {
    /** A parking space; about nobody. */
    "acme.parking.space": true;
  }
}

export {};
```

`src/parkingRecordType.ts`, its record type and record port:

```ts
import { parseUuid } from "@getbroccoli/sdk";
import { inArray, type Orm } from "@getbroccoli/sdk/db";
import {
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import { isInRecordScope, type PermissionObject } from "@getbroccoli/sdk/security";

import { parkingSpaces } from "./parkingSpaces";

/** The permission object its grant names, and the record type its page names. */
export const PARKING_SPACE = "acme.parking.space" satisfies PermissionObject;
export const PARKING_SPACE_TYPE = "acme.parking.Space";

/** A parking space's row. */
type Space = typeof parkingSpaces.$inferSelect;

const PARKING_SPACE_FIELDS: FieldDescription[] = [
  { name: "label", label: "Label", kind: "text", filterable: true, sortable: true },
];

/** How screens list and read parking spaces: the fields, and each caller's read scope. */
export function parkingSpaceRecordType(orm: Orm): RecordTypeRegistration {
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map((await spacesByIds(orm, ids)).map((space) => [space.id, spaceRecord(space)])),
    subjectsOf: async (ids) =>
      new Map((await spacesByIds(orm, ids)).map(({ id }) => [id, "public"])),
    permissions: { object: PARKING_SPACE, editableFields: [] },
    port: {
      label: "Parking space",
      labelPlural: "Parking spaces",
      title: "label",
      fields: PARKING_SPACE_FIELDS,
      list: (ctx, args) =>
        listRecords(ctx, args, {
          db: orm,
          table: parkingSpaces,
          id: parkingSpaces.id,
          title: parkingSpaces.label,
          scope: { object: PARKING_SPACE },
          fields: PARKING_SPACE_FIELDS,
          columns: { label: parkingSpaces.label },
          toRecord: spaceRecord,
        }),
      read: async (ctx, ids) => {
        if (!isInRecordScope(await ctx.recordScope(PARKING_SPACE, "read"), "public")) {
          return new Map();
        }
        return new Map(
          (await spacesByIds(orm, ids)).map((space) => [space.id, spaceRecord(space)]),
        );
      },
    },
  };
}

function spaceRecord(space: Space): PortRecord {
  return { id: space.id, title: space.label, values: { label: space.label } };
}

async function spacesByIds(orm: Orm, ids: readonly string[]): Promise<Space[]> {
  const canonical = ids.flatMap((id) => parseUuid(id) ?? []);
  if (canonical.length === 0) return [];
  return orm.select().from(parkingSpaces).where(inArray(parkingSpaces.id, canonical));
}
```

`src/parkingPage.ts`, the other page, a record list at `/spaces`; its `RecordList` reads the record type's port, so the demo rows show:

```ts
import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { PARKING_SPACE_TYPE } from "./parkingRecordType";

/** The parking spaces, opened from the app menu. */
export const parkingPage = {
  path: "/spaces",
  frame: "app",
  menu: { label: "Spaces", position: 31 },
  catalog: "^0.1.7",
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Parking" }, children: ["spaces"] },
      spaces: {
        type: "RecordList",
        props: { recordType: PARKING_SPACE_TYPE, columns: ["label"] },
      },
    },
  },
} satisfies AppPageDeclaration;
```

`src/index.ts`:

```ts
import { defineModule, type ModuleDependencies } from "@getbroccoli/sdk/module";
import type { ModuleGrant } from "@getbroccoli/sdk/security";

import manifest from "../broccoli-module.json" with { type: "json" };
import { parkingDemo } from "./demo";
import { parkingMigrations } from "./migrations";
import { parkingPage } from "./parkingPage";
import { PARKING_SPACE, PARKING_SPACE_TYPE, parkingSpaceRecordType } from "./parkingRecordType";

/** Everyone reads the spaces; admins and the owner change them through their automatic grants. */
const parkingGrants = [
  {
    profile: "EMPLOYEE",
    key: "acme.parking.space.read.all",
    object: PARKING_SPACE,
    actions: ["read"],
    scope: "all",
  },
] satisfies readonly ModuleGrant[];

/** Parking's records, its page, the demo company's rows and its migration. */
export const parkingModule = defineModule({
  id: manifest.id,
  version: manifest.version,
  sdkRange: manifest.sdk,
  dependsOn: manifest.dependsOn,
  create: ({ orm }: Pick<ModuleDependencies, "orm">) => ({
    name: manifest.id,
    recordTypes: { [PARKING_SPACE_TYPE]: parkingSpaceRecordType(orm) },
    grants: parkingGrants,
    appPages: [parkingPage],
    parts: { demo: parkingDemo },
  }),
});

export default { definition: parkingModule, migrations: parkingMigrations };
```

`src/migrations.ts`:

```ts
/** The module's own migrations, applied after core's. */
export const parkingMigrations = {
  folder: new URL("../drizzle", import.meta.url),
  table: "__parking_migrations",
};
```

`drizzle/0000_parking.sql`:

```sql
CREATE TABLE "parking_spaces" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
```

`drizzle/meta/_journal.json`, one entry per SQL file: `idx` counts from 0, `when` is a time in milliseconds that grows with each entry, and `tag` is the file's name without `.sql`:

```json
{
  "version": "7",
  "dialect": "postgresql",
  "entries": [
    { "idx": 0, "version": "7", "when": 1796428800000, "tag": "0000_parking", "breakpoints": true }
  ]
}
```

`web/index.ts`:

```ts
import { defineWebModule } from "@getbroccoli/web-sdk/module";
import { lazyRouteComponent } from "@getbroccoli/web-sdk/router";

import manifest from "../broccoli-module.json" with { type: "json" };

/** Parking's web entry: its React page, opened from the app menu. */
export default defineWebModule({
  id: manifest.id,
  webSdkRange: manifest.webSdk,
  parts: { appMenu: [{ to: "/parking", label: "Parking" }] },
  pages: [
    {
      frame: "app",
      path: "/parking",
      component: lazyRouteComponent(() => import("./ParkingPage"), "ParkingPage"),
    },
  ],
});
```

`web/ParkingPage.tsx`:

```tsx
/** The parking page. */
export function ParkingPage() {
  return (
    <h1
      tabIndex={-1}
      className="acmeparking:text-[26px] acmeparking:font-semibold acmeparking:decoration-dotted acmeparking:outline-none"
    >
      Parking
    </h1>
  );
}
```

`web/styles.css`, the module stylesheet's source:

```css
@import "tailwindcss/theme.css" theme(reference inline) prefix(acmeparking);
@import "@getbroccoli/web-sdk/styles.css" reference;
@import "tailwindcss/utilities.css" layer(utilities) source(none);
@source "./";
```

`web/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2024",
    "lib": ["ES2024", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "resolveJsonModule": true,
    "jsx": "react-jsx",
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true,
    "customConditions": ["development"]
  },
  "include": ["."]
}
```

`tsdown.config.ts`, one built file per entry:

```ts
import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: { index: "src/index.ts" },
    platform: "node",
    outDir: "dist/package/server",
    fixedExtension: true,
  },
  {
    entry: { index: "web/index.ts" },
    platform: "browser",
    outDir: "dist/package/web",
    tsconfig: "web/tsconfig.json",
    fixedExtension: false,
    dts: false,
    // The app shares these, so the module uses its copies.
    deps: {
      neverBundle: [/^(react|@apollo\/client|@tanstack\/react-router|@getbroccoli\/web-sdk)(\/|$)/],
    },
  },
]);
```

`package.sh`, executable (`chmod +x package.sh`):

```sh
#!/bin/sh
# Builds the module into one package file and prints its path and SHA-256 digest.
set -eu
cd "$(dirname "$0")"
stage=dist/package
archive="$PWD/dist/broccoli-module.tgz"
rm -rf "$stage" "$archive" "$archive.part"
pnpm exec tsdown >&2
pnpm exec tailwindcss -i web/styles.css -o "$stage/web/styles.css" --minify >&2
mkdir -p "$stage/drizzle/meta"
cp broccoli-module.json "$stage/"
cp drizzle/meta/_journal.json "$stage/drizzle/meta/"
tags=$(node -p 'require("./drizzle/meta/_journal.json").entries.map((entry) => entry.tag).join(" ")')
for tag in $tags; do
  cp "drizzle/$tag.sql" "$stage/drizzle/"
done
# Fixed format, order, times, owners and modes, and no gzip name or time: the same sources give the same bytes.
# The archive gets its name only once whole.
env -u GZIP -u TAR_OPTIONS tar --format=gnu --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode=a+rX,go-w \
  --use-compress-program="gzip -n" -cf "$archive.part" -C "$stage" \
  broccoli-module.json server web drizzle
mv "$archive.part" "$archive"
node -e '
const bytes = require("node:fs").readFileSync(process.argv[1]);
const digest = require("node:crypto").createHash("sha256").update(bytes).digest("hex");
console.log(`${process.argv[1]} sha256:${digest}`);
' "$archive"
```

Then, from the checkout's root:

1. `pnpm install --no-frozen-lockfile`, which adds the package to the workspace and its lockfile.
2. `pnpm --filter @acme/module-parking package`, which ends with the package's path and digest.

## Check the package

- `tar -tzf packages/module-parking/dist/broccoli-module.tgz` lists only `broccoli-module.json`, `server/`, `web/` and `drizzle/` at the root, with `server/index.mjs`, `web/index.js`, `web/styles.css`, the page's chunk `web/ParkingPage-<hash>.js`, `drizzle/meta/_journal.json` and every SQL file the journal lists.
- `tar -xzOf packages/module-parking/dist/broccoli-module.tgz broccoli-module.json` shows the manifest.
- `tar -xzOf packages/module-parking/dist/broccoli-module.tgz server/index.mjs web/index.js` shows code that imports `@getbroccoli/sdk/…`, `@getbroccoli/web-sdk/…` and any `zod` by name instead of containing them; the web files import nothing else by name but the libraries the app shares.
- `tar -xzOf packages/module-parking/dist/broccoli-module.tgz web/styles.css` shows `.acmeparking\:decoration-dotted`, every other class selector also starts with `.acmeparking\:`, and there is no `:root`, `html` or `body` rule; a rule for every element (`*`) appears only inside `@layer properties` and sets only `--tw-…` properties.
- `sha256sum packages/module-parking/dist/broccoli-module.tgz` (or `shasum -a 256`) prints the digest the build printed; building again prints the same line.

Broccoli given this package at start first checks its bytes against its digest, then its archive, manifest and server entry, and refuses one that breaks the rules of this guide: "Module package `<id>` `<version>` (`<digest>`) was refused: <reason>." Among them, a manifest whose `web` is not a `.js` file under `web/` is invalid, and a `webSdk` range without this Broccoli's web SDK is refused with "its web SDK range doesn't include this server's web SDK `{{webSdkVersion}}`".

The `pnpm dev` app loads no packages. Check the page on a built Broccoli started with the package, as `docs/qa/module-packages.md` does: open it from its menu and see its own classes applied.

When Broccoli starts with a module, it refuses one that breaks these rules, with these messages:

- Its id is unique and is not the name of a handle `create` receives: "Module `<id>` has the id of another module or of a handle Broccoli passes to modules."
- Its `sdkRange` includes this SDK: "Module `<id>` was built for SDK `<range>`, but this build has SDK `<version>`."
- Every id in `dependsOn` is an optional module this build runs or a built-in one: "Module `<id>` depends on `<dependency>`, which this build does not run."
- Modules do not depend on each other in a cycle: "Modules depend on each other in a cycle: `<a>` → `<b>` → `<a>`."
- Its journal table, as Postgres names it (the first 63 bytes), is neither core's, `__drizzle_migrations`, nor another module's: "Module `<id>` records its migrations in `<table>`, which `<owner>` already uses.", where the owner is `core` or `module <other id>`.

The web app refuses a web entry the same way at its start:

- Its id is unique: "The web module `<id>` is defined twice"
- Its `webSdkRange` includes this web SDK: "The web module `<id>` was built for web SDK `<range>`, but this app has web SDK `<version>`."
- A package's web entry exports a valid web module of the package's id: "The module package `<id>` has no valid web module of that id."

## Try it in your sandbox

When your Broccoli has an agent slot, its sandbox tools run the package without touching live's data. Packages run on demo data and only where the owner gave each run its own host (`SELF_HOSTED_AGENT_SANDBOX_RUN_URL`); without it, `sandbox_start` refuses them and starts only demo sandboxes. Follow the package steps when `sandbox_submit_candidate` is listed and the slot has its own run sites. A built-in build can also start with published live settings and demo people.

Managed instances run trusted demos on live's release: `sandbox_start` with a name and no `packageIds` creates one, and `sandboxId` restarts one. To select the release when updating a running sandbox, pass an empty `packageIds` list.

1. `sandbox_submit_candidate` gives a one-time upload link for ten minutes and the shell command that uses it. Run the command from the module's folder; it answers with the package's `packageId`. Never put the package's bytes in a tool call.
2. `sandbox_start` with a `name` and the `packageIds` starts a new sandbox with demo data and those packages. Demo data is the default; choose `LIVE_SETTINGS_WITH_DEMO_PEOPLE` without packages to use the built-in build and copy allowed settings. Each package's demo part runs once here, after its migrations, so its screens open with the rows it wrote. If the slot is busy, the refusal names the running run; pass it as `replaceRunId` to replace exactly that run.
3. `sandbox_update` swaps the running sandbox's build for new packages and keeps its data; only new migrations run, and no package's demo part does.
4. `sandbox_reset` erases the sandbox's data and starts it again with its stored starting-data choice and build, for example after you changed a migration it already applied; every package's demo part runs again, so changes to its sample rows are gone. A live-settings sandbox takes a fresh copy of the allowed settings and adds new demo people.
5. `sandbox_status` shows the build, the run's state and the migrations the sandbox applied, with what to do next.
6. `sandbox_request_review` asks the owner to review the ready sandbox. You can't approve or release it yourself.

`sandbox_stop` stops a run and keeps its data. A run nobody uses for two hours stops, and a stopped sandbox nobody uses for a week is deleted.
