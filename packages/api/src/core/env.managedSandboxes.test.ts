import { expect, it } from "vitest";

import { loadEnv } from "./env";

const DATABASE = { DATABASE_URL: "postgres://broccoli@localhost/broccoli" };
const MANAGED = {
  ...DATABASE,
  BROCCOLI_MODE: "managed",
  MANAGED_INSTANCE_ID: "slot-1",
};

const managedAgentUrl = "https://Agent.example.com:443/";

it.each([
  "http://agent.example.com",
  "https://guest@agent.example.com",
  "https://agent.example.com/demo",
  "https://agent.example.com/?demo",
  "https://agent.example.com/#demo",
  "https://*.example.com",
  "https://%2A.example.com",
])("names MANAGED_AGENT_SANDBOX_URL when %s is not an HTTPS origin", (value) => {
  expect(() =>
    loadEnv({ ...MANAGED, MANAGED_AGENT_SANDBOX_URL: value, MANAGED_SANDBOX_VOLUME_SIZE: "4Gi" }),
  ).toThrow("MANAGED_AGENT_SANDBOX_URL");
});

it("requires the volume when only the agent slot URL is set", () => {
  expect(() => loadEnv({ ...MANAGED, MANAGED_AGENT_SANDBOX_URL: managedAgentUrl })).toThrow(
    "MANAGED_SANDBOX_VOLUME_SIZE",
  );
});

it("refuses the managed volume when the agent slot URL is unset", () => {
  expect(() => loadEnv({ ...MANAGED, MANAGED_SANDBOX_VOLUME_SIZE: "4Gi" })).toThrow(
    "MANAGED_SANDBOX_VOLUME_SIZE",
  );
});

it.each(["0Gi", "04Gi", "-1Gi", "1.5Gi", "4GB", "4096Mi", "4"])(
  "names the invalid managed volume size %s",
  (size) => {
    expect(() =>
      loadEnv({
        ...MANAGED,
        MANAGED_AGENT_SANDBOX_URL: managedAgentUrl,
        MANAGED_SANDBOX_VOLUME_SIZE: size,
      }),
    ).toThrow("MANAGED_SANDBOX_VOLUME_SIZE");
  },
);

it("reads the canonical agent slot origin and volume in bytes", () => {
  const env = loadEnv({
    ...MANAGED,
    MANAGED_AGENT_SANDBOX_URL: managedAgentUrl,
    MANAGED_SANDBOX_VOLUME_SIZE: "12Gi",
  });
  expect(env.deployment).toHaveProperty("sandboxes", {
    origins: { AGENT: "https://agent.example.com" },
    volumeBytes: 12 * 1024 ** 3,
  });
});
