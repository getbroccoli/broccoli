import { expect, test } from "vitest";
import { agentMayRead, supportsSandboxPackages } from "./sandboxValues";

test("lets an agent read demo data and a full snapshot", () => {
  expect(agentMayRead("DEMO_DATA")).toBe(true);
  expect(agentMayRead("FULL_SNAPSHOT")).toBe(true);
  expect(agentMayRead("LIVE_SETTINGS_WITH_DEMO_PEOPLE")).toBe(false);
  expect(agentMayRead("MASKED_SNAPSHOT")).toBe(false);
});

test("allows uploaded packages on demo data and a full snapshot", () => {
  const packages = ["example"];

  expect(supportsSandboxPackages("DEMO_DATA", packages)).toBe(true);
  expect(supportsSandboxPackages("FULL_SNAPSHOT", packages)).toBe(true);
  expect(supportsSandboxPackages("LIVE_SETTINGS_WITH_DEMO_PEOPLE", packages)).toBe(false);
  expect(supportsSandboxPackages("MASKED_SNAPSHOT", packages)).toBe(false);
  expect(supportsSandboxPackages("DEMO_DATA", [])).toBe(true);
  expect(supportsSandboxPackages("FULL_SNAPSHOT", [])).toBe(true);
  expect(supportsSandboxPackages("LIVE_SETTINGS_WITH_DEMO_PEOPLE", [])).toBe(true);
  expect(supportsSandboxPackages("MASKED_SNAPSHOT", [])).toBe(true);
});
