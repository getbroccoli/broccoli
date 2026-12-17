import { expect, it } from "vitest";

import { activeIndexOf, activeMenuPath } from "./activeMenuPath";
import type { NavItem } from "./NavList";

it("selects only the longest matching main-menu destination by segments", () => {
  expect(activeMenuPath("/claims/export/123", ["/", "/claims", "/claims/export"])).toBe(
    "/claims/export",
  );
  expect(activeMenuPath("/claimsmith", ["/", "/claims"])).toBeNull();
  expect(activeMenuPath("/", ["/", "/claims"])).toBe("/");
});

it("marks only the entry that wins across both menu sections", () => {
  const main: NavItem[] = [{ to: "/$", path: "/assets", label: "Assets" }];
  const management: NavItem[] = [{ to: "/$", path: "/assets/review", label: "Review" }];

  expect(activeIndexOf(main, "/assets/review/1", management)).toBe(-1);
  expect(activeIndexOf(management, "/assets/review/1", main)).toBe(0);
  expect(activeIndexOf(main, "/assets/2", management)).toBe(0);
  expect(activeIndexOf(management, "/assets/2", main)).toBe(-1);
  expect(activeIndexOf(main, "/assets/2")).toBe(0);
});
