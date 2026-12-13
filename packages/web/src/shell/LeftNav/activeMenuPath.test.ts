import { expect, it } from "vitest";

import { activeMenuPath } from "./activeMenuPath";

it("selects only the longest matching main-menu destination by segments", () => {
  expect(activeMenuPath("/claims/export/123", ["/", "/claims", "/claims/export"])).toBe(
    "/claims/export",
  );
  expect(activeMenuPath("/claimsmith", ["/", "/claims"])).toBeNull();
  expect(activeMenuPath("/", ["/", "/claims"])).toBe("/");
});
