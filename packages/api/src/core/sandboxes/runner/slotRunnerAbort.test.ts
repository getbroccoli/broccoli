import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { createLogger } from "#test/support";
import { startSlotRunner } from "./slotRunner";

it("retires before setting up the slot or claiming a run when already aborted", async () => {
  const slotFolder = await mkdtemp(join(tmpdir(), "broccoli-runner-"));
  onTestFinished(() => rm(slotFolder, { recursive: true, force: true }));
  await writeFile(join(slotFolder, "slot-credential"), "slot-credential", { mode: 0o600 });
  const send = vi.fn();
  const start = vi.fn();

  const runner = await startSlotRunner(
    {
      slot: "AGENT",
      slotFolder,
      runsFolder: join(slotFolder, "runs"),
      statusFile: join(slotFolder, "status"),
      childPort: 9,
      importMapHash: "x",
      logger: createLogger("silent"),
      launcher: { handOver: vi.fn(), start },
      control: { serve: vi.fn(), send, fetchBytes: vi.fn() },
    },
    AbortSignal.abort(),
  );
  await runner.retired;

  expect(await readdir(slotFolder)).toEqual(["slot-credential"]);
  expect(send).not.toHaveBeenCalled();
  expect(start).not.toHaveBeenCalled();
});
