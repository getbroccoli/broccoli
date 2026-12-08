import { expect, it } from "vitest";

import { isCustomProfile } from "./cache";

it("classifies a profile in the custom.fleet module as a module profile", () => {
  expect(isCustomProfile({ key: "custom.fleet.DISPATCHER" })).toBe(false);
});
