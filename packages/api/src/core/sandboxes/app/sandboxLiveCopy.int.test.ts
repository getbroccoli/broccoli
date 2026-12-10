import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import {
  demoSandbox,
  emptyEmployeeDirectory,
  expect,
  sandboxRunState,
  sandboxTest,
  storedCandidate,
  SYSTEM,
  type SandboxLive,
} from "#test/support";
import { createSandboxService } from "./sandboxService";
import { createSandboxReadoutService } from "./sandboxReadoutService";
import { sandboxes, sandboxRuns } from "../db";

const changeSwitch = (live: SandboxLive, on: boolean) =>
  live.dependencies.orm.execute(sql`
    insert into sandbox_settings (live_copy) values (${on})
    on conflict (id) do update set live_copy = excluded.live_copy
  `);

const origin = () => Promise.resolve("https://hr.example.com");
const availableCopy = () => Promise.resolve({ bytes: 0 });

sandboxTest.for(["DEMO_DATA", "LIVE_SETTINGS_WITH_DEMO_PEOPLE"] as const)(
  "a start requesting %s stores a full snapshot while live copy is on",
  async (startingData, { live }) => {
    await changeSwitch(live, true);
    const service = createSandboxService({ ...live.dependencies, copyLive: availableCopy });

    const { sandboxId } = await service.start(live.agent, { ...demoSandbox, startingData });

    expect(await service.read(live.owner, sandboxId)).toMatchObject({
      startingData: "FULL_SNAPSHOT",
    });
  },
);

sandboxTest(
  "a new start refuses when live copy is on and the copier is absent",
  async ({ live }) => {
    await changeSwitch(live, true);

    await expect(live.start()).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: "Live copy isn't available on this installation.",
    });
  },
);

sandboxTest.for(["switch off", "creator lost ownership", "copier absent"] as const)(
  "preparation refuses a stored full snapshot with %s",
  async (reason, { live, orm, seed }) => {
    const { sandboxId, runId } = await live.start();
    await orm
      .update(sandboxes)
      .set({ startingData: "FULL_SNAPSHOT" })
      .where(eq(sandboxes.id, sandboxId));
    await changeSwitch(live, reason !== "switch off");
    if (reason === "creator lost ownership") await seed.owner({ email: "avery.stone@example.com" });
    let copies = 0;
    const service = createSandboxService({
      ...live.dependencies,
      copyLive:
        reason === "copier absent"
          ? undefined
          : () => {
              copies++;
              return availableCopy();
            },
    });

    await service.prepareRun(SYSTEM, runId);

    expect(await sandboxRunState(orm, runId)).toMatchObject({ state: "FAILED", preparedAt: null });
    expect(copies).toBe(0);
  },
);

sandboxTest.for(["sample sign-in", "logs", "mail", "calls"] as const)(
  "%s checks the live-copy switch again on the same ready run",
  async (action, { live, orm }) => {
    const { sandboxId, runId } = await live.start();
    await changeSwitch(live, true);
    await orm
      .update(sandboxes)
      .set({ startingData: "FULL_SNAPSHOT" })
      .where(eq(sandboxes.id, sandboxId));
    await orm.update(sandboxRuns).set({ state: "READY" }).where(eq(sandboxRuns.id, runId));
    const readout = createSandboxReadoutService({
      ...live.dependencies,
      readouts: {
        transportFor: () => ({
          get: (path) =>
            Promise.resolve({
              status: 200,
              body: path.includes("/logs")
                ? { entries: [], evicted: 0, nextBefore: null }
                : { mail: [], nextBefore: null },
            }),
          postGraphql: () =>
            Promise.resolve({
              status: 200,
              body: { result: { data: { me: { isOwner: false } } } },
            }),
        }),
      },
    });
    const page = { runId, before: null, limit: 10 };
    const person = { runId, personName: "Avery Stone" };
    const read = () => {
      if (action === "logs")
        return readout.readLogs(live.agent, { ...page, minLevel: null, since: null });
      if (action === "mail") return readout.readMail(live.agent, page);
      if (action === "calls")
        return readout.callGraphql(
          live.agent,
          { ...person, query: "{ me { isOwner } }" },
          live.service.sampleTicket,
        );
      return live.service.openSampleTicket(live.agent, person, origin);
    };
    await expect(read()).resolves.toBeDefined();
    await changeSwitch(live, false);

    await expect(read()).rejects.toMatchObject({ code: "NOT_FOUND" });
  },
);

sandboxTest(
  "another person's agent cannot sign in to a ready copy",
  async ({ live, orm, seed }) => {
    const { sandboxId, runId } = await live.start();
    await changeSwitch(live, true);
    await orm
      .update(sandboxes)
      .set({ startingData: "FULL_SNAPSHOT" })
      .where(eq(sandboxes.id, sandboxId));
    await orm.update(sandboxRuns).set({ state: "READY" }).where(eq(sandboxRuns.id, runId));
    const user = { ...live.owner.user!, userId: randomUUID(), email: "avery.stone@example.com" };
    const { connectionId } = await seed.agentConnection({ userId: user.userId });
    const agent = PrincipalSecurityContext.user(user, emptyEmployeeDirectory, {
      agentConnection: { ...live.agent.agentConnection!, id: connectionId },
    });

    await expect(
      live.service.openSampleTicket(agent, { runId, personName: "Avery Stone" }, origin),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  },
);

sandboxTest(
  "an agent can update a copy with a package while live copy is on",
  async ({ live, orm }) => {
    const { sandboxId } = await live.start();
    await changeSwitch(live, true);
    await orm
      .update(sandboxes)
      .set({ startingData: "FULL_SNAPSHOT" })
      .where(eq(sandboxes.id, sandboxId));
    const candidate = await storedCandidate(live);
    const service = createSandboxService({
      ...live.dependencies,
      copyLive: availableCopy,
      admission: { requireAdmitted: () => Promise.resolve() },
    });

    const updated = await service.update(live.agent, { sandboxId, packageIds: [candidate.id] });

    expect(updated).toMatchObject({ sandboxId, state: "PREPARING" });
    expect(await service.read(live.owner, sandboxId)).toMatchObject({
      startingData: "FULL_SNAPSHOT",
    });
  },
);

sandboxTest(
  "a package update is refused on a stored copy while live copy is off",
  async ({ live, orm }) => {
    const { sandboxId } = await live.start();
    await changeSwitch(live, false);
    await orm
      .update(sandboxes)
      .set({ startingData: "FULL_SNAPSHOT" })
      .where(eq(sandboxes.id, sandboxId));
    const candidate = await storedCandidate(live);
    const service = createSandboxService({
      ...live.dependencies,
      copyLive: availableCopy,
      admission: { requireAdmitted: () => Promise.resolve() },
    });

    await expect(
      service.update(live.agent, { sandboxId, packageIds: [candidate.id] }),
    ).rejects.toMatchObject({ code: "UNAVAILABLE" });
  },
);
