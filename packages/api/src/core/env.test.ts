import { expect, it } from "vitest";

import { DEFAULT_ACCOUNTS_URL, loadEnv } from "./env";

const DATABASE = { DATABASE_URL: "postgres://broccoli@localhost/broccoli" };
const MANAGED = {
  ...DATABASE,
  BROCCOLI_MODE: "managed",
  MANAGED_INSTANCE_ID: "slot-1",
};

const managedSlotUrls = {
  MANAGED_AGENT_SANDBOX_URL: "https://Agent.example.com:443/",
  MANAGED_PEOPLE_SANDBOX_URL: "https://people.example.com:8443",
  MANAGED_SECOND_PEOPLE_SANDBOX_URL: "https://second.example.com",
};

const sandboxSettings = {
  SANDBOX_SLOT: "AGENT",
  SANDBOX_ID: "a0023842-25ff-4ad0-b39c-f393a7ab378b",
  SANDBOX_RUN_ID: "bbaf6155-ccc6-4954-aaca-fc864ca164c8",
  SANDBOX_READOUT_TOKEN: "sandbox-readout-test-token",
  SANDBOX_NAME: "Demo company",
  SANDBOX_RELEASE: "1.0",
};
const sandboxEnv = { ...DATABASE, BROCCOLI_MODE: "sandbox", ...sandboxSettings };
it("reads the sandbox run and disables external integrations", () => {
  expect(loadEnv(sandboxEnv)).toMatchObject({
    deployment: {
      mode: "sandbox",
      slot: "AGENT",
      sandboxId: sandboxSettings.SANDBOX_ID,
      runId: sandboxSettings.SANDBOX_RUN_ID,
      readoutToken: sandboxSettings.SANDBOX_READOUT_TOKEN,
      name: "Demo company",
      release: "1.0",
    },
    broccoliAiUrl: null,
    slackRelayUrl: null,
    openRouterKey: null,
    brandLookupUrl: null,
  });
});

it.each(Object.keys(sandboxSettings))("requires %s when running a sandbox", (variable) => {
  expect(() => loadEnv({ ...sandboxEnv, [variable]: undefined })).toThrow(variable);
});

it.each([
  ["MANAGED_INSTANCE_ID", "slot-1", "Only for BROCCOLI_MODE=managed"],
  ["MANAGED_ACCOUNTS_URL", "https://accounts.example.com", "Only for BROCCOLI_MODE=managed"],
  ["MANAGED_MAIL_RELAY_URL", "https://relay.example.com", "Only for BROCCOLI_MODE=managed"],
  ...Object.entries({ ...managedSlotUrls, MANAGED_SANDBOX_VOLUME_SIZE: "4Gi" }).map(
    ([name, value]) => [name, value, "Only for BROCCOLI_MODE=managed"],
  ),
  ["SELF_HOSTED_PUBLIC_URL", "https://hr.example.com", "Only for BROCCOLI_MODE=self_hosted"],
  ["SELF_HOSTED_AGENT_SLOT_FOLDER", "/slots/agent", "Only for BROCCOLI_MODE=self_hosted"],
  ...["OPENROUTER_API_KEY", "BROCCOLI_AI_URL", "SLACK_RELAY_URL", "BRAND_LOOKUP_URL"].map(
    (variable) => [variable, "https://relay.example.com", "Not in BROCCOLI_MODE=sandbox"],
  ),
] as [string, string, string][])("refuses %s in sandbox mode", (variable, value, reason) => {
  const read = () => loadEnv({ ...sandboxEnv, [variable]: value });
  expect(read).toThrow(variable);
  expect(read).toThrow(reason);
});

it.each(["managed", "self_hosted"])("refuses sandbox settings in %s mode", (mode) => {
  for (const [variable, value] of Object.entries(sandboxSettings)) {
    const read = () => loadEnv({ ...(mode === "managed" ? MANAGED : DATABASE), [variable]: value });
    expect(read).toThrow(variable);
    expect(read).toThrow("Only for BROCCOLI_MODE=sandbox");
  }
});

it("reads the optional self-hosted agent slot folder", () => {
  expect(loadEnv(DATABASE).deployment).toEqual({ mode: "self_hosted" });
  expect(
    loadEnv({ ...DATABASE, SELF_HOSTED_AGENT_SLOT_FOLDER: "/slots/agent" }).deployment,
  ).toMatchObject({ agentSlotFolder: "/slots/agent" });
});

it.each([undefined, "", "  "])("leaves supervised releases unset for %j", (value) => {
  const env = loadEnv({ ...DATABASE, SELF_HOSTED_RELEASES: value });
  expect(env.deployment).not.toHaveProperty("supervisedReleases");
});

it("selects supervised releases when SELF_HOSTED_RELEASES is 1", () => {
  const env = loadEnv({ ...DATABASE, SELF_HOSTED_RELEASES: "1" });
  expect(env.deployment).toMatchObject({ mode: "self_hosted", supervisedReleases: true });
});

it.each(["0", "true", " 1 "])("refuses SELF_HOSTED_RELEASES set to %j", (value) => {
  expect(() => loadEnv({ ...DATABASE, SELF_HOSTED_RELEASES: value })).toThrow(
    "SELF_HOSTED_RELEASES",
  );
});

it("refuses the self-hosted agent slot folder when managed", () => {
  const read = () => loadEnv({ ...MANAGED, SELF_HOSTED_AGENT_SLOT_FOLDER: "/slots/agent" });
  expect(read).toThrow("SELF_HOSTED_AGENT_SLOT_FOLDER");
  expect(read).toThrow("Only for BROCCOLI_MODE=self_hosted");
});

it.each(["self_hosted", "managed"])("defaults the relay URLs in %s mode", (mode) => {
  const env = loadEnv(mode === "managed" ? MANAGED : DATABASE);

  expect(env.broccoliAiUrl).toBe("https://integrations.dev.getbroccoli.com/ai");
  expect(env.slackRelayUrl).toBe("https://integrations.dev.getbroccoli.com");
});

it.each(["self_hosted", "managed"])("accepts a Broccoli AI URL in %s mode", (mode) => {
  const env = loadEnv({
    ...(mode === "managed" ? MANAGED : DATABASE),
    BROCCOLI_AI_URL: "https://relay.example.com/ai",
  });

  expect(env.broccoliAiUrl).toBe("https://relay.example.com/ai");
});

it("starts managed without an OpenRouter key", () => {
  expect(loadEnv(MANAGED).openRouterKey).toBeNull();
});

it("reads the model key when self-hosted", () => {
  expect(loadEnv({ ...DATABASE, OPENROUTER_API_KEY: "test-model-key" }).openRouterKey).toBe(
    "test-model-key",
  );
});

it("refuses an OpenRouter key when managed", () => {
  expect(() =>
    loadEnv({
      ...MANAGED,
      OPENROUTER_API_KEY: "test-model-key",
    }),
  ).toThrow("Only for BROCCOLI_MODE=self_hosted");
});

it("reads the self-hosted public URL", () => {
  const env = loadEnv({ ...DATABASE, SELF_HOSTED_PUBLIC_URL: "https://hr.example.com" });
  expect(env.deployment).toMatchObject({ publicUrl: "https://hr.example.com" });
});

it.each([
  ["MANAGED_INSTANCE_ID", "slot-1"],
  ["MANAGED_ACCOUNTS_URL", "https://accounts.example.com"],
  ["MANAGED_MAIL_RELAY_URL", "https://relay.example.com/mail"],
  ...Object.entries({ ...managedSlotUrls, MANAGED_SANDBOX_VOLUME_SIZE: "4Gi" }),
])("refuses %s when self-hosted", (variable, value) => {
  expect(() => loadEnv({ ...DATABASE, [variable]: value })).toThrow(variable);
});

it("uses the configured accounts origin", () => {
  const env = loadEnv({
    ...MANAGED,
    MANAGED_ACCOUNTS_URL: "https://accounts.example.com/",
  });

  expect(env.deployment).toMatchObject({ accountsOrigin: "https://accounts.example.com" });
});

it("requires the instance id when managed", () => {
  expect(() => loadEnv({ ...DATABASE, BROCCOLI_MODE: "managed" })).toThrow(/MANAGED_INSTANCE_ID/);
});

it("defaults the accounts origin and the mail relay when managed", () => {
  const env = loadEnv(MANAGED);
  expect(env.deployment).toEqual({
    mode: "managed",
    instanceId: "slot-1",
    accountsOrigin: DEFAULT_ACCOUNTS_URL,
    mailRelayUrl: "https://integrations.dev.getbroccoli.com/mail",
  });
});

it("reads the mail relay URL when managed", () => {
  const env = loadEnv({
    ...MANAGED,
    MANAGED_MAIL_RELAY_URL: "https://relay.example.com/mail",
  });

  expect(env.deployment).toMatchObject({ mailRelayUrl: "https://relay.example.com/mail" });
});

it("refuses the self-hosted public URL when managed", () => {
  expect(() =>
    loadEnv({
      ...MANAGED,
      SELF_HOSTED_PUBLIC_URL: "https://hr.example.com",
    }),
  ).toThrow(/SELF_HOSTED_PUBLIC_URL/);
});

it("refuses an accounts URL with a path", () => {
  expect(() =>
    loadEnv({
      ...MANAGED,
      MANAGED_ACCOUNTS_URL: "https://accounts.example.com/x",
    }),
  ).toThrow(/MANAGED_ACCOUNTS_URL/);
});

it.each([8081, 8082])("refuses a self-hosted public URL on sandbox slot port %i", (port) => {
  const read = () =>
    loadEnv({ ...DATABASE, SELF_HOSTED_PUBLIC_URL: `https://broccoli.example.com:${port}` });
  expect(read).toThrow("SELF_HOSTED_PUBLIC_URL");
  expect(read).toThrow("Must not use a sandbox slot's port (8081 or 8082)");
});

it.each(["https://broccoli.example.com", "https://broccoli.example.com:8443"])(
  "accepts the self-hosted public URL %s",
  (publicUrl) => {
    expect(loadEnv({ ...DATABASE, SELF_HOSTED_PUBLIC_URL: publicUrl }).deployment).toMatchObject({
      publicUrl,
    });
  },
);

it("names the agent run URL and its site problem at startup", () => {
  const read = () =>
    loadEnv({
      ...DATABASE,
      SELF_HOSTED_AGENT_SANDBOX_RUN_URL: "https://*.example.com",
      SELF_HOSTED_PUBLIC_URL: "https://live.example",
    });
  expect(read).toThrow("SELF_HOSTED_AGENT_SANDBOX_RUN_URL");
  expect(read).toThrow("example.com isn't a private public suffix");
});

it("stores the normalized wildcard in self-hosted mode", () => {
  expect(
    loadEnv({
      ...DATABASE,
      SELF_HOSTED_PUBLIC_URL: "https://live.test",
      SELF_HOSTED_AGENT_SANDBOX_RUN_URL: "https://*.PAGES.DEV:443/",
    }).deployment,
  ).toMatchObject({ agentSandboxRunUrl: "https://*.pages.dev" });
});

it.each([MANAGED, sandboxEnv])("restricts the wildcard to self-hosted mode", (env) => {
  expect(() =>
    loadEnv({ ...env, SELF_HOSTED_AGENT_SANDBOX_RUN_URL: "https://*.pages.dev" }),
  ).toThrow("Only for BROCCOLI_MODE=self_hosted");
});

it.each([DATABASE, MANAGED])("restricts the sandbox public URL to sandbox mode", (env) => {
  expect(() => loadEnv({ ...env, SANDBOX_PUBLIC_URL: "https://current.runs.test" })).toThrow(
    "Only for BROCCOLI_MODE=sandbox",
  );
});

it("requires HTTPS for the sandbox public URL", () => {
  expect(() => loadEnv({ ...sandboxEnv, SANDBOX_PUBLIC_URL: "http://current.runs.test" })).toThrow(
    "SANDBOX_PUBLIC_URL",
  );
});

it("refuses a sandbox public URL with a path", () => {
  const read = () =>
    loadEnv({ ...sandboxEnv, SANDBOX_PUBLIC_URL: "https://current.runs.test/prefix" });
  expect(read).toThrow("SANDBOX_PUBLIC_URL");
  expect(read).toThrow("Must be an https origin without a path");
});

it("stores the sandbox public origin without a trailing slash", () => {
  expect(
    loadEnv({ ...sandboxEnv, SANDBOX_PUBLIC_URL: "https://current.runs.test/" }).deployment,
  ).toMatchObject({ publicUrl: "https://current.runs.test" });
});
it.each(["/run/broccoli/slots/agent", "/run/broccoli/slots/agent/"])(
  "refuses %s as the people folder when it names the agent folder",
  (peopleFolder) => {
    const read = () =>
      loadEnv({
        ...DATABASE,
        SELF_HOSTED_AGENT_SLOT_FOLDER: "/run/broccoli/slots/agent",
        SELF_HOSTED_PEOPLE_SLOT_FOLDER: peopleFolder,
      });
    expect(read).toThrow("SELF_HOSTED_PEOPLE_SLOT_FOLDER");
    expect(read).toThrow("Must differ from SELF_HOSTED_AGENT_SLOT_FOLDER");
  },
);

it("reads the people slot folder", () => {
  expect(
    loadEnv({ ...DATABASE, SELF_HOSTED_PEOPLE_SLOT_FOLDER: "/slots/people" }).deployment,
  ).toMatchObject({ peopleSlotFolder: "/slots/people" });
});

it.each([
  ["SELF_HOSTED_RELEASES", "1"],
  ["SELF_HOSTED_PEOPLE_SLOT_FOLDER", "/slots/people"],
  ["SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL", "https://*.pages.dev"],
  ["SELF_HOSTED_AGENT_SANDBOX_SHARED_SITE", "1"],
])("reserves %s for self-hosted mode", (variable, value) => {
  for (const env of [MANAGED, sandboxEnv]) {
    const read = () => loadEnv({ ...env, [variable]: value });
    expect(read).toThrow(variable);
    expect(read).toThrow("Only for BROCCOLI_MODE=self_hosted");
  }
});

it("names the people run URL and its site problem at startup", () => {
  const read = () =>
    loadEnv({
      ...DATABASE,
      SELF_HOSTED_PUBLIC_URL: "https://live.test",
      SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL: "http://*.pages.dev",
    });
  expect(read).toThrow("SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL");
  expect(read).toThrow("Must be https");
});

it.each(["https://*.eu.org:8443", "https://*.de.eu.org"])(
  "refuses a people run URL %s that overlaps the agent run URL",
  (people) => {
    const read = () =>
      loadEnv({
        ...DATABASE,
        SELF_HOSTED_PUBLIC_URL: "https://live.test",
        SELF_HOSTED_AGENT_SANDBOX_RUN_URL: "https://*.eu.org",
        SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL: people,
      });
    expect(read).toThrow("SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL");
    expect(read).toThrow("Must not overlap SELF_HOSTED_AGENT_SANDBOX_RUN_URL");
  },
);

it("normalizes sibling private suffixes for the agent and people slots", () => {
  expect(
    loadEnv({
      ...DATABASE,
      SELF_HOSTED_PUBLIC_URL: "https://live.test",
      SELF_HOSTED_AGENT_SANDBOX_RUN_URL: "https://*.de.eu.org",
      SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL: "https://*.FR.EU.ORG:443/",
    }).deployment,
  ).toMatchObject({
    agentSandboxRunUrl: "https://*.de.eu.org",
    peopleSandboxRunUrl: "https://*.fr.eu.org",
  });
});

it("reads the configured Broccoli version", () => {
  const env = loadEnv({ ...DATABASE, BROCCOLI_VERSION: "0.1.42+abc1234" });
  expect(env.version).toBe("0.1.42+abc1234");
});

it.each([undefined, "", "  "])("leaves the Broccoli version unset for %j", (value) => {
  const env = loadEnv({ ...DATABASE, BROCCOLI_VERSION: value });
  expect(env.version).toBeUndefined();
});
