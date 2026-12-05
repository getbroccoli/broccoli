import { randomUUID } from "node:crypto";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { createLogger } from "#test/support";
import { unixSocketReadoutTransport } from "../adapters";
import { createLogBuffer } from "./logBuffer";
import { startRunReadout, type ReadoutRun } from "./runReadout";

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

it("reports an unavailable child mail page", async () => {
  const { client, run } = await readout({
    readMail: () => Promise.reject(new Error("Child socket closed")),
  });
  expect(await client.get(`/v1/runs/${run.runId}/mail`)).toEqual({ status: 502, body: {} });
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
  const readSlotCredential = () => Promise.resolve("test-slot-credential");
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
    checkRun: () => Promise.resolve("RUN_READY"),
    ...overrides,
  };
  socket.serve(run);
  return { run, socketPath, client: unixSocketReadoutTransport(socketPath, readSlotCredential) };
}
