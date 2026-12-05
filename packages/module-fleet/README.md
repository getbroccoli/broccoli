# @broccoli/module-fleet

An example optional module with its own tables: trucks and the jobs they drive. It offers its records through the record port, so tests and QA list and read them through Broccoli's generic record queries. Only tests compose it; no build ships it.

## Module package

`pnpm --filter @broccoli/module-fleet package` builds the module into one upload-ready file, `dist/broccoli-module.tgz`, and prints its path and digest, `sha256:` and the lowercase hex SHA-256 of the file's bytes. The same sources give the same bytes, so the digest names the build; the command needs GNU tar as `tar`. Building a package changes nothing in a running Broccoli.

The file is a gzip-compressed tar with these entries at its root:

- `broccoli-module.json`, the manifest, copied from this folder.
- `server/index.mjs`, the built server code. Its default export is `{ definition, migrations }`: the module's definition and its migration journal, whose folder is the package's `drizzle/`.
- `web/index.js`, the built web code. Its default export is the module's `defineWebModule` value: a **Fleet** entry in the app menu that opens the trucks page, `/fleet`, whose code is the chunk `web/FleetPage-<hash>.js` beside it.
- `web/styles.css`, the module stylesheet: only the utilities Fleet's screens use, under the prefix `acmefleet:` so they never change the app's classes, built by the Tailwind CLI from `web/styles.css` in this folder against the web SDK's theme. Its only rule for every element is Tailwind's `@layer properties` fallback, which sets `--tw-…` properties alone.
- `drizzle/`, the module's migration journal, `meta/_journal.json`, and the SQL files it lists.

The built server code imports `@broccoli/sdk` and `zod`, and the web code `react`, `@apollo/client`, `@tanstack/react-router` and `@broccoli/web-sdk`, without bundling them, so they share Broccoli's own copies.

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

### Checks at start

These checks prove that a package is the one Broccoli was given and that it is well formed; they do not contain its code, which runs inside Broccoli's server. Give Broccoli only packages from a source you trust.

Broccoli refuses to start with a module package it is given, naming the package's id, version and digest, unless:

- its bytes match its digest, checked before anything else reads them;
- the file is at most 16 MiB, unpacks to at most 64 MiB, and a start's packages unpack to at most 256 MiB together;
- the archive holds at most 1,000 entries, each a regular file or a directory, with GNU tar headers as `package.sh` writes them;
- every path is relative, at most 100 bytes and 16 segments, made of letters, digits, `_`, `-` and `.` (no segment starts with `.`), and is `broccoli-module.json` or under `server/`, `web/` or `drizzle/`;
- the manifest is valid JSON of at most 64 KiB, its `server` and `web` name files in the package, `server` ends in `.mjs`, and `web` is a `.js` file under `web/`;
- its `webSdk` range includes the server's web SDK version;
- its `id` and `version` are the ones Broccoli was given;
- the server entry's default export has a definition whose `id`, `version`, `sdkRange` and `dependsOn` equal the manifest's, and migrations, if any, whose folder is inside the package.

Broccoli serves the package's `.js` and `.css` files under `web/`, and nothing else from it, at `/module-packages/<digest hex>/<path>`, and the web app loads the web entry and its stylesheet before it starts; it refuses a web entry whose module has another id.

The module then passes the checks every module passes, which name the module only: a free id, a matching SDK range, its dependencies without a cycle, and a journal table that is neither core's (`__drizzle_migrations`) nor another module's, as Postgres names it.
