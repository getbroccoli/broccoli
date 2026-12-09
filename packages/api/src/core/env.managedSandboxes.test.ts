import { expect, it } from "vitest";

import { loadEnv } from "./env";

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

it("includes only the configured managed slots", () => {
  const env = loadEnv({
    ...MANAGED,
    MANAGED_AGENT_SANDBOX_URL: " ",
    MANAGED_SECOND_PEOPLE_SANDBOX_URL: "https://second.example.com",
    MANAGED_SANDBOX_VOLUME_SIZE: "1Gi",
  });
  expect(env.deployment).toHaveProperty("sandboxes", {
    origins: { SECOND_PEOPLE: "https://second.example.com" },
    volumeBytes: 1024 ** 3,
  });
});

it.each([
  ["MANAGED_AGENT_SANDBOX_URL", "http://agent.example.com"],
  ["MANAGED_PEOPLE_SANDBOX_URL", "https://guest@people.example.com"],
  ["MANAGED_SECOND_PEOPLE_SANDBOX_URL", "https://second.example.com/demo"],
  ["MANAGED_AGENT_SANDBOX_URL", "https://agent.example.com/?demo"],
  ["MANAGED_PEOPLE_SANDBOX_URL", "https://people.example.com/#demo"],
  ["MANAGED_AGENT_SANDBOX_URL", "https://*.example.com"],
  ["MANAGED_AGENT_SANDBOX_URL", "https://%2A.example.com"],
])("names %s when %s is not an HTTPS origin", (variable, value) => {
  expect(() =>
    loadEnv({ ...MANAGED, [variable]: value, MANAGED_SANDBOX_VOLUME_SIZE: "4Gi" }),
  ).toThrow(variable);
});

it.each([
  ["MANAGED_AGENT_SANDBOX_URL", "MANAGED_PEOPLE_SANDBOX_URL"],
  ["MANAGED_AGENT_SANDBOX_URL", "MANAGED_SECOND_PEOPLE_SANDBOX_URL"],
  ["MANAGED_PEOPLE_SANDBOX_URL", "MANAGED_SECOND_PEOPLE_SANDBOX_URL"],
])("refuses the same canonical origin for %s and %s", (first, second) => {
  expect(() =>
    loadEnv({
      ...MANAGED,
      [first]: "https://slot.example.com",
      [second]: "https://SLOT.example.com:443/",
      MANAGED_SANDBOX_VOLUME_SIZE: "4Gi",
    }),
  ).toThrow(new RegExp(`${first}|${second}`));
});

it.each(Object.entries(managedSlotUrls))(
  "requires the volume when only %s is set",
  (variable, url) => {
    expect(() => loadEnv({ ...MANAGED, [variable]: url })).toThrow("MANAGED_SANDBOX_VOLUME_SIZE");
  },
);

it("refuses the managed volume when all slot URLs are unset", () => {
  expect(() => loadEnv({ ...MANAGED, MANAGED_SANDBOX_VOLUME_SIZE: "4Gi" })).toThrow(
    "MANAGED_SANDBOX_VOLUME_SIZE",
  );
});

it.each(["0Gi", "04Gi", "-1Gi", "1.5Gi", "4GB", "4096Mi", "4"])(
  "names the invalid managed volume size %s",
  (size) => {
    expect(() =>
      loadEnv({ ...MANAGED, ...managedSlotUrls, MANAGED_SANDBOX_VOLUME_SIZE: size }),
    ).toThrow("MANAGED_SANDBOX_VOLUME_SIZE");
  },
);

it("reads the canonical managed slot origins and volume in bytes", () => {
  const env = loadEnv({ ...MANAGED, ...managedSlotUrls, MANAGED_SANDBOX_VOLUME_SIZE: "12Gi" });
  expect(env.deployment).toHaveProperty("sandboxes", {
    origins: {
      AGENT: "https://agent.example.com",
      PEOPLE: "https://people.example.com:8443",
      SECOND_PEOPLE: "https://second.example.com",
    },
    volumeBytes: 12 * 1024 ** 3,
  });
});
