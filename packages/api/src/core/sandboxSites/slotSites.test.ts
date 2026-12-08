import { expect, it } from "vitest";
import { PUBLIC_SUFFIX_SITES, readRunUrl, runHostOrigin, runSiteAllowed, runUrlsOverlap } from ".";

const live = "https://live.example";
const ownSite = { sharedSite: false };
const sharedSite = { sharedSite: true };
const ownSiteRules = { liveUrl: live, sites: PUBLIC_SUFFIX_SITES, ...ownSite };
const sharedSiteRules = { ...ownSiteRules, ...sharedSite };
it.each(["https://*.pages.dev", "https://*.pages.dev:8443"])(
  "accepts the private suffix in %s",
  (runUrl) => {
    expect(readRunUrl(runUrl + "/", live, PUBLIC_SUFFIX_SITES, ownSite)).toEqual({
      normalized: runUrl,
    });
  },
);
it.each([
  ["invalid", live, "Must be a URL such as https://*.acme-sandbox.example"],
  ["http://*.pages.dev", live, "Must be https"],
  ["https://*.pages.dev/path", live, "Must have no user, path, query or fragment"],
  ["https://pages.dev", live, "Must start with *. followed by a name without *"],
  [
    `https://*.${("a".repeat(55) + ".").repeat(4)}test`,
    live,
    "The name after *. is too long for a run host",
  ],
  [
    "https://*.example.com",
    live,
    "example.com isn't a private public suffix, so runs would share one site",
  ],
  ["https://*.pages.dev", undefined, "Needs SELF_HOSTED_PUBLIC_URL"],
  [
    "https://*.pages.dev",
    "https://live.pages.dev",
    "Must not contain live's host or lie under its site",
  ],
  [
    "https://*.s3.amazonaws.com",
    "https://live.amazonaws.com",
    "Must not contain live's host or lie under its site",
  ],
] as const)("refuses %s with live at %s: %s", (value, liveUrl, problem) => {
  expect(readRunUrl(value, liveUrl, PUBLIC_SUFFIX_SITES, ownSite)).toEqual({ problem });
});
it.each(["acme.pages.dev", "com", "co.uk", "agent-runs.test"])(
  "refuses %s as a shared site or ICANN suffix",
  (parent) => {
    expect(readRunUrl(`https://*.${parent}`, live, PUBLIC_SUFFIX_SITES, ownSite)).toEqual({
      problem: `${parent} isn't a private public suffix, so runs would share one site`,
    });
  },
);
it("recognizes the generated run host as its own site apart from live", () => {
  const origin = runHostOrigin("https://*.pages.dev:8443", "current");
  expect(runSiteAllowed(origin, ownSiteRules)).toBe(true);
  expect(runSiteAllowed(live, ownSiteRules)).toBe(false);
  expect(runSiteAllowed("https://current.acme.pages.dev", ownSiteRules)).toBe(false);
});

it.each(["https://*.sandboxes.dev.broccoli.hr", "https://*.pages.dev"])(
  "accepts %s when runs may share one site",
  (runUrl) => {
    expect(readRunUrl(runUrl, live, PUBLIC_SUFFIX_SITES, sharedSite)).toEqual({
      normalized: runUrl,
    });
  },
);

it("refuses a shared run URL under live's site", () => {
  expect(
    readRunUrl(
      "https://*.sandboxes.dev.broccoli.hr",
      "https://app.broccoli.hr",
      PUBLIC_SUFFIX_SITES,
      sharedSite,
    ),
  ).toEqual({ problem: "Must not contain live's host or lie under its site" });
});

it.each(["com", "co.uk"])(
  "refuses the public suffix %s even when runs may share a site",
  (parent) => {
    expect(readRunUrl(`https://*.${parent}`, live, PUBLIC_SUFFIX_SITES, sharedSite)).toEqual({
      problem: `${parent} isn't a private public suffix or a name under a registrable domain`,
    });
  },
);

it("allows a run host on a shared site apart from live only when runs may share one", () => {
  const origin = "https://current.sandboxes.dev.broccoli.hr";
  expect(runSiteAllowed(origin, sharedSiteRules)).toBe(true);
  expect(runSiteAllowed(origin, ownSiteRules)).toBe(false);
  expect(runSiteAllowed(origin, { ...sharedSiteRules, liveUrl: "https://app.broccoli.hr" })).toBe(
    false,
  );
});
it("keeps a run URL written with the root dot in its plain form", () => {
  expect(readRunUrl("https://*.pages.dev.", live, PUBLIC_SUFFIX_SITES, ownSite)).toEqual({
    normalized: "https://*.pages.dev",
  });
});

it.each([
  ["https://*.sbx.example:8443", "https://*.sbx.example", true],
  ["https://*.sbx.example", "https://*.people.sbx.example", true],
  ["https://*.people.sbx.example", "https://*.sbx.example", true],
  ["https://*.people.example", "https://*.agent.example", false],
  ["https://*.sbx.example", "https://*.othersbx.example", false],
] as const)("compares run URL parents %s and %s for overlap", (first, second, overlaps) => {
  expect(runUrlsOverlap(first, second)).toBe(overlaps);
});
