import { once } from "node:events";
import { connect } from "node:net";
import { APPLIED_MIGRATION_DIFFERS_EXIT_CODE } from "@getbroccoli/api";

import {
  expect,
  preparedSandboxTest,
  runnerSlot,
  sandboxRows,
  startTestBroccoliServer,
  SYSTEM,
  test,
  waitForRun,
  waitForStartup,
  type ChildLauncher,
} from "#test/support";

preparedSandboxTest.for([
  {
    change: "a different applied hash",
    sql: "update drizzle.__drizzle_migrations set hash=repeat('0',64) where id=(select min(id) from drizzle.__drizzle_migrations)",
    code: APPLIED_MIGRATION_DIFFERS_EXIT_CODE,
    failure: "APPLIED_MIGRATION_DIFFERS",
  },
  {
    change: "a missing migration",
    sql: "delete from drizzle.__drizzle_migrations where id=(select min(id) from drizzle.__drizzle_migrations)",
    code: 1,
    failure: "START_FAILED",
  },
])(
  "a restart with $change exits before serving and reports $failure",
  { timeout: 90_000 },
  async ({ sql, code, failure }, { live, prepared }) => {
    const slot = await runnerSlot(live);
    const first = await slot.start();
    await waitForRun(live, prepared.runId, "READY");
    await first.stop();
    // Container teardown releases the child port before the replacement starts.
    await slot.launcher.killAll();
    await expect.poll(() => slot.launcher.remaining()).toBe(0);
    const run = await live.control.claim(SYSTEM, "AGENT");
    const secrets = await live.control.readRunSecrets(SYSTEM, run!.credential);
    await sandboxRows(secrets!.databaseUrl, sql);

    const exits: Promise<{ code: number | null; signal: string | null }>[] = [];
    const ports: Promise<string>[] = [];
    const launcher: ChildLauncher = {
      ...slot.launcher,
      start: (env, cwd) => {
        const child = slot.launcher.start(env, cwd);
        const check = () => {
          ports.push(portResult(slot.childPort));
        };
        check();
        const timer = setInterval(check, 25);
        exits.push(child.exited.finally(() => clearInterval(timer)));
        return child;
      },
    };
    const reports: unknown[] = [];
    await slot.start({
      launcher,
      control: {
        ...slot.control,
        send: (request) => {
          if (request.path === "/v1/run/state") reports.push(request.body);
          return slot.control.send(request);
        },
      },
    });
    await waitForRun(live, prepared.runId, "FAILED");
    expect(await Promise.all(exits)).toEqual([{ code, signal: null }]);
    expect(ports.length).toBeGreaterThan(0);
    expect(new Set(await Promise.all(ports))).toEqual(new Set(["ECONNREFUSED"]));
    expect(reports).toEqual([
      {
        state: "FAILED",
        failure,
        journals: [],
        ...(failure === "APPLIED_MIGRATION_DIFFERS" ? { differs: "__drizzle_migrations" } : {}),
      },
    ]);
  },
);

test("a self-hosted server starts with an edited migration hash", async ({ databaseUrl }) => {
  await sandboxRows(
    databaseUrl,
    "update drizzle.__drizzle_migrations set hash=repeat('0',64) where id=(select min(id) from drizzle.__drizzle_migrations)",
  );
  const server = await startTestBroccoliServer(databaseUrl);
  try {
    expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
  } finally {
    await server.stop();
  }
});

async function portResult(port: number): Promise<string> {
  const socket = connect(port, "127.0.0.1");
  try {
    await once(socket, "connect");
    return "listening";
  } catch (error) {
    return (error as NodeJS.ErrnoException).code ?? "unknown error";
  } finally {
    socket.destroy();
  }
}
