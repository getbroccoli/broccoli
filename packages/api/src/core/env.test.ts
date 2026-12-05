import { expect, it } from "vitest";

import { DEFAULT_ACCOUNTS_URL, loadEnv } from "./env";

const DATABASE = { DATABASE_URL: "postgres://broccoli@localhost/broccoli" };
const MANAGED = {
  ...DATABASE,
  BROCCOLI_MODE: "managed",
  MANAGED_INSTANCE_ID: "slot-1",
};

const sandboxSettings = {
  SANDBOX_ID: "a0023842-25ff-4ad0-b39c-f393a7ab378b",
  SANDBOX_RUN_ID: "bbaf6155-ccc6-4954-aaca-fc864ca164c8",
  SANDBOX_SLOT: "AGENT",
  SANDBOX_NAME: "Demo company",
  SANDBOX_RELEASE: "1.0",
};
const sandboxEnv = { ...DATABASE, BROCCOLI_MODE: "sandbox", ...sandboxSettings };
it("reads the sandbox run and disables external integrations", () => {
  expect(loadEnv(sandboxEnv)).toMatchObject({
    deployment: {
      mode: "sandbox",
      sandboxId: sandboxSettings.SANDBOX_ID,
      runId: sandboxSettings.SANDBOX_RUN_ID,
      slot: "AGENT",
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
  for (const [variable, value] of Object.entries({
    ...sandboxSettings,
    SANDBOX_PUBLIC_URL: "https://sandbox.example.com",
  })) {
    const read = () => loadEnv({ ...(mode === "managed" ? MANAGED : DATABASE), [variable]: value });
    expect(read).toThrow(variable);
    expect(read).toThrow("Only for BROCCOLI_MODE=sandbox");
  }
});

it("reads the optional self-hosted agent slot folder", () => {
  expect(loadEnv(DATABASE).deployment).toEqual({ mode: "self_hosted", sandboxUrls: {} });
  expect(
    loadEnv({ ...DATABASE, SELF_HOSTED_AGENT_SLOT_FOLDER: "/slots/agent" }).deployment,
  ).toMatchObject({ agentSlotFolder: "/slots/agent" });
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

const peopleUrl = "SELF_HOSTED_SANDBOX_URL";
const agentUrl = "SELF_HOSTED_AGENT_SANDBOX_URL";
const sandboxUrl = "SANDBOX_PUBLIC_URL";

it("reads both self-hosted sandbox origins and the people folder", () => {
  expect(
    loadEnv({
      ...DATABASE,
      [peopleUrl]: "http://hr.example.com:8081/",
      [agentUrl]: "https://agent.example.com/",
      SELF_HOSTED_PEOPLE_SLOT_FOLDER: "/slots/people",
    }).deployment,
  ).toMatchObject({
    sandboxUrls: { PEOPLE: "http://hr.example.com:8081", AGENT: "https://agent.example.com" },
    peopleSlotFolder: "/slots/people",
  });
});

it("treats blank slot settings as unset", () => {
  expect(
    loadEnv({ ...DATABASE, [peopleUrl]: "", [agentUrl]: " ", SELF_HOSTED_PEOPLE_SLOT_FOLDER: " " })
      .deployment,
  ).toEqual({ mode: "self_hosted", sandboxUrls: {} });
  expect(loadEnv({ ...sandboxEnv, [sandboxUrl]: "" }).deployment).toEqual(
    loadEnv(sandboxEnv).deployment,
  );
});

it("reads the people sandbox's public origin", () => {
  expect(
    loadEnv({ ...sandboxEnv, SANDBOX_SLOT: "PEOPLE", [sandboxUrl]: "https://people.example.com/" })
      .deployment,
  ).toMatchObject({ slot: "PEOPLE", publicUrl: "https://people.example.com" });
});

it("refuses an unknown sandbox slot", () => {
  expect(() => loadEnv({ ...sandboxEnv, SANDBOX_SLOT: "OTHER" })).toThrow("SANDBOX_SLOT");
});

it.each([peopleUrl, agentUrl, sandboxUrl])(
  "requires a bare HTTP or HTTPS origin for %s",
  (variable) => {
    for (const value of [
      "https://user@hr.example.com",
      "https://hr.example.com/team",
      "https://hr.example.com/?q=1",
      "https://hr.example.com/#team",
      "ftp://hr.example.com",
    ]) {
      const read = () =>
        loadEnv({ ...(variable === sandboxUrl ? sandboxEnv : DATABASE), [variable]: value });
      expect(read).toThrow(variable);
      expect(read).toThrow("Must be an http or https origin without a path");
    }
  },
);

it.each([peopleUrl, agentUrl, "SELF_HOSTED_PEOPLE_SLOT_FOLDER"])(
  "reserves %s for self-hosted mode",
  (variable) => {
    for (const env of [MANAGED, sandboxEnv]) {
      const read = () =>
        loadEnv({
          ...env,
          [variable]: variable.endsWith("FOLDER") ? "/slots/people" : "https://slot.example.com",
        });
      expect(read).toThrow(variable);
      expect(read).toThrow("Only for BROCCOLI_MODE=self_hosted");
    }
  },
);

it.each([peopleUrl, agentUrl])("requires %s to differ from live", (variable) => {
  const read = () =>
    loadEnv({
      ...DATABASE,
      SELF_HOSTED_PUBLIC_URL: "https://hr.example.com",
      [variable]: "https://hr.example.com:443/",
    });
  expect(read).toThrow(variable);
  expect(read).toThrow("Must differ from SELF_HOSTED_PUBLIC_URL");
});

it("requires the agent and people sandbox origins to differ", () => {
  const read = () =>
    loadEnv({
      ...DATABASE,
      [peopleUrl]: "https://slot.example.com",
      [agentUrl]: "https://slot.example.com/",
    });
  expect(read).toThrow(agentUrl);
  expect(read).toThrow("Must differ from SELF_HOSTED_SANDBOX_URL");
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
