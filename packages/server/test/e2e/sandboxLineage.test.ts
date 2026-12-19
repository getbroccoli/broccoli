// @module-tag slow
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { connect } from "node:net";
import { APPLIED_MIGRATION_DIFFERS_EXIT_CODE } from "@getbroccoli/api";

import {
  expect,
  preparedSandboxTest,
  runnerSlot,
  sandboxPrepareCommand,
  sandboxRows,
  startTestBroccoliServer,
  SYSTEM,
  test,
  waitForRun,
  type ChildLauncher,
} from "#test/support";
import { INVENTORY_MENU_WARNINGS } from "./inventoryMenuWarnings";

test("declared migrations refuse a new entry before an applied entry as changed lineage", async ({
  databaseUrl,
}) => {
  const migration = (when: number) => ({
    tag: `migration_${when}`,
    when,
    hash: createHash("sha256").update(`select ${when}`).digest("hex"),
    breakpoints: true,
    sql: [`select ${when}`],
  });
  const apply = async (entries: number[], keep: boolean) => {
    const [executable, ...args] = sandboxPrepareCommand;
    const child = spawn(executable!, [...args, "--declared-migrations"], {
      env: { DATABASE_URL: databaseUrl, APPLIED_PACKAGE_JOURNALS_ALLOWED: String(keep) },
      stdio: ["pipe", "ignore", "inherit", "ipc"],
    });
    const exited = once(child, "close");
    child.stdin!.end(
      JSON.stringify([
        {
          definition: { id: "acme.preview", sdkRange: "*", dependsOn: [] },
          migrations: { table: "preview_migrations", prepared: entries.map(migration) },
        },
      ]),
    );
    return exited;
  };

  expect(await apply([1, 3], false)).toEqual([0, null]);
  expect(await apply([1, 2, 3], true)).toEqual([APPLIED_MIGRATION_DIFFERS_EXIT_CODE, null]);
});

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
        warnings: INVENTORY_MENU_WARNINGS,
        ...(failure === "APPLIED_MIGRATION_DIFFERS" ? { differs: "__drizzle_migrations" } : {}),
      },
    ]);
  },
);

test("a self-hosted server refuses an edited migration hash", async ({ databaseUrl }) => {
  await sandboxRows(
    databaseUrl,
    "update drizzle.__drizzle_migrations set hash=repeat('0',64) where id=(select min(id) from drizzle.__drizzle_migrations)",
  );
  await expect(startTestBroccoliServer(databaseUrl)).rejects.toMatchObject({
    reason: "APPLIED_MIGRATION_DIFFERS",
    journal: "__drizzle_migrations",
  });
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
