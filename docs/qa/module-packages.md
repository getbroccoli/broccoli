# QA: module packages

A manual check that the example Fleet module builds into one package file, and that building it changes nothing in an ordinary Broccoli. The package format is in the [Fleet README](../../packages/module-fleet/README.md#module-package).

## Build the package

- [ ] `pnpm --filter @broccoli/module-fleet package` ends with one line: the path of `packages/module-fleet/dist/broccoli-module.tgz` and `sha256:` with 64 lowercase hex characters.
- [ ] `sha256sum packages/module-fleet/dist/broccoli-module.tgz` prints the same hex digest.
- [ ] Running the package command again, with no source changed, ends with the same line.

## Inspect the archive

- [ ] `tar -tzf packages/module-fleet/dist/broccoli-module.tgz` lists only `broccoli-module.json`, `server/`, `web/` and `drizzle/` at the root, with no wrapper folder.
- [ ] `tar -xzOf packages/module-fleet/dist/broccoli-module.tgz broccoli-module.json` shows id `acme.fleet`, version `0.1.0`, `sdk` `^0.1.0`, `webSdk` `^0.1.4`, an empty `dependsOn`, and the entries `server/index.mjs` and `web/index.js`.
- [ ] `server/index.mjs` is JavaScript that imports `@broccoli/sdk/…` and `zod` by name, and `web/index.js` is JavaScript that imports `@broccoli/web-sdk/module` by name, instead of containing them.
- [ ] Under `drizzle/` the archive holds only `meta/_journal.json` and one `.sql` file per journal entry, none missing.

## An ordinary Broccoli

After building the package, run `HOST_WEB_PORT=0 docker compose -p package-qa up --build`, which builds and runs the image on a fresh database of its own, and open the address `docker compose -p package-qa port broccoli 3000` prints. Afterwards, `docker compose -p package-qa down --volumes` removes it. Hold setup as in [QA setup](setup.md) and explore the demo.

- [ ] Setup runs to Today as the demo's owner, and the app menu has Time off and no Dispatch.
- [ ] Time off opens and books a day off for the demo's owner.
- [ ] Settings' Areas menu has Time off.
- [ ] `docker compose -p package-qa exec postgres psql -U broccoli -c "select to_regclass('drizzle.__fleet_migrations')"` prints an empty value: no Fleet migration ran.

## The module guide

On a built server or the Compose image, with the SDK versions from `packages/sdk/package.json` and `packages/web-sdk/package.json`:

- [ ] `curl -i <address>/api/module-guide`, without signing in, answers 200 with `text/markdown`, `Cache-Control: no-store`, and a guide that names `@broccoli/sdk <SDK version>` and `@broccoli/web-sdk <web SDK version>` and holds no `{{`.
- [ ] A connected agent, even one with read access only, gets the same text from its `sandbox_module_guide` tool, and its instructions name that tool.
- [ ] Following the guide in a checkout without `packages/module-fleet`, and without its dev dependency in `packages/server/package.json`, builds the example module into a package that passes the guide's own checks.
