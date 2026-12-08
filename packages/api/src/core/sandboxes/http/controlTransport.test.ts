import { promises as fs } from "node:fs";
import { lstat, mkdtemp, rm, writeFile } from "node:fs/promises";
import { Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";

import { unixSocketControlTransport } from "./controlTransport";

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return { ...actual, rm: vi.fn(actual.rm) };
});

it("refuses to bind a control socket when startup aborts during stale socket removal", async () => {
  const folder = await mkdtemp(join(tmpdir(), "control-"));
  const path = join(folder, "control.sock");
  const entered = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const startup = new AbortController();
  const reason = new Error("Slot startup canceled");
  await writeFile(path, "stale");
  vi.mocked(rm).mockImplementationOnce(async (file, options) => {
    expect(file).toBe(path);
    entered.resolve();
    await resume.promise;
    await fs.rm(file, options);
  });
  using listen = vi.spyOn(Server.prototype, "listen");
  const serving = unixSocketControlTransport(path, startup.signal).serve((_req, res) => res.end());
  try {
    await Promise.race([
      entered.promise,
      serving.then(() => {
        throw new Error("Socket opened before removal");
      }),
    ]);
    startup.abort(reason);
    resume.resolve();
    await expect.soft(serving).rejects.toBe(reason);
    expect.soft(listen).not.toHaveBeenCalled();
    await expect(lstat(path)).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    resume.resolve();
    await serving.then(
      (listener) => listener.close(),
      () => {},
    );
    await fs.rm(folder, { recursive: true, force: true });
  }
});
