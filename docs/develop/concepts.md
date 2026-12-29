---
sidebar_position: 4
description: Follow one parking space from a click to an email, and meet every main part of a module on the way.
---

# How the parts work together

Laura looks after the office. She gives parking space B1 to Sophie, and Sophie is asked to confirm it. If something is wrong with the space, Laura gets an email.

That small story uses most parts of a module, and you'll meet the others on the way. The code is from the [starter project](https://github.com/getbroccoli/broccoli/tree/main/packages/create-module/template/src), shortened where you see `…`.

## Record type: what a space is

A **record type** describes one kind of thing your module keeps. A parking space has a label, a description, a holder, and the person who assigned it:

```ts
const PARKING_SPACE_FIELDS: FieldDescription[] = [
  {
    name: "label",
    label: "Label",
    kind: "text",
    required: true,
    maxLength: 40,
    filterable: true,
    sortable: true,
  },
  { name: "description", label: "Description", kind: "markdown", maxLength: 4000 },
  { name: "holder", label: "Holder", kind: "person", filterable: true, groupable: true },
  { name: "assignedBy", label: "Assigned by", kind: "person" },
];
```

From these fields Broccoli builds lists, filters and forms. Because `holder` is a `person`, its form shows a people picker. A label over 40 characters is refused wherever someone saves it. The same file connects each field to a column. That declaration supplies the list, the checked read by id and, where asked, the total and groups. A subject column says who the record is about.

[parkingRecordType.ts](https://github.com/getbroccoli/broccoli/blob/main/packages/create-module/template/src/parkingRecordType.ts)

Suppose you add a filterable `status` choice to a space. Put `closedWhen: { field: "status", values: ["retired"] }` on its port to keep retired spaces out of link pickers. Use option ids from that field. A space with no status stays available. Existing links still show the space, and you can still find it in lists and filters.

## Permissions: who may see and change it

A **grant** lets a group of people do something with a kind of record. This one lets every employee read every space:

```ts
{
  profile: "EMPLOYEE",
  key: "acme.parking.space.read.all",
  object: PARKING_SPACE,
  actions: ["read"],
  scope: "all",
},
```

Admins and the owner can change spaces without a grant of their own. So Sophie can see who has B1, but only someone like Laura can give it away.

[index.ts](https://github.com/getbroccoli/broccoli/blob/main/packages/create-module/template/src/index.ts)

## Page: where Laura works

An **app page** has an address and, if you like, a menu entry. You describe it as data, and Broccoli draws it:

```ts
spaces: {
  type: "RecordList",
  props: {
    recordType: PARKING_SPACE_TYPE,
    columns: ["label", "holder"],
    order: { field: "label", direction: "ASC" },
    empty: "No parking spaces to show.",
    // …
  },
  // …
},
```

Laura opens B1 from this list. Its own page has a form with the holder field. She picks Sophie, and Broccoli saves the change, checks that Laura may make it, and adds it to the space's history. The module has no code for any of that. [Build a page without React](custom-pages.md) makes another page step by step.

[spacesPages.ts](https://github.com/getbroccoli/broccoli/blob/main/packages/create-module/template/src/spacesPages.ts)

## Page action: when a button does something

Saving a field and adding a record are built in. **New space** opens a dialog, and its **Add space** button creates the space. The record type says which fields a person fills in, and Broccoli checks them, saves the space and adds it to the history:

```ts
create: { fields: ["label"] },
```

For anything else, a button calls a **page action**, a function on the server. **Book for today** on a space's page calls this one:

```ts
"acme.parking.bookSpace": {
  params: BOOK_SPACE_PARAMS,
  run: async (ctx, tx, { spaceId }) => {
    await requireRight(ctx, PARKING_SPACE, "read", "You can't book parking spaces.");
    const [space] = await spacesByIds(tx, [spaceId]);
    // …
    await ormOf(tx)
      .insert(parkingBookings)
      .values({ label: bookingTitle(space.label, day), spaceId, bookerId: booker, day });
    // …
    return { message: `Space “${space.label}” booked for today` };
  },
}
```

- `ctx` is the person who pressed the button. The action checks their rights itself, first.
- `tx` is the database transaction. If the action fails, nothing is saved.

[bookSpace.ts](https://github.com/getbroccoli/broccoli/blob/main/packages/create-module/template/src/bookSpace.ts)

## Event: B1 has a new holder

A **domain event** says that something happened. When the holder is saved, the module publishes one:

```ts
if (holder && rules?.askToConfirm) tx.publish("acme.parking.space_assigned", { spaceId });
```

It goes out only once the change is safely saved. The code that saves the holder doesn't know what happens next, so you can add more later without touching it.

`askToConfirm` is an admin-only setting on the starter's own **Parking rules** page. It's on to begin with.

[parkingRecordType.ts](https://github.com/getbroccoli/broccoli/blob/main/packages/create-module/template/src/parkingRecordType.ts)

## Process and task: ask Sophie

A **process** is a list of steps. This one starts with the event, and its first step shows a page to the holder:

```ts
trigger: { kind: "on_event", event: "acme.parking.space_assigned" },
subject: { recordType: PARKING_SPACE_TYPE },
steps: [
  {
    key: "confirm",
    kind: "page",
    page: "confirm-space",
    assignee: { kind: "record_employee", field: "holder" },
    results: ["confirmed", "problem"],
  },
  // …
],
```

A page given to a person becomes a **task** in Broccoli, so Sophie finds it with her other tasks. **Open page** takes her to it:

<!-- @screenshot {"output":"confirm-task.png","description":"Sophie Turner's Your parking space task for B1, with Confirm and Report a problem."} -->

![Sophie's task, Your parking space, with the buttons Confirm and Report a problem](img/confirm-task.png)

The process waits until she answers, whether that takes a minute or a week.

[confirmSpace.ts](https://github.com/getbroccoli/broccoli/blob/main/packages/create-module/template/src/confirmSpace.ts)

## Email: tell Laura

If Sophie chooses **Report a problem**, the next step emails whoever assigned the space. The module supplies the words:

```ts
render: ({ holderName, label }) => ({
  subject: `${holderName} reported a problem with parking space ${label}`,
  blocks: [{ type: "paragraph", text: `${holderName} can't use parking space ${label}.` }],
  // …
}),
```

Broccoli adds the layout and delivers it. The part left out here is the `action`: the button that opens the space. In a preview no email leaves Broccoli; it's kept for you or your agent to read.

[spaceProblemEmail.ts](https://github.com/getbroccoli/broccoli/blob/main/packages/create-module/template/src/spaceProblemEmail.ts)

## Agent tool: ask instead of looking

People can connect their own agent to Broccoli. An **agent tool** is something your module lets that agent do:

```ts
const LIST_SPACES = {
  title: "List parking spaces",
  description: "Every parking space with its holder's employee id, or null when it is free.",
  // …
  annotations: { readOnlyHint: true },
};
```

Now anyone can ask their agent "which parking spaces are free?". The tool runs as that person and checks what they may see, just as a page does.

[spacesAgentTool.ts](https://github.com/getbroccoli/broccoli/blob/main/packages/create-module/template/src/spacesAgentTool.ts)

## More parts

Modules can also ask a manager to approve something, attach files, use labels, number their records and add React screens. The [module guide](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/moduleGuide.md) covers those, and the [SDK reference](sdk-reference.md) shows where each one lives.

Next: [build a page without React](custom-pages.md).
