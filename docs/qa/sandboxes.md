# QA: sandboxes

A manual check that the self-hosted Compose stack starts an agent's preview, opens it with one-time links, tries and publishes it in Studio and cleans up after it. Run it on a fresh project of its own, so its volumes are its own; it needs host ports 8080 and 8082 free, since the slot's links name 8082.

## Start the stack

- [ ] `docker compose -p sandbox-qa up -d --build --wait` starts `broccoli`, `postgres`, `postgres-sandbox` and `sandbox-agent-slot`, all healthy, without an `.env`. The one-shot `ready` service prints the address and exits, which can make `--wait` return 1; that is fine when `ready` exited 0 and every other service is healthy (`docker compose -p sandbox-qa ps -a`).
- [ ] `docker compose -p sandbox-qa images` shows `broccoli` and the runner on the same image ID, tagged `sandbox-qa-broccoli`; nothing was pulled for it.
- [ ] `docker inspect` shows the runner only on `agent-slot`, and `postgres-sandbox` on `sandbox-admin` and `agent-slot`, both internal.
- [ ] On this stack at `http://localhost:8080`, hold setup and create the owner as in [QA setup](setup.md#hold-setup), so the instance has an owner.
- [ ] With no run, connections to `http://localhost:8082` close without an answer.

## Settings › Studio

- [ ] As the owner, Settings shows Studio last under Modules, after Manage modules. An admin who isn't the owner sees no Studio entry, `/settings/studio` sends them to Settings, and `/settings/sandboxes` no longer exists.
- [ ] With no agent connected and no token of Read and write with Sandboxes, and nothing previewed or published yet, Studio shows "Your agent builds Broccoli around your company", and three prompts under "Try asking". On the right, "Connect your agent" with "Takes about 2 minutes." shows the same connect block as Your agent: the Claude, ChatGPT and Claude Code or Codex tabs, and the "Waiting for …" line. It shows no tabs and no breadcrumb. Below 1000 px the two columns stack.
- [ ] Check the Claude and ChatGPT tabs and the shared ChatGPT plugin on HTTPS, and the secure address card on HTTP, as in [Connect your agent](connect-your-agent.md).
- [ ] Connect Claude with the page open, as in [QA: connect your agent](connect-your-agent.md): the Studio and Published tabs appear without a reload.
- [ ] Start the owner's preview with `startSandbox.mjs` as in [Start and open a sandbox](#start-and-open-a-sandbox). The Studio tab shows one preview and no list.
- [ ] Before the first change, the Studio tab shows "<owner>’s agent is connected", "Ask it for your first change", the three prompts each with a Copy button, and "What happens next" with three numbered steps: "Your agent builds it", "You preview it" and "You publish it".

## Start and open a sandbox

A test-only script, `packages/server/test/stockImage/startSandbox.mjs`, starts a sandbox as the owner with an agent connection it seeds, waits until it is ready and prints its one link. It needs `SELF_HOSTED_PUBLIC_URL=http://localhost:8080` in its container.

- [ ] `docker compose -p sandbox-qa run --rm -e SELF_HOSTED_PUBLIC_URL=http://localhost:8080 -v "$PWD/packages/server/test/stockImage/startSandbox.mjs:/app/server/startSandbox.mjs:ro" broccoli node startSandbox.mjs` prints the run id, then one link `http://localhost:8082/sign-in#…`.
- [ ] Opening the link signs in to the sandbox as the demo company's owner, Oliver Bennett; the address bar keeps only `/sign-in` until the app opens, the browser tab shows Broccoli's icon while `/sign-in` shows, and the amber banner reads **Preview** · `<preview name> · your team doesn’t see this` (no package ids), then `Viewing as Oliver Bennett (Owner)` and **Back to Broccoli**, on every page.
- [ ] Inside the sandbox, the workspace menu button beside the company logo shows a **Sandbox** pill; on live the button shows none.
- [ ] Opening the same link again shows "This sign-in link has expired or was already used. Open the sandbox again from Broccoli."
- [ ] Live at `http://localhost:8080` is still signed in as the owner, and its People list is unchanged.
- [ ] The sandbox's `/login` says "Open this sandbox from Broccoli to sign in." and offers no password form.
- [ ] The sandbox's profile menu has no "Password" item, and same-origin JSON POST requests to `/api/auth/change-password`, `/api/auth/request-password-reset` and `/api/auth/reset-password` each answer 404.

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

- [ ] Open the running demo preview as the owner, from the link `startSandbox.mjs` printed. At desktop and 390 px, open the banner picker, search, use the keyboard to choose a seeded manager, and check a page whose permissions differ from the owner's. Check the preview is still on the same page and query after the switch. Switch back to the owner. Check the original live tab is still signed in.
- [ ] Each person's second line shows their job title and, when their manager is in the list, "reports to <manager>"; searching a job title finds them; the role label sits on the right. Clicking a manager in the list or under a person selects them, and **Confirm switch** stays the one step that switches.
- [ ] Read the ready run's log as the owner with `… node readSandbox.mjs logs <run id> --as-owner`. The two completed exchanges appear in order with `source: "runner"`. A cancelled choice, a choice of the current identity and a stopped run create no completed switch entry.
- [ ] Open an agent-started run with the inert Example package from Studio's **Preview**. The banner opens the configured live origin. Live's page reads "Try the preview as someone else", under it the preview's name, and in the footer "Only you can do this. Each switch is noted in the preview's log." with Broccoli's version in small grey text and no run id. Pick a manager and confirm before returning to the same run as that manager. Confirm the return to the owner from the same trusted page. Check Strict cookies on both navigation legs, the two ordered audit entries, and the absence of a handoff or ticket in the original candidate page, browser history and referrers.
- [ ] From a record page in the preview, **Sign in as…** and confirm: the preview opens on the same page and query. Change the review page's `return` to `//elsewhere.example.com` and confirm: the preview opens `/`.
- [ ] Use a separate browser context for an ordinary sandbox sign-in. It has the local user's permissions and cannot open the owner picker. While the owner acts as someone on live, **Preview** and switch are refused. Returning to the owner's own identity can resume the same unexpired review. Signing out of live ends the review.

## Isolation

- [ ] `docker compose -p sandbox-qa exec sandbox-agent-slot cat /proc/1/status` shows only the four capabilities in `CapBnd` and `NoNewPrivs: 1`; the child's `/proc/<pid>/status` shows uid and gid 10001, no groups and no capabilities.
- [ ] The child's environment holds only `BROCCOLI_MODE`, `SANDBOX_*` (with the readout token), `DATABASE_URL`, `DATA_DIR`, `PORT`, `WEB_DIR`, `NODE_ENV` and `LOG_LEVEL`.
- [ ] `readout.sock` in the slot folder is `root:node` 0660, and uid 10001 can't open it (`setpriv --reuid 10001 --regid 10001 --clear-groups`).
- [ ] The logs of every service hold no password, credential, key, ticket or URL with a password.

## Browser policy

- [ ] On the sandbox origin, `/favicon.svg` and `/favicon.ico` answer images, not the app shell.
- [ ] On a signed-in sandbox page, the browser tab shows the company logo when the company has one and Broccoli's icon when it has none, and the console shows no content security policy violation.
- [ ] Walk the sandbox (People with an employee's details, Time off booking with its toast, a page with the company logo) with the browser console open: no content security policy violation, and every answer of port 8082, a `404` included, has the runner's `Content-Security-Policy`, whose script hash equals SHA-256 of the import map in `/app/web/index.html`, and `Cross-Origin-Opener-Policy: same-origin`.
- [ ] Live's `/` at `http://localhost:8080` is `/app/web/index.html` byte for byte; the sandbox's `/` adds only `<script src="/zod-config.js"></script>`.
- [ ] On `http://localhost:8082`, `navigator.serviceWorker.register("/sw.js")` rejects and `navigator.serviceWorker.getRegistrations()` is empty.
- [ ] Start a second run of the sandbox and open its link in the same browser: its sign-in expires the first run's session cookie, and live at `http://localhost:8080` is still signed in. Both runs share the slot's origin, so the first run's open tab now acts as the second; only run hosts keep runs apart.

## Run hosts

Needs a wildcard DNS name and certificate under a private public suffix, and a proxy that keeps the `Host` header, as in the [setup guide](../guides/setup-guide.md#sandbox-run-hosts). On a disposable QA stack, use a browser in a container without a network and a local TLS stand-in that routes by server name to live and the slot, so no real host is contacted.

- [ ] With `SELF_HOSTED_AGENT_SANDBOX_RUN_URL` set, `startSandbox.mjs` prints a link `https://<run id>.<name>/sign-in#…`; it signs in with a `__Host-broccoli-sandbox-agent-<run id>.session_token` cookie that is `Secure`, `HttpOnly`, `SameSite=Strict` and has no `Domain`.
- [ ] After a second run starts, the first run's host answers `421`, and a cross-site request to the new run's `/` gets `403` while a cross-site link to its `/sign-in` opens the page without cookies.
- [ ] No request the runner forwards to the child carries live's or another run's cookie names.
- [ ] `SELF_HOSTED_AGENT_SANDBOX_RUN_URL=https://*.sandboxes.dev.broccoli.hr` alone stops startup, naming `SELF_HOSTED_AGENT_SANDBOX_RUN_URL` and "isn't a private public suffix, so runs would share one site".
- [ ] With `SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE=1` and `SELF_HOSTED_PUBLIC_URL=https://app.broccoli.hr`, startup stops with "Must not contain live's host or lie under its site". With `BROCCOLI_MODE=managed`, the setting stops startup with "Only for BROCCOLI_MODE=self_hosted".
- [ ] With the setting, the agent run URL and live on another domain, live starts and logs "Agent sandbox runs share one browser site"; an agent's package build starts in the agent slot and Open goes to `https://<run id>.sandboxes.dev.broccoli.hr` (blocked without wildcard DNS and a certificate there). A request from an earlier run's host to the new run gets `403`.

## Reach

A third test-only script, `packages/server/test/stockImage/sandboxReach.mjs`, checks from inside the runner, as the child's uid, that a sandbox reaches its own database and nothing else. It sends TCP only to the addresses you give it, from `docker inspect` of this project, and finds the internet by the route table and resolver configuration, without a packet.

- [ ] With a second sandbox created and stopped, `docker compose -p sandbox-qa exec -T --user 10001:10001 sandbox-agent-slot node --input-type=module - --live-db-ip <postgres IP> --live-api-ip <broccoli IP> --gateway <agent-slot gateway> --gateway-ports 8080,8082 --other-sandbox <its id> < packages/server/test/stockImage/sandboxReach.mjs` prints `REACH` for its own database, `REFUSED` for every other line, and exits 0; `MISSING` means a target doesn't exist and proves nothing, and `TIMEOUT` means no connection was seen, so use the addresses of this stack, not an earlier one. The resolver line shows only Docker's embedded resolver is configured, not that it forwards no query.
- [ ] After `startSandbox.mjs stop <run id>`, the old `DATABASE_URL` is refused.

## Room and limits

- [ ] `docker compose -p sandbox-qa exec sandbox-agent-slot cat /proc/mounts` shows the tmpfs sizes 1m for `/run/broccoli/runner`, 512m for its `runs` and 64m for `/tmp`; the runner stays healthy.
- [ ] `docker compose -p sandbox-qa exec broccoli ls /run/broccoli/sandbox-postgres-data` works and the mount is read-only.

## The agent loop

With an agent connected with write access as in [QA: connect your agent](connect-your-agent.md), and the example module uploaded as in [QA: module packages](module-packages.md#upload-a-package-as-an-agent). An owner's agent starts on a copy of live by default, so the starts in this section and the next two pass `startingData: "DEMO_DATA"` unless they name another:

- [ ] After the upload, recreate the `broccoli` service without `SELF_HOSTED_AGENT_SANDBOX_RUN_URL`: `sandbox_submit_candidate`, and `sandbox_start` with a name and the `packageIds` of an earlier upload, are refused: "Candidate packages need the agent slot's own run sites. Set SELF_HOSTED_AGENT_SANDBOX_RUN_URL to an HTTPS wildcard under a public suffix you control, such as https://*.acme-sandbox.example."; nothing starts.
- [ ] With the run hosts of [Run hosts](#run-hosts) set, `sandbox_start` with that same `packageIds` input starts; once `READY`, a link from `readSandbox.mjs ticket` as in [Mail and logs](#mail-and-logs) signs in on the run's own host, which shows the Example module page, `sandbox_status` with the returned `sandboxId` lists `acme.example` with its digest and journal `__example_migrations` with `applied: 2`, and live at `http://localhost:8080` still has no Example module entry.
- [ ] Submit a sample request on the sandbox's `/f/acme.example/request` page. In the sandbox database, read its row in `example_requests` and note its ID. Use the sandbox database lookup and read-only access from [Mail and logs](#mail-and-logs).
- [ ] In a scratch checkout, set the example manifest to version `0.1.1`. Append a migration that creates `example_notes`, with a journal timestamp newer than `0001_requests`. Build and upload the new package. Call `sandbox_update` with the existing `sandboxId` and `packageIds: ["<0.1.1 package ID>"]`. For that `sandboxId`, status reports `READY`, `releaseStep: APPLIED` and `applied: 3` for `__example_migrations`, and the earlier sample request is still there: the update kept the preview's test data, and Studio's preview card says "Keeps your test data from the last version."
- [ ] Keep the appended migration in the scratch checkout, set the manifest to version `0.1.2` and edit the applied `0001_requests.sql` migration by adding a nullable column. Build and upload it separately, then call `sandbox_update` with the same `sandboxId` and the new ID in `packageIds`. The kept database refuses the edited migration, so the run restarts once on fresh demo data: status reports `READY`, `releaseStep: APPLIED` and `applied: 3`, the sample request is gone, and Studio's preview card says "Test data was reset because a migration that already ran has changed."
- [ ] After `sandbox_stop` on that sandbox, `sandbox_start` with a name and no `packageIds` starts a demo sandbox; `sandbox_status` shows it `PREPARING`, then `READY` with its build, the release and the migrations it applied.
- [ ] A second `sandbox_start` with a new name and the same packages reuses the preview: the same `sandboxId` comes back, Studio still shows one preview, the run keeps the preview's test data, and the name is the new one.
- [ ] `sandbox_start` with `startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE"` and no `packageIds` starts the built-in build on live's published people and time-off settings with the demo company's people, its sample sign-in and API tools answer "This sandbox run doesn't exist." and its logs and mail can be read; the same start with `packageIds` is refused "Live settings with demo people require the built-in build."
- [ ] `sandbox_update` starts a new run on the kept test data, running only new migrations and the demo part of a module new to it; `sandbox_reset` starts it again on fresh demo data with the stored build, every migration and every demo part run again.
- [ ] With live set up through "Explore the demo", or signed in as an owner linked to a person record, `sandbox_request_review` on the ready sandbox puts "Try <preview name> in Studio" on the owner's Today, with the run in its history and the agent's note in its description; a build that changes one module names its version and module there, and one that changes none reads "Your agent's changes are ready to try." An owner without a person record is refused "The owner needs a person record in Broccoli to receive review requests."
- [ ] That task offers a **Preview in Studio** link, which opens Settings › Studio. Its panel offers the same link beside **Mark done**, and shows the first line of the agent's note.
- [ ] Marking again leaves one open task, with the new title and reason "A newer version is ready to preview." on the cancelled one; publishing the version cancels it with "Version <version> was published."
- [ ] On an installation that copies live, `sandbox_request_review` on an owner's preview started with `startingData: "DEMO_DATA"` answers `restartingOnLiveCopy: true`; Studio shows the preview starting, then ready on a copy of live with the same build and its ready mark. On a preview already on a copy of live it answers `false` and the run stays.
- [ ] `sandbox_status` shows the ready mark (`readyDigest`) equal to the build's digest; Studio lists the `note` passed to `sandbox_request_review` under "What it adds"; an update to a new build clears it, and a restart with the same packages keeps it.
- [ ] `sandbox_status` shows `lastPublish` with this preview's newest publish attempt, or null before the first; marking ready never publishes.
- [ ] With a token of Read and write, `sandbox_publish` is not in `tools/list`, and calling it answers 403. With an owner's token of Read and write with "Can publish" and Sandboxes, on a preview of a package build that changes exactly one module, after `sandbox_request_review` and once `run.state` is `READY`, `sandbox_publish` with the `sandboxId`, `run.runId` as `runId` and `readyDigest` as `buildDigest` publishes as Publish in Studio does: live restarts on the new release, the owner's review task closes, and `lastPublish` reaches `PUBLISHED`. Before review, with the current `run.runId` and `buildDigest`, it answers CONFLICT, saying to wait for `READY`, request review and pass `run.runId` and `readyDigest`, and nothing is published. Another person's preview answers that the sandbox doesn't exist.
- [ ] `sandbox_stop` ends the run; `sandbox_status` shows it `ENDED`, and `sandbox_update` then answers "This sandbox isn't running; use sandbox_start."
- [ ] Another connection of the same person, such as after a new consent or with an agent token, sees the same preview and its ready mark in `sandbox_status`, and can update it; the agent of a person who isn't the owner is refused.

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

## Previewing and publishing in Studio

Use a stock Compose installation, which opts live into releases and has backups, with an agent that has write access. On an ordinary managed installation, publishing is unavailable.

- [ ] The agent uploads the template module at 0.1.1, starts it named "Example items" with `sandbox_start` and marks it with `sandbox_request_review` and the note "Adds X\nAdds Y". The owner's Today gets "Try Example items in Studio", and **Preview in Studio** opens Settings › Studio.
- [ ] The Studio tab's card is titled with the preview's name, "Example items", with the pill "Ready to preview", "Version 0.1.1 · built by <owner>'s agent · <time>" naming the owner by their person record's name, the same name Your agent shows, even when their account is named differently, the agent's note as a checked list under "What it adds", and "The preview uses a copy of your company’s data. Your team sees nothing until you publish.", with the primary **Preview** and **Publish…**. Below it: "Open the preview, then tell your agent what to change. Publish when you’re happy."
- [ ] **Preview** opens the preview in a new tab, signed in as the owner, on the first page the build adds to the menu; a build that adds no page opens Today. With pop-ups blocked it shows "Your browser blocked the new tab. Allow pop-ups for this site, then select Preview again." and no new tab opens.
- [ ] `sandbox_update` to 0.1.2 and `sandbox_request_review` again leave one open task, now "Try Example items in Studio"; the card shows 0.1.2.
- [ ] `sandbox_stop` keeps the card's version and reads "Preview restarts it with the same packages", with no **Publish…**; **Preview** starts it again, the card reads "Starting the preview…" with **Publish…** disabled until it is ready, and then **Publish…** works.
- [ ] **Publish…** asks "Publish to your team?" with no empty band under the title, the lines "Everyone at <company> gets this version, as their access allows." or, once live's menu names the module, "Everyone at <company> gets <menu label>, as their access allows.", "Nothing made in the preview comes along: sample data and anything you added there stay behind." and "Broccoli pauses for about a minute while it updates. You can undo it from Published.", small grey "Version 0.1.2", **Cancel** and **Publish**; Cancel leaves nothing published.
- [ ] **Publish** shows "Publishing version 0.1.2" with "Backed up", "Updating your data" and "Restarting Broccoli (about a minute)", keeps that state while live restarts with no error, reloads once, then shows the live card: the module with the pill "Live for your team", "Version 0.1.2 · published by you today <time>", the note under "What it adds", and below it "Want it to do more? Ask your agent to improve it or add new features." The card stays until the agent sends a new change: a `sandbox_update` turns it into "Your agent is building" with "Your agent sends you a link when it’s ready to try." and no **Preview**. If that preview stops before the agent marks it ready, the card loses its "Agent is working" pill and reads "The preview stopped while your agent was away. Ask it to carry on."
- [ ] The live card and the Published tab name the module in words, such as "Parking" for `acme.parking`, never by its id. The Published tab shows "Version 0.1.2 · your team uses it · published by you today <time>", and History reads "0.1.2 · Parking · Published by you". After a second version, both cards head the note "What's new since v<previous version>". Under "Danger zone" "Undo version 0.1.2" offers **Undo…**. The Studio tab offers no undo.
- [ ] The review task is cancelled with the reason "Version 0.1.2 was published."
- [ ] With the Publish dialog open on 0.1.2, have the agent update the preview to 0.1.3. Publish shows "The preview changed since you tried it", "You tried 0.1.2 · <time>", "Now in the preview 0.1.3 · <time>" and "Nothing was published. Preview the new version, then publish.", with **Close** and **Preview**, and History gains no row.
- [ ] The agent uploads 0.1.3 with a migration that fails on live's data and marks it; publish it from Studio. Live comes back as it was, the card says "Couldn't publish version 0.1.3", "Broccoli is back to how it was at <time>. Your team still has 0.1.2." and "<owner>'s agent can see the error. Ask it for a fix."; **Show error** names the module and its migration only, and History reads "Didn't publish, put back automatically".
- [ ] `sandbox_status` then reads `lastPublish.outcome` `PUBLISH_FAILED_AND_PUT_BACK` with `failure` and `failedMigration`, and the agent fixes the module and updates the preview.
- [ ] A startup refusal, such as live changing during the click, shows "Didn't publish version 0.1.3" with the reason line and History "Didn't publish, nothing changed"; where no reason is known, the line reads "Didn't publish. Nothing changed."
- [ ] Without backups, **Publish…** is disabled with one line saying this installation cannot release builds.
- [ ] Another owner tab watching the publish reloads once when it ends; opening Settings afterwards shows the live version without another reload.
- [ ] Publish again and leave Studio for Today before the publish ends. Coming back to Studio shows the new page's menu entry in the app menu, with no reload of this tab, and so does Today's menu.
- [ ] Publish and follow the restart until Studio reads the error page; **Try again** then shows the new page's menu entry, without another reload.
- [ ] In the open preview, the owner's banner shows **Publish…**; it opens live's Studio with the Publish dialog for the ready version. A person who isn't the owner, or the owner viewing as someone else, sees no **Publish…**.
- [ ] At 390 px **Preview** and **Publish…** share one row at full width, and the card stacks.

## Managed slots in a disposable local environment

- Use the managed chart and synthetic accounts in an isolated local cluster with no external routes.
- Start the agent slot through the connected demo agent and open its assigned HTTPS origin by the normal sign-in link; Studio shows the preview.
- Start a second run on the same managed host. Check that a separate browser stays signed out. Sign in to the new run in the first browser with a fresh link and check that the earlier run's cookies expire and live stays signed in.
- Reopen a managed run from live to refresh its two-hour idle clock. Continued browsing inside the sandbox alone does not refresh it.
- Check that the slot has its own mounts and PID and IPC namespaces. Plant benign file and IPC markers in the sandbox, then verify that ending the run and letting the runner restart removes them before the next claim.
- [ ] In the agent runner pod, `stat -c %a /run/broccoli/runner /run/broccoli/runner/runs` prints `711` for both, and as uid 10001 `setpriv --reuid 10001 --regid 10001 --clear-groups touch /run/broccoli/runner/x` fails.
- With a required cleanup mount omitted in the disposable configuration, check that the runner stays unhealthy and leaves the existing run-folder marker intact.
- Check that a managed run can reach its own sandbox database. Check the network policy permits no route from the runner to live or the internet. Check that an agent can upload a module package and start it on an agent slot whose host lies on a site apart from live's, and that a slot on live's site refuses it with "Candidate packages need the agent slot on a site apart from live's."
- [ ] While an agent run is ready, copy `packages/server/test/stockImage/sandboxReach.mjs` into the agent runner pod's `/tmp` (`kubectl exec -i … -- sh -c 'cat > /tmp/sandboxReach.mjs'`; the image has no `tar`) and run it as the child's uid: `setpriv --reuid 10001 --regid 10001 --clear-groups node /tmp/sandboxReach.mjs --cluster --slot-folder /run/broccoli/slots/agent --resolver 127.0.0.1 --live-db-ip <live Postgres Service IP> --live-api-ip <backend Service IP> --gateway <node IP> --gateway-ports 6443,10250 --other-sandbox <another sandbox's id> --secret slot-credential --secret tls.key --refused <ip>:<port> … --lookup <name> …`. Give a `--refused` for live Postgres's pod IP, the backend's pod IP on 3000 and 8082, the other runner pods on 3300 and 3400, kube-dns's Service and pod IPs on 53, the Kubernetes API Service on 443, the ingress controller pod on 443 and any outside address; `--cluster` skips the route-table line, since a pod always has a default route, and the slot socket lines, since a managed slot has no sockets. It prints `REACH` for its own database and `REFUSED` for every other line, and exits 0. From the backend pod, the same live Postgres, kube-dns and outside addresses answer, which shows the refusals are the policy's.

## Undoing a publish in Studio

- [ ] Make a few changes in live after the publish, then select **Undo…** in the Published tab's danger zone. The dialog asks "Put back Parking 0.1.1?" and "Broccoli pauses for about a minute, then everyone signs in again and agents need connecting again.", and adds "<n> changes your team made since <time> will be lost."; **Cancel** leaves the live version. For a module's first version the dialog asks "Remove Parking?", says "This was its first version, so your team loses the whole module. Broccoli pauses for about a minute, then everyone signs in again and agents need connecting again." and offers **Remove it**.
- [ ] **Put it back** shows "Putting back version 0.1.1…" on the Published tab's version row, polls through the pause, reloads once, and History adds "Undone by you". The changes made after the publish are gone and live runs 0.1.1. `/data/backups` holds the pre-release archive and a separate undo archive with its record.
- [ ] Undo ended every agent connection and token. Unless a preview is ready, the Studio tab shows "Connect your agent" with "No agent is connected. Undoing a publish disconnects them all, so connect yours again.", and the Published tab keeps the history.
- [ ] After the undo, existing browser sessions no longer work and the agent's token is revoked, so sign in again and reconnect. People and their passwords are as they were before the publish, and invites cancelled and links used to decide tasks since then are open again until they expire.
- [ ] With the same installation, select **Undo…** again after signing in: it walks back another version.
- [ ] Remove or corrupt the pre-release archive, then select **Undo…**: the dialog says "Version 0.1.3 can’t be undone" with the reason and offers only **Close**, and live still runs the published version.
- [ ] Make live's backup folder read-only, then undo a version: the undo is refused at the restart, live keeps running the published version with its records, and nothing else changes.
- [ ] Confirm an undo, then make another person live's owner before the restart finishes: nothing is put back and live keeps running the published version.

## Live copy

- [ ] Studio shows no live copy or auto-publish switch.
- [ ] Have the owner's agent start the preview without `startingData`: it shows the real people, the Ready card says "The preview uses a copy of your company’s data.", and `sandbox_status` shows `startingData` `FULL_SNAPSHOT` with the warning "This preview holds a copy of live data: real people. Don't copy it into files, messages or code."
- [ ] Open a document or an attachment in the preview: it says "Not copied to the preview."; avatars and the company logo show, and the "Sandbox live copy made" log line counts `imagesSkipped` (0 under the 100 MiB cap).
- [ ] In the preview, reset a password or send an invite: the mail is captured in the preview and nothing arrives in a real inbox.
- [ ] Where live can't be copied, such as a live database URL with connection options, the owner's agent starts on demo data by default.
- [ ] An agent of a person who isn't the owner but may develop modules starts on demo data by default, and `startingData` `FULL_SNAPSHOT` is refused with "Only the owner's agent can start a sandbox on a copy of live."
- [ ] Starting with `startingData` `DEMO_DATA` restarts the preview on demo data, the card says "The preview uses sample data.", and the copy's database is gone (`docker compose -p sandbox-qa exec postgres-sandbox psql -U postgres -c '\l'`).
- [ ] The Allow page for a new agent says "Your agent sees your company’s data that you can read in Broccoli, including in previews."

## End and clean up

- [ ] Restarting the runner (`docker compose -p sandbox-qa restart sandbox-agent-slot`) while a run is ready restarts the same sandbox with a new run credential; once it is ready again, reloading the signed-in sandbox tab lands on its `/login`, `mail` still lists the run's emails and `logs` starts with the new child's lines.
- [ ] `… node startSandbox.mjs stop <run id>` ends the run: the open sandbox tab stops answering, port 8082 closes connections again within the runner's heartbeat, and the runner container restarts with no process of uid 10001 and no run folder; the slot folder's `ended-logs` keeps one snapshot of that run's lines. The script ends the run in its own process, so live's immediate close on an end is not exercised here; an end-to-end test covers it. `… node readSandbox.mjs logs <run id>` then returns the run's last page under the same read limits, and `mail <run id>` fails with `RUN_ENDED`. Start the sandbox again: once its next run is claimed, `logs <run id>` for the old run fails with `RUN_ENDED`, because only the slot's latest ended run is kept. A later run of the same sandbox not showing earlier mail is covered by an end-to-end test.
- [ ] `docker compose -p sandbox-qa down --volumes` removes every container, network and volume of the project.
