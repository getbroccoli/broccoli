# Parking: a Broccoli module

A working module to start from. Rename it, then change it into yours.

- `broccoli-module.json`: the module's id, version and the SDK ranges it needs.
- `src/index.ts`: what the module adds to Broccoli.
- `src/parkingSpaces.ts` and `drizzle/`: the table and its migration.
- `src/parkingRecordType.ts`: the record type, so lists, filters and forms work.
- `src/parkingPages.ts`: the app pages; `src/assignSpace.ts`: the page action their form calls.
- `src/confirmSpace.ts` and `src/spaceProblemEmail.ts`: the holder confirms a space; a problem emails the person who assigned it.
- `src/spacesAgentTool.ts`: a tool for people's agents.
- `src/demo.ts`: rows for sandbox and demo companies.

Build the package: `pnpm install`, then `pnpm typecheck` and `pnpm package`. The last line `package.sh` prints is the
package's path and SHA-256 digest. It needs GNU tar.

Raise `version` in `broccoli-module.json` and `package.json` with every build you upload: Broccoli refuses another
upload of a version it already stores with other contents.

Rename: change `acme.parking` and `acme_parking` everywhere, `__parking_migrations` in `broccoli-module.json` and
`src/migrations.ts`, and the Tailwind prefix in `web/styles.css`.
