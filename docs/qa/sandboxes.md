# QA: sandboxes

A manual check that the self-hosted Compose stack starts a demo sandbox in the agent slot, opens it with a one-time link and cleans up after it. Run it on a fresh project of its own, so its volumes are its own; it needs host ports 8080 and 8082 free, since the agent slot's links always name 8082.

## Start the stack

- [ ] `docker compose -p sandbox-qa up -d --build --wait` starts `broccoli`, `postgres`, `postgres-sandbox` and `sandbox-agent-slot`, all healthy, without an `.env`. The one-shot `ready` service prints the address and exits, which can make `--wait` return 1; that is fine when `ready` exited 0 and every other service is healthy (`docker compose -p sandbox-qa ps -a`).
- [ ] `docker compose -p sandbox-qa images` shows `broccoli` and `sandbox-agent-slot` on the same image ID, tagged `sandbox-qa-broccoli`; nothing was pulled for it.
- [ ] On this stack at `http://localhost:8080`, hold setup and create the owner as in [QA setup](setup.md#hold-setup), so the instance has an owner.
- [ ] With no run, a connection to `http://localhost:8082` closes without an answer.

## Start and open a sandbox

A test-only script, `packages/server/test/stockImage/startSandbox.mjs`, starts a sandbox as the owner with an agent connection it seeds, waits until it is ready and prints its one link. It needs `SELF_HOSTED_PUBLIC_URL=http://localhost:8080` in its container.

- [ ] `docker compose -p sandbox-qa run --rm -e SELF_HOSTED_PUBLIC_URL=http://localhost:8080 -v "$PWD/packages/server/test/stockImage/startSandbox.mjs:/app/server/startSandbox.mjs:ro" broccoli node startSandbox.mjs` prints the run id, then one link `http://localhost:8082/sign-in#…`.
- [ ] Opening the link signs in to the sandbox as the demo company's owner, Oliver Bennett; the address bar keeps only `/sign-in` until the app opens, and the banner reads `Sandbox`, `Demo company` and `Broccoli <release>`, on every page.
- [ ] Opening the same link again shows "This sign-in link has expired or was already used. Open the sandbox again from Broccoli."
- [ ] Live at `http://localhost:8080` is still signed in as the owner, and its People list is unchanged.
- [ ] The sandbox's `/login` says "Open this sandbox from Broccoli to sign in." and offers no password form.

## Mail and logs

A second test-only script, `packages/server/test/stockImage/readSandbox.mjs`, prints a run's captured mail or logs as JSON, read as the owner through the agent connection that started the run, and `ticket` prints a one-time link for one of the sandbox's users. Run it like `startSandbox.mjs`, with the same `SELF_HOSTED_PUBLIC_URL`, mounted as `/app/server/readSandbox.mjs`. Never keep a printed ticket in evidence.

- [ ] Find Priya Shah's sandbox user id read-only: the run's sandbox id is `select sandbox_id from sandbox_runs where id = '<run id>'` in live's `postgres`, and its database is `sbx_` and that id without dashes, so `docker compose -p sandbox-qa exec postgres-sandbox psql -U postgres -d sbx_<id> -c "select id from \"user\" where name = 'Priya Shah'"`. `postgres` is that server's admin role: use it only on this disposable QA stack, and only to read. Then `… node readSandbox.mjs ticket <run id> <user id>` prints a link that signs in as Priya in a second browser session.
- [ ] As Priya, request a day off in Time off; as Oliver, approve it in Tasks.
- [ ] `… node readSandbox.mjs mail <run id>` lists the email to Oliver and the email to Priya, newest first, as plain text with no HTML.
- [ ] `… node readSandbox.mjs logs <run id> info` shows a "Notification sent" entry per email, its `messageId` equal to the captured mail's id, and a "Mail captured" entry per email.
- [ ] No email left the stack: the runner and `postgres-sandbox` are only on internal networks (`docker network inspect`), live's mail settings are unchanged, and the logs show no SMTP or relay activity.
- [ ] `… node readSandbox.mjs mail <run id> --as-another-agent` fails with `NOT_FOUND`; `curl http://localhost:8082/sandbox-readout/v1/mail` gets 404.
- [ ] `docker compose -p sandbox-qa logs sandbox-agent-slot` holds the runner's own lines only: no child line, token, subject or mail text.

## Isolation

- [ ] `docker compose -p sandbox-qa exec sandbox-agent-slot cat /proc/1/status` shows only the four capabilities in `CapBnd` and `NoNewPrivs: 1`; the child's `/proc/<pid>/status` shows uid and gid 10001, no groups and no capabilities.
- [ ] The child's environment holds only `BROCCOLI_MODE`, `SANDBOX_*` (with the readout token), `DATABASE_URL`, `DATA_DIR`, `PORT`, `WEB_DIR`, `NODE_ENV` and `LOG_LEVEL`.
- [ ] `readout.sock` in the slot folder is `root:node` 0660, and uid 10001 can't open it (`setpriv --reuid 10001 --regid 10001 --clear-groups`).
- [ ] The logs of every service hold no password, credential, key, ticket or URL with a password.

## Browser policy

- [ ] Walk the sandbox (People with an employee's details, Time off booking with its toast, a page with the company logo) with the browser console open: no content security policy violation, and every answer of port 8082, a `404` included, has the runner's `Content-Security-Policy`, whose script hash equals SHA-256 of the import map in `/app/web/index.html`, and `Cross-Origin-Opener-Policy: same-origin`.
- [ ] Live's `/` at `http://localhost:8080` is `/app/web/index.html` byte for byte; the sandbox's `/` adds only `<script src="/zod-config.js"></script>`.
- [ ] On `http://localhost:8082`, `navigator.serviceWorker.register("/sw.js")` rejects and `navigator.serviceWorker.getRegistrations()` is empty.
- [ ] Start a second run of the sandbox and open its link in the same browser: its sign-in expires the first run's session cookie, and live at `http://localhost:8080` is still signed in. Both runs share the slot's origin, so the first run's open tab now acts as the second; only run hosts keep runs apart.

## Run hosts

Needs a wildcard DNS name and certificate under a private public suffix, and a proxy that keeps the `Host` header, as in the [setup guide](../guides/setup-guide.md#sandbox-run-hosts). On a disposable QA stack, use a browser in a container without a network and a local TLS stand-in that routes by server name to live and the slot, so no real host is contacted.

- [ ] With `SELF_HOSTED_AGENT_SANDBOX_RUN_URL` set, `startSandbox.mjs` prints a link `https://<run id>.<name>/sign-in#…`; it signs in with a `__Host-broccoli-sandbox-agent-<run id>.session_token` cookie that is `Secure`, `HttpOnly`, `SameSite=Strict` and has no `Domain`.
- [ ] After a second run starts, the first run's host answers `421`, and a cross-site request to the new run's `/` gets `403` while a cross-site link to its `/sign-in` opens the page without cookies.
- [ ] No request the runner forwards to the child carries live's, the other slot's or another run's cookie names.

## Reach

A third test-only script, `packages/server/test/stockImage/sandboxReach.mjs`, checks from inside the runner, as the child's uid, that a sandbox reaches its own database and nothing else. It sends TCP only to the addresses you give it, from `docker inspect` of this project, and finds the internet by the route table and resolver configuration, without a packet.

- [ ] With a second sandbox created and stopped, `docker compose -p sandbox-qa exec -T --user 10001:10001 sandbox-agent-slot node --input-type=module - --live-db-ip <postgres IP> --live-api-ip <broccoli IP> --gateway <agent-slot gateway> --gateway-ports 8080,8082 --other-sandbox <its id> < packages/server/test/stockImage/sandboxReach.mjs` prints `REACH` for its own database, `REFUSED` for every other line, and exits 0; `MISSING` means a target doesn't exist and proves nothing, and `TIMEOUT` means no connection was seen, so use the addresses of this stack, not an earlier one. The resolver line shows only Docker's embedded resolver is configured, not that it forwards no query.
- [ ] After `startSandbox.mjs stop <run id>`, the old `DATABASE_URL` is refused.

## Room and limits

- [ ] `docker compose -p sandbox-qa exec sandbox-agent-slot cat /proc/mounts` shows the tmpfs sizes 1m for `/run/broccoli/runner`, 512m for its `runs` and 64m for `/tmp`; the runner stays healthy.
- [ ] `docker compose -p sandbox-qa exec broccoli ls /run/broccoli/sandbox-postgres-data` works and the mount is read-only.

## The agent loop

With an agent connected with write access as in [QA: connect your agent](connect-your-agent.md), and the example module uploaded as in [QA: module packages](module-packages.md#upload-a-package-as-an-agent):

- [ ] Without `SELF_HOSTED_AGENT_SANDBOX_RUN_URL`, `sandbox_start` with a name and `packageIds: ["<example package ID>"]` is refused: "Candidate packages need the agent slot's own run sites. Set SELF_HOSTED_AGENT_SANDBOX_RUN_URL to an HTTPS wildcard under a public suffix you control, such as https://*.acme-sandbox.example."; nothing starts.
- [ ] With the run hosts of [Run hosts](#run-hosts) set, `sandbox_start` with that same `packageIds` input starts; once `READY`, a link from `readSandbox.mjs ticket` as in [Mail and logs](#mail-and-logs) signs in on the run's own host, which shows the Example module page, `sandbox_status` with the returned `sandboxId` lists `acme.example` with its digest and journal `__example_migrations` with `applied: 2`, and live at `http://localhost:8080` still has no Example module entry.
- [ ] Submit a sample request on the sandbox's `/f/acme.example/request` page. In the sandbox database, read its row in `example_requests` and note its ID. Use the sandbox database lookup and read-only access from [Mail and logs](#mail-and-logs).
- [ ] In a scratch checkout, set the example manifest to version `0.1.1`. Append a migration that creates `example_notes`, with a journal timestamp newer than `0001_requests`. Build and upload the new package. Call `sandbox_update` with the existing `sandboxId` and `packageIds: ["<0.1.1 package ID>"]`. For that `sandboxId`, status reports `READY`, `releaseStep: APPLIED` and `applied: 3` for `__example_migrations`. The sample request row still exists.
- [ ] Keep the appended migration in the scratch checkout, set the manifest to version `0.1.2` and edit the applied `0001_requests.sql` migration by adding a nullable column. Build and upload it separately, then call `sandbox_update` with the same `sandboxId` and the new ID in `packageIds`. Status shows `FAILED`, `releaseStep: APPLIED_MIGRATION_DIFFERS`, `differs: __example_migrations` and reset guidance. Call `sandbox_reset` with that `sandboxId`. Version `0.1.2` reaches `READY` with fresh demo data and the sample request row is gone.
- [ ] After `sandbox_stop` on that sandbox, `sandbox_start` with a name and no `packageIds` starts a demo sandbox; `sandbox_status` shows it `PREPARING`, then `READY` with its build, the release and the migrations it applied.
- [ ] A second `sandbox_start` is refused "The agent slot is busy; stop its sandbox first. To replace it, call sandbox_start again with replaceRunId <run id>."; calling it with that id ends the first run and starts the new one.
- [ ] `sandbox_update` keeps the sandbox's data and starts a new run; `sandbox_reset` starts it again on fresh demo data.
- [ ] With live set up through "Explore the demo", or signed in as an owner linked to a person record, `sandbox_request_review` on the ready sandbox puts "Review the sandbox build of <name>" on the owner's Today, with the run, release and note; an owner without a person record is refused "The owner needs a person record in Broccoli to receive review requests."
- [ ] `sandbox_stop` ends the run; `sandbox_status` shows it `ENDED`, and `sandbox_update` then answers "This sandbox isn't running; use sandbox_start."
- [ ] Another agent connection of the same owner sees none of these sandboxes in `sandbox_status`, and its calls with their ids answer "This sandbox doesn't exist."

## End and clean up

- [ ] Restarting the runner (`docker compose -p sandbox-qa restart sandbox-agent-slot`) while a run is ready restarts the same sandbox with a new run credential; once it is ready again, reloading the signed-in sandbox tab lands on its `/login`, `mail` still lists the run's emails and `logs` starts with the new child's lines.
- [ ] `… node startSandbox.mjs stop <run id>` ends the run: the open sandbox tab stops answering, port 8082 closes connections again within the runner's heartbeat, and the runner container restarts with no process of uid 10001 and no run folder. The script ends the run in its own process, so live's immediate close on an end is not exercised here; an end-to-end test covers it. `… node readSandbox.mjs mail <run id>` and `logs <run id>` then fail with `RUN_ENDED`; a later run of the same sandbox not showing earlier mail is covered by an end-to-end test.
- [ ] `docker compose -p sandbox-qa down --volumes` removes every container, network and volume of the project.
