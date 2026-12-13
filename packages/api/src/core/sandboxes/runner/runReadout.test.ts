/* eslint-disable max-lines -- Keep the live and retained readout cases on the same fixtures. */

import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { expect, it, onTestFinished } from "vitest";
import { createLogger, startSimpleHttpServer, unixSocketControlTransport } from "#test/support";
import { unixSocketReadoutTransport } from "../adapters";
import { saveEndedRunLogs } from "./endedRunLogs";
import { createLogBuffer } from "./logBuffer";
import { startRunReadout, type ReadoutRun, type RunCheck } from "./runReadout";

const slotCredential = "test-slot-credential";
const identityQuery = "{ me { isOwner } }";

it("replaces a stale readout socket with a group-readable listener", async () => {
  const { socketPath, client, run } = await readout();
  expect((await stat(socketPath)).mode & 0o777).toBe(0o660);
  expect(await client.get(`/v1/runs/${run.runId}/mail`)).toEqual({
    status: 200,
    body: { mail: [], nextBefore: null },
  });
});

it("discards mail gathered while the run was ending", async () => {
  let ended = false;
  const { client, run } = await readout({
    readMail: () => {
      ended = true;
      return Promise.resolve({ mail: [], nextBefore: null });
    },
    checkRun: () => Promise.resolve(ended ? "RUN_REVOKED" : "RUN_READY"),
  });
  const reply = await client.get(`/v1/runs/${run.runId}/mail`);
  expect(ended).toBe(true);
  expect(reply).toEqual({ status: 404, body: {} });
});

it("withholds logs until live reports the run ready", async () => {
  const { client, run } = await readout({ checkRun: () => Promise.resolve("RUN_NOT_READY") });
  run.logs.write("stdout", Buffer.from("starting\n"));
  expect(await client.get(`/v1/runs/${run.runId}/logs`)).toEqual({ status: 404, body: {} });
});

it("serves the archived page after opening a new runner readout before another claim", async () => {
  const folder = await mkdtemp(join(tmpdir(), "broccoli-readout-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const archiveFolder = join(folder, "ended-logs");
  const socketPath = join(folder, "readout.sock");
  const runId = randomUUID();
  const at = "2026-12-10T14:05:00.000Z";
  const logs = createLogBuffer(() => new Date(at));
  logs.write(
    "stdout",
    Buffer.from(
      [
        '{"level":40,"moduleId":"acme.fleet","msg":"older"}',
        '{"level":50,"moduleId":"acme.notes","msg":"other"}',
        '{"level":30,"moduleId":"acme.fleet","msg":"below minimum"}',
        '{"level":50,"moduleId":"acme.fleet","msg":"latest"}',
        "",
      ].join("\n"),
    ),
  );
  logs.appendRunner("startup stopped");
  await saveEndedRunLogs(archiveFolder, runId, {
    entries: logs.snapshot().entries.map(({ entry, moduleId }) => ({
      entry: { ...entry, seq: entry.seq + 1 },
      moduleId,
    })),
    evicted: 1,
  });
  const readSlotCredential = () => Promise.resolve(slotCredential);
  const listener = await startRunReadout({
    socketPath,
    archiveFolder,
    readSlotCredential,
    logger: createLogger("silent"),
  });
  onTestFinished(() => listener.stop());
  const client = unixSocketReadoutTransport(socketPath, readSlotCredential);
  const path = `/v1/runs/${runId}/ended-logs`;
  const query = "?module=acme.fleet&minLevel=warn&limit=1";

  const authenticatedReply = await client.get(path + query);
  const unauthenticatedReply = await unixSocketReadoutTransport(socketPath, () =>
    Promise.resolve("wrong"),
  ).get(path);
  const otherRunReply = await client.get(`/v1/runs/${randomUUID()}/ended-logs`);

  expect(authenticatedReply).toEqual({
    status: 200,
    body: {
      entries: [expect.objectContaining({ seq: 5, level: "error" })],
      nextBefore: 5,
      evicted: 1,
    },
  });
  expect(await client.get(path + query + "&before=5")).toEqual({
    status: 200,
    body: {
      entries: [expect.objectContaining({ seq: 2, level: "warn" })],
      nextBefore: null,
      evicted: 1,
    },
  });
  expect((await client.get(path + "?limit=1")).body).toMatchObject({
    entries: [{ seq: 6, source: "runner" }],
  });
  expect(unauthenticatedReply.status).toBe(401);
  expect(otherRunReply.status).toBe(404);
});

it("cancels the pending authority check when the client closes a log readout", async () => {
  const checking = Promise.withResolvers<AbortSignal | undefined>();
  const result = Promise.withResolvers<RunCheck>();
  const { socketPath, run } = await readout({
    checkRun: (signal) => {
      checking.resolve(signal);
      return result.promise;
    },
  });
  const client = new AbortController();
  const response = unixSocketControlTransport(socketPath).send({
    method: "GET",
    path: `/v1/runs/${run.runId}/logs`,
    credential: slotCredential,
    signal: client.signal,
  });
  try {
    const signal = await checking.promise;
    expect(signal?.aborted).toBe(false);
    const canceled = once(signal!, "abort", { signal: AbortSignal.timeout(2000) });
    client.abort();
    await Promise.all([canceled, expect(response).rejects.toMatchObject({ name: "AbortError" })]);
  } finally {
    client.abort();
    result.resolve("LIVE_UNREACHABLE");
    await response.catch(() => {});
  }
});

it("reports an unavailable child mail page", async () => {
  const { client, run } = await readout({
    readMail: () => Promise.reject(new Error("Child socket closed")),
  });
  expect(await client.get(`/v1/runs/${run.runId}/mail`)).toEqual({ status: 502, body: {} });
});

it.each([
  ["RUN_REVOKED", 404],
  ["LIVE_UNREACHABLE", 503],
] as const)(
  "refuses GraphQL before either child request when live reports %s",
  async (state, status) => {
    const { call, forwards } = await graphqlReadout(() => state);
    expect((await call()).status).toBe(status);
    expect(forwards).toEqual([]);
  },
);

it("withholds the GraphQL operation when the run ends during sign-in", async () => {
  const { call, forwards } = await graphqlReadout((signIns) =>
    signIns ? "RUN_REVOKED" : "RUN_READY",
  );
  expect((await call()).status).toBe(404);
  expect(forwards).toEqual(["POST /api/auth/sandbox/sign-in"]);
});

it("returns the child's identity result for a ready run", async () => {
  const { call, forwards } = await graphqlReadout(() => "RUN_READY");
  expect(await call()).toEqual({
    status: 200,
    body: { result: { data: { me: { isOwner: false } } } },
  });
  expect(forwards).toEqual(["POST /api/auth/sandbox/sign-in", "POST /api/graphql"]);
});

it("tells live a sample person was refused without the sandbox's words", async () => {
  const childWords = "No sample person is named Nobody Here in this run.";
  const { call } = await graphqlReadout(
    () => "RUN_READY",
    () => true,
    childWords,
  );

  expect(await call()).toEqual({ status: 422, body: { reason: "UNKNOWN_PERSON" } });
});

it("refuses a locally unready child even when live reports the run ready", async () => {
  const { call, forwards } = await graphqlReadout(
    () => "RUN_READY",
    () => false,
  );
  const reply = await call();
  expect({ status: reply.status, forwards }).toEqual({ status: 404, forwards: [] });
});

it("withholds GraphQL when the child becomes locally unready during sign-in", async () => {
  const { call, forwards } = await graphqlReadout(
    () => "RUN_READY",
    (requests) => requests === 0,
  );
  const reply = await call();
  expect({ status: reply.status, forwards }).toEqual({
    status: 404,
    forwards: ["POST /api/auth/sandbox/sign-in"],
  });
});

it.each([
  "mail?limit=51",
  "logs?limit=201",
  "logs?since=yesterday",
  "logs?minLevel=high",
  "logs?before=none",
])("refuses an invalid readout query for %s", async (path) => {
  const { client, run } = await readout();
  expect(await client.get(`/v1/runs/${run.runId}/${path}`)).toEqual({ status: 400, body: {} });
});

it("pages all 200 escaped lines once within the encoded byte limit", async () => {
  const { client, run } = await readout();
  const line = Buffer.from("\u0000".repeat(16 * 1024) + "\n");
  for (let i = 0; i < 200; i++) run.logs.write("stdout", line);
  const seen: number[] = [];
  let before: number | null = null;
  do {
    const cursor: string = before === null ? "" : "&before=" + before;
    const reply = await client.get(`/v1/runs/${run.runId}/logs?limit=200${cursor}`);
    expect(reply.status).toBe(200);
    expect(Buffer.byteLength(JSON.stringify(reply.body))).toBeLessThanOrEqual(1024 * 1024);
    const page = reply.body as ReturnType<typeof run.logs.read>;
    expect(page.entries.length).toBeGreaterThan(0);
    expect(page.entries.every((e) => e.text === "\u0000".repeat(16 * 1024))).toBe(true);
    seen.unshift(...page.entries.map((entry) => entry.seq));
    expect(seen.length).toBeLessThanOrEqual(200);
    before = page.nextBefore;
  } while (before !== null);
  expect(seen).toEqual(Array.from({ length: 200 }, (_, i) => i + 1));
});

it("repages a child mail reply that fits the child wire but exceeds the parent page limit", async () => {
  const mails = Array.from({ length: 8 }, (_, i) => ({
    id: randomUUID(),
    capturedAt: new Date(Date.UTC(2026, 0, 15, 12, 0, 8 - i)).toISOString(),
    template: "task_done",
    to: "manager@example.com",
    fromName: "Broccoli",
    subject: "Day off",
    text: "\t".repeat(64 * 1024),
    truncated: false,
  }));
  const { client, run } = await readout({
    readMail: ({ limit }) =>
      Promise.resolve({
        mail: mails.slice(0, limit),
        nextBefore: limit < mails.length ? "more" : null,
      }),
  });
  const reply = await client.get(`/v1/runs/${run.runId}/mail?limit=50`);
  expect(reply.status).toBe(200);
  expect(Buffer.byteLength(JSON.stringify(reply.body))).toBeLessThanOrEqual(1024 * 1024);
  const page = reply.body as Awaited<ReturnType<ReadoutRun["readMail"]>>;
  expect(page.mail.length).toBeGreaterThan(0);
  expect(page.mail.length).toBeLessThan(mails.length);
  expect(page.mail).toEqual(mails.slice(0, page.mail.length));
  expect(page.nextBefore).toEqual(expect.any(String));
});

async function readout(overrides: Partial<ReadoutRun> = {}) {
  const folder = await mkdtemp(join(tmpdir(), "broccoli-readout-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const socketPath = join(folder, "readout.sock");
  await writeFile(socketPath, "");
  const readSlotCredential = () => Promise.resolve(slotCredential);
  const socket = await startRunReadout({
    socketPath,
    readSlotCredential,
    logger: createLogger("silent"),
  });
  onTestFinished(() => socket.stop());
  const run: ReadoutRun = {
    runId: randomUUID(),
    logs: createLogBuffer(),
    readMail: () => Promise.resolve({ mail: [], nextBefore: null }),
    readPeople: () => Promise.resolve({ people: [], nextAfter: null }),
    readAppMenu: () => Promise.resolve({ paths: [] }),
    checkRun: () => Promise.resolve("RUN_READY"),
    ...overrides,
  };
  socket.serve(run);
  return { run, socketPath, client: unixSocketReadoutTransport(socketPath, readSlotCredential) };
}

async function graphqlReadout(
  stateAfter: (childRequests: number) => RunCheck,
  childReady: (childRequests: number) => boolean = () => true,
  childRefusal?: string,
) {
  const runId = randomUUID();
  const cookie = `broccoli-sandbox-agent-${runId}.session_token=demo`;
  const forwards: string[] = [];
  const child = await startSimpleHttpServer((req, res) => {
    forwards.push(`${req.method} ${req.url}`);
    void text(req)
      .then((body) => {
        const { ticket, query } = JSON.parse(body) as { ticket?: string; query?: string };
        if (req.url === "/api/auth/sandbox/sign-in" && ticket === "demo-ticket" && childRefusal) {
          res.writeHead(422, { "content-type": "application/json" }).end(
            JSON.stringify({
              reason: "UNKNOWN_PERSON",
              personName: "Nobody Here",
              message: childRefusal,
            }),
          );
        } else if (req.url === "/api/auth/sandbox/sign-in" && ticket === "demo-ticket") {
          res.writeHead(303, { location: "/", "set-cookie": cookie + "; Path=/; HttpOnly" }).end();
        } else if (
          req.url === "/api/graphql" &&
          req.headers.cookie === cookie &&
          query === identityQuery
        ) {
          res
            .writeHead(200, { "content-type": "application/json" })
            .end(JSON.stringify({ data: { me: { isOwner: false } } }));
        } else {
          res.writeHead(404).end();
        }
      })
      .catch(() => res.writeHead(400).end());
  });
  onTestFinished(() => child.stop());
  const graphql = {
    port: Number(new URL(child.url).port),
    origin: "http://localhost:8082",
    signal: new AbortController().signal,
    isReady: () => childReady(forwards.length),
  };
  const { socketPath } = await readout({
    runId,
    graphql,
    checkRun: () => Promise.resolve(stateAfter(forwards.length)),
  });
  const client = unixSocketControlTransport(socketPath);
  return {
    forwards,
    call: () =>
      client.send({
        method: "POST",
        path: `/v1/runs/${runId}/graphql`,
        credential: slotCredential,
        body: { ticket: "demo-ticket", query: identityQuery, deadlineAt: Date.now() + 20_000 },
      }),
  };
}
