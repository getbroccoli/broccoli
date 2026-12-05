# @broccoli/module-fleet

An example optional module with its own tables: trucks and the jobs they drive. It offers its records through the record port, so tests and QA list and read them through Broccoli's generic record queries. Only tests compose it; no build ships it.

## Module package

`pnpm --filter @broccoli/module-fleet package` builds the module into one upload-ready file, `dist/broccoli-module.tgz`, and prints its path and digest, `sha256:` and the lowercase hex SHA-256 of the file's bytes. The same sources give the same bytes, so the digest names the build; the command needs GNU tar as `tar`. Building a package changes nothing in a running Broccoli.

The file is a gzip-compressed tar with these entries at its root:

- `broccoli-module.json`, the manifest, copied from this folder.
- `server/index.mjs`, the built server code. Its default export is `{ definition, migrations }`: the module's definition and its migration journal, whose folder is the package's `drizzle/`.
- `web/index.js`, the built web code. Its default export is the module's `defineWebModule` value.
- `drizzle/`, the module's migration journal, `meta/_journal.json`, and the SQL files it lists.

The built code imports `@broccoli/sdk`, `@broccoli/web-sdk` and `zod` without bundling them, so it shares Broccoli's own copies.

The manifest describes the module without running its code:

```json
{
  "id": "acme.fleet",
  "version": "0.1.0",
  "sdk": "^0.1.0",
  "webSdk": "^0.1.4",
  "dependsOn": [],
  "server": "server/index.mjs",
  "web": "web/index.js"
}
```

- `id` and `version` are the module's. The server definition reads `id`, `version`, `sdk` and `dependsOn` from the manifest; the web definition reads `id`, and `webSdk` as its `webSdkRange`.
- `sdk` and `webSdk` are the SDK and web SDK versions the module accepts, as semver ranges.
- `dependsOn` lists the IDs of the modules it needs, not its npm packages.
- `server` and `web` are the entries' paths inside the package.
