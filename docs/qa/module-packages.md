# QA: module packages

A manual check that the example Fleet module builds into one package file, and that building it changes nothing in an ordinary Broccoli. The package format is in the [Fleet README](../../packages/module-fleet/README.md#module-package).

## Build the package

- [ ] `pnpm --filter @broccoli/module-fleet package` ends with one line: the path of `packages/module-fleet/dist/broccoli-module.tgz` and `sha256:` with 64 lowercase hex characters.
- [ ] `sha256sum packages/module-fleet/dist/broccoli-module.tgz` prints the same hex digest.
- [ ] Running the package command again, with no source changed, ends with the same line.

## Inspect the archive

- [ ] `tar -tzf packages/module-fleet/dist/broccoli-module.tgz` lists only `broccoli-module.json`, `server/`, `web/` and `drizzle/` at the root, with no wrapper folder.
- [ ] `tar -xzOf packages/module-fleet/dist/broccoli-module.tgz broccoli-module.json` shows id `acme.fleet`, version `0.1.0`, `sdk` `^0.1.0`, `webSdk` `^0.1.4`, an empty `dependsOn`, and the entries `server/index.mjs` and `web/index.js`.
- [ ] `server/index.mjs` is JavaScript that imports `@broccoli/sdk/…` and `zod` by name, and `web/index.js` and its chunk `web/FleetPage-<hash>.js` are JavaScript that import only `react/jsx-runtime`, `@apollo/client` and `@broccoli/web-sdk/…` by name, instead of containing them.
- [ ] `tar -xzOf packages/module-fleet/dist/broccoli-module.tgz web/styles.css` holds `.acmefleet\:decoration-wavy`, every other class selector starts with `.acmefleet\:`, and there is no `:root`, `html` or `body` rule; a `*` rule appears only inside `@layer properties` and sets only `--tw-…` properties.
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
- [ ] Following the guide in a checkout without `packages/module-fleet`, and without its dev dependency in `packages/server/package.json`, builds the example module into a package that passes the guide's own checks, its `pnpm install --frozen-lockfile` passes after the guide's install, and run as in "Run a package on the stock image" with `packages/module-parking/dist/broccoli-module.tgz`, `acme.parking 0.1.0` and its digest, the **Parking** menu entry opens `/parking`, where `getComputedStyle(document.querySelector("h1")).textDecorationStyle` is `dotted`. Stop it with Ctrl-C before running Fleet, which reuses the name `package-qa-run`.

## Run a package on the stock image

Continue with the `package-qa` project of "An ordinary Broccoli", after setup. The image has no Fleet in it; a test-only entry, `packages/server/test/stockImage/startWithPackage.mjs`, starts its server with one package from the file store.

- [ ] Stop the server: `docker compose -p package-qa stop broccoli`.
- [ ] Store the package: `echo "insert into files (content, mime_type) values (decode(:'hex', 'hex'), 'application/gzip') returning id" | docker compose -p package-qa exec -T postgres psql -U broccoli -tA -v hex="$(xxd -p packages/module-fleet/dist/broccoli-module.tgz | tr -d '\n')"` prints the new file's id.
- [ ] Run it: `HOST_WEB_PORT=0 docker compose -p package-qa run --rm --name package-qa-run --service-ports -v "$PWD/packages/server/test/stockImage/startWithPackage.mjs:/app/server/startWithPackage.mjs:ro" broccoli node startWithPackage.mjs acme.fleet 0.1.0 <file id> <digest>`, and in a second terminal find its address with `docker port package-qa-run 3000`. The log has one "Module package loaded" line with the id, version and digest and nothing from the archive.
- [ ] `/readyz` answers ready, and as the owner GraphQL `recordTypes` lists `acme.fleet.Job` and `acme.fleet.Truck`, and `records(recordType: "acme.fleet.Truck")` answers.
- [ ] `select count(*) from drizzle.__fleet_migrations` counts one row per Fleet journal entry, and Time off still opens.

## A package's screens on the stock image

Keep the package running as in "Run a package on the stock image", and stop it only at the end of this list. Fleet's style marker is `acmefleet:decoration-wavy` on its page heading: in Fleet's stylesheet only, never in the app's.

- [ ] `docker compose -p package-qa run --rm broccoli sh -c 'grep -l acmefleet /app/web/assets/*.css'` finds nothing, and `/app/web/index.html` has one `<script type="importmap">` before its module script.
- [ ] `curl <address>/`, `curl <address>/index.html` and `curl <address>/people/x` each hold one `<meta name="broccoli-module-packages">` naming `acme.fleet` with `/module-packages/<hex>/web/index.js` and `/module-packages/<hex>/web/styles.css`, where `<hex>` is the digest without `sha256:`.
- [ ] `curl -I` of those two addresses answers 200 with `text/javascript` and `text/css`, `immutable` caching and `nosniff`; `/module-packages/<hex>/server/index.mjs`, `/module-packages/<hex>/broccoli-module.json` and `/module-packages/<other hex>/web/index.js` answer 404 in plain text, never the app's page.
- [ ] As the owner at 1280×800, with the browser's network list open and its cache off, reload, then the menu has **Fleet**; it opens `/fleet` with the heading **Fleet** and **No trucks yet.**, in the console `getComputedStyle(document.querySelector("h1")).textDecorationStyle` is `wavy`, and the page sits beside the menu: `getComputedStyle(document.querySelector("main").parentElement).flexDirection` is `row`.
- [ ] Add a truck: `docker compose -p package-qa exec postgres psql -U broccoli -c "insert into fleet_trucks (plate) values ('KX21 TRK')"`, and reopen **Fleet**: it lists **KX21 TRK**.
- [ ] `[...document.styleSheets].some((sheet) => sheet.href?.endsWith("/web/styles.css"))` is true, the network list shows the entry, the `FleetPage-<hash>.js` chunk and the stylesheet with 200 and their types, and the console has no error.
- [ ] At 390×844, scroll the menu strip to **Fleet**: it opens the same page with the same computed style, and the menu strip sits above the page (`flexDirection` `column`).
- [ ] With Fleet's stylesheet still loaded, Time off opens from its menu at both widths with the same layout as on an ordinary start.
- [ ] Stopped with Ctrl-C, `docker compose -p package-qa run --rm broccoli sh -c 'ls /data/module-packages'` lists no `load-` folder.

## A web SDK range the server lacks

- [ ] In a scratch copy of `packages/module-fleet`, set `webSdk` to `^9.0.0` in `broccoli-module.json`, build it, store the file and run it with its own digest: exit code 1 before the port opens, and stderr holds only `Module package acme.fleet 0.1.0 (<digest>) was refused: its web SDK range doesn't include this server's web SDK <web SDK version>.`
- [ ] `/data/module-packages` holds no `load-` folder from that attempt.
- [ ] Start the ordinary server again with `docker compose -p package-qa start broccoli` and find its address with `docker compose -p package-qa port broccoli 3000`: its `/`, `/index.html` and a page link serve the built `index.html` unchanged, with its import map and no `broccoli-module-packages` element, the Fleet entry address that answered 200 above answers 404, and the browser's network list has no request under `/module-packages/`.

## A changed byte stops start

- [ ] Store a copy with one changed byte: `insert into files (content, mime_type) select set_byte(content, 200, get_byte(content, 200) # 1), mime_type from files where id = '<file id>' returning id`.
- [ ] Running the package with the copy's id and the original digest exits with code 1 before the port opens, and stderr holds only `Module package acme.fleet 0.1.0 (<digest>) was refused: its bytes differ from its digest.`, with no stack, SQL, host or credentials.
- [ ] `/data/module-packages` holds no `load-` folder from that attempt, and running with the original id still loads.
- [ ] A file id that does not exist (any other UUID) is refused: `its file is missing`.
- [ ] Version `0.1.1` with the original id is refused: `its manifest differs from the build`.
- [ ] `docker compose -p package-qa start broccoli` starts the ordinary server, on a new port (`docker compose -p package-qa port broccoli 3000`): Time off runs and `recordTypes` has no Fleet record types.

## Upload a package as an agent

On a stack with an agent slot, as in [QA: sandboxes](sandboxes.md#start-the-stack), connect an agent with write access as in [QA: connect your agent](connect-your-agent.md). Build Fleet first.

- [ ] Its instructions name `sandbox_submit_candidate` and `sandbox_start`; an agent connected to a Broccoli without an agent slot has no `sandbox_` tools but the module guide.
- [ ] `sandbox_submit_candidate` answers an upload link for ten minutes and a command; run from `packages/module-fleet`, the command answers 201 with a `packageId`, `acme.fleet`, `0.1.0` and the digest the build printed.
- [ ] Running the same command again answers 401 "This upload link has expired or was already used."; a new link with the same package answers 200 with the same `packageId`.
- [ ] Uploading with `-H 'content-encoding: gzip'` answers 415 "Upload the package as it is, without a content encoding.", and a file over 16 MiB answers 413 "This package is larger than 16 MiB.", each without storing anything.
- [ ] A text file answers 400 "This package isn't a valid module package: …", and a Fleet copy with `sdk` `^9.0.0` answers 400 "This package needs SDK ^9.0.0, but Broccoli runs <SDK version>."
- [ ] Ending the agent's connection in Settings before running a new link's command answers 401 with the link refusal.
- [ ] The server log has "Module package stored" with the package's id and digest, and no ticket, link or archive content.
