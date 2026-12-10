import { expect, test } from "vitest";
import type { SandboxStatus } from "../../../core/sandboxes";
import { LIVE_COPY_WARNING } from "./sandboxToolDefinitions";
import { statusAnswerOf } from "./sandboxTools";

const status = (startingData: SandboxStatus["startingData"]): SandboxStatus => ({
  sandboxId: "sandbox",
  name: "Parking",
  startingData,
  lastUsedAt: new Date("2026-12-10T10:00:00Z"),
  build: { release: "1.0.0", packages: [] },
  buildDigest: "digest",
  readyDigest: null,
  lastPublish: null,
  run: null,
});

test("a status of a copy of live carries the warning", () => {
  expect(statusAnswerOf(status("FULL_SNAPSHOT"))).toMatchObject({
    startingData: "FULL_SNAPSHOT",
    warning: LIVE_COPY_WARNING,
  });
});

test("a status of demo data carries no warning", () => {
  expect(statusAnswerOf(status("DEMO_DATA"))).not.toHaveProperty("warning");
});
