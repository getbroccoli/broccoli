import { expect, it } from "vitest";
import { isOwnSite, PUBLIC_SUFFIX_SITES, readRunUrl, runHostOrigin } from ".";

import { runUrlProblems } from "#test/support";

const live = "https://live.example";
it.each(["https://*.pages.dev", "https://*.pages.dev:8443"])(
  "accepts the private suffix in %s",
  (runUrl) => {
    expect(readRunUrl(runUrl + "/", live, PUBLIC_SUFFIX_SITES)).toEqual({ normalized: runUrl });
  },
);
it.each(runUrlProblems)("refuses %s with live at %s: %s", (value, liveUrl, problem) => {
  expect(readRunUrl(value, liveUrl, PUBLIC_SUFFIX_SITES)).toEqual({ problem });
});
it.each(["acme.pages.dev", "com", "co.uk", "agent-runs.test"])(
  "refuses %s as a shared site or ICANN suffix",
  (parent) => {
    expect(readRunUrl(`https://*.${parent}`, live, PUBLIC_SUFFIX_SITES)).toEqual({
      problem: `${parent} isn't a private public suffix, so runs would share one site`,
    });
  },
);
it("recognizes the generated run host as its own site apart from live", () => {
  const origin = runHostOrigin("https://*.pages.dev:8443", "current");
  expect(isOwnSite(origin, live, PUBLIC_SUFFIX_SITES)).toBe(true);
  expect(isOwnSite(live, live, PUBLIC_SUFFIX_SITES)).toBe(false);
  expect(isOwnSite("https://current.acme.pages.dev", live, PUBLIC_SUFFIX_SITES)).toBe(false);
});
it("keeps a run URL written with the root dot in its plain form", () => {
  expect(readRunUrl("https://*.pages.dev.", live, PUBLIC_SUFFIX_SITES)).toEqual({
    normalized: "https://*.pages.dev",
  });
});
