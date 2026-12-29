import { expect, it } from "vitest";

import { openTabOf } from "./openTabOf";

it("opens the requested tab when it is shown", () => {
  expect(openTabOf("bookings", ["overview", "bookings"])).toBe("bookings");
});

it("opens the first shown tab when the requested tab is hidden", () => {
  expect(openTabOf("bookings", ["overview", "history"])).toBe("overview");
});

it("opens the first shown tab when the request is not text", () => {
  expect(openTabOf(1, ["overview", "bookings"])).toBe("overview");
});

it("returns null when no tabs are shown", () => {
  expect(openTabOf("bookings", [])).toBeNull();
});
