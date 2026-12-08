import { execFile } from "node:child_process";
import { expect, it, vi } from "vitest";

import { stockReleaseBackup } from "./stockReleasePreflight";

vi.mock("node:child_process", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:child_process")>()),
  execFile: vi.fn(),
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

/** Answers each `--version` call the way `execFile`'s callback does. */
function answerVersion(error: Error | null, stdout = "") {
  vi.mocked(execFile).mockImplementation(((...args: unknown[]) => {
    const callback = args.at(-1) as (error: Error | null, output?: object) => void;
    callback(error, error ? undefined : { stdout, stderr: "" });
  }) as unknown as typeof execFile);
}
