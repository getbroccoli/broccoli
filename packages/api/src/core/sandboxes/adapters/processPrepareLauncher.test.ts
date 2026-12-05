import { expect, it } from "vitest";

import { createProcessPrepareLauncher } from "../adapters";

it("kills a prepare process that outlives its deadline", async () => {
  const launcher = createProcessPrepareLauncher({
    command: [process.execPath, "-e", "setInterval(() => {}, 1000)"],
    timeoutMs: 100,
  });

  const exit = await launcher.run({ databaseUrl: "postgres://unused", ownerUserId: "owner" });

  expect(exit).toEqual({ code: null, signal: "SIGKILL" });
});
