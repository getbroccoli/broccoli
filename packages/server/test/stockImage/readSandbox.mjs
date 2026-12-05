// Reads a sandbox run's captured mail or logs as live's owner, through the agent connection that
// started the run, and prints the page as JSON; `ticket` prints a one-time sign-in link for one of
// the sandbox's users. A QA fixture, never shipped. Run it in live's container, as
// `startSandbox.mjs`; `--as-another-agent` reads through a fresh connection instead.
import { randomUUID } from "node:crypto";

import {
  connectDatabase,
  createEventBus,
  createLogger,
  createSecretBox,
  ensureSecret,
  loadEnv,
  PrincipalSecurityContext,
  selfHostedAgentSlot,
  signSandboxTicket,
  transactor,
} from "@broccoli/api";

const args = process.argv.slice(2);
const asAnotherAgent = args.includes("--as-another-agent");
const [command, runId, extra] = args.filter((arg) => arg !== "--as-another-agent");
if (!["mail", "logs", "ticket"].includes(command) || !runId) {
  process.stderr.write(
    "Usage: node readSandbox.mjs mail <runId> | logs <runId> [minLevel] | ticket <runId> <userId>\n",
  );
  process.exit(2);
}
const env = loadEnv();
const slotFolder = env.deployment.mode === "self_hosted" ? env.deployment.agentSlotFolder : null;
if (!slotFolder) {
  process.stderr.write("Run it in live's container, which has the agent slot folder.\n");
  process.exit(2);
}
const logger = createLogger("warn");
const database = connectDatabase(env.databaseUrl, logger);
const pool = database.orm.$client;
const secretBox = createSecretBox(await ensureSecret(env.dataDir, "encryption-key"));
try {
  const { rows } = await pool.query(
    "select r.sandbox_id, r.via_agent_connection, s.secrets from sandbox_runs r join sandboxes s on s.id = r.sandbox_id where r.id = $1",
    [runId],
  );
  if (!rows[0]) throw new Error("No such run");
  if (command === "ticket") {
    const { sandboxKey } = JSON.parse(secretBox.decrypt(rows[0].secrets));
    const ticket = signSandboxTicket(
      { sandboxId: rows[0].sandbox_id, runId, userId: extra },
      sandboxKey,
      new Date(),
    );
    process.stdout.write(`http://localhost:8082/sign-in#${ticket}\n`);
  } else {
    const owner = await ownerContext(
      asAnotherAgent ? await seedConnection() : rows[0].via_agent_connection,
    );
    const page =
      command === "mail"
        ? await readouts().readMail(owner, { runId, before: null, limit: 50 })
        : await readouts().readLogs(owner, {
            runId,
            before: null,
            limit: 200,
            since: null,
            minLevel: extra ?? null,
          });
    process.stdout.write(`${JSON.stringify(page, null, 2)}\n`);
  }
} finally {
  await database.close();
}

/** Live's readout service for the agent slot; nothing here listens or works jobs. */
function readouts() {
  const slot = selfHostedAgentSlot({ slotFolder, release: "qa", prepareCommand: [] });
  return slot({
    orm: database.orm,
    transact: transactor(database.orm, createEventBus(logger)),
    secretBox,
    // Reads send no job.
    jobs: { send: () => Promise.reject(new Error("No jobs here")) },
    logger,
  }).readouts;
}

/** A new QA agent connection of live's owner, as `startSandbox.mjs` seeds one. */
async function seedConnection() {
  const clientId = randomUUID();
  const connectionId = randomUUID();
  await pool.query(
    "insert into oauth_client (id, client_id, name, redirect_uris) values ($1, $2, 'Sandbox QA', $3)",
    [randomUUID(), clientId, ["http://127.0.0.1:33418/callback"]],
  );
  await pool.query(
    "insert into oauth_consent (id, client_id, user_id, scopes, created_at, updated_at) select $1, $2, owner_user_id, $3, now(), now() from instance",
    [connectionId, clientId, ["broccoli:read", "broccoli:write"]],
  );
  return connectionId;
}

/** Live's owner, acting through the agent connection `connectionId`. */
async function ownerContext(connectionId) {
  const { rows } = await pool.query(
    'select u.id, u.email from instance i join "user" u on u.id = i.owner_user_id',
  );
  if (!rows[0]) throw new Error("Finish setup first: the instance has no owner");
  const user = {
    userId: rows[0].id,
    email: rows[0].email,
    isOwner: true,
    permissionProfiles: ["EMPLOYEE", "OWNER"],
    employeeId: null,
  };
  // Reading a run reads no employee.
  const directory = {
    employeeIdOfUser: () => Promise.resolve(null),
    managersAbove: () => Promise.resolve(new Map()),
    reportsBelow: () => Promise.resolve([]),
    ownersEmployeeId: () => Promise.resolve(null),
    usersOfEmployees: () => Promise.resolve(new Map()),
  };
  return PrincipalSecurityContext.user(user, directory, {
    agentConnection: { id: connectionId, scopes: new Set(["broccoli:read", "broccoli:write"]) },
  });
}
