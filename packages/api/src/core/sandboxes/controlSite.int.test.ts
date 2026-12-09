import { expect, sandboxTest as test, SYSTEM } from "#test/support";

import { createSlotControlService } from "./app";
import { controlSiteOf } from "./controlSite";

const liveOrigin = "https://live.example.com";

test.for([
  ["apart from", "https://agent.sandboxes.example.org", true],
  ["on", "https://agent.example.com", false],
] as const)(
  "a claim on a fixed origin %s live's site is its own site: %s",
  async ([, fixedOrigin, ownSite], { live }) => {
    const { runId } = await live.start();
    await live.prepare(runId);
    const slotSites = { AGENT: { fixedOrigin } };
    const control = createSlotControlService({
      ...live.dependencies,
      ...controlSiteOf("AGENT", slotSites.AGENT, {
        managedOrigin: () => Promise.resolve(liveOrigin),
        slotSites,
      }),
    });

    const claim = await control.claim(SYSTEM, "AGENT");

    expect(claim).toMatchObject({ origin: fixedOrigin, ownSite });
  },
);
