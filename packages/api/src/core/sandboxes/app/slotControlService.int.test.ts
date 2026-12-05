import { eq } from "drizzle-orm";
import { expect, sandboxTest as test, SYSTEM } from "#test/support";
import { createSlotControlService } from "../app";
import { sandboxRuns } from "../db";
import { PUBLIC_SUFFIX_SITES } from "../domain";

test("claims a run on its own configured host", async ({ live }) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  const control = createSlotControlService({
    ...live.dependencies,
    sandboxes: live.service,
    runHosts: {
      runUrl: "https://*.pages.dev:8443",
      liveUrl: "https://live.test",
      sites: PUBLIC_SUFFIX_SITES,
    },
  });
  expect(await control.claim(SYSTEM, "AGENT")).toMatchObject({
    id: runId,
    origin: `https://${runId}.pages.dev:8443`,
    ownSite: true,
  });
});

test("claims a port-mode run without a dedicated origin", async ({ live }) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  expect(await live.control.claim(SYSTEM, "AGENT")).toMatchObject({
    id: runId,
    origin: null,
    ownSite: false,
  });
});

test("fails the run when the generated host would share a site", async ({ live, orm }) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  const control = createSlotControlService({
    ...live.dependencies,
    sandboxes: live.service,
    runHosts: {
      runUrl: "https://*.acme.pages.dev",
      liveUrl: "https://live.test",
      sites: PUBLIC_SUFFIX_SITES,
    },
  });
  expect(await control.claim(SYSTEM, "AGENT")).toBeNull();
  expect(await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, runId))).toMatchObject([
    { state: "FAILED", endReason: "FAILED" },
  ]);
});
