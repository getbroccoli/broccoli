// @module-tag slow
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import {
  expect,
  preparedSandboxTest as test,
  runnerSlot,
  sandboxRuns,
  waitForRun,
} from "#test/support";
import { INVENTORY_MENU_WARNINGS } from "./inventoryMenuWarnings";

test("the ready run records the journal counts from its child's release step", async ({
  live,
  orm,
  prepared,
}) => {
  const slot = await runnerSlot(live);
  await slot.start();
  await waitForRun(live, prepared.runId, "READY");
  const file = join(slot.runsFolder, prepared.runId, "release-step.json");
  const { journals } = JSON.parse(await readFile(file, "utf8")) as {
    journals: { journal: string; applied: number }[];
  };
  expect(journals.length).toBeGreaterThan(0);
  const [run] = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, prepared.runId));
  expect(run?.migrations).toEqual({
    releaseStep: "APPLIED",
    journals,
    warnings: INVENTORY_MENU_WARNINGS,
  });
});

test.for([
  ["oversized", '{"journals":[{"journal":"core","applied":1}]}'.padEnd(16_385)],
  ["unparsable", "unfinished report"],
] as const)(
  "a %s release-step file leaves the ready run without reported journals",
  async ([, contents], { live, orm, prepared }) => {
    const slot = await runnerSlot(live);
    await slot.start({
      childCommandEnv: {
        ...slot.childCommandEnv,
        NODE_OPTIONS:
          "--import=" + new URL("../support/replaceReleaseStep.mjs", import.meta.url).href,
      },
      launcher: {
        ...slot.launcher,
        handOver: async (folder) => {
          await writeFile(join(folder, "test-release-step.json"), contents);
          await slot.launcher.handOver(folder);
        },
      },
    });
    await waitForRun(live, prepared.runId, "READY");
    expect(await readFile(join(slot.runsFolder, prepared.runId, "release-step.json"), "utf8")).toBe(
      contents,
    );
    const [run] = await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, prepared.runId));
    expect(run?.migrations).toEqual({ releaseStep: "APPLIED" });
  },
);
