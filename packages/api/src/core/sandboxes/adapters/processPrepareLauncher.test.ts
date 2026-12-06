import { ChildProcess, type spawn, type SpawnOptions } from "node:child_process";
import { stat } from "node:fs/promises";
import { Writable } from "node:stream";
import { expect, it, vi } from "vitest";

import { createProcessPrepareLauncher } from "../adapters";

const destination = { databaseUrl: "postgres://unused", ownerUserId: "owner" };
const liveSettings = {
  startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE" as const,
  employees: {
    terms: [
      { id: "00000000-0000-4000-8000-000000000001", key: "default_terms" as const, name: "Åland" },
    ],
    workingPatterns: [],
    workingPatternVersions: [],
    workingPatternAssignments: [],
  },
};

it.each([undefined, liveSettings])(
  "pipes the complete UTF-8 envelope through EOF",
  async (seed) => {
    const chunks: Buffer[] = [];
    const child = fakePrepare(
      new Writable({
        write(chunk: Buffer, _encoding, done) {
          chunks.push(Buffer.from(chunk));
          done();
        },
      }),
    );
    child.stdin.once("finish", () => child.close(0, null));
    const result = await child.launcher.run({ ...destination, seed });

    expect(result).toEqual({ code: 0, signal: null });
    expect(JSON.parse(Buffer.concat(chunks).toString("utf8"))).toEqual(
      seed ?? { startingData: "DEMO_DATA" },
    );
    const [file, args, options] = child.spawn.mock.calls[0]!;
    expect([file, args]).toEqual(["test-preparer", []]);
    expect(options.stdio).toEqual(["pipe", "inherit", "inherit"]);
    expect(options.env).toEqual({
      DATABASE_URL: destination.databaseUrl,
      PREPARE_OWNER_USER_ID: destination.ownerUserId,
      DATA_DIR: expect.any(String) as string,
    });
    await expect(stat(options.env!.DATA_DIR!)).rejects.toMatchObject({ code: "ENOENT" });
  },
);

it("fails preparation and cleans up when the child cannot read its seed", async () => {
  const child = fakePrepare(
    new Writable({
      write(_chunk, _encoding, done) {
        done(new Error("Pipe closed"));
      },
    }),
  );
  await expect(child.launcher.run(destination)).rejects.toThrow();
  expect(child.kill).toHaveBeenCalled();
  await expect(stat(child.spawn.mock.calls[0]![2].env!.DATA_DIR!)).rejects.toMatchObject({
    code: "ENOENT",
  });
});

it("refuses a seed whose UTF-8 bytes exceed eight MiB", async () => {
  const child = fakePrepare(
    new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    }),
  );
  child.stdin.once("finish", () => child.close(0, null));
  const terms = [{ ...liveSettings.employees.terms[0]!, name: "é".repeat(4 * 1024 * 1024) }];
  const seed = { ...liveSettings, employees: { ...liveSettings.employees, terms } };
  await expect(child.launcher.run({ ...destination, seed })).rejects.toThrow();
});

it("kills a prepare process that outlives its deadline", async () => {
  const child = fakePrepare(
    new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    }),
    20,
  );
  const exit = await child.launcher.run(destination);
  expect(exit).toEqual({ code: null, signal: "SIGKILL" });
});

function fakePrepare(stdin: Writable, timeoutMs = 1000) {
  const process = new ChildProcess();
  const close = (code: number | null, signal: NodeJS.Signals | null) => {
    process.emit("exit", code, signal);
    process.emit("close", code, signal);
  };
  const kill = vi.fn((signal: NodeJS.Signals = "SIGTERM") => {
    setImmediate(() => close(null, signal));
    return true;
  });
  Object.assign(process, { stdin, kill });
  const spawnChild = vi.fn<(file: string, args: string[], options: SpawnOptions) => ChildProcess>(
    () => process,
  );
  const launcher = createProcessPrepareLauncher({
    command: ["test-preparer"],
    spawn: spawnChild as unknown as typeof spawn,
    timeoutMs,
  });
  return { stdin, spawn: spawnChild, kill, close, launcher };
}
