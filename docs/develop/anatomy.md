---
sidebar_position: 3
description: The files of a module, what each one is for, and what ends up in its package.
---

# What's in a module

This is the starter project that `npm create @getbroccoli/module` makes, shortened to the parts every module has:

```text
parking/
├── broccoli-module.json   the module's name, version and needs
├── package.json
├── package.sh             builds the package
├── drizzle/               SQL files that create the tables
├── src/
│   ├── index.ts           lists everything the module adds
│   ├── demo.ts            sample rows for previews
│   └── …                  one file per table, page, action, process or email
└── web/
    ├── index.ts           React screens, if there are any
    └── styles.css
```

You can browse the [whole starter on GitHub](https://github.com/getbroccoli/broccoli/tree/main/packages/create-module/template). Its README says what the main files do.

## The manifest

`broccoli-module.json` tells Broccoli what the module is before running any of its code:

```json
{
  "id": "acme.parking",
  "version": "0.1.0",
  "sdk": "^0.1.64",
  "webSdk": "^0.1.26",
  "dependsOn": [],
  "server": "server/index.mjs",
  "web": "web/index.js",
  "migrations": {
    "formatVersion": 1,
    "journal": { "root": "drizzle", "table": "__parking_migrations" }
  }
}
```

- `id` is the module's name for good. Start it with your company's name.
- `version` goes up with every build you upload.
- `sdk` and `webSdk` are the SDK versions it works with. Yours show the versions you created the project with.
- `dependsOn` lists other modules it needs.
- The rest says where to find things in the package.

## The server entry

`src/index.ts` is the module's table of contents. Each line adds one kind of thing, and the code for it lives in a file of its own:

```ts
export const parkingModule = defineModule({
  id: manifest.id,
  // …
  create: ({ orm, employees, records, logger }: ParkingDependencies): ModuleContribution => ({
    // …
    grants: parkingGrants,
    appPages: [...spacesPages, rulesPage],
    // …
    processes: [confirmSpaceProcess],
    // …
    parts: { demo: parkingDemo, agentTools: spacesAgentTool(orm) },
  }),
});
```

`create` receives the parts of Broccoli the module uses, such as `employees` to look people up. It returns what the module adds. [How the parts work together](concepts.md) explains each one.

## The tables

`drizzle/` holds **migrations**, SQL files that create your tables. Broccoli runs each one once, in the order listed in `drizzle/meta/_journal.json`. Later you add new files for new tables or columns, and never change one that has already run.

## The web folder

`web/index.ts` is nearly empty in the starter, because its pages are data on the server. You add to it when you want React: a page of your own, or a card or tab on one of Broccoli's pages.

## Demo data

`src/demo.ts` fills a preview with sample rows, so pages open with something on them. It also fills Broccoli's demo company, if someone starts one. The starter adds three parking spaces and two bookings.

## The package

`pnpm package` puts what Broccoli needs into one file, `dist/broccoli-module.tgz`:

- the manifest;
- the built server and web code;
- the migrations.

Your TypeScript source isn't in it, so keep the project folder, ideally in Git. For what else a package may hold, see "The package" in [the module guide](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/moduleGuide.md).
