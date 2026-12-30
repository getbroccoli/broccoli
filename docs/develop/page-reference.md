---
sidebar_position: 7
description: Every part, event, action and condition you can use in a page built as data, with their props and limits.
---

# Page reference

Everything a page can use when you [build it without React](custom-pages.md). It describes the newest Broccoli. The guide at `/api/module-guide` on your own Broccoli matches the version you run, and says which version added what.

Pages are drawn with an open-source library, [json-render](#what-comes-from-json-render).

## The page

An app page is one entry in your module's `appPages`:

- `path`: its address, such as `/spaces` or `/spaces/:space`. It has one to five parts, in lowercase letters, digits and dashes, and the first can't be a param. No other page may use the same one.
- `frame`: always `"app"`, the main layout with its menu.
- `menu`: its entry in the left menu. Leave it out for a page people reach another way. A path with params can't have one.
  - `label` and `position`: the text, and where it sits. Lower positions come first.
  - `icon`: `kanban`, `list-checks`, `folder`, `briefcase`, `calendar`, `clock`, `receipt`, `package`, `truck`, `laptop`, `ticket`, `bug`, `book`, `lightbulb`, `target`, `buildings`, `wrench`, `chat`, `chart` or `flag`.
  - `requiresProfile`: one of your module's profiles. Only its holders, Admins and Owners see the entry, but others can still open the address.
- `params`: which record each param in the path stands for.
  - `recordType`: the kind of record.
  - `field`: a filterable text field to find it by. Without it, the param is the record's id.
  - `many: true`: up to 100 ids, separated by commas.
- `catalog`: the web SDK versions the page works with, such as `^0.1.50`.
- `spec`: the page's contents.

If the viewer can't see the record in the address, Broccoli shows that the page wasn't found.

## Elements

`spec` has a `root`, the name of the outermost element, and `elements`, all of them by name. An element has:

- `type`: one of the components below.
- `props`: its settings.
- `children`: the names of the elements inside it, in order.
- `slots`: the names of elements in special places, such as `actions`.
- `on`: what to do for each event.
- `visible`: when to show it.
- `repeat`: show its children once per item of a list in state, as `{ statePath, key }`. `key` names a field that tells items apart, and is optional.

## State

State is the page's memory while it's open. A path such as `/give/form/holder` names one place in it.

- `{ $state: "/path" }` reads a value. Use it for texts, record ids, filter values, and the params of `call` and `navigate`.
- `{ $bindState: "/path" }` ties a component to a path, so it reads and writes there.
- `{ $item: "title" }` reads a field of the current item inside a `repeat`, and `{ $index: true }` its number, from 0.

Broccoli fills some paths, and a page can't write to them:

- `/route/<param>`: a param from the address, as text. If it stands for a record, it holds `id` and `title`, so the id is at `/route/space/id`. With `many`, it's a list of those.
- `/me`: the employee id of the person looking at the page.
- `/run` and `/steps`: what a process page is about, and what earlier steps were given.

### How state works

If you know React: state isn't in `useState`. It's a small store, one plain object in the browser's memory, that comes from [json-render](#what-comes-from-json-render). Broccoli makes a new one each time a page opens, and React listens to it.

Take a list with `bulkSelection: { $bindState: "/picked" }`:

1. Laura ticks B1.
2. The list writes the ticked ids to `/picked` in the store.
3. The store tells React that something changed, and React draws the page again.
4. The list gets the new value of `/picked` and shows the tick. Anything else that reads `/picked` gets it too.

Broccoli doesn't save state on the server, in the address or in the browser's storage, so a refresh clears it. To keep something, save it to a record or send it with `call`.

## Conditions

`visible` takes one condition, or a list that must all be true. For example:

- `{ $state: "/give/form/holder" }`: a person is chosen.
- `{ $state: "/picked/0" }`: at least one row is ticked.
- `{ $or: [{ $state: "/form/kind", eq: "van" }, { $state: "/form/kind", eq: "car" }] }`: the kind is a van or a car.

How they work:

- With only a path, it shows once there is a value other than `false`, 0 or an empty text. An empty list counts as a value, so check its first item, as in `/picked/0`.
- `eq` and `neq` compare with a value; `gt`, `gte`, `lt` and `lte` compare numbers. Use one per condition.
- `not: true` turns the condition round.
- `$and` and `$or` group conditions.

To show a button by a person's rights or a record's field, use its `requires` and `shownWhen` instead.

## Layout

### Page

The outermost element.

- `title`, and an optional `subtitle`.
- `titleField`: a text field that people edit as the page's title. A form on the page must list it too.
- Slot `actions`: buttons and menus beside the title.
- Slot `side`: a column beside the page. On a phone it goes above the rest.

### Section

A group of elements, with an optional `title`.

### Tabs and Tab

Put `Tab` elements inside one `Tabs`. A page can have one `Tabs`, with at least two tabs. The open tab is kept in the address.

- `label`: up to 40 characters.
- `count: true`: show how many rows the tab's first list has.
- `hideWhenEmpty: true`: hide the tab when that list is empty.
- `page`: another page of your module, such as `"/all-jobs"`. The tab holds nothing itself and opens the tab with the same label on that page. Give both pages the same tabs, so people move between them as if they were one. Your menu entry stays highlighted on both.
- `requiresProfile`: with `page`, one of your module's profiles. Only its holders, Admins and Owners see the tab, but others can still open the address.

### Dialog

A form over the page. It has its own **Cancel**, and closes after a successful `call`.

- `title`.
- `open`: the state path that opens it when `true`.
- `form`: the state path its form writes to. Closing the dialog puts it back as it was.
- Slot `actions`: its buttons.

### Text and Note

- `Text` shows a paragraph, its `text`.
- `Note` shows a line with an information icon. Its `text` can have up to 500 characters.

## Lists

### RecordList

A table of the records the viewer may see.

What it shows:

- `recordType` and `columns`: the kind of record, and the fields to show.
- `filter`: up to 20 conditions, all of which must match. Each has a `field` and one of:
  - `equals`, `in` or `notIn`.
  - `isEmpty`: `true` or `false`.
  - `contains`: part of a text.
  - `from`, `to` or both: a range of numbers, amounts or dates. A date can be `"$today"`, the day in London; an app page left open past midnight moves to the new day by itself; a page in a process does not.
  - `isMe: true`: the person looking at the page.
- `order`: `{ field, direction }`, with `"ASC"` or `"DESC"`.
- `empty`: the text for a list with no rows, up to 80 characters.
- `fold`: `{ title }`, to start folded under a title.

What people can change about the view:

- `views`: two to six named views. Each has a `name` and its own `filter`, `order` or `columns`.
- `toolbar: true`: let people sort and filter, and turn on the list's `optionalColumns`.
- `filterBar: true`: let people only filter and search. Sorting then also needs `views`.
- `optionalColumns`: more columns people can turn on.

The filter bar leaves out a field that the list's own `filter` holds to one value. Labels stay, as a record can carry several.

Only one list on a page can have `views`, `filterBar` or `toolbar`.

Picking a row:

- Event `select` runs when someone picks a row, usually to open its page.
- `selection`: the state path that gets the row's id.
- `selectionField`: use this field's value instead of the id.
- When `select` runs `navigate`, each row's first column and title are links to that page, so people can open it in a new tab.

Ticking rows:

- `bulkSelection`: the state path that gets the ids of ticked rows.
- Slot `bulkActions`: buttons and menus that show while rows are ticked. A successful `call` clears the ticks.
- `bulkSetFields`: up to eight fields people can set on every ticked row. They must be choice, person, date, checkbox or link fields that people can save, as below.
- `checkField`: show a checkbox field at the start of each row. To make it editable, add `checkState`, a state path that gets `{ id, value }`, and the event `check`. A list can't have this and `bulkSelection`.

Editing in the table:

- Bind event `change` to `saveField`, and people edit choice, person, people, labels, date and checkbox cells in place. If rows can be picked, the first column stays read-only.
- The record type must have a storage and list these fields in `editableFields`. Custom fields don't need listing.

Slot `actions` holds buttons and menus above the list. With `importButton: true` (`^0.1.102`), people who may import the records also get a primary "Import a spreadsheet" button there, in place of Import in the "…" menu; make the buttons beside it `secondary`. Slot `menu` holds buttons shown as items of the list's own "…" menu, after Import.

### TaskList

The viewer's own open tasks, soonest first. It has no props.

## One record

These all take `recordType` and `recordId`. On a page such as `/spaces/:space`, the id is `{ $state: "/route/space/id" }`.

- `RecordDetail`: several `fields`, each under its label.
- `Field`: one `field` under its label.
- `Status`: a choice `field` as a badge.
- `Markdown`: a Markdown `field` as formatted text.
- `Progress`: a bar from two number fields, `done` and `total`. It's hidden while the total is 0.
- `Attachments`: the record's files. `preview` is `"sheet"` to open a file over the page, or `"side"` to open it beside the list.
- `Labels`: the record's labels.
- `History`: who changed what, and when.

The record type must turn on attachments and labels before you use them. To show who created a record, use the field name `createdBy` in `RecordList`, `RecordDetail` or `Field`.

If admins can add custom fields to the record type, put `custom.*` in the `fields` of a `RecordDetail` or a `RecordForm`. It stands for every field they added in Settings, in their order. Without it, those fields never show on your page. From web SDK 0.1.67.

## Forms

### RecordForm

Inputs for a record's fields. You don't choose the inputs: each field's kind decides.

- A text, number or money field gets a box to type in.
- A date gets a date picker, and a checkbox a checkbox.
- A choice gets its options.
- A person or people field gets a people picker.
- A link gets a search for the other record. Forms and bulk edits leave out records the linked type marks closed with `closedWhen`. A form still shows the current link when the search is empty. List filters include closed records.
- A Markdown field gets an editor.

Labels, and fields with both a date and a time, can't be in a form. Use the `Labels` and `Field` components for those.

Props:

- `recordType` and `fields`.
- `recordId`: the record to edit. Leave it out for a blank form.
- `state`: the state path it writes to. Each field goes to `<state>/<field>`.
- `hints`: a line of help per field, up to 120 characters each. `custom.*` takes none.
- `createsMissing` (`^0.1.102`): link fields whose picker offers **Add “typed name”** when no record has that name, to a viewer who may create the linked type. The record is created at once with its title alone, so the type must need nothing else.
- `images`: `false` keeps images out of a Markdown field. An image joins the record's attachments, which everyone who reads the record sees, so set it for a field some of them may not read. From web SDK 0.1.63.
- `save`: `"as_you_go"` or `"on_button"`.

There are three ways to save:

- **As people edit.** Set `recordId` and bind `change` to `saveField`. Each field saves by itself, and the module needs no code for it. The record type must have a storage and list the fields in `editableFields`.
- **With Save and Cancel.** Set `save: "on_button"` and bind `save` to `call`.
- **In a dialog.** Bind nothing. The dialog's button sends the values with `createRecord` or `call`.

If saving a field needs code of your own, bind `change` to `call`. That form can hold only one field.

### InputForm

Inputs that don't belong to a record.

- `state`: the state path it writes to.
- `inputs`: one to 20, each with:
  - `name`: letters and digits, starting with a letter.
  - `label`.
  - `kind`: `text` (up to 200 characters), `email`, `long_text` (up to 4,000), `date` or `month`.
  - `hint` and `required`, both optional.

## Buttons

### Button

Event `press` runs its action.

- `label`.
- `variant`: `primary`, `secondary` or `destructive`.
- `icon`: the name of a [Phosphor icon](https://phosphoricons.com), such as `Check`.
- `requires`: show it only to people with this right:
  - `{ recordType, access: "create" }`.
  - `{ recordType, recordId, access: "update" }`, or `"delete"`.
- `shownWhen`: `{ recordType, recordId, field, values }`, to show it only while the record's choice or link field has one of these values.

### Menu

A **…** menu of buttons. It goes in the `actions` slot of a page or list, or in `bulkActions`. A menu can hold other menus, one level deep. Those need a `label`, and can have an `icon`.

### RecordColour

The menu item **Set colour**, for one record. Put it in a `Menu`, not in a menu inside a menu. People who may update the record pick one of the label colours, or None. Everyone who sees the record gets the colour as a dot before its name, in its list and wherever another record links to it. From web SDK 0.1.99.

- `recordType` and `recordId`.
- `icon`: optional, drawn before the label.

The record type must set `colour: true`.

## Actions

An event runs one action, written as `{ action, params }`.

- `call`: run one of your page actions on the server.
  - `name`: its full name, such as `acme.parking.giveSpaces`.
  - `values`: what to send.
  - `then`: `{ navigate: { page, params } }`, to open a page afterwards. Without it, the page shows the new data. A param can be `{ $result: "key" }`, a value the action returned.
- `createRecord`: add a record. The record type must declare a `create`, and the module needs no page action. From web SDK 0.1.90.
  - `recordType`: the type to add.
  - `values`: the form's state path, or each field by name. Only fields the type's `create` names.
  - `then`: as for `call`. `$result` reads `id` or a field of the new record.
- `navigate`: open another page of your module. `page` is its path as you declared it, and `params` fills in the rest.
- `saveField`: save the field that changed. Only for the `change` event of a form or list. It has no params.
- `setState`: write `value` to `statePath`.
- `pushState`: add `value` to the list at `statePath`. `clearStatePath` empties another path afterwards.
- `removeState`: remove the item at `index` from the list at `statePath`.
- `validateForm`: accepted, but the parts on this page don't need it. The server checks what `call` sends, and the page marks the fields to fix.
- `result`: answer a process step with a `code`, such as `confirmed`.

For example, this list opens the page of the space someone picks:

```ts
props: {
  // …
  selection: { $bindState: "/open" },
  selectionField: "label",
},
on: {
  select: {
    action: "navigate",
    params: { page: "/spaces/:space", params: { space: { $state: "/open" } } },
  },
},
```

## Page actions

`call` runs one of the functions in your module's `pageActions`. Each has:

- A name that starts with your module's id, such as `acme.parking.giveSpaces`.
- `params`: a Zod schema for the values it takes. Give a limit a message, such as `z.string().max(40, "Name can have at most 40 characters.")`: Broccoli shows it at the field.
- `run(ctx, tx, params)`: the work, as the person who pressed the button. It checks their rights, and writes only through `tx`.
- `shownWhen`: optional, `{ recordType, recordIdParam, field, values }`. `recordIdParam` names the param that holds the record's id. Broccoli refuses the call unless the record's field has one of the values. Give the button a matching `shownWhen`.

`run` can return up to 20 values: texts of up to 200 characters, numbers, booleans or `null`. If one is called `message`, Broccoli shows it to the person. To refuse, throw an `ApplicationError` with the code `NOT_FOUND`, `CONFLICT`, `INVALID_INPUT` or `FORBIDDEN`. Nothing is saved.

## Pages in a process

A step of a process can show a page too, built from the same parts. [confirmSpace.ts](https://github.com/getbroccoli/broccoli/blob/main/packages/create-module/template/src/confirmSpace.ts) has one. The differences:

- It has no address of its own, so it can't use `Dialog`, `call`, `navigate` or `saveField`.
- Its buttons use `result` to answer the step.
- Its forms can edit only person and Markdown fields, and the text field named in `titleField`.
- Its lists can't use `selectionField`.

## Limits and checks

- A page has at most 100 elements, nested at most eight deep.
- Broccoli checks every page when it starts. If one has a mistake, the module doesn't start, and the error names the page and the element.
- To check a page in your own tests, use `parsePageSpec(spec, { kind: "app" })` from `@getbroccoli/web-sdk/pages`. It returns `{ spec, problem }`, and `problem` is `null` when the page is valid. Only the start checks the page against your record types.

The [page catalog](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/src/pages/pageCatalog.ts) in the source has the exact types.

## What comes from json-render

[json-render](https://json-render.dev/docs) is an open-source library that draws a React page from JSON. Broccoli uses these parts of it:

- **The shape of a page**: `root` and `elements`, each with a `type`, `props` and `children`. See its [specs](https://json-render.dev/docs/specs).
- **State**: the store, and `$state`, `$bindState`, `$item` and `$index`. See its [data binding](https://json-render.dev/docs/data-binding).
- **Conditions**: what `visible` accepts. See its [visibility](https://json-render.dev/docs/visibility).
- **State actions**: `setState`, `pushState`, `removeState` and `validateForm`.
- **Drawing**: it goes through the elements, fills in values from state and draws the React component for each `type`.

Broccoli adds the rest:

- Every component on this page, such as `RecordList` and `Dialog`, with its props and events.
- The actions `call`, `navigate`, `saveField` and `result`.
- `/route`, `/me`, `/run` and `/steps` in state.
- The checks on your page when the module starts, and people's rights to see and change records.

So its documentation helps with state and conditions, but not everything in it works here. Broccoli refuses a page that uses:

- a component or action that isn't on this page
- computed values (`$computed`)
- watchers (`watch`)

You don't install json-render. The web SDK and Broccoli bring the version they need.
