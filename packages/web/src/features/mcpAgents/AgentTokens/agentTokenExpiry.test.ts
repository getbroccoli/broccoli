import { expect, it } from "vitest";

import { agentTokenExpiry } from "./agentTokenExpiry";

const now = new Date("2026-12-08T10:00:00Z");

it("counts the days until a live token expires", () => {
  expect(agentTokenExpiry("2026-12-20T10:00:00Z", now)).toBe("Expires in 12 days");
});

it("rounds a part day up", () => {
  expect(agentTokenExpiry("2026-12-19T22:00:00Z", now)).toBe("Expires in 12 days");
});

it("marks a token past its expiry as expired", () => {
  expect(agentTokenExpiry("2026-12-08T09:59:59Z", now)).toBe("Expired");
});

it("marks a token at its expiry as expired", () => {
  expect(agentTokenExpiry("2026-12-08T10:00:00Z", now)).toBe("Expired");
});
