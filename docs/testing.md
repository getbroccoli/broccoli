# Testing

How we write tests in Broccoli. The decisions behind them are in [§9 of the architecture](architecture.md#9-testing).

## What to test

Three layers, most tests in the middle one:

- **Domain rules** with unit tests next to the code, named `<subject>.test.ts`. Domain code is pure, so these tests need no mocks.
- **Use cases** with integration tests next to them, named `<use-case>.int.test.ts`. They call the module's use-case factory directly against a real, migrated Postgres, with any security context built in the test (`OWNER`, `ADMIN`, `EMPLOYEE` or `SYSTEM`, or `signedIn(orm, …)` for a caller linked to an employee); application code never sees an anonymous caller. Permissions, validation, uniqueness, paging, transactions, audit and events are verified here. The `test` fixtures in `packages/api/test/support`, shared by all layers that need Postgres, give each test its own database (`orm`), a `seed`, and `transact` for transactions whose events nobody receives. Each package's database has its own migrations: the API's core only, time off's core and time off's, the server's those of the modules it composes; a test of another module with time off present belongs in `packages/server/test`.
- **API wiring** with a few end-to-end tests under `packages/server/test/e2e`. They start the real server with the modules the server composes and call GraphQL over HTTP: the session becomes the security context and a request without one is refused, each operation reaches its use case once on the happy path, errors keep their format. Rules already covered by integration tests are not repeated here.
- **Bugs** with a test that reproduces the bug, written before the fix, at the lowest layer that shows it.

## What not to test

The rules are [RULE40 and RULE41](code-quality.md#tests). Two of them are choices for now: frontend components and pages get no tests, only pure frontend functions such as search-param parsing; and integrations (`src/integrations/`) are thin clients over shared helpers such as `fetchJson`, which have their own tests, so use-case tests replace them with a fake and end-to-end tests run them against a local fake service.

Do not write tests for log messages, fields or emission. Logs help diagnose problems; use useful identifiers and outcomes following [RULE31](code-quality.md#data-configuration-and-logs), and keep tests focused on application behaviour.

## Writing a test

- Work test-first: a failing test, the smallest code that passes, then refactor.
- Follow [RULE42 to RULE46](code-quality.md#tests); a name reads like `it("rejects a request that overlaps an approved absence")`.
- Build test data with `seed` (`TestSeed` in `packages/api/test/support`), which inserts through each module's repository, skipping use cases, permissions, audit and events. Seed values must be what the app would store (normalised, such as a lowercased email). Set only the fields the test is about. A module adds its own seed methods.
- Build the services under test with the module's helper in `#test/support`, such as `companyService(orm, { brandLookup })`. It fills every dependency with a test default (a new event bus, a silent logger, no external calls), so a test passes only the one it is about and the factory call is not repeated in every test. A module whose factory needs more than `{ orm }` adds such a helper.
- Core tests publish the test-only `example.happened` domain event (`EXAMPLE_PAYLOAD`), never a module's event, so they do not depend on any module.
- Assert on outcomes a caller can see: return values, GraphQL responses, state read back through public queries, and emitted events.
- External systems such as email, Slack and third-party HTTP get fakes. The security contexts in `#test/support` are the real ones; `OWNER`, `ADMIN` and `EMPLOYEE` know no employees, so only grants on `all` reach anyone, and `signedIn(orm, { profile, employeeId })` resolves the reporting line from the database.
- Add property-based tests only when the module design agrees on them. They run the use cases against Postgres, never a copy of the logic inside the test, and live next to them as `<use-case>.pbt.test.ts`.

## Checking a change

While working, check only the packages your branch changed and the packages that depend on them. Before opening the pull request, run `pnpm check` (formatting, duplication, lint, typecheck and unit tests) and the integration and end-to-end tests below:

```sh
pnpm turbo run lint typecheck test --filter='...[origin/main]'
pnpm check
```

Turbo reuses the results of unchanged tasks from every worktree of this repository.

## Running integration and end-to-end tests

Both need Postgres, and the release backup tests an S3-compatible server. Start this checkout's throwaway instances, run the tests, and stop them when you are done:

```sh
docker compose up -d --wait postgres-test s3-test
pnpm test:integration
pnpm test:e2e
docker compose rm --stop --force postgres-test s3-test
```

Property tests run many random cases, so they run only during development, never in `pnpm check` or CI:

```sh
pnpm --filter "@getbroccoli/*" --no-bail test:pbt
```

Load tests fill Postgres with a large workspace, such as the daily allowance job's 10,000 people with five years of leave history, and check a run stays within its time. They live next to the code as `<use-case>.load.test.ts` and, like property tests, run only during development:

```sh
pnpm --filter "@getbroccoli/*" --no-bail test:load
```

A test file whose tests average 3 s or more in CI, such as most sandbox end-to-end tests, starts with `// @module-tag slow`. Pull requests skip these files and main runs them, so a failure in one shows up on main after the merge. Run them before opening a pull request that changes what they cover. `SKIP_SLOW_TESTS=1` skips them locally too.

Each checkout gets its own container on a free port, so worktrees can run the tests at the same time. The test services share a `test` network, so they never join a running stack's database network. The data lives in memory; removing the container discards it, including databases left by an interrupted run. To use another Postgres server, set `TEST_DATABASE_URL` to an admin connection URL; the tests create and drop only databases named `broccoli_test_*`.

## Evals

An eval checks one of the product's AI decisions against the real model, such as which row of a file is its header and which column holds which field. It runs the module's use cases like an integration test, with the real model instead of the fake one, and lives next to the module as `evals/<decision>.eval.test.ts` with its cases in `evals/cases/`: an input file and `<case>.expected.json`, the result the file must produce, written by hand from the rules and never copied from a run.

Run the evals when you change the model, a question or what is sent to the model, and paste the summary into the pull request:

```sh
docker compose up -d --wait postgres-test
EVAL_OPEN_ROUTER_KEY=… pnpm --filter "@getbroccoli/*" --filter "!@getbroccoli/server" --no-bail eval
EVAL_OPEN_ROUTER_KEY=… pnpm --filter @getbroccoli/api eval -t simple   # one case
```

They call OpenRouter with your key, which costs money: a full run of the import cases costs well under one cent. Each case is one test: it fails when the saved result differs from the expected one, lists the personal values of the file that reached the model and prints what its model calls cost; the run ends with its total cost. Evals never run in `pnpm check` or CI.

An eval of what a connected agent does with Broccoli's instructions and tools needs the whole server, so it lives in `packages/server/test/evals/`: a real model talks to the MCP server through `startLiveAgent`, and the test checks the operations it ran and what they saved. Run it when you change those instructions; the whole file costs about two dollars.

```sh
EVAL_OPEN_ROUTER_KEY=… pnpm --filter @getbroccoli/server eval -t "opening balance"   # one case
```
