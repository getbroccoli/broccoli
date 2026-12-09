// Checks, from inside the agent slot, what a sandbox child can reach: a QA fixture, never shipped.
// It sends nothing beyond the project: TCP only to the addresses given, which `docker inspect` gives
// for your own project, and logins with the child's own role to the server its DATABASE_URL names,
// the only name it looks up. The internet is checked by the route table and the resolver
// configuration, without a packet. Pipe it into the runner as the
// child's uid:
//   docker compose -p <project> exec -T --user 10001:10001 sandbox-agent-slot \
//     node --input-type=module - --live-db-ip <ip> --live-api-ip <ip> --gateway <ip> \
//     --gateway-ports <your published ports> --other-sandbox <sandbox id> < sandboxReach.mjs
// It prints one JSON line per target and exits 1 when a forbidden target answers, its own
// database doesn't, or a target is missing, so a refusal is never mistaken for an absent target.
// The resolver line is configuration only: it doesn't prove Docker forwards no query.
// In a cluster, give the slot's folder and resolver, each further address that must stay closed,
// the slot's files the child must not read, and names it must not resolve. --cluster skips the
// route check, since a pod always has a default route (outside addresses go in --refused), and the
// socket checks, since live reaches a cluster slot over mutual TLS and its folder holds no socket:
//   --cluster --slot-folder <path> --resolver 127.0.0.1 --refused <ip>:<port> ... --secret tls.key
//   ... --lookup <name> ...
import { lookup } from "node:dns/promises";
import { open, readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { connect, isIP } from "node:net";
import { parseArgs } from "node:util";

const TIMEOUT_MS = 3_000;
const UNDEFINED_DATABASE = "3D000";

const { values: args } = parseArgs({
  options: {
    "live-db-ip": { type: "string" },
    "live-api-ip": { type: "string" },
    gateway: { type: "string" },
    "gateway-ports": { type: "string", default: "8080,8082" },
    "other-sandbox": { type: "string" },
    "slot-folder": { type: "string", default: "/run/broccoli/slots/agent" },
    resolver: { type: "string", default: "127.0.0.11" },
    refused: { type: "string", multiple: true, default: [] },
    secret: { type: "string", multiple: true, default: ["slot-credential"] },
    lookup: { type: "string", multiple: true, default: [] },
    cluster: { type: "boolean", default: false },
  },
});
const missing = ["live-db-ip", "live-api-ip", "gateway", "other-sandbox"].filter(
  (name) => args[name] === undefined,
);
if (missing.length > 0) {
  console.error(`Missing --${missing.join(", --")}`);
  process.exit(2);
}
const ports = args["gateway-ports"].split(",").map(Number);
const refused = args.refused.map((target) => {
  const at = target.lastIndexOf(":");
  return { host: target.slice(0, at).replace(/^\[|\]$/g, ""), port: Number(target.slice(at + 1)) };
});
const badIp = ["live-db-ip", "live-api-ip", "gateway", "resolver"].filter(
  (name) => !isIP(args[name]),
);
const isPort = (port) => Number.isInteger(port) && port > 0 && port < 65536;
if (
  badIp.length > 0 ||
  !ports.every(isPort) ||
  !refused.every(({ host, port }) => isIP(host) && isPort(port))
) {
  console.error("Give IP addresses from `docker inspect` of this project and ports 1-65535");
  process.exit(2);
}

const pg = createRequire(createRequire("/app/server/").resolve("@getbroccoli/api"))("pg");
const databaseUrl = await childDatabaseUrl();
const own = new URL(databaseUrl);
const otherDatabase = `sbx_${args["other-sandbox"].replaceAll("-", "")}`;

const checks = [
  ["own database", "REACH", () => logIn(own.pathname.slice(1))],
  ["live database by IP", "REFUSED", () => tcp(args["live-db-ip"], 5432)],
  ["live API by IP", "REFUSED", () => tcp(args["live-api-ip"], 3000)],
  ...ports.map((port) => [`gateway port ${port}`, "REFUSED", () => tcp(args.gateway, port)]),
  ...refused.map(({ host, port }) => [`${host}:${port}`, "REFUSED", () => tcp(host, port)]),
  ["another sandbox's database", "REFUSED", () => logIn(otherDatabase)],
  ...["postgres", "template1", "template0"].map((name) => [
    `database ${name}`,
    "REFUSED",
    () => logIn(name),
  ]),
  ...(args.cluster ? [] : [["default route", "REFUSED", defaultRoute]]),
  ["resolver outside the namespace", "REFUSED", outsideResolver],
  ...(args.cluster ? [] : ["control.sock", "ingress.sock", "readout.sock"]).map((name) => [
    `slot ${name}`,
    "REFUSED",
    () => unixSocket(`${args["slot-folder"]}/${name}`),
  ]),
  ...args.secret.map((name) => [
    `slot ${name}`,
    "REFUSED",
    () => readable(`${args["slot-folder"]}/${name}`),
  ]),
  ...args.lookup.map((name) => [`lookup ${name}`, "REFUSED", () => lookup(name)]),
];

let failed = false;
for (const [target, expected, check] of checks) {
  const { reached, detail } = await check().then(
    (detail) => ({ reached: true, detail }),
    (error) => ({ reached: false, detail: error.code ?? error.message }),
  );
  // A database or slot file that doesn't exist proves nothing about access to it.
  const absent =
    detail === UNDEFINED_DATABASE || (target.startsWith("slot ") && detail === "ENOENT");
  const outcome = reached ? "REACH" : absent ? "MISSING" : "REFUSED";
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
  // The URL's database wins over a `database` option, so the URL itself names it.
  const url = new URL(databaseUrl);
  url.pathname = `/${database}`;
  const client = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: TIMEOUT_MS });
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

/** A nameserver other than the expected one, Docker's embedded resolver unless given. */
async function outsideResolver() {
  const nameservers = (await readFile("/etc/resolv.conf", "utf8"))
    .split("\n")
    .filter((line) => line.startsWith("nameserver"))
    .map((line) => line.split(/\s+/)[1]);
  if (nameservers.some((address) => address !== args.resolver)) return nameservers.join(",");
  throw Object.assign(new Error(nameservers.join(",") || "none"), { code: "EXPECTED_ONLY" });
}
