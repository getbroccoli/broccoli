import { expect, it } from "vitest";

import { loadEnv } from "./env";

const DATABASE = { DATABASE_URL: "postgres://broccoli@localhost/broccoli" };
const sharedRunUrl = {
  ...DATABASE,
  SELF_HOSTED_PUBLIC_URL: "https://live.example",
  SELF_HOSTED_AGENT_SANDBOX_RUN_URL: "https://*.sandboxes.dev.broccoli.hr",
};

it("stores an agent run URL that shares one site when SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE is 1", () => {
  expect(
    loadEnv({ ...sharedRunUrl, SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE: "1" }).deployment,
  ).toMatchObject({
    agentSandboxRunUrl: "https://*.sandboxes.dev.broccoli.hr",
    agentSandboxSharedSite: true,
  });
});

it("says agent runs keep their own sites when the run URL is under a private public suffix", () => {
  const deployment = loadEnv({
    ...sharedRunUrl,
    SELF_HOSTED_AGENT_SANDBOX_RUN_URL: "https://*.pages.dev",
    SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE: "1",
  }).deployment;
  expect(deployment).toMatchObject({ agentSandboxRunUrl: "https://*.pages.dev" });
  expect(deployment).not.toHaveProperty("agentSandboxSharedSite");
});

it("refuses an agent run URL that shares one site without SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE", () => {
  const read = () => loadEnv(sharedRunUrl);
  expect(read).toThrow("SELF_HOSTED_AGENT_SANDBOX_RUN_URL");
  expect(read).toThrow(
    "sandboxes.dev.broccoli.hr isn't a private public suffix, so runs would share one site",
  );
});

it.each(["0", "true", " 1 "])(
  "refuses SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE set to %j",
  (value) => {
    expect(() =>
      loadEnv({ ...sharedRunUrl, SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE: value }),
    ).toThrow("SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE");
  },
);

it("refuses SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE without an agent run URL", () => {
  const read = () => loadEnv({ ...DATABASE, SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE: "1" });
  expect(read).toThrow("SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE");
  expect(read).toThrow("Needs SELF_HOSTED_AGENT_SANDBOX_RUN_URL");
});

it("keeps the people run URL on a site of its own when agent runs share one", () => {
  const read = () =>
    loadEnv({
      ...sharedRunUrl,
      SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE: "1",
      SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL: "https://*.people.broccoli.hr",
    });
  expect(read).toThrow("SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL");
  expect(read).toThrow(
    "people.broccoli.hr isn't a private public suffix, so runs would share one site",
  );
});
