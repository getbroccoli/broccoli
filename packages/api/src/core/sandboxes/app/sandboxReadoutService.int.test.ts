/* eslint-disable max-lines -- Keep the live and retained readout cases on the same fixtures. */

import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { onTestFinished } from "vitest";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import {
  ADMIN,
  emptyEmployeeDirectory,
  expect,
  nextSandboxRun,
  sandboxTest,
  type SandboxLive,
  unixSocketReadoutTransport,
} from "#test/support";
import { sandboxRuns } from "../db";
import { mailCursor, type LogLevelLabel } from "../domain";
import type { ReadoutTransport } from "../ports";
import { createSandboxReadoutService } from "./sandboxReadoutService";

const read = { before: null, limit: 50 };
const logQuery = { ...read, since: null, minLevel: null };
const mailPage = { mail: [], nextBefore: null };
const logsPage = { entries: [], evicted: 0, nextBefore: null };
const unavailable = { code: "UNAVAILABLE", reason: "SLOT_UNREACHABLE" };
const missing = { code: "NOT_FOUND", message: "This sandbox run doesn't exist." };
const methods = ["readMail", "readLogs"] as const;

const test = sandboxTest.extend<{ runId: string }>({
  runId: async ({ live, orm }, use) => {
    const { runId } = await live.start();
    await orm.update(sandboxRuns).set({ state: "READY" }).where(eq(sandboxRuns.id, runId));
    await use(runId);
  },
});

test.for(methods)(
  "%s discards the page when the run ends during the read",
  async (method, { live, runId }) => {
    const service = readout(live, {
      get: async () => {
        await live.end(runId);
        return {
          status: 200,
          body:
            method === "readMail"
              ? { ...mailPage, mail: [captured] }
              : { ...logsPage, entries: [entry] },
        };
      },
    });
    await expect(
      method === "readLogs"
        ? service.readLogs(live.agent, { ...logQuery, runId })
        : service.readMail(live.agent, { ...read, runId }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      reason: "RUN_ENDED",
    });
  },
);

test.for(["a 404", "a closed connection"])(
  "reports an ended run when the slot read fails with %s",
  async (failure, { live, runId }) => {
    const service = readout(live, {
      get: async () => {
        await live.end(runId);
        if (failure === "a closed connection") throw new Error("Connection closed");
        return { status: 404, body: {} };
      },
    });

    await expect(service.readMail(live.agent, { ...read, runId })).rejects.toMatchObject({
      code: "CONFLICT",
      reason: "RUN_ENDED",
    });
  },
);

test("a reconnected agent can read its person's run logs", async ({ live, runId }) => {
  const agent = PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
    agentConnection: { ...live.agent.agentConnection!, id: randomUUID() },
  });
  const service = readout(live, { get: () => Promise.resolve({ status: 200, body: logsPage }) });
  expect(await service.readLogs(agent, { ...logQuery, runId })).toMatchObject(logsPage);
});

test("the owner's agents read the latest ended run's archived page, but not its mail", async ({
  live,
  runId,
}) => {
  await live.end(runId);
  const archivedPage = { ...logsPage, entries: [{ ...entry, source: "runner" }] };
  const otherAgent = PrincipalSecurityContext.user(
    { ...live.owner.user!, userId: randomUUID() },
    emptyEmployeeDirectory,
    { agentConnection: { ...live.agent.agentConnection!, id: randomUUID() } },
  );
  const calls: string[] = [];
  const service = readout(live, {
    get: (path) => {
      calls.push(path);
      return Promise.resolve({ status: 200, body: archivedPage });
    },
  });

  expect(await service.readLogs(live.agent, { ...logQuery, runId })).toEqual(archivedPage);
  expect(await service.readLogs(otherAgent, { ...logQuery, runId })).toEqual(archivedPage);
  await expect(service.readMail(live.agent, { ...read, runId })).rejects.toMatchObject({
    reason: "RUN_ENDED",
  });
  expect(calls).toHaveLength(2);
  expect(calls[0]).toMatch(`/v1/runs/${runId}/ended-logs?`);
});

test.for([
  { failure: "closed connection", reason: "SLOT_UNREACHABLE" },
  { failure: "404", reason: "RUN_NOT_SERVED" },
])(
  "reports $reason when the latest ended run's archive read gets a $failure",
  async ({ failure, reason }, { live, runId }) => {
    await live.end(runId);
    const service = readout(live, {
      get: () =>
        failure === "404"
          ? Promise.resolve({ status: 404, body: {} })
          : Promise.reject(new Error("Connection closed")),
    });

    await expect(service.readLogs(live.agent, { ...logQuery, runId })).rejects.toMatchObject({
      reason,
    });
  },
);

test("withholds the ended page when another run starts while the read is pending", async ({
  live,
  orm,
  runId,
}) => {
  await live.end(runId);
  const called = Promise.withResolvers<string>();
  const response = Promise.withResolvers<{ status: number; body: typeof logsPage }>();
  const service = readout(live, {
    get: (path) => {
      called.resolve(path);
      return response.promise;
    },
  });
  const query = { ...logQuery, runId };

  const pendingPage = service.readLogs(live.agent, query);
  try {
    const path = await Promise.race([called.promise, pendingPage]);
    expect(path).toMatch(`/v1/runs/${runId}/ended-logs?`);
    const successorId = await nextSandboxRun(orm, runId);
    response.resolve({ status: 200, body: logsPage });
    await expect(pendingPage).rejects.toMatchObject({ reason: "RUN_ENDED" });

    await live.end(successorId);
    await expect(service.readLogs(live.agent, query)).rejects.toMatchObject({
      reason: "RUN_ENDED",
    });
  } finally {
    response.resolve({ status: 200, body: logsPage });
  }
});

test("refuses a read while acting as someone else", async ({ live, runId }) => {
  const caller = PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
    actor: ADMIN.user,
  });
  const { service, calls } = recordedReadout(live);
  await expect(service.readLogs(caller, { ...logQuery, runId })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(calls).toEqual([]);
});

test("refuses a person without permission to develop modules", async ({ live, runId }) => {
  const { service, calls } = recordedReadout(live);
  await expect(service.readMail(ADMIN, { ...read, runId })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(calls).toEqual([]);
});

test("hides a run whose slot has no registered transport", async ({ live, runId }) => {
  await expect(
    readout(live, null).readLogs(live.owner, { ...logQuery, runId }),
  ).rejects.toMatchObject(missing);
});

test("hides an unknown run before calling its slot", async ({ live }) => {
  const { service, calls } = recordedReadout(live);
  await expect(
    service.readMail(live.owner, { ...read, runId: randomUUID() }),
  ).rejects.toMatchObject(missing);
  expect(calls).toEqual([]);
});

test("hides a malformed run id before calling its slot", async ({ live }) => {
  const { service, calls } = recordedReadout(live);
  await expect(
    service.readMail(live.owner, { ...read, runId: "not-a-uuid" }),
  ).rejects.toMatchObject(missing);
  expect(calls).toEqual([]);
});

test("reads an uppercase run id through the canonical slot path", async ({ live, runId }) => {
  const { service, calls } = recordedReadout(live);
  expect(await service.readMail(live.agent, { ...read, runId: runId.toUpperCase() })).toEqual(
    mailPage,
  );
  expect(calls).toEqual([`/v1/runs/${runId}/mail?limit=${read.limit}`]);
});

test("refuses an ended run before calling its slot", async ({ live, runId }) => {
  const { service, calls } = recordedReadout(live);
  await live.end(runId);
  await expect(service.readMail(live.agent, { ...read, runId })).rejects.toMatchObject({
    code: "CONFLICT",
    reason: "RUN_ENDED",
  });
  expect(calls).toEqual([]);
});

test("refuses a preparing run before calling its slot", async ({ live }) => {
  const { runId } = await live.start();
  const { service, calls } = recordedReadout(live);
  await expect(service.readLogs(live.agent, { ...logQuery, runId })).rejects.toMatchObject({
    code: "CONFLICT",
    reason: "RUN_NOT_READY",
  });
  expect(calls).toEqual([]);
});

test("lets the owner read the agent's mail as inert text", async ({ live, runId }) => {
  const mail = {
    id: randomUUID(),
    capturedAt: "2026-01-15T10:00:00.000Z",
    template: "task_assigned",
    to: "owner@example.com",
    fromName: "Broccoli",
    subject: "<b>Bold</b> trip",
    text: "A\u0000\ttrip",
    truncated: false,
  };
  const service = readout(live, {
    get: () => Promise.resolve({ status: 200, body: { mail: [mail], nextBefore: null } }),
  });
  expect(await service.readMail(live.owner, { ...read, runId })).toEqual({
    mail: [{ ...mail, text: "A\ttrip" }],
    nextBefore: null,
  });
});

test.for([
  ["agent", {}],
  ["owner", { source: "runner" }],
] as const)("preserves %j log provenance and cursor", async ([reader, source], { live, runId }) => {
  const row = { ...entry, ...source, seq: 4, text: "first\u0000\t<b>line</b>\n" };
  const page = { entries: [row], evicted: 1, nextBefore: row.seq };
  const service = readout(live, { get: () => Promise.resolve({ status: 200, body: page }) });
  const logs = await service.readLogs(live[reader], { ...logQuery, runId });
  expect(logs).toEqual({ ...page, entries: [{ ...row, text: "first\t<b>line</b>\n" }] });
});

test("refuses an out-of-range limit before calling the slot", async ({ live, runId }) => {
  const { service, calls } = recordedReadout(live);
  await expect(service.readMail(live.agent, { ...read, runId, limit: 51 })).rejects.toMatchObject({
    code: "INVALID_INPUT",
  });
  expect(calls).toEqual([]);
});

test("refuses an unknown minimum log level before calling the slot", async ({ live, runId }) => {
  const { service, calls } = recordedReadout(live);
  await expect(
    service.readLogs(live.agent, { ...logQuery, runId, minLevel: "warning" as LogLevelLabel }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  expect(calls).toEqual([]);
});

test("refuses a slot mail page that repeats the requested cursor row", async ({ live, runId }) => {
  const before = mailCursor(captured);
  const body = { mail: [captured], nextBefore: before };
  const service = readout(live, { get: () => Promise.resolve({ status: 200, body }) });
  await expect(service.readMail(live.agent, { ...read, runId, before })).rejects.toMatchObject(
    unavailable,
  );
});

test.for([401, 502, 503, 404])(
  "maps the parent's %i response to a readout refusal",
  async (status, { live, runId }) => {
    const service = readout(live, { get: () => Promise.resolve({ status, body: {} }) });
    await expect(service.readLogs(live.agent, { ...logQuery, runId })).rejects.toMatchObject(
      status === 404 ? { code: "CONFLICT", reason: "RUN_NOT_SERVED" } : unavailable,
    );
  },
);

const entry = {
  seq: 1,
  at: "2026-01-15T10:00:00.000Z",
  level: "info",
  stream: "stdout",
  text: "ready",
  truncated: false,
};
const captured = {
  id: randomUUID(),
  capturedAt: entry.at,
  template: "task_done",
  to: "manager@example.com",
  fromName: "Broccoli",
  subject: "Task",
  text: "Done",
  truncated: false,
};
test.for([
  { name: "an unknown key", method: "readLogs", body: { ...logsPage, unexpected: true } },
  {
    name: "201 entries",
    method: "readLogs",
    body: {
      ...logsPage,
      entries: Array.from({ length: 201 }, (_, i) => ({ ...entry, seq: i + 1 })),
    },
  },
  {
    name: "51 mails",
    method: "readMail",
    body: {
      ...mailPage,
      mail: Array.from({ length: 51 }, () => ({ ...captured, id: randomUUID() })),
    },
  },
] as const)("refuses a slot reply with $name", async ({ method, body }, { live, runId }) => {
  const service = readout(live, { get: () => Promise.resolve({ status: 200, body }) });
  await expect(
    method === "readLogs"
      ? service.readLogs(live.agent, { ...logQuery, runId })
      : service.readMail(live.agent, { ...read, runId }),
  ).rejects.toMatchObject(unavailable);
});

test("refuses a wire reply over 2 MiB even when the JSON page is valid", async ({
  live,
  runId,
}) => {
  const folder = await mkdtemp(join(tmpdir(), "broccoli-readout-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const socketPath = join(folder, "readout.sock");
  const server = createServer((_req, res) =>
    res.end(" ".repeat(2 * 1024 * 1024) + JSON.stringify(logsPage)),
  );
  server.listen(socketPath);
  await once(server, "listening");
  onTestFinished(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  });
  const service = readout(
    live,
    unixSocketReadoutTransport(socketPath, () => Promise.resolve("slot-key")),
  );
  await expect(service.readLogs(live.agent, { ...logQuery, runId })).rejects.toMatchObject(
    unavailable,
  );
});

function readout(live: SandboxLive, transport: ReadoutTransport | null) {
  return createSandboxReadoutService({
    ...live.dependencies,
    readouts: { transportFor: (slot) => (slot === "AGENT" ? transport : null) },
  });
}

function recordedReadout(live: SandboxLive) {
  const calls: string[] = [];
  return {
    calls,
    service: readout(live, {
      get: (path) => {
        calls.push(path);
        return Promise.resolve({ status: 200, body: mailPage });
      },
    }),
  };
}
