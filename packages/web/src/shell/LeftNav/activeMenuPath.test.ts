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

  expect(activeIndexOf(allItems, "/assets/review/1")).toBe(1);
  expect(activeIndexOf(allItems, "/assets/2")).toBe(0);
  expect(activeIndexOf(main, "/assets/2")).toBe(0);
});

it("marks only the main entry when it shares an address with a Management entry", () => {
  const main: NavItem[] = [{ to: "/documents", label: "Main documents" }];
  const management: NavItem[] = [{ to: "/$", path: "/documents", label: "Managed documents" }];
  const allItems = [...main, ...management];

  expect(activeIndexOf(allItems, "/documents")).toBe(0);
});
