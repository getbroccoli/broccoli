# QA: sandboxes

A manual check that the self-hosted Compose stack starts a demo sandbox in the agent slot, opens it with a one-time link and cleans up after it. Run it on a fresh project of its own, so its volumes are its own; it needs host ports 8080 and 8082 free, since the agent slot's links always name 8082.

## Start the stack

- [ ] `docker compose -p sandbox-qa up -d --build --wait` starts `broccoli`, `postgres`, `postgres-sandbox` and `sandbox-agent-slot`, all healthy, without an `.env`.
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

## Isolation

- [ ] `docker compose -p sandbox-qa exec sandbox-agent-slot cat /proc/1/status` shows only the four capabilities in `CapBnd` and `NoNewPrivs: 1`; the child's `/proc/<pid>/status` shows uid and gid 10001, no groups and no capabilities.
- [ ] The child's environment holds only `BROCCOLI_MODE`, `SANDBOX_*`, `DATABASE_URL`, `DATA_DIR`, `PORT`, `WEB_DIR`, `NODE_ENV` and `LOG_LEVEL`.
- [ ] The logs of every service hold no password, credential, key, ticket or URL with a password.

## The agent loop

With an agent connected with write access as in [QA: connect your agent](connect-your-agent.md), and Fleet uploaded as in [QA: module packages](module-packages.md#upload-a-package-as-an-agent):

- [ ] `sandbox_start` with a name and the Fleet `packageId` is refused: "Sandboxes can't run uploaded modules yet."; nothing starts.
- [ ] `sandbox_start` with a name and no `packageIds` starts a demo sandbox; `sandbox_status` shows it `PREPARING`, then `READY` with its build, the release and the migrations it applied.
- [ ] A second `sandbox_start` is refused "The agent slot is busy; stop its sandbox first. To replace it, call sandbox_start again with replaceRunId <run id>."; calling it with that id ends the first run and starts the new one.
- [ ] `sandbox_update` keeps the sandbox's data and starts a new run; `sandbox_reset` starts it again on fresh demo data.
- [ ] `sandbox_request_review` on the ready sandbox puts "Review the sandbox build of <name>" on the owner's Today, with the run, release and note.
- [ ] `sandbox_stop` ends the run; `sandbox_status` shows it `ENDED`, and `sandbox_update` then answers "This sandbox isn't running; use sandbox_start."
- [ ] Another agent connection of the same owner sees none of these sandboxes in `sandbox_status`, and its calls with their ids answer "This sandbox doesn't exist."

## End and clean up

- [ ] Restarting the runner (`docker compose -p sandbox-qa restart sandbox-agent-slot`) while a run is ready restarts the same sandbox with a new run credential; once it is ready again, reloading the signed-in sandbox tab lands on its `/login`.
- [ ] `… node startSandbox.mjs stop <run id>` ends the run: the open sandbox tab stops answering, port 8082 closes connections again within the runner's heartbeat, and the runner container restarts with no process of uid 10001 and no run folder. The script ends the run in its own process, so live's immediate close on an end is not exercised here; an end-to-end test covers it.
- [ ] `docker compose -p sandbox-qa down --volumes` removes every container, network and volume of the project.
