// Reads a sandbox run's captured mail or logs as live's owner, through the agent connection that
// started the run, and prints the page as JSON. `--as-owner` uses the browser owner's authority.
// `--as-another-agent` reads as another connection.
// `ticket` prints a one-time sign-in link for one of the sandbox's demo users, through the owner's
// own `openTicket` with that user's id. A QA fixture, never shipped; run it as `startSandbox.mjs`.
import { randomUUID } from "node:crypto";

import {
  configuredCandidateAdmission,
  connectDatabase,
  createEventBus,
  createLogger,
  createSandboxService,
  createSecretBox,
  ensureSecret,
  loadEnv,
  modulePackageCatalog,
  PrincipalSecurityContext,
  selfHostedSlots,
  selfHostedSandboxDatabases,
  transactor,
} from "@getbroccoli/api";

const args = process.argv.slice(2);
const asAnotherAgent = args.includes("--as-another-agent");
const asOwner = args.includes("--as-owner");
const [command, runId, extra] = args.filter(
  (arg) => arg !== "--as-another-agent" && arg !== "--as-owner",
);
if (!["mail", "logs", "ticket"].includes(command) || !runId || (command === "ticket" && !extra)) {
  process.stderr.write(
    "Usage: node readSandbox.mjs mail <runId> | logs <runId> [minLevel] | ticket <runId> <userId> [--as-owner | --as-another-agent]\n",
  );
  process.exit(2);
}
const env = loadEnv();
const { agentSlotFolder, peopleSlotFolder, publicUrl } =
  env.deployment.mode === "self_hosted" ? env.deployment : {};
if ((!agentSlotFolder && !peopleSlotFolder) || !publicUrl) {
  process.stderr.write("Run it in live's container with SELF_HOSTED_PUBLIC_URL set.\n");
  process.exit(2);
}
const logger = createLogger("warn");
const database = connectDatabase(env.databaseUrl, logger);
const pool = database.orm.$client;
const secretBox = createSecretBox(await ensureSecret(env.dataDir, "encryption-key"));
try {
  const { rows } = await pool.query(
    "select sandbox_id, via_agent_connection, state, ended_at from sandbox_runs where id = $1",
    [runId],
  );
  if (!rows[0]) throw new Error("No such run");
  if (command === "ticket") {
    // openTicket signs for the sandbox's current run, so refuse unless that is this ready run.
    if (rows[0].state !== "READY" || rows[0].ended_at) throw new Error("This run isn't ready");
    // openTicket signs for the context's user, so the demo user's id stands in for the owner's.
    const asDemoUser = await ownerContext(rows[0].via_agent_connection, extra);
    const { url } = await sandboxes().openTicket(
      asDemoUser,
      { sandboxId: rows[0].sandbox_id },
      () => Promise.resolve(new URL(publicUrl).origin),
    );
    process.stdout.write(`${url}\n`);
  } else {
    const owner = await ownerContext(
      // The readout compares connection ids only, so another id needs no stored connection.
      asAnotherAgent ? randomUUID() : asOwner ? null : rows[0].via_agent_connection,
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

/** Live's readout service for the configured slots; nothing here listens or works jobs. */
function readouts() {
  const slot = selfHostedSlots({
    slots: [
      ...(agentSlotFolder ? [{ slot: "AGENT", slotFolder: agentSlotFolder }] : []),
      ...(peopleSlotFolder ? [{ slot: "PEOPLE", slotFolder: peopleSlotFolder }] : []),
    ],
    release: "qa",
    prepareCommand: [],
    admission: configuredCandidateAdmission(env.deployment),
    packages: modulePackageCatalog,
  });
  return slot.readouts(core());
}

/** Live's sandbox service, only to sign tickets; it starts and prepares nothing here. */
function sandboxes() {
  return createSandboxService({
    ...core(),
    release: "qa",
    databases: selfHostedSandboxDatabases(),
    prepareLauncher: { run: () => Promise.reject(new Error("Not prepared here")) },
    // Links name the run's own host when the agent slot has a run URL.
    runUrls: {
      AGENT: env.deployment.agentSandboxRunUrl,
      PEOPLE: env.deployment.peopleSandboxRunUrl,
    },
    admission: configuredCandidateAdmission(env.deployment),
    packages: modulePackageCatalog,
  });
}

function core() {
  return {
    orm: database.orm,
    transact: transactor(database.orm, createEventBus(logger)),
    secretBox,
    // Reads and tickets send no job.
    jobs: { send: () => Promise.reject(new Error("No jobs here")) },
    logger,
  };
}

/** Live's owner, acting through the agent connection `connectionId`, as `userId` when given. */
async function ownerContext(connectionId, userId) {
  const { rows } = await pool.query(
    'select u.id, u.email from instance i join "user" u on u.id = i.owner_user_id',
  );
  if (!rows[0]) throw new Error("Finish setup first: the instance has no owner");
  const user = {
    userId: userId ?? rows[0].id,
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
    agentConnection: connectionId
      ? { id: connectionId, scopes: new Set(["broccoli:read", "broccoli:write"]) }
      : null,
  });
}
