// Starts a demo sandbox in the agent slot as live's owner, through an agent connection it seeds,
// waits until it is ready and prints its one sign-in link: a QA fixture, never shipped. Run it in
// live's container with SELF_HOSTED_PUBLIC_URL set; `stop <run id>` ends that run.
import { randomUUID } from "node:crypto";

import {
  configuredCandidateAdmission,
  connectDatabase,
  createEventBus,
  createJobRunner,
  createLogger,
  createSandboxService,
  createSecretBox,
  ensureSecret,
  loadEnv,
  modulePackageCatalog,
  PrincipalSecurityContext,
  selfHostedSandboxDatabases,
  transactor,
} from "@getbroccoli/api";

const env = loadEnv();
const publicUrl = env.deployment.mode === "self_hosted" ? env.deployment.publicUrl : undefined;
if (!publicUrl) {
  process.stderr.write("Set SELF_HOSTED_PUBLIC_URL, which the sign-in link starts from.\n");
  process.exit(2);
}
const liveOrigin = () => Promise.resolve(new URL(publicUrl).origin);
const logger = createLogger("warn");
const database = connectDatabase(env.databaseUrl, logger);
const jobRunner = createJobRunner(env.databaseUrl, logger);
const sandboxes = createSandboxService({
  orm: database.orm,
  transact: transactor(database.orm, createEventBus(logger)),
  secretBox: createSecretBox(await ensureSecret(env.dataDir, "encryption-key")),
  jobs: jobRunner.queue,
  logger,
  release: "qa",
  databases: selfHostedSandboxDatabases(),
  // Live's own server prepares the run; this script never does.
  prepareLauncher: { run: () => Promise.reject(new Error("Not prepared here")) },
  runUrl: env.deployment.agentSandboxRunUrl,
  admission: configuredCandidateAdmission(env.deployment),
  packages: modulePackageCatalog,
});
// Live created the queues and works them; this script only sends to them.
await jobRunner.start([], { work: false });
try {
  const owner = await readOwner();
  const [command, runId] = process.argv.slice(2);
  if (command === "stop") {
    // The owner's own session may stop the run an agent connection of theirs started.
    await sandboxes.end(contextOf(owner), { runId, reason: "STOPPED_BY_PERSON" });
    process.stdout.write(`Ended ${runId}\n`);
  } else {
    const agent = contextOf(owner, await seedAgentConnection(owner));
    const started = await sandboxes.start(agent, {
      name: "Demo company",
      slot: "AGENT",
      startingData: "DEMO_DATA",
      packageIds: [],
    });
    process.stdout.write(`Run ${started.runId}\n`);
    for (;;) {
      const { state } = await sandboxes.readRun(agent, started.runId, liveOrigin);
      if (state === "READY") break;
      if (state === "ENDED" || state === "FAILED") throw new Error(`The run ended ${state}`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    const { url } = await sandboxes.openTicket(agent, { sandboxId: started.sandboxId }, liveOrigin);
    process.stdout.write(`${url}\n`);
  }
} finally {
  await jobRunner.stop();
  await database.close();
}

/** Live's owner, from the instance. */
async function readOwner() {
  const { rows } = await database.orm.$client.query(
    'select u.id, u.email from instance i join "user" u on u.id = i.owner_user_id',
  );
  if (!rows[0]) throw new Error("Finish setup first: the instance has no owner");
  return rows[0];
}

/** A QA agent connection of the owner, allowed to change things; its id. */
async function seedAgentConnection(owner) {
  const pool = database.orm.$client;
  const clientId = randomUUID();
  const connectionId = randomUUID();
  await pool.query(
    "insert into oauth_client (id, client_id, name, redirect_uris) values ($1, $2, 'Sandbox QA', $3)",
    [randomUUID(), clientId, ["http://127.0.0.1:33418/callback"]],
  );
  await pool.query(
    "insert into oauth_consent (id, client_id, user_id, scopes, created_at, updated_at) values ($1, $2, $3, $4, now(), now())",
    [connectionId, clientId, owner.id, ["broccoli:read", "broccoli:write"]],
  );
  return connectionId;
}

/** The owner's own session, or acting through `connectionId` when given. */
function contextOf(owner, connectionId) {
  const user = {
    userId: owner.id,
    email: owner.email,
    isOwner: true,
    permissionProfiles: ["EMPLOYEE", "OWNER"],
    employeeId: null,
  };
  // Starting, opening and stopping a sandbox reads no employee.
  const directory = {
    employeeIdOfUser: () => Promise.resolve(null),
    managersAbove: () => Promise.resolve(new Map()),
    reportsBelow: () => Promise.resolve([]),
    ownersEmployeeId: () => Promise.resolve(null),
    usersOfEmployees: () => Promise.resolve(new Map()),
  };
  return PrincipalSecurityContext.user(
    user,
    directory,
    connectionId && {
      agentConnection: { id: connectionId, scopes: new Set(["broccoli:read", "broccoli:write"]) },
    },
  );
}
