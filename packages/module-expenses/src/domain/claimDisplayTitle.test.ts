import { expect, it } from "vitest";

import { claimDisplayTitle } from "./claimDisplayTitle";

it("names an untitled claim the way the screen does, in London", () => {
  expect(claimDisplayTitle(null, new Date("2026-06-01T23:30:00Z"))).toBe("Claim of 2 Jun 2026");
  expect(claimDisplayTitle("  ", new Date("2026-06-01T23:30:00Z"))).toBe("Claim of 2 Jun 2026");
  expect(claimDisplayTitle("Leeds", new Date("2026-06-01T23:30:00Z"))).toBe("Leeds");
});
