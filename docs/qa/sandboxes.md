# QA: sandboxes

A manual check that the self-hosted Compose stack starts demo sandboxes in both slots, opens them with one-time links and cleans up after them. Run it on a fresh project of its own, so its volumes are its own; it needs host ports 8080, 8081 and 8082 free, since the slots' links name 8081 (people) and 8082 (agents).

## Start the stack

- [ ] `docker compose -p sandbox-qa up -d --build --wait` starts `broccoli`, `postgres`, `postgres-sandbox`, `sandbox-agent-slot` and `sandbox-people-slot`, all healthy, without an `.env`. The one-shot `ready` service prints the address and exits, which can make `--wait` return 1; that is fine when `ready` exited 0 and every other service is healthy (`docker compose -p sandbox-qa ps -a`).
- [ ] `docker compose -p sandbox-qa images` shows `broccoli` and both runners on the same image ID, tagged `sandbox-qa-broccoli`; nothing was pulled for it.
- [ ] `docker inspect` shows each runner only on its own slot network, and `postgres-sandbox` on `sandbox-admin`, `agent-slot` and `people-slot`, all three internal.
- [ ] On this stack at `http://localhost:8080`, hold setup and create the owner as in [QA setup](setup.md#hold-setup), so the instance has an owner.
- [ ] With no run, connections to `http://localhost:8081` and `http://localhost:8082` close without an answer.

## People slot from Settings

- [ ] As the owner, Settings shows Sandboxes under System, after Email. An admin sees no Sandboxes entry, and `/settings/sandboxes` sends them to Settings.
- [ ] Settings › Sandboxes reads "Live runs Broccoli <release> with no module packages." and, with no sandbox, "No sandboxes yet."
- [ ] New sandbox shows the people slot's address, `localhost:8081`, "It's free now." and "Mail is captured, never sent."; Create and start is disabled until the sandbox has a name.
- [ ] Creating "QA people" on demo data opens its panel, which shows Starting, then Running; the list shows it in the People slot with "<release>, current release".
- [ ] Open opens a new tab at `http://localhost:8081/sign-in`, signed in as the owner, with the sandbox banner; live's tab stays signed in and unchanged.
- [ ] With pop-ups blocked for live's address, Open shows "Your browser blocked the new tab. Allow pop-ups for this site, then select Open again." and no new tab opens.
- [ ] Stop in the panel shows Stopped and offers Start, Reset and Delete; `http://localhost:8081` closes connections at once. Start in the list row runs it again on the same data.
- [ ] Reset asks "Reset QA people?"; confirming starts a fresh run, and data added before the reset is gone.
- [ ] Delete asks "Delete QA people?"; confirming closes the panel and the list no longer shows it.
- [ ] An agent's sandbox lists "Deleted after 7 days unused" and, stopped, offers only Delete; running, Open, Stop and Delete.
- [ ] With `SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE=1`, Settings › Sandboxes shows "Agent runs share one browser site, so a run's pages can reach tabs of earlier runs. Live stays a separate site." under the description, at desktop width and at 390 px; without it, the note is absent.
- [ ] `docker compose -p sandbox-qa stop sandbox-people-slot` makes New sandbox say "Its runner isn't answering; check the sandbox-people-slot service." within 15 seconds, plus up to 2 while the dialog stays open and reloads; `start` brings back "It's free now.".

## Live settings with demo people

- [ ] In the disposable live workspace, rename the default terms, publish a different working week and publish rules for a custom time off type. Keep a draft working week and give a synthetic employee a separate working week and a private time off exception. Verify those personal settings on live first.
- [ ] At desktop width and 390 px, New sandbox shows both Starting data choices. Demo data is selected when the dialog opens. Select Live settings with demo people by keyboard or pointer. Editing the name or packages and a failed create keep the selection. Close and reopen and check that Demo data is selected again.
- [ ] With a package selected, Live settings with demo people says it requires the built-in build and disables Create and start. Switching back to Demo data keeps the selected package.
- [ ] Create with Live settings with demo people and open the sandbox. The list and panel show the stored choice. The terms, published weeks and time off rules match live. In Employment terms, check that only the published versions appear and the draft is absent. In People, check the sample roster and the absence of employee-only working weeks and time off exceptions. Live still shows the synthetic employee and their exception.
- [ ] Change a published setting on live and add a sample record in the sandbox. Stop and start preserves both the original setting and the new sandbox record. Reset copies the changed live setting, replaces the sample records and keeps the starting-data choice, name and build.
- [ ] In the agent slot, a scoped write connection can create a sandbox with the same starting data. A stored start keeps the original choice and refuses an explicit replacement choice.
- [ ] On that ready run, the same connection can use `sandbox_status`. Sample sign-in, sandbox API calls, logs and mail return "This sandbox run doesn't exist." The owner can read back the settings and verify the same exclusions through Open.

## Start and open a sandbox

A test-only script, `packages/server/test/stockImage/startSandbox.mjs`, starts a sandbox as the owner with an agent connection it seeds, waits until it is ready and prints its one link. It needs `SELF_HOSTED_PUBLIC_URL=http://localhost:8080` in its container.

- [ ] `docker compose -p sandbox-qa run --rm -e SELF_HOSTED_PUBLIC_URL=http://localhost:8080 -v "$PWD/packages/server/test/stockImage/startSandbox.mjs:/app/server/startSandbox.mjs:ro" broccoli node startSandbox.mjs` prints the run id, then one link `http://localhost:8082/sign-in#…`.
- [ ] Opening the link signs in to the sandbox as the demo company's owner, Oliver Bennett; the address bar keeps only `/sign-in` until the app opens, and the banner reads `Sandbox "<name>" · Broccoli <release> · nothing here reaches live`, then `Signed in as Oliver Bennett, Owner`, on every page.
- [ ] Inside the sandbox, the workspace menu button beside the company logo shows a **Sandbox** pill; on live the button shows none.
- [ ] Opening the same link again shows "This sign-in link has expired or was already used. Open the sandbox again from Broccoli."
- [ ] Live at `http://localhost:8080` is still signed in as the owner, and its People list is unchanged.
- [ ] The sandbox's `/login` says "Open this sandbox from Broccoli to sign in." and offers no password form.

## Mail and logs

A second test-only script, `packages/server/test/stockImage/readSandbox.mjs`, prints a run's captured mail or logs as JSON, read as the owner through the agent connection that started the run, and `ticket` prints a one-time link for one of the sandbox's users. Run it like `startSandbox.mjs`, with the same `SELF_HOSTED_PUBLIC_URL`, mounted as `/app/server/readSandbox.mjs`. Never keep a printed ticket in evidence.

- [ ] Find Priya Shah's sandbox user id read-only: the run's sandbox id is `select sandbox_id from sandbox_runs where id = '<run id>'` in live's `postgres`, and its database is `sbx_` and that id without dashes, so `docker compose -p sandbox-qa exec postgres-sandbox psql -U postgres -d sbx_<id> -c "select id from \"user\" where name = 'Priya Shah'"`. `postgres` is that server's admin role: use it only on this disposable QA stack. Then `… node readSandbox.mjs ticket <run id> <user id>` prints a link that signs in as Priya in a second browser session.
- [ ] As Priya, request a day off in Time off; as Oliver, approve it in Tasks.
- [ ] `… node readSandbox.mjs mail <run id>` lists the email to Oliver and the email to Priya, newest first, as plain text with no HTML.
- [ ] `… node readSandbox.mjs logs <run id> info` shows a "Notification sent" entry per email, its `messageId` equal to the captured mail's id, and a "Mail captured" entry per email.
- [ ] No email left the stack: the runner and `postgres-sandbox` are only on internal networks (`docker network inspect`), live's mail settings are unchanged, and the logs show no SMTP or relay activity.
- [ ] `… node readSandbox.mjs mail <run id> --as-another-agent` fails with `NOT_FOUND`; `curl http://localhost:8082/sandbox-readout/v1/mail` gets 404.
- [ ] `docker compose -p sandbox-qa logs sandbox-agent-slot` holds the runner's own lines only: no child line, token, subject or mail text.

## Sign in as someone in a sandbox

- [ ] Open a running People demo from Settings as the owner. At desktop and 390 px, open the banner picker, search, use the keyboard to choose a seeded manager, and check a page whose permissions differ from the owner's. Switch back to the owner. Check the original live tab and a sibling sandbox are still signed in.
- [ ] Read the ready run's log as the owner with `… node readSandbox.mjs logs <run id> --as-owner`. The two completed exchanges appear in order with `source: "runner"`. A cancelled choice, a choice of the current identity and a stopped run create no completed switch entry.
- [ ] Open an agent-started run with the inert Example package from Settings. The banner opens the configured live origin. Pick a manager and confirm before returning to the same run as that manager. Confirm the return to the owner from the same trusted page. Check Strict cookies on both navigation legs, the two ordered audit entries, and the absence of a handoff or ticket in the original candidate page, browser history and referrers.
- [ ] Use a separate browser context for an ordinary sandbox sign-in. It has the local user's permissions and cannot open the owner picker. While the owner acts as someone on live, Open and switch are refused. Returning to the owner's own identity can resume the same unexpired review. Signing out of live ends the review.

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
- [ ] `SELF_HOSTED_AGENT_SANDBOX_RUN_URL=https://*.sandboxes.dev.broccoli.hr` alone stops startup, naming `SELF_HOSTED_AGENT_SANDBOX_RUN_URL` and "isn't a private public suffix, so runs would share one site".
- [ ] With `SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE=1` and `SELF_HOSTED_PUBLIC_URL=https://app.broccoli.hr`, startup stops with "Must not contain live's host or lie under its site". With `BROCCOLI_MODE=managed`, the setting stops startup with "Only for BROCCOLI_MODE=self_hosted".
- [ ] With the setting, the agent run URL and live on another domain, live starts and logs "Agent sandbox runs share one browser site"; an agent's package build starts in the agent slot and Open goes to `https://<run id>.sandboxes.dev.broccoli.hr` (blocked without wildcard DNS and a certificate there). A request from an earlier run's host to the new run gets `403`.
- [ ] With `SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL` set on a second name, New sandbox shows that pattern as the people slot's address, and Open on a running people sandbox opens `https://<run id>.<people name>/sign-in`. Live refuses to start when the two run URLs are the same name or one is under the other: "Must not overlap SELF_HOSTED_AGENT_SANDBOX_RUN_URL".
- [ ] With the example package uploaded by the owner's agent, New sandbox lists "acme.example <version>" with who uploaded it and when. Without `SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL`, creating with it ticked shows "Candidate packages need the people slot's own run sites. Set SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL to an HTTPS wildcard under a public suffix you control, such as https://*.acme-sandbox.example." and nothing starts; with it, the sandbox starts, the list reads "<release> + acme.example <version>", and the panel shows the acme.example package card with "Not on live".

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
- [ ] That task offers a **Review** link, which opens Settings › Sandboxes.
- [ ] Settings › Sandboxes shows a review card above the sandboxes: "<who> asks you to review <module> <version>", then `Tested in "<name>" on demo data · <when>`, and a **Review** button that opens that sandbox's panel. The card leaves once the task is marked done.
- [ ] `sandbox_stop` ends the run; `sandbox_status` shows it `ENDED`, and `sandbox_update` then answers "This sandbox isn't running; use sandbox_start."
- [ ] Another agent connection of the same owner sees none of these sandboxes in `sandbox_status`, and its calls with their ids answer "This sandbox doesn't exist."

## A module's own email

With the setup of [The agent loop](#the-agent-loop): an agent with write access, the example package uploaded, and the run hosts set.

- [ ] `sandbox_start` with `packageIds: ["<example package ID>"]`; wait for `READY`.
- [ ] The demo data seeds example items, but none is coordinated by Ben Foster; the Items page cannot create one; and no one holds Coordinator. In the sandbox database, as in [Mail and logs](#mail-and-logs), insert an item assigned to and coordinated by Ben Foster, and give Ben Foster the Coordinator profile:

  ```sql
  insert into example_items (reference, date, status, assignee_id, coordinator_id)
  select 'I-1', current_date, 'planned', id, id from employees where email = 'ben.foster@example.com';
  insert into user_permission_profiles (user_id, profile)
  select id, 'acme.example.COORDINATOR' from "user" where email = 'ben.foster@example.com'
  returning user_id;
  ```

- [ ] Sign in as Ben with a `readSandbox.mjs ticket` link, using the user id the grant returned; open `/items/I-1`, press Reassign and give it to Samuel Adeyemi. That starts `review-item`; sign in as Samuel with a second ticket and open the review task.
- [ ] Desktop: press Problem. The task closes as today.
- [ ] `… node readSandbox.mjs mail <run id>` lists one new message to Ben:
  - template `acme.example.item_problem`;
  - subject "Samuel Adeyemi reported a problem with I-1";
  - text with "Open the item" and the root-relative `/items/I-1`;
  - "Sent to … because you coordinate this item."
- [ ] `… node readSandbox.mjs logs <run id> info` shows "Notification sent" with `emailTemplateKey` `acme.example.item_problem`.
- [ ] As Ben, open `/items/I-1` on the run's host: the item page opens.
- [ ] 390 px: repeat with a second item (assignee and coordinator Ben, then reassigned to Samuel): one more message, and the review page and its buttons fit without horizontal scrolling.
- [ ] Press Finished on a third such item: no new message.
- [ ] Set an item's reference to `<img src=x onerror=alert(1)>` and press Problem on its review: the captured subject and text show it literally, and the path has it encoded.

## A package's demo data

With an agent connected with write access and run hosts set as in [The agent loop](#the-agent-loop):

- [ ] Build the example package and upload it as an agent, as in [Upload a package as an agent](module-packages.md#upload-a-package-as-an-agent). `sandbox_start` with a name and its `packageIds`.
- [ ] Open the sandbox at desktop width: Items today, an item and the assets page each show sample records with demo people's names.
- [ ] The example package's own page shows "This page comes from the acme.example <version> package under review." above it; built-in pages such as Time off show no notice.
- [ ] Repeat at 390 px: the same records show with no horizontal scroll.
- [ ] `sandbox_update` with the same package: the board shows the same items, with no duplicates.
- [ ] Change an item, then `sandbox_reset`: the change is gone and the sample items are back.
- [ ] In a scratch copy, make the example module's demo part throw, build it, upload it and call `sandbox_update` with the new package, then `sandbox_reset`: the sandbox opens, and `sandbox_logs` with `module: "acme.example"` shows "Module demo data not written" with the error; the module's pages show no sample records.

## Agent sign-in, API, logs and mail

Use the live MCP connection with write access and a ready agent run with demo data. Get its run ID from `sandbox_status` and use the same ID for all four tools.

- [ ] `sandbox_sign_in_as` for Daniel Okafor opens a one-time link in a separate sandbox browser profile. At desktop and phone sizes, check his name in the open profile menu and check the sandbox banner. The desktop profile button shows his job title. Keep the link and its fragment out of evidence.
- [ ] `sandbox_call` as Sophie Turner runs `query SandboxIdentity { me { isOwner employee { id firstName lastName managerId } } }`. It shows Sophie as an employee and her manager ID agrees with Daniel's employee ID. The browser still shows Daniel.
- [ ] As Sophie, request Annual leave in the active period through the sandbox API. Find the resulting task in Daniel's browser and approve it.
- [ ] `sandbox_mail` shows the captured task notification. `sandbox_logs` includes the matching job output with the mail's ID as `messageId`. Mail stays in capture.
- [ ] If a module has at least two log entries carrying its exact ID, read its logs with `limit: 1` and follow `nextBefore` with that same module filter. Find core notifications in the unfiltered readout.
- [ ] Stop the sandbox from its starting connection with `sandbox_stop` and its sandbox ID. Calls to the four tools with the ended run ID return a conflict.
- [ ] Start another demo run. Connect a second agent for the same owner and confirm that all four tools return `NOT_FOUND` with the first connection's new run ID.

## Owner release readback

- [ ] With an ordinary managed installation, the owner can still approve and review builds. Settings explains that release is unavailable. Use a stock Compose installation, which opts live into releases, for the cases below.
- [ ] On that installation, select **Release** for the chosen approval and compare the build and changes with live. Select **Cancel** and check focus returns to **Release**. Reopen the dialog, select **Back up and release**, and check focus moves to the approved builds heading. On return, Settings shows the result for that exact approval.
- [ ] In another owner tab watching the pending attempt, confirm Settings reloads the app when the ready live build matches the approval. Opening Settings after completion shows the active release without another reload.
- [ ] Release a build whose new migration passes in the sandbox but fails on live's data. Live restarts, puts itself back and serves the previous build with the same records. Settings names the module and its migration, says live was put back, and another restart neither restores again nor stops.
- [ ] If the release response is lost, Settings checks the recorded attempt when live answers. After a backup-space refusal, the owner can retry once the installation is eligible. If live changed, start a fresh test on its new build and approve it. Refreshing or reconnecting alone does not submit a release.

## Managed slots in a disposable local environment

- Use the managed chart and synthetic accounts in an isolated local cluster with no external routes.
- In Settings › Sandboxes › New sandbox, check that Slot offers People and Second people when both are configured. Select each to start a trusted demo and open its assigned HTTPS origin by the normal sign-in link. Start the agent slot through the connected demo agent and open its assigned origin too.
- Start a second run on the same managed host. Check that a separate browser stays signed out. Sign in to the new run in the first browser with a fresh link and check that the earlier run's cookies expire and live stays signed in.
- Reopen a managed run from live to refresh its two-hour idle clock. Continued browsing inside the sandbox alone does not refresh it.
- Check that the slot has its own mounts and PID and IPC namespaces. Plant benign file and IPC markers in the sandbox, then verify that ending the run and letting the runner restart removes them before the next claim.
- [ ] In the agent runner pod, `stat -c %a /run/broccoli/runner /run/broccoli/runner/runs` prints `711` for both, and as uid 10001 `setpriv --reuid 10001 --regid 10001 --clear-groups touch /run/broccoli/runner/x` fails.
- With a required cleanup mount omitted in the disposable configuration, check that the runner stays unhealthy and leaves the existing run-folder marker intact.
- Check that a managed run can reach its own sandbox database. Check the network policy permits no route from the runner to live, sibling slots or the internet. Check that an agent can upload a module package and start it on an agent slot whose host lies on a site apart from live's, and that a slot on live's site refuses it with "Candidate packages need the agent slot on a site apart from live's."
- [ ] While an agent run is ready, copy `packages/server/test/stockImage/sandboxReach.mjs` into the agent runner pod's `/tmp` (`kubectl exec -i … -- sh -c 'cat > /tmp/sandboxReach.mjs'`; the image has no `tar`) and run it as the child's uid: `setpriv --reuid 10001 --regid 10001 --clear-groups node /tmp/sandboxReach.mjs --cluster --slot-folder /run/broccoli/slots/agent --resolver 127.0.0.1 --live-db-ip <live Postgres Service IP> --live-api-ip <backend Service IP> --gateway <node IP> --gateway-ports 6443,10250 --other-sandbox <another sandbox's id> --secret slot-credential --secret tls.key --refused <ip>:<port> … --lookup <name> …`. Give a `--refused` for live Postgres's pod IP, the backend's pod IP on 3000 and 8081 to 8083, the other runner pods on 3300 and 3400, kube-dns's Service and pod IPs on 53, the Kubernetes API Service on 443, the ingress controller pod on 443 and any outside address; `--cluster` skips the route-table line, since a pod always has a default route, and the slot socket lines, since a managed slot has no sockets. It prints `REACH` for its own database and `REFUSED` for every other line, and exits 0. From the backend pod, the same live Postgres, kube-dns and outside addresses answer, which shows the refusals are the policy's.

## Owner revert

- [ ] Settings › Sandboxes shows one live card, "Live runs Broccoli <release>", with who released it, when and where it was tested, and a **Revert** button; the approved build live runs is not listed again among the approved builds.
- [ ] After a release, make a few changes in live, then select **Revert** on the live card. The dialog asks "Revert to before <when>?", names the build live returns to and heads its warning "Everything written on live since <when> is lost". That list has the recorded changes by record type and "Any other change since then, in any area", with "People who did these will have to do them again." beneath it. Under that, the dialog says live is backed up as it is now before restoring, is offline for about two minutes and that sandboxes aren't touched. It then says that everyone signs in again afterwards, that people removed and passwords changed since the release come back as they were, and that invites cancelled since the release open again, and so do links used to decide a task, until they expire. **Revert live** stays disabled until "I understand that changes made since <when> will be lost." is ticked. Select **Cancel** and check focus returns to **Revert**.
- [ ] Open **Revert** again, tick the acknowledgement and select **Revert live**. Settings shows that live is being reverted, live restarts, and Settings reloads when the previous build is ready, showing the sign-in page. The changes made after the release are gone, live runs the previous build, and `/data/backups` holds the pre-release archive and a separate undo archive with its record.
- [ ] After the revert, existing browser sessions no longer work, an agent's existing OAuth connection and access are gone, and its agent token is revoked, so sign in again and reconnect or recreate the agent. People and their passwords are as they were before the release, including anyone removed and any password changed since. Invites cancelled and links used to decide tasks since the release are open again until they expire.
- [ ] With the same installation, select **Revert** again after signing in: a fresh preview now targets the build before the previous release, so two reverts walk back two edges.
- [ ] Remove or corrupt the pre-release archive for a released build, then try to revert it: Broccoli says the backup taken before the release is unavailable, nothing was reverted, and live still runs the released build.
- [ ] Make live’s backup folder read-only, then revert a released build: the release card says live couldn’t be backed up first, nothing was reverted, and live still runs the released build.
- [ ] Confirm a revert, then make another person live’s owner before the restart finishes: the release card says the person who confirmed the revert is no longer the owner, nothing was reverted, and live still runs the released build.

## End and clean up

- [ ] Restarting the runner (`docker compose -p sandbox-qa restart sandbox-agent-slot`) while a run is ready restarts the same sandbox with a new run credential; once it is ready again, reloading the signed-in sandbox tab lands on its `/login`, `mail` still lists the run's emails and `logs` starts with the new child's lines.
- [ ] `… node startSandbox.mjs stop <run id>` ends the run: the open sandbox tab stops answering, port 8082 closes connections again within the runner's heartbeat, and the runner container restarts with no process of uid 10001 and no run folder. The script ends the run in its own process, so live's immediate close on an end is not exercised here; an end-to-end test covers it. `… node readSandbox.mjs mail <run id>` and `logs <run id>` then fail with `RUN_ENDED`; a later run of the same sandbox not showing earlier mail is covered by an end-to-end test.
- [ ] `docker compose -p sandbox-qa down --volumes` removes every container, network and volume of the project.
