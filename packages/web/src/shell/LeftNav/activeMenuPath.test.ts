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
  const allItems = [...main, ...management];

  expect(activeIndexOf(main, "/assets/review/1", allItems)).toBe(-1);
  expect(activeIndexOf(management, "/assets/review/1", allItems)).toBe(0);
  expect(activeIndexOf(main, "/assets/2", allItems)).toBe(0);
  expect(activeIndexOf(management, "/assets/2", allItems)).toBe(-1);
  expect(activeIndexOf(main, "/assets/2")).toBe(0);
});

it("marks only the main entry when it shares an address with a Management entry", () => {
  const main: NavItem[] = [{ to: "/documents", label: "Main documents" }];
  const management: NavItem[] = [{ to: "/$", path: "/documents", label: "Managed documents" }];
  const allItems = [...main, ...management];

  expect([
    activeIndexOf(main, "/documents", allItems),
    activeIndexOf(management, "/documents", allItems),
  ]).toEqual([0, -1]);
});
