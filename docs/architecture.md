# Architecture

Broccoli is a single-tenant modular monolith. Each company gets one Postgres database and one API process that serves the React app and runs background jobs. Managed and self-hosted instances use the same image.

## Packages

- [server](../packages/server) starts the API with the optional modules enabled for this build. Its end-to-end tests exercise that combination.
- [api](../packages/api) owns core services, built-in business modules, integrations and the HTTP and GraphQL transports.
- [sdk](../packages/sdk) defines the server-side contract for modules, including service handles, shared types and pure helpers.
- [web](../packages/web) owns the app shell, router, Apollo client and built-in screens. It mounts enabled modules’ pages and contributions.
- [web-sdk](../packages/web-sdk) provides the shared UI, GraphQL and router helpers, the contracts for extending app screens, and the page catalog, which the API also reads.
- [module-time-off](../packages/module-time-off) owns time off policies, allowances, bookings and requests, including their tables, migrations and screens.
- [module-fleet](../packages/module-fleet) is an example module with its own tables, trucks and jobs, offered through the record port, and the Dispatch manual process. Only tests and QA compose it.
- [config](../packages/config) shares TypeScript, ESLint and Prettier configuration and the checks for import boundaries and SDK contracts.

## Layout of the API

Under `packages/api/src`, `core/` owns instance-wide services and shared HR primitives, `modules/` owns business domains, `integrations/` owns external clients, and `utils/` holds helpers independent of Broccoli. Startup wires these parts together so core can serve features without importing them. Lint enforces each package’s allowed imports and rejects cycles. [RULE2 and RULE3](code-quality.md#modules-and-files)

## 1. Shape of the system

**Optional modules.** The server selects modules at build time, or loads a module package it is given at start. Startup checks module IDs, SDK compatibility, dependencies and journal tables, then creates modules in dependency order. A module uses SDK handles to reach services and declares what it exports or contributes to other modules. For example, employees owns employment terms, and time off contributes its policies so both can publish in one transaction. [Employment terms](../packages/api/src/modules/employees/module.md#terms)

An omitted module still ships in the image. Its migrations, schema, jobs and agent tools stay unregistered. The web app reads `enabledModules` before sign-in to mount the matching pages and screen extensions. Before it composes, it also loads the web entries and stylesheets of the module packages the server names in its HTML shell's startup metadata, an inert `<meta>`, even before sign-in; `enabledModules` still decides which of their pages and screen extensions mount. Switching a module off is supported only on fresh databases because existing runs, tasks and schedules can still refer to it.

**HR primitives.** Each module owns its typed records and business rules. Core provides record history, tasks and processes. A published process reacts to events or dates and coordinates tasks, approvals and notifications. A task asks someone to act and grants no additional permissions. Calendar is the fourth planned primitive. [Tasks](../packages/api/src/core/tasks/module.md) · [Processes](../packages/api/src/core/processes/module.md) · [Approvals](../packages/api/src/core/approvals/module.md) · [Notifications](../packages/api/src/core/notifications/module.md)

### Module layers

- `domain` owns business decisions and invariants as pure functions or objects.
- `db` owns tables, queries, locks and the mapping between rows and domain objects.
- `app` groups use cases by subject. Each use case checks the caller, gathers facts, applies domain decisions and owns the transaction.
- `ports` describes what a module needs from others. A provider implements that contract in its `adapters`, and startup connects them.
- `graphql`, `http` and `mcp` translate a request into one use-case call so every transport applies the same rules.
- `helpers` holds technical functions shared by layers within the module.

Dependencies point inward through each layer’s public entry point. For example, the domain decides whether an import may retry, the use case checks who asked, and the repository locks and saves the change. Cross-module reads go through the owner’s public handle, which checks the caller and supports batch reads. Jobs and event handlers can use a trusted handle to act as the system in an existing transaction. [Layer rules](code-quality.md#layers-and-place)

## 2. API

GraphQL is the web app’s internal contract. Each module owns its schema and resolvers. A module’s record type may also offer the record port, so screens list and read its records through generic queries, as the module’s own permission rules allow, without knowing its tables; they never write through it. Core checks a list's field filters and requested order against the fields the port marks filterable or sortable before the module is called; title search and the default title order need no mark. Related types link in both directions, and request-scoped batching keeps field resolution from issuing one query per record. Lists use keyset pagination with opaque cursors and a unique tie-breaker. A record whose sort key changes can move during paging.

The server allows one namespace and one operation per mutation because GraphQL guarantees serial execution only at the root. Payloads return changed objects and typed business failures. Authentication and authorization failures remain top-level errors. Update inputs omit unchanged fields, clear nullable fields with `null`, and set fields supplied with a value. Calendar dates stay `YYYY-MM-DD` strings. Date-times identify instants and come back in UTC. [API rules](code-quality.md#api)

Express and Apollo serve the app and API on one origin. HTTP handles bounded file uploads, and a worker isolates untrusted workbook parsing from the API thread.

## 3. MCP

A person’s connected agent calls the same use cases as the web app over stateless MCP HTTP. OAuth with PKCE binds opaque tokens to the instance. Each call checks the connection, its read or write scope and the person’s current permissions. Connecting a new agent replaces the previous connection.

An agent can change its user’s own records within those permissions. For time off, saving checks that the cost still matches the preview. Approval requires the person’s decision in the web app or on an approval card. The chat client is trusted to keep the card’s one-time token out of the model’s view.

The guide to building a module ships with the SDK and carries the SDK versions the build runs; agents read it through an MCP tool, and anyone at `/api/module-guide`.

Agent activity records the tool and outcome and excludes request and record contents. Server-sent events tell the browser when to reread data through GraphQL, where the usual permissions apply. [Connected agent checks](qa/connect-your-agent.md)

## 4. Data access

Drizzle’s TypeScript schema generates reviewed Postgres migrations. Startup serializes migrations with an advisory lock, applies core first, then each enabled module’s migrations in dependency order. Each has its own journal, in a table distinct from core's and every other module's. They are applied and checked complete before the server listens; a failing or incomplete journal stops start, naming core or its module.

Composed operations join the caller’s transaction explicitly. External calls run outside database locks. Immutable files live in Postgres so their bytes commit, roll back and back up with the records that reference them. The referencing module controls access and lifetime.

Working patterns, time off policies and processes separate editable drafts from immutable published versions. Assignments and runs keep the version they used. Versioned JSON definitions require a migration that preserves their meaning when the stored shape changes.

## 5. Events, jobs and workflows

A module publishes a domain event when something changes. Each subscriber owns its reaction. Choose delivery by what must survive a failure. [RULE72](code-quality.md#layers-and-place)

- **Before commit** when both changes must succeed together. Handlers receive events in batches inside the transaction. A failure rolls back the original change. Completing a task and advancing its process run use this path.
- **After commit, in process** when a missed notification is acceptable. A handler failure is logged and a crash can lose delivery.
- **Durable work** uses pg-boss in the instance database. Enqueuing a job in the business transaction makes it runnable only after commit. Handlers run as the system and must tolerate retries and stale work. Use this path for external calls and durable process triggers.

A process’s automatic steps act as the system with the run as their history cause. A person completing a task acts under their own permissions. Features register record types, triggers and actions with core. [Process rules](../packages/api/src/core/processes/module.md#rules)

## 6. Auth and sessions

Better Auth owns authentication and database-backed sessions. HttpOnly cookies carry opaque tokens. Each request resolves the security context so revocation and changes to grants take effect immediately.

- **Self-hosted.** The first browser holds setup. The instance stays locked to it even after the setup session expires. Creating the owner and completing setup are atomic. A demo’s provisional owner has no credentials and a fixed expiry.
- **Managed.** A trusted accounts service assigns the instance once. Signed, short-lived tickets bind sign-in to that instance and browser request. The accounts subject identifies the owner.
- **Invites and recovery.** An invite links a new user to an employee and grants their profiles in one transaction. Invite and password-reset tokens are single-use secrets stored as hashes and encrypted when queued for email. A password reset revokes sessions and agent connections.
- **Sandbox.** A sandbox's server has no setup and no passwords. Live signs a two-minute, one-time ticket with a key derived from the sandbox key; the sandbox's `/sign-in` page posts it and gets a session under its slot's cookie names, prefixed `broccoli-sandbox` in the agent slot and `broccoli-people-sandbox` in the people slot (`__Secure-` before either over HTTPS), so it never shares live's session, or the other slot's, on the same host. Its users have no accounts: the owner keeps live's user id, and each demo person has a user of their own.
- **External agent during setup.** A one-time code grants a limited bearer session for dedicated setup operations. The owner retains authority to approve the import. [Setup guide](guides/setup-guide.md)

## 7. Permissions and audit

Every use case checks its security context. Grants apply to a record’s subject, with scope enforced before counting or pagination. Employees owns reporting lines. Core resolves whether a write is direct, requires approval or is refused. Acting as another employee is session-scoped, rechecked on each request and attributed to the signed-in user. [Permissions](permissions.md)

A use case appends record history in the same transaction as the change, with its author, cause, optional reason and field changes. Ordinary deletion preserves history. The separate security audit for reads and refusals is planned.

Modules can declare custom fields on participating record types. Definitions live in core and values in the owning record’s JSONB column. Startup rejects incompatible definitions to protect existing data, and keeps a field active while a published process, a run in progress or a queued start uses it. Omitting a module preserves its definitions and values. Only a task's assignee and asker read its custom fields, done or not, and change them while it is to do; as tasks grant no permissions, startup refuses a sensitive field on Task. `Query.employees` filters and sorts by custom fields the caller may read; People shows the ones a module marks `inList` as sortable columns. A sensitive field reaches readers and writers only through module grants naming it, which the start adds to the built-in profiles within what they already allow, and the person it is about reads it while nobody acts as them. Processes, which run as Broccoli itself, use only ordinary custom fields.

## 8. Frontend

TanStack Router owns navigation and setup gates. Validated search parameters hold navigable state such as filters and paging. React owns local UI state. Apollo owns server data through generated operation types, masked fragments and a normalized cache that clears on identity changes.

Mutation payloads update cached objects. The app inserts into a list only when the position is certain. Server-sorted or filtered lists can stay out of date until they next load, keeping search and ordering rules on the server. [RULE62](code-quality.md#frontend)

Each optional module builds its screens against the web SDK and generates types from core plus its own schema. Core screens depend only on the core schema. The app checks web SDK compatibility before mounting a module’s pages (for a module package, the server checks it at start too), adding its parts to extension points such as Today, and merging its cache policies. The built `index.html` carries an import map that resolves React, Apollo Client, TanStack Router and the web SDK to the app's own built files, so a package's web entry shares the app's instances. Shared UI uses shadcn/ui, Base UI and Tailwind. Forms use TanStack Form and Zod.

A manual process's pages are data, not code: json-render flat specs over the page catalog the web SDK owns (Zod props per component; events run only a result or the page's own state actions, never computed values). The API checks them at startup with that catalog's pure entry point, which loads neither React nor a renderer, and the web app draws them with json-render's React renderer, pinned to an exact version, so no module code runs in the browser. A screen run lives only in the API's memory, as the instance runs one API process, with its visits; the server, not the browser, chooses the next step from the result a page gives, and the run ends when closed, on a result no step follows, or after a day idle. A result that leads through action steps stores the run with its visits (`process_runs`, `process_run_visits`) and runs the module's registered actions as Broccoli, with the person as history author and the visit as cause, in one transaction, even when no action changes a record; from then on each result is stored that way. The stored run stays readable, also after its module is turned off, and goes on from its task or, for the person who started it, its link, even after a restart, which clears only the screen runs in memory; the daily idle check cancels a stored run nobody answers for a day, unless its open page is a task still to do. A page step with an assignee goes to that person as a task instead, stored with the run; module processes an event starts work the same way, every page a task. A task's page is answered from the task, in one transaction with the result's actions, and a stored run that comes back to the person who started it resumes from its link.

A manual process visible `public` also opens at its public link, `/f/<module id>/<key>`, for a public visitor without an account. Startup refuses a public page that reads records or a public page step with an assignee, so a visitor sees only the page's copy and inputs, and the company's name and logo, never a record, not even one their run's action created, served on the public routes; the signed-in session, company and record APIs stay closed to them. The visitor's screen run is theirs by a secret token from its start, which the API keeps only as a hash, the visitor's id; actions run as Broccoli with that id as history author. The public routes count requests per client address and per process, the address being the socket's when self-hosted and the managed ingress's `X-Broccoli-Client-Addr` when managed, never a forwarded header; a hidden field refuses forms bots filled. The link's page carries `Content-Security-Policy: frame-ancestors` with only the origins its module names.

## 9. Testing

Most behavior is tested at the use-case boundary against real Postgres, with a database per test and fakes for external services. Unit tests cover pure rules. End-to-end tests cover the composed server over HTTP. UI checks are manual and real-model evals run on demand. [Testing guide](testing.md) · [UI checks](qa/setup.md)

## 10. Tooling and layout

pnpm workspaces and Turborepo coordinate builds. Vite builds the web app and tsdown builds the server packages. A module also builds into one package file: a gzip tar of a static manifest, its built server and web code and its migrations. The built code leaves the SDKs and Zod unbundled, so it shares Broccoli's copies and their types. A composition can also load module packages it is given by file and digest: the digest is checked before the archive is read, and only regular files under the package's documented roots are unpacked, one package at a time and within per-package and total bounds, into staging the load owns. Links share the server's SDK and Zod, and the server entry then passes the usual start checks. The server serves only the `.js` and `.css` files the loader accepted under a loaded package's `web/`, at `/module-packages/<digest hex>/<path>`. [Module package](../packages/module-fleet/README.md#module-package) CI checks import boundaries and compares both SDKs’ exported signatures with their checked-in API reports so contract changes are visible in review.

## 11. Development environment

Each checkout runs its own Compose stack with dynamic ports and persistent development data. Mailpit receives development email. Integration and end-to-end tests use a separate disposable Postgres instance. [Development setup](../README.md) · [Test commands](testing.md#running-integration-and-end-to-end-tests)

## 12. Configuration, secrets, observability and self-hosting

- **Deployment.** Startup validates the environment and fixes the deployment mode. Secure cookies require a configured HTTPS public origin. Liveness reports whether the server listens, which it does once migrations are applied. Readiness then waits for custom fields to load and jobs to start, and requires the database to respond. Structured logs carry identifiers and outcomes and exclude record contents.
- **Sandboxes.** A sandbox runs as a separate server on its own database in `postgres-sandbox`, which holds only sandbox databases, each with one bounded role and password authentication; live's own Postgres keeps trust. Live starts a run, prepares its database in a process of its own (the release's migrations, then the demo company), and from then on never connects to it: it hands the run over to the slot's runner. There are two slots, each with its own runner: `sandbox-agent-slot`, where only agents start sandboxes, and `sandbox-people-slot`, where only people do, from Settings › Sandboxes. A runner is a root parent in its own container with four capabilities (`CHOWN`, `DAC_OVERRIDE`, `SETGID`, `SETUID`), read-only, on its slot's internal network (`agent-slot` or `people-slot`) with `postgres-sandbox` only; the runners can't reach each other. It claims a run from live over `control.sock`, writes the run folder, starts the child as uid 10001, which listens on loopback only, reports it ready and sends a heartbeat. An end, a child exit or a stop closes the runner's ingress, then the runner exits without signalling the child (it has no `CAP_KILL`) or touching its folder: the container's init ends every process left in its PID namespace, and the restart brings a fresh tmpfs for run folders and `/tmp`, a fresh `/dev/shm` and IPC namespace. So the runner serves one run per container start. A run still ready is claimed again after the restart. Live and a runner meet only in the slot's folder (`root:node` 0770): live serves `control.sock` and pipes the slot's port (8081 for people, 8082 for agents), unparsed, to the runner's `ingress.sock`. Each control server answers only its own slot: a credential of the other slot's run is refused like an unknown one. Live reads a slot as connected while its runner made an accepted call in the last 15 seconds, and Settings says why a slot can't take a sandbox: not set up, runner not answering, or busy. Live's pipe is open only while live has the slot's run as ready: the `sandboxes.run_ended` event closes every browser connection at once, without waiting for the runner; `sandboxes.run_ready` rereads the run's state, and a close during that read wins, so a late event never reopens an ended run. The runner's socket also refuses connections while it has no ready run. Browsers send a host's cookies to every port of it, so the runner forwards HTTP to the child and passes only its slot's cookies, both ways; live's cookies and the other slot's never reach the child. A sandbox's database may not run migrations that differ from its build's: it then stops with exit code 3. A slot's address is live's host on the slot's port, or `SELF_HOSTED_SANDBOX_URL` (people) and `SELF_HOSTED_AGENT_SANDBOX_URL` (agents), never live's own origin. With `SELF_HOSTED_PUBLIC_URL` or a slot address set, live gives the runner the slot's origin, and the sandbox uses it for its sign-in and secure cookies instead of each request's. A reverse proxy may serve a slot under HTTPS as long as it forwards to live's slot port with every path and the Host unchanged.
- **Secrets and backups.** Encryption keys and cookie secrets live in restricted files outside Postgres. Backups must include both the database and the secrets volume to restore encrypted credentials.
- **External services.** An OAuth relay holds the Slack app secret. Self-hosted admins choose SMTP, Resend or no email. Managed instances use an authenticated mail relay that restricts links to their own origin.
- **AI and personal data.** One integration owns model access and requires zero-retention providers. Import mapping masks identifying values. The bank holiday lookup sends only location names. Sending an original file requires the owner’s consent for that file and AI source. Selecting an external agent leaves model calls to that agent.
