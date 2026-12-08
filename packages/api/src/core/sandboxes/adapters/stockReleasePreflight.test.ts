import { execFile } from "node:child_process";
import { expect, it, vi } from "vitest";

import { stockReleaseBackup } from "./stockReleasePreflight";

vi.mock("node:child_process", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:child_process")>()),
  execFile: vi.fn(),
}));
// The stock `/data` volume: a real mount, no backups folder yet, room to spare.
vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs/promises")>()),
  realpath: () => Promise.resolve("/data"),
  readFile: () => Promise.resolve("40 1 8:1 / /data rw - ext4 /dev/sda1 rw\n"),
  lstat: () => Promise.reject(Object.assign(new Error("missing"), { code: "ENOENT" })),
  access: () => Promise.resolve(),
  statfs: () => Promise.resolve({ bavail: 1n << 30n, bsize: 4096n }),
}));

it("checks the PostgreSQL tools again after a failed version check", async () => {
  const backup = stockReleaseBackup({
    databaseUrl: "postgres://broccoli@postgres:5432/broccoli",
    dataDir: "/data",
    owner: {
      db: { executeSql: () => Promise.resolve({ rows: [] }) },
      lost: new AbortController().signal,
    },
  });
  answerVersion(new Error("Command timed out"));
  expect(await backup.refusal()).toMatchObject({
    message: "This installation cannot release builds.",
  });

  answerVersion(null, "pg_dump (PostgreSQL) 18.7\n");

  await backup.refusal();
  // pg_dump, pg_restore and psql are each asked again.
  expect(execFile).toHaveBeenCalledTimes(6);
});

it.each([
  [{ largeObjects: false, eventTriggers: false }, null],
  [{ largeObjects: true, eventTriggers: false }, "This installation cannot release builds."],
  [{ largeObjects: false, eventTriggers: true }, "This installation cannot release builds."],
])("refuses a release recovery could not restore around: %o", async (blockers, refusal) => {
  answerVersion(null, "pg_dump (PostgreSQL) 18.7\n");
  const backup = stockReleaseBackup({
    databaseUrl: "postgres://broccoli@postgres:5432/broccoli",
    dataDir: "/data",
    owner: {
      db: {
        executeSql: (text: string) =>
          Promise.resolve({
            rows: [text.includes("pg_largeobject_metadata") ? blockers : stockLive],
          }),
      },
      lost: new AbortController().signal,
    },
  });

  expect((await backup.refusal())?.message ?? null).toBe(refusal);
});

const stockLive = { supported: true, bytes: "1048576" };

/** Answers each `--version` call the way `execFile`'s callback does. */
function answerVersion(error: Error | null, stdout = "") {
  vi.mocked(execFile).mockImplementation(((...args: unknown[]) => {
    const callback = args.at(-1) as (error: Error | null, output?: object) => void;
    callback(error, error ? undefined : { stdout, stderr: "" });
  }) as unknown as typeof execFile);
}
