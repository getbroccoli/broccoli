import { expect, it } from "vitest";
import { loadEnv } from "../../env";
import { configuredCandidateAdmission } from "../adapters";

const database = { DATABASE_URL: "postgres://localhost/test" };
const configured = {
  ...database,
  SELF_HOSTED_PUBLIC_URL: "https://live.test",
  SELF_HOSTED_AGENT_SANDBOX_RUN_URL: "https://*.pages.dev",
};
it("refuses candidates on managed instances", async () => {
  const deployment = loadEnv({
    ...database,
    BROCCOLI_MODE: "managed",
    MANAGED_INSTANCE_ID: "test",
  }).deployment;
  await expect(
    configuredCandidateAdmission(deployment).requireAdmitted("AGENT"),
  ).rejects.toMatchObject({
    message: "Candidate packages aren't available on managed instances yet.",
  });
});

it("requires the people slot to have its own run sites even when the agent slot has them", async () => {
  await expect(
    configuredCandidateAdmission(loadEnv(configured).deployment).requireAdmitted("PEOPLE"),
  ).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message:
      "Candidate packages need the people slot's own run sites. Set SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL to an HTTPS wildcard under a public suffix you control, such as https://*.acme-sandbox.example.",
  });
});

it("names the missing run URL when the agent slot has no run sites", async () => {
  await expect(
    configuredCandidateAdmission(loadEnv(database).deployment).requireAdmitted("AGENT"),
  ).rejects.toMatchObject({
    message:
      "Candidate packages need the agent slot's own run sites. Set SELF_HOSTED_AGENT_SANDBOX_RUN_URL to an HTTPS wildcard under a public suffix you control, such as https://*.acme-sandbox.example.",
  });
});

it("admits candidates to the agent slot with its own run sites", async () => {
  await expect(
    configuredCandidateAdmission(loadEnv(configured).deployment).requireAdmitted("AGENT"),
  ).resolves.toBeUndefined();
});

it("admits candidates to the people slot with its own run sites", async () => {
  const deployment = loadEnv({
    ...database,
    SELF_HOSTED_PUBLIC_URL: "https://live.test",
    SELF_HOSTED_PEOPLE_SANDBOX_RUN_URL: "https://*.pages.dev",
  }).deployment;
  await expect(
    configuredCandidateAdmission(deployment).requireAdmitted("PEOPLE"),
  ).resolves.toBeUndefined();
});
