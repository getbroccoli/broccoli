# Parking: a Broccoli module

A working module to start from. Rename it, then change it into yours.

- `broccoli-module.json`: the module's id, version and the SDK ranges it needs.
- `src/index.ts`: what the module adds to Broccoli.
- `src/parkingSpaces.ts`, `src/parkingBookings.ts` and `src/parkingRules.ts` with `drizzle/`: the module's tables and their migration.
- `src/parkingRecordType.ts`, `src/parkingBookingRecordType.ts` and `src/parkingRulesRecordType.ts`: the record types, so lists, filters and forms work.
- `src/spacesPages.ts` and `src/rulesPage.ts`: three app pages: the spaces list with a filter and a "New space" dialog, a page per space, and the parking rules saved with a button.
- `src/spaceActions.ts`, `src/bookSpace.ts` and `src/saveRules.ts`: the page actions those pages call; `src/spaceAssigned.ts` starts the holder's confirmation.
- `src/confirmSpace.ts` and `src/spaceProblemEmail.ts`: the holder confirms a space; a problem emails the person who assigned it.
- `src/spacesAgentTool.ts`: a tool for people's agents.
- `src/demo.ts`: rows for sandbox and demo companies.

Build the package: `pnpm install`, then `pnpm typecheck` and `pnpm package`. The last line `package.sh` prints is the
package's path and SHA-256 digest. It needs GNU tar.

Raise `version` in `broccoli-module.json` and `package.json` with every build you upload: Broccoli refuses another
upload of a version it already stores with other contents.

Rename: change `acme.parking` and `acme_parking` everywhere, `__parking_migrations` in `broccoli-module.json` and
`src/migrations.ts`, and the Tailwind prefix in `web/styles.css`.
