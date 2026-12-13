import { eq } from "drizzle-orm";
import { vi } from "vitest";
import { expect, sandboxTest, type SandboxLive } from "#test/support";
import { sandboxRuns } from "../db";
import {
  MAX_GRAPHQL_RELAY_REQUEST_BYTES,
  READOUT_TIMEOUT_MS,
  SANDBOX_PERSON_REFUSED_STATUS,
} from "../domain";
import type { ReadoutTransport } from "../ports";
import { createSandboxReadoutService } from "./sandboxReadoutService";

const identityReply = { status: 200, body: { result: { data: { me: { isOwner: false } } } } };
const identity = { personName: "Sophie Turner", query: "{ me { isOwner } }" };

const test = sandboxTest.extend<{ runId: string }>({
  runId: async ({ live, orm }, use) => {
    const { runId } = await live.start();
    await orm.update(sandboxRuns).set({ state: "READY" }).where(eq(sandboxRuns.id, runId));
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      await use(runId);
    } finally {
      vi.useRealTimers();
    }
  },
});

test("discards a successful GraphQL reply delivered after the call deadline", async ({
  live,
  runId,
}) => {
  let replies = 0;
  const service = readout(live, async (relayedRunId, _body, { deadlineAt }) => {
    await live.end(relayedRunId);
    vi.setSystemTime(deadlineAt + 1);
    replies++;
    return identityReply;
  });
  const input = { runId, ...identity };
  await expect(
    service.callGraphql(live.agent, input, live.service.sampleTicket),
  ).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message: "Sandbox API is unavailable.",
  });
  expect(replies).toBe(1);
});

test("discards an in-budget GraphQL reply when the run ended during the call", async ({
  live,
  runId,
}) => {
  const service = readout(live, async (relayedRunId) => {
    await live.end(relayedRunId);
    return identityReply;
  });
  const input = { runId, ...identity };
  await expect(
    service.callGraphql(live.agent, input, live.service.sampleTicket),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    reason: "RUN_ENDED",
  });
});

test("expiry before ticket issuance preserves the last-used time and sends no GraphQL request", async ({
  live,
  runId,
}) => {
  const lastUsedAt = async () => {
    const { sandboxes } = await live.service.status(live.owner, {});
    return sandboxes.find(({ run }) => run?.runId === runId)!.lastUsedAt;
  };
  const before = await lastUsedAt();
  vi.setSystemTime(before);
  let sent = 0;
  const service = readout(live, () => {
    sent++;
    return Promise.resolve(identityReply);
  });
  const input = { runId, ...identity };
  const issueAfterExpiry: typeof live.service.sampleTicket = (ctx, person, checkDeadline) => {
    vi.setSystemTime(before.getTime() + READOUT_TIMEOUT_MS + 1);
    return live.service.sampleTicket(ctx, person, checkDeadline);
  };
  await expect(service.callGraphql(live.agent, input, issueAfterExpiry)).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message: "Sandbox API is unavailable.",
  });
  expect(sent).toBe(0);
  expect(await lastUsedAt()).toEqual(before);
});

test.for([
  {
    reason: "UNKNOWN_PERSON",
    message: "No sample person is named Sophie Turner in this run.",
  },
  {
    reason: "AMBIGUOUS_PERSON",
    message: "Sophie Turner doesn't name one sample person in this run.",
  },
])(
  "names the refused sample person $reason as the caller asked for it",
  async ({ reason, message }, { live, runId }) => {
    // The sandbox's own words name somebody else, and never reach the caller.
    const service = readout(live, () =>
      Promise.resolve({
        status: SANDBOX_PERSON_REFUSED_STATUS,
        body: {
          reason,
          personName: "Nobody Here",
          message: "No sample person is named Nobody Here.",
        },
      }),
    );

    await expect(
      service.callGraphql(live.agent, { runId, ...identity }, live.service.sampleTicket),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message });
  },
);

test("refuses a GraphQL envelope over the byte limit before sending it to the slot", async ({
  live,
  runId,
}) => {
  const calls: string[] = [];
  const record = (path: string) => {
    calls.push(path);
    return Promise.resolve(identityReply);
  };
  const service = readout(live, record);
  const query = "{ me { isOwner } }\n# ".padEnd(MAX_GRAPHQL_RELAY_REQUEST_BYTES - 192, "x");
  const input = { runId, personName: "Sophie Turner", query };
  expect(Buffer.byteLength(JSON.stringify(input))).toBeLessThan(MAX_GRAPHQL_RELAY_REQUEST_BYTES);
  await expect(
    service.callGraphql(live.agent, input, live.service.sampleTicket),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
  });
  expect(calls).toEqual([]);
});

function readout(live: SandboxLive, postGraphql: NonNullable<ReadoutTransport["postGraphql"]>) {
  const transport: ReadoutTransport = {
    get: () => Promise.reject(new Error("Expected a GraphQL call")),
    postGraphql,
  };
  return createSandboxReadoutService({
    ...live.dependencies,
    readouts: { transportFor: () => transport },
  });
}
