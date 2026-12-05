# QA: sandboxes

A manual check that the self-hosted Compose stack starts demo sandboxes in both slots, opens them with one-time links and cleans up after them. Run it on a fresh project of its own, so its volumes are its own; it needs host ports 8080, 8081 and 8082 free, since the slots' links name 8081 (people) and 8082 (agents).

## Start the stack

- [ ] `docker compose -p sandbox-qa up -d --build --wait` starts `broccoli`, `postgres`, `postgres-sandbox`, `sandbox-agent-slot` and `sandbox-people-slot`, all healthy, without an `.env`.
- [ ] `docker compose -p sandbox-qa images` shows `broccoli` and both runners on the same image ID, tagged `sandbox-qa-broccoli`; nothing was pulled for it.
- [ ] `docker inspect` shows `broccoli` on the project's `default` and `sandbox-admin` networks only, each runner only on its own slot network, and `postgres-sandbox` on `sandbox-admin`, `agent-slot` and `people-slot`, all three internal.
- [ ] On this stack at `http://localhost:8080`, hold setup and create the owner as in [QA setup](setup.md#hold-setup), so the instance has an owner.
- [ ] With no run, connections to `http://localhost:8081` and `http://localhost:8082` close without an answer.

## People slot from Settings

- [ ] As the owner, Settings shows Sandboxes under System, after Email. An admin sees no Sandboxes entry, and `/settings/sandboxes` sends them to Settings.
- [ ] Settings › Sandboxes reads "Live runs Broccoli <release> with no module packages." and, with no sandbox, "No sandboxes yet."
- [ ] New sandbox shows the people slot's address, `localhost:8081`, and "It's free now."; Create and start is disabled until the sandbox has a name.
- [ ] Creating "QA people" on demo data opens its panel, which shows Starting, then Running; the list shows it in the People slot.
- [ ] Open opens a new tab at `http://localhost:8081/sign-in`, signed in as the owner, with the sandbox banner; live's tab stays signed in and unchanged.
- [ ] With pop-ups blocked for live's address, Open shows "Your browser blocked the new tab. Allow pop-ups for this site, then select Open again." and no new tab opens.
- [ ] Do the first two checks of [Start and open a sandbox](#start-and-open-a-sandbox) now, then live, the agent slot and the people slot all stay signed in, each after reloading.
- [ ] Stop in the panel shows Stopped; `http://localhost:8081` closes connections at once.
- [ ] `docker compose -p sandbox-qa stop sandbox-people-slot` makes New sandbox say "Its runner isn't answering; check the sandbox-people-slot service." within 15 seconds, plus up to 2 while the dialog stays open and reloads; `start` brings back "It's free now.".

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

## End and clean up

- [ ] Restarting the runner (`docker compose -p sandbox-qa restart sandbox-agent-slot`) while a run is ready restarts the same sandbox with a new run credential; once it is ready again, reloading the signed-in sandbox tab lands on its `/login`.
- [ ] `… node startSandbox.mjs stop <run id>` ends the run: the open sandbox tab stops answering, port 8082 closes connections again within the runner's heartbeat, and the runner container restarts with no process of uid 10001 and no run folder. The script ends the run in its own process, so live's immediate close on an end is not exercised here; an end-to-end test covers it.
- [ ] `docker compose -p sandbox-qa down --volumes` removes every container, network and volume of the project, and `docker network ls` lists none of them.
