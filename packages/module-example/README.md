# @getbroccoli/module-example

A test-only module for the record port, permission profiles, manual pages and actions, assigned page tasks and public links. Server tests can compose `exampleModule` and `exampleMigrations` directly. The ordinary server and web app omit them.

## Module package

Run `pnpm --filter @getbroccoli/module-example package` from the workspace. It uses GNU tar and prints the path to `packages/module-example/dist/broccoli-module.tgz` followed by its SHA-256 digest. The same sources give the same digest.

The archive has these entries.

- `broccoli-module.json` with module ID `acme.example` and the SDK ranges and entry paths.
- `server/index.mjs`, which exports `{ definition, migrations }` as its default.
- `web/index.js` and its lazy page chunk for the **Example module** entry at `/example`.
- `web/styles.css`, scoped to `acmeexample:` utilities.
- `drizzle/meta/_journal.json` and its listed SQL files, applied to the `drizzle.__example_migrations` journal.

[Module package QA](../../docs/qa/module-packages.md) runs the archive through the stock image. [Module records QA](../../docs/qa/module-records.md) seeds sample data for the manual process and record checks.
