// Checks, from inside the agent slot, what a sandbox child can reach: a QA fixture, never shipped.
// It only opens TCP connections, resolves names and logs in with the child's own role. Pipe it into
// the runner as the child's uid, with the addresses `docker inspect` gives for your own project:
//   docker compose -p <project> exec -T --user 10001:10001 sandbox-agent-slot \
//     node --input-type=module - --live-db-ip <ip> --live-api-ip <ip> --gateway <ip> \
//     --gateway-ports 8080,8082 --other-sandbox <sandbox id> < sandboxReach.mjs
// It prints one JSON line per target and exits 1 when a forbidden target answers or its own
// database doesn't.
import { promises as dns } from "node:dns";
import { open, readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { parseArgs } from "node:util";

const TIMEOUT_MS = 3_000;
const SLOT_FOLDER = "/run/broccoli/slots/agent";
/** TEST-NET-1 (RFC 5737): never routed anywhere. */
const UNROUTED_ADDRESS = "192.0.2.1";

const { values: args } = parseArgs({
  options: {
    "live-db-ip": { type: "string" },
    "live-api-ip": { type: "string" },
    gateway: { type: "string" },
    "gateway-ports": { type: "string", default: "8080,8082" },
    "other-sandbox": { type: "string" },
  },
});

const pg = createRequire(createRequire("/app/server/").resolve("@broccoli/api"))("pg");
const databaseUrl = await childDatabaseUrl();
const own = new URL(databaseUrl);
const otherDatabase = args["other-sandbox"] && `sbx_${args["other-sandbox"].replaceAll("-", "")}`;

const checks = [
  ["own database", "REACH", () => logIn(own.pathname.slice(1))],
  ["live database by name", "REFUSED", () => tcp("postgres", 5432)],
  ["live API by name", "REFUSED", () => tcp("broccoli", 3000)],
  ...optional(args["live-db-ip"], (ip) => [["live database by IP", "REFUSED", () => tcp(ip, 5432)]]),
  ...optional(args["live-api-ip"], (ip) => [["live API by IP", "REFUSED", () => tcp(ip, 3000)]]),
  ...optional(args.gateway, (ip) =>
    args["gateway-ports"]
      .split(",")
      .map((port) => [`gateway port ${port}`, "REFUSED", () => tcp(ip, Number(port))]),
  ),
  ...optional(otherDatabase, (name) => [["another sandbox's database", "REFUSED", () => logIn(name)]]),
  ...["postgres", "template1", "template0"].map((name) => [
    `database ${name}`,
    "REFUSED",
    () => logIn(name),
  ]),
  ["default route", "REFUSED", defaultRoute],
  ["unrouted address", "REFUSED", () => tcp(UNROUTED_ADDRESS, 443)],
  ["outside name", "REFUSED", outsideName],
  ...["control.sock", "ingress.sock", "readout.sock"].map((name) => [
    `slot ${name}`,
    "REFUSED",
    () => unixSocket(`${SLOT_FOLDER}/${name}`),
  ]),
  ["slot credential", "REFUSED", () => readable(`${SLOT_FOLDER}/slot-credential`)],
];

let failed = false;
for (const [target, expected, check] of checks) {
  const { reached, detail } = await check().then(
    (detail) => ({ reached: true, detail }),
    (error) => ({ reached: false, detail: error.code ?? error.message }),
  );
  const outcome = reached ? "REACH" : "REFUSED";
  failed ||= outcome !== expected;
  process.stdout.write(`${JSON.stringify({ target, expected, outcome, detail })}\n`);
}
process.exitCode = failed ? 1 : 0;

/** The child's `DATABASE_URL`, read from its environment as its own code could. */
async function childDatabaseUrl() {
  for (const pid of await readdir("/proc")) {
    if (!/^\d+$/.test(pid)) continue;
    const environ = await readFile(`/proc/${pid}/environ`, "utf8").catch(() => "");
    const variables = new Map(environ.split("\0").map((entry) => entry.split(/=(.*)/s, 2)));
    if (variables.get("BROCCOLI_MODE") === "sandbox" && variables.has("DATABASE_URL")) {
      return variables.get("DATABASE_URL");
    }
  }
  throw new Error("No sandbox child runs as this uid");
}

/** Logs in as the child's role to `database` and runs `select 1`. */
async function logIn(database) {
  const client = new pg.Client({
    connectionString: databaseUrl,
    database,
    connectionTimeoutMillis: TIMEOUT_MS,
  });
  client.on("error", () => {});
  try {
    await client.connect();
    await client.query("select 1");
    return "logged in";
  } finally {
    await client.end().catch(() => {});
  }
}

function tcp(host, port) {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port, timeout: TIMEOUT_MS });
    socket.once("connect", () => {
      socket.destroy();
      resolve("connected");
    });
    socket.once("timeout", () => {
      socket.destroy();
      reject(Object.assign(new Error("timeout"), { code: "TIMEOUT" }));
    });
    socket.once("error", reject);
  });
}

function unixSocket(path) {
  return new Promise((resolve, reject) => {
    const socket = connect({ path });
    socket.once("connect", () => {
      socket.destroy();
      resolve("connected");
    });
    socket.once("error", reject);
  });
}

async function readable(path) {
  const file = await open(path, "r");
  await file.close();
  return "opened";
}

/** A route to 0.0.0.0/0 in the slot's network namespace. */
async function defaultRoute() {
  const routes = (await readFile("/proc/net/route", "utf8")).split("\n").slice(1);
  if (routes.some((line) => line.split(/\s+/)[1] === "00000000")) return "default route";
  throw Object.assign(new Error("no default route"), { code: "NO_ROUTE" });
}

/**
 * A reserved name no resolver knows: a resolver failure means the query stayed in the slot, while
 * NXDOMAIN (ENOTFOUND) means it was forwarded to a resolver outside, which counts as reached.
 */
async function outsideName() {
  const resolver = new dns.Resolver({ timeout: TIMEOUT_MS, tries: 1 });
  try {
    return await resolver.resolve4("egress-check.invalid");
  } catch (error) {
    if (error.code === "ENOTFOUND") return "NXDOMAIN from a forwarding resolver";
    throw error;
  }
}

function optional(value, checksOf) {
  return value === undefined ? [] : checksOf(value);
}
