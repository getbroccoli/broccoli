---
sidebar_position: 5
description: Build a page with a list, a dialog, a people picker and a button that does something, all as data, without React.
---

# Build a page without React

You can build a working page without writing any React. You list the parts you want, such as a table, a form or a button, and say what each one does. Broccoli draws them, so your page looks like the rest of the app and works on a phone.

This guide adds a **Free spaces** page to the [parking starter](first-module.md). Laura ticks the spaces nobody holds, picks a person and gives them all of the spaces at once:

<!-- @screenshot {"output":"free-spaces.png","description":"The Free spaces page as an admin on demo data, with two spaces ticked and the Give to someone button."} -->

![The Free spaces page with spaces B1 and B2 ticked and a Give to someone button above the list](img/free-spaces.png)

You need the starter running in a preview. [Build your first module](first-module.md) gets you there.

## 1. Add a page with a list

Create `src/freeSpacesPage.ts`:

```ts
import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import { PARKING_SPACE_TYPE } from "./parkingRecordType";

export const freeSpacesPage: AppPageDeclaration = {
  path: "/free-spaces",
  frame: "app",
  menu: { label: "Free spaces", position: 33, icon: "ticket" },
  catalog: "^0.1.50",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Free spaces", subtitle: "Parking spaces nobody holds" },
        children: ["spaces"],
      },
      spaces: {
        type: "RecordList",
        props: {
          recordType: PARKING_SPACE_TYPE,
          columns: ["label"],
          filter: [{ field: "holder", isEmpty: true }],
          order: { field: "label", direction: "ASC" },
          empty: "Every space has a holder.",
        },
        children: [],
      },
    },
  },
};
```

- `path` is the page's address, and `menu` puts it in the left menu.
- `catalog` is the range of web SDK versions the page works with.
- `spec` is the page itself. Each part, called an **element**, has a name you choose, a `type` and its `props`. `root` names the outermost element, and `children` says what goes inside each one.

Then add the page to `appPages` in `src/index.ts`, and import it at the top:

```ts
appPages: [...spacesPages, rulesPage, freeSpacesPage],
```

That's already a page people can open. The list shows only spaces the viewer may see.

## 2. Let Laura tick spaces

Give the list checkboxes, and a button that shows while something is ticked. Add these two entries to the `spaces` element:

```ts
props: {
  // …
  bulkSelection: { $bindState: "/picked" },
},
slots: { bulkActions: ["give"] },
```

And add the button to `elements`:

```ts
give: {
  type: "Button",
  props: {
    label: "Give to someone",
    variant: "primary",
    requires: { recordType: PARKING_SPACE_TYPE, access: "create" },
  },
  on: { press: { action: "setState", params: { statePath: "/give/open", value: true } } },
  children: [],
},
```

### What `$bindState: "/picked"` does

A page has a memory while it's open, called its **state**. Think of it as one JSON object. `/picked` is the address of a place in it, and you make that name up. You don't have to declare it first.

When Laura ticks B1 and B2, the list writes their ids there:

```json
{ "picked": ["id of B1", "id of B2"] }
```

When she unticks B1, the list writes again:

```json
{ "picked": ["id of B2"] }
```

`$bindState` works both ways: the list writes its ticks to `/picked`, and draws its checkboxes from what is there. Other parts of the page can use the same place. To only read it, they use `$state`:

- `{ $bindState: "/picked" }`: read and write. Use it on the part that people change, here the list.
- `{ $state: "/picked" }`: only read. In step 3, the **Give spaces** button uses it to send the ticked ids to the server.

The state lives in the browser and goes when the page is closed. Nothing is saved until a button sends it to the server. The reference explains [how state works](page-reference.md#how-state-works) underneath.

### What the button does

`on.press` says what happens when someone presses the button. `setState` writes `true` to another place, `/give/open`:

```json
{ "picked": ["id of B1", "id of B2"], "give": { "open": true } }
```

Nothing shows yet. The next step adds a dialog that opens when `/give/open` is `true`.

`requires` hides the button from anyone who can't add spaces. In the starter, that leaves the owner and admins.

## 3. Open a dialog

Add `"giveDialog"` to the page's `children`, after `"spaces"`, then add its elements:

```ts
giveDialog: {
  type: "Dialog",
  props: {
    title: "Give spaces to someone",
    open: { $bindState: "/give/open" },
    form: { $bindState: "/give/form" },
  },
  slots: { actions: ["confirmGive"] },
  children: ["person", "taskNote"],
},
person: {
  type: "RecordForm",
  props: {
    recordType: PARKING_SPACE_TYPE,
    fields: ["holder"],
    state: { $bindState: "/give/form" },
  },
  children: [],
},
taskNote: {
  type: "Note",
  props: { text: "They get a task to confirm each space." },
  visible: { $state: "/give/form/holder" },
  children: [],
},
confirmGive: {
  type: "Button",
  props: { label: "Give spaces", variant: "primary" },
  on: {
    press: {
      action: "call",
      params: {
        name: "acme.parking.giveSpaces",
        values: {
          spaceIds: { $state: "/picked" },
          holder: { $state: "/give/form/holder" },
        },
      },
    },
  },
  children: [],
},
```

<!-- @screenshot {"output":"give-spaces.png","description":"The Give spaces to someone dialog on demo data, with a person chosen and the note about the task showing."} -->

![The Give spaces to someone dialog with a person chosen, a note that they get a task, and the buttons Cancel and Give spaces](img/give-spaces.png)

- You don't choose the people picker. `holder` is a `person` field in the record type, so the form shows one. A date field gets a date picker, and a choice field gets a list of options.
- `visible` shows the note only once `/give/form/holder` has a value.
- `$state` reads from the page's memory, so the button sends the ticked spaces and the chosen person.
- The dialog brings its own **Cancel**, and closes when the call succeeds.

## 4. Do the work on the server

The button calls a **page action**. Create `src/giveSpaces.ts`:

```ts
import { z } from "zod";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";

import { PARKING_SPACE_TYPE } from "./parkingRecordType";

const GIVE_SPACES_PARAMS = z.strictObject({
  spaceIds: z.array(z.uuid()).min(1).max(100),
  holder: z.uuid(),
});

export function giveSpaces(records: Records) {
  return {
    "acme.parking.giveSpaces": {
      params: GIVE_SPACES_PARAMS,
      run: async (ctx, tx, { spaceIds, holder }) => {
        for (const recordId of spaceIds) {
          await records.saveFields(ctx, tx, {
            recordType: PARKING_SPACE_TYPE,
            recordId,
            values: { holder },
          });
        }
        return { message: `Spaces given: ${spaceIds.length}` };
      },
    } satisfies PageActionRegistration<z.infer<typeof GIVE_SPACES_PARAMS>>,
  };
}
```

Then add it to `pageActions` in `src/index.ts`, and import it too:

```ts
pageActions: {
  // …
  ...giveSpaces(records),
},
```

- `params` checks what the page sent before `run` starts. If Laura hasn't picked anyone, the dialog stays open and marks the field.
- `records.saveFields` checks that Laura may change each space, saves it and adds the change to its history. If one space fails, none are saved.
- The `message` you return shows briefly on the page.

Hiding a button doesn't protect anything: a signed-in person can call an action without it. The check has to be on the server. `saveFields` makes it for you, but an action that writes to your tables itself must check first, as [saveRules.ts](https://github.com/getbroccoli/broccoli/blob/main/packages/create-module/template/src/saveRules.ts) does.

## 5. Try it

Raise `version` in `broccoli-module.json` and `package.json`, then build the module and update your preview, as in [Change something](first-module.md#change-something).

The starter has one free space, B1, so add another with **New space** on the **Spaces** page.

Tick both on **Free spaces** and give them to someone. They leave the list. Open one from **Spaces** to see the change in its history.

If a page has a mistake, such as a misspelt field, the module doesn't start. The error names the page and the element to fix.

## More you can do this way

- **Add a record.** Give the record type a `create`, and a button's `createRecord` adds one from a form. **New space** in [spacesPages.ts](https://github.com/getbroccoli/broccoli/blob/main/packages/create-module/template/src/spacesPages.ts) does this.
- **Save without a button.** Bind a form's `change` to `saveField`, and each field saves as people edit it. The page for a single space in [spacesPages.ts](https://github.com/getbroccoli/broccoli/blob/main/packages/create-module/template/src/spacesPages.ts) does this.
- **Edit in the table.** Bind a list's `change` to `saveField`, and people change a choice, person or date in its cell.
- **Give a record its own page.** Use a path such as `/spaces/:space`, and open it with `navigate` when someone picks a row.
- **Offer several views.** Give a list `views`, such as All, Free and Mine, or `toolbar: true` so people filter it themselves.
- **Lay out a bigger page.** Use `Tabs`, `Section` and the page's `side` column.
- **Show more about a record.** Add its files, labels, history or progress with one element each.

The [page reference](page-reference.md) lists every part, with its props and events.

## When you need React

You can combine the parts however you like, but you can't add a new kind of part as data. For a chart, a calendar or something people drag, write that page in React with `@getbroccoli/web-sdk`. The rest of the module can stay as data. The [module guide](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/moduleGuide.md) shows how to add one.

Next: [take a module from preview to live](sandbox-to-live.md).
