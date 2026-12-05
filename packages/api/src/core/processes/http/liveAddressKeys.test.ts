import { expect, it } from "vitest";

import { createLiveAddressKeys } from "./liveAddressKeys";

it("keeps live addresses on their own keys when a new address overflows", () => {
  const keys = createLiveAddressKeys({ max: 2, windowMs: 100, now: () => 0 });
  expect(keys.keyOf("192.0.2.1")).toBe("192.0.2.1");
  expect(keys.keyOf("192.0.2.2")).toBe("192.0.2.2");
  expect(keys.keyOf("192.0.2.3")).toBe("overflow");
  expect(keys.keyOf("192.0.2.1")).toBe("192.0.2.1");
});

it("frees an address key after two whole windows without a visit", () => {
  let now = 0;
  const keys = createLiveAddressKeys({ max: 1, windowMs: 100, now: () => now });
  expect(keys.keyOf("192.0.2.1")).toBe("192.0.2.1");
  now = 100;
  expect(keys.keyOf("192.0.2.1")).toBe("192.0.2.1");
  now = 299;
  expect(keys.keyOf("192.0.2.2")).toBe("overflow");
  now = 300;
  expect(keys.keyOf("192.0.2.2")).toBe("192.0.2.2");
});
