# QA: module packages

A manual check that the example Fleet module builds into one package file, and that building it changes nothing in an ordinary Broccoli. The package format is in the [Fleet README](../../packages/module-fleet/README.md#module-package).

## Build the package

- [ ] `pnpm --filter @broccoli/module-fleet package` ends with one line: the path of `packages/module-fleet/dist/broccoli-module.tgz` and `sha256:` with 64 lowercase hex characters.
- [ ] `sha256sum packages/module-fleet/dist/broccoli-module.tgz` prints the same hex digest.
- [ ] Running the command again writes the same file again; `ls packages/module-fleet/dist` shows one `.tgz`.

## Inspect the archive

- [ ] `tar -tzf packages/module-fleet/dist/broccoli-module.tgz` lists only `broccoli-module.json`, `server/`, `web/` and `drizzle/` at the root, with no wrapper folder.
- [ ] `tar -xzOf packages/module-fleet/dist/broccoli-module.tgz broccoli-module.json` shows id `acme.fleet`, version `0.1.0`, `sdk` and `webSdk` `^0.1.0`, an empty `dependsOn`, and the entries `server/index.mjs` and `web/index.js`.
- [ ] `server/index.mjs` and `web/index.js` are JavaScript, not TypeScript, and import `@broccoli/sdk`, `@broccoli/web-sdk` or `zod` by name instead of containing them.
- [ ] `drizzle/meta/_journal.json` lists each of the `drizzle/*.sql` files in the archive.

## An ordinary Broccoli

Build the image or run `pnpm build` after building the package, then start the stack on a fresh database as in [QA setup](setup.md).

- [ ] Setup runs to Today as the demo's owner, and the app menu has Time off and no Dispatch.
- [ ] Time off opens and books a day off for the demo's owner.
- [ ] Settings' Areas menu has Time off, and the API's log names no `acme.fleet` module or `__fleet_migrations` journal.
