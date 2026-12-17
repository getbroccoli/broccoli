// @module-tag slow
import { randomUUID } from "node:crypto";
import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import { eq } from "drizzle-orm";
import { addDays, type CalendarDate } from "@getbroccoli/sdk/dates";
import { selfHostedSlots } from "@getbroccoli/api";
import {
  startSlotIngress,
  unixSocketControlTransport,
  unixSocketReadoutTransport,
  type SandboxLive,
} from "@getbroccoli/api/testing";
import {
  demoPerson,
  expect,
  preparedSandboxTest,
  runnerSlot,
  sandboxPrepareCommand,
  sandboxRows,
  sandboxRuns,
  SYSTEM,
  waitForRun,
} from "#test/support";

// The real runner and child in this file run only in the disposable stack.
type Prepared = { sandboxId: string; runId: string };
const logQuery = { since: null, minLevel: null, before: null, limit: 200 };
const mailQuery = { before: null, limit: 50 };

const test = preparedSandboxTest.extend<{ running: Awaited<ReturnType<typeof startReady>> }>({
  running: async ({ live, prepared }, use) => use(await startReady(live, prepared)),
});

test("the child's startup entry reaches the live log readout", async ({ running }) => {
  await expect
    .poll(async () =>
      (await running.logs()).entries.some(
        (e) => e.stream === "stdout" && e.text.includes('"Broccoli API listening"'),
      ),
    )
    .toBe(true);
});

test("requires the slot credential on the parent socket", async ({ running }) => {
  const { socketPath, path } = running;
  expect((await stat(socketPath)).mode & 0o777).toBe(0o660);
  const socket = unixSocketControlTransport(socketPath);
  for (const credential of [undefined, "wrong-slot-key"]) {
    const reply = await socket.send({ method: "GET", path: path + "/logs", credential });
    expect(reply).toEqual({ status: 401, body: {} });
  }
});

test("the runner refuses another run id with the correct slot credential", async ({ running }) => {
  const { client } = running;
  expect(await client.get(`/v1/runs/${randomUUID()}/mail`)).toEqual({ status: 404, body: {} });
});

test("the preview answers its app menu to live's readout", async ({ running }) => {
  const reply = await running.client.get(`${running.path}/app-menu`);

  expect(reply.status).toBe(200);
  expect(Array.isArray((reply.body as { paths: unknown }).paths)).toBe(true);
});

test("a revoked read retires the runner before its next heartbeat", async ({ live, prepared }) => {
  const slot = await runnerSlot(live);
  let readyBeat = false;
  let revocations = 0;
  const runner = await slot.start({
    control: {
      ...slot.control,
      send: async (request) => {
        const reply = await slot.control.send(request);
        if (request.path === "/v1/run") {
          if (reply.status === 200 && (reply.body as { state: string }).state === "READY")
            readyBeat = true;
          if (reply.status === 401) revocations++;
        }
        return reply;
      },
    },
  });
  await waitForRun(live, prepared.runId, "READY");
  await expect.poll(() => readyBeat, { timeout: 12_000 }).toBe(true);
  const { client, path } = readout(live, prepared.runId, slot.slotFolder);

  await live.end(prepared.runId);
  expect(await client.get(path + "/mail")).toEqual({ status: 404, body: {} });
  await runner.retired;
  expect(revocations).toBe(1);
});

test("a live outage withholds the page and preserves the run", async ({ running }) => {
  const { slot, client, path } = running;
  await slot.channel.close();
  expect(await client.get(path + "/logs")).toEqual({ status: 503, body: {} });
  await slot.channel.restart();
  expect((await client.get(path + "/logs")).status).toBe(200);
});

test.for([
  { suffix: "", credential: "", status: 404 },
  { suffix: "", credential: "wrong", status: 404 },
  { suffix: "/unknown", credential: "child", status: 404 },
  { suffix: "?limit=51", credential: "child", status: 400 },
])(
  "child mail $suffix with '$credential' credential returns $status",
  async ({ suffix, credential, status }, { running }) => {
    const token = credential === "child" ? running.env.SANDBOX_READOUT_TOKEN : credential;
    const response = await fetch(running.url + "/sandbox-readout/v1/mail" + suffix, {
      headers: token ? { authorization: "Bearer " + token } : {},
    });
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({});
  },
);

test("loopback mail returns only the authenticated run's rows", async ({ running, prepared }) => {
  const { env, url } = running;
  const own = await seedMail(env.DATABASE_URL!, prepared.runId);
  await seedMail(env.DATABASE_URL!, randomUUID());
  const route = url + "/sandbox-readout/v1/mail";
  const authenticated = { headers: { authorization: "Bearer " + env.SANDBOX_READOUT_TOKEN } };
  const response = await fetch(route, authenticated);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ mail: [{ id: own }], nextBefore: null });
});

test("browser ingress refuses the child's mail route", async ({ running, live }) => {
  const { slot, env } = running;
  const ingress = await startSlotIngress({
    port: 0,
    host: "127.0.0.1",
    socketPath: slot.ingress,
    isReady: () => live.control.isSlotReady(SYSTEM, "AGENT"),
  });
  onTestFinished(() => ingress.stop());
  await ingress.refresh();
  const origin = "http://127.0.0.1:" + ingress.port;
  expect((await fetch(origin + "/readyz")).status).toBe(200);
  for (const suffix of ["", "/", "?limit=1"]) {
    const reply = await fetch(origin + "/sandbox-readout/v1/mail" + suffix, {
      headers: { authorization: "Bearer " + env.SANDBOX_READOUT_TOKEN },
    });
    expect(reply.status).toBe(404);
    await reply.text();
  }
});

test("keeps the child's readout token out of the run folder", async ({ running }) => {
  const { env } = running;
  const token = env.SANDBOX_READOUT_TOKEN!;
  expect(Boolean(token)).toBe(true);
  const files = await readdir(env.DATA_DIR!, { recursive: true, withFileTypes: true });
  for (const file of files.filter((entry) => entry.isFile())) {
    const bytes = await readFile(join(file.parentPath, file.name));
    expect(bytes.includes(token)).toBe(false);
  }
});

test("a restarted runner serves a retired run from its archive", async ({
  running,
  live,
  prepared,
}) => {
  const { slot, runner, logs, client, path } = running;
  await live.end(prepared.runId);
  await runner.retired;
  await expect(logs()).rejects.toMatchObject({ code: "UNAVAILABLE", reason: "SLOT_UNREACHABLE" });
  await slot.start();
  expect((await logs()).entries.length).toBeGreaterThan(0);
  expect(await client.get(path + "/logs")).toEqual({ status: 404, body: {} });
});

test("a restart clears logs and keeps mail", async ({ running, prepared }) => {
  const { slot, runner, env, logs, mail } = running;
  const id = await seedMail(env.DATABASE_URL!, prepared.runId);
  expect((await logs()).entries.length).toBeGreaterThan(0);
  expect((await mail()).mail).toMatchObject([{ id }]);

  await runner.stop();
  await slot.launcher.killAll();
  await expect.poll(() => slot.launcher.remaining()).toBe(0);
  // A silent replacement makes any entry from the first child observable.
  await slot.start({ childCommandEnv: { ...slot.childCommandEnv, LOG_LEVEL: "silent" } });
  await expect.poll(async () => (await mail()).mail, { timeout: 30_000 }).toMatchObject([{ id }]);
  expect(await logs()).toEqual({ entries: [], evicted: 0, nextBefore: null });
}, 90_000);

test("the next run hides earlier mail", async ({ running, live, prepared, orm }) => {
  const { slot, runner, env, mail } = running;
  const id = await seedMail(env.DATABASE_URL!, prepared.runId);
  expect((await mail()).mail).toMatchObject([{ id }]);
  const [first] = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, prepared.runId));
  await live.end(prepared.runId);
  await runner.retired;
  await slot.launcher.killAll();
  await expect.poll(() => slot.launcher.remaining()).toBe(0);
  // Restarting an existing sandbox has no public operation yet.
  const nextId = randomUUID();
  await orm
    .insert(sandboxRuns)
    .values({ ...first!, id: nextId, state: "RELEASING", credentialHash: null });
  await slot.start();
  await waitForRun(live, nextId, "READY");
  expect(await readout(live, nextId, slot.slotFolder).mail()).toEqual({
    mail: [],
    nextBefore: null,
  });
}, 90_000);

test("matches the approval emails to their jobs", async ({ running, prepared }) => {
  const priya = await demoPerson(running, prepared, "priya.shah@example.com");
  const oliver = await demoPerson(running, prepared, "oliver.bennett@example.com");
  const employee = `employee(id:"${priya.id}")`;
  type LeaveType = { periodStart: CalendarDate; timeOffType: { name: string; id: string } };
  const types = await priya.query<{ employee: { timeOffTypes: LeaveType[] } }>(
    `{ ${employee} { timeOffTypes { periodStart timeOffType { id name } } } }`,
  );
  const annual = types.employee.timeOffTypes.find(
    (type) => type.timeOffType.name === "Annual leave",
  )!;
  const from = annual.periodStart;
  const calendar = await priya.query<{
    employee: { whosOut: { days: { date: string; kind: string }[] } };
  }>(
    `{ ${employee} { whosOut(from:"${from}",until:"${addDays(from, 13)}") { days { date kind } } } }`,
  );
  const date = calendar.employee.whosOut.days.find((day) => day.kind === "WORKING_DAY")!.date;
  const {
    timeOff: { requestTimeOff },
  } = await priya.query<{
    timeOff: { requestTimeOff: { timeOff: { id: string; status: string }; error: unknown } };
  }>(
    `mutation { timeOff {requestTimeOff(input:{employeeId:"${priya.id}", timeOffTypeId:"${annual.timeOffType.id}",startDate:"${date}",endDate:"${date}",halfDays:[]}) {timeOff {id status} error { __typename }}}}`,
  );
  expect(requestTimeOff).toMatchObject({ timeOff: { status: "PENDING_APPROVAL" }, error: null });
  const assigned = await captured("task_assigned", "oliver.bennett@example.com");
  const tasks = await oliver.query<{
    employee: { timeOffRequests: { id: string; myOpenTasks: { id: string }[] }[] };
  }>(`{ ${employee} { timeOffRequests { id myOpenTasks { id } } } }`);
  const request = tasks.employee.timeOffRequests.find(
    (row) => row.id === requestTimeOff.timeOff.id,
  )!;
  expect(request.myOpenTasks).toHaveLength(1);
  const approved = await oliver.query(
    `mutation { tasks { markDone(input:{id:"${request.myOpenTasks[0]!.id}",result:{code:"approved"}}) {task {status} error {__typename}}}}`,
  );
  expect(approved).toMatchObject({
    tasks: { markDone: { task: { status: "DONE" }, error: null } },
  });
  const done = await captured("task_done", "priya.shah@example.com");
  for (const mail of [assigned, done]) {
    const expected = {
      msg: "Notification sent",
      emailTemplateKey: "tasks." + mail.template,
      messageId: mail.id,
    };
    await expect
      .poll(async () =>
        (await running.logs()).entries
          .filter((e) => e.text.includes(mail.id))
          .map((e) => JSON.parse(e.text) as unknown),
      )
      .toContainEqual(expect.objectContaining(expected));
  }
  async function captured(template: string, to: string) {
    const find = async () =>
      (await running.mail()).mail.find((mail) => mail.template === template && mail.to === to);
    await expect.poll(find, { timeout: 30_000 }).toBeDefined();
    return (await find())!;
  }
}, 90_000);

async function startReady(live: SandboxLive, prepared: Prepared) {
  const slot = await runnerSlot(live);
  let env: Record<string, string> = {};
  const runner = await slot.start({
    childCommandEnv: { ...slot.childCommandEnv, LOG_LEVEL: "info" },
    launcher: {
      ...slot.launcher,
      start(childEnv, cwd) {
        env = childEnv;
        return slot.launcher.start(childEnv, cwd);
      },
    },
  });
  await waitForRun(live, prepared.runId, "READY");
  const url = "http://127.0.0.1:" + slot.childPort;
  return { slot, runner, env, url, ...readout(live, prepared.runId, slot.slotFolder) };
}

function readout(live: SandboxLive, runId: string, folder: string) {
  const socketPath = join(folder, "readout.sock");
  const client = unixSocketReadoutTransport(socketPath, async () =>
    (await readFile(join(folder, "slot-credential"), "utf8")).trim(),
  );
  const service = selfHostedSlots({
    admission: live.dependencies.admission,
    slots: [{ slot: "AGENT", slotFolder: folder }],
    release: live.dependencies.release,
    packages: live.dependencies.packages,
    prepareCommand: sandboxPrepareCommand,
  }).readouts({ ...live.dependencies, dataDir: folder });
  return {
    socketPath,
    client,
    path: "/v1/runs/" + runId,
    logs: () => service.readLogs(live.owner, { ...logQuery, runId }),
    mail: () => service.readMail(live.owner, { ...mailQuery, runId }),
  };
}

async function seedMail(databaseUrl: string, runId: string) {
  const id = randomUUID();
  await sandboxRows(
    databaseUrl,
    `insert into sandbox_captured_mail(id,run_id,idempotency_key,template,"to",from_name,subject,text,truncated)
    values ($1,$2,$3,'task_done','person@example.com','Broccoli','Day off','Approved',false)`,
    [id, runId, id],
  );
  return id;
}
