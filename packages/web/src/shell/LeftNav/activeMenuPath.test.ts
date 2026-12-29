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

it("marks only the entry with the longest matching address", () => {
  const items: NavItem[] = [
    { to: "/$", path: "/assets", label: "Assets" },
    { to: "/$", path: "/assets/review", label: "Review" },
  ];

  expect(activeIndexOf(items, "/assets/review/1")).toBe(1);
  expect(activeIndexOf(items, "/assets/2")).toBe(0);
});

it("marks only the first of two entries that share an address", () => {
  const items: NavItem[] = [
    { to: "/documents", label: "Documents" },
    { to: "/$", path: "/documents", label: "Module documents" },
  ];

  expect(activeIndexOf(items, "/documents")).toBe(0);
});

it("marks an entry on the pages its tabs open, and below them", () => {
  const inventory: NavItem = {
    to: "/$",
    path: "/my-inventory",
    tabPages: ["/inventory"],
    label: "Inventory",
  };

  expect(activeIndexOf([inventory], "/inventory/assets/1")).toBe(0);
});

it("marks a page's own entry before one whose tabs open that page", () => {
  const items: NavItem[] = [
    { to: "/$", path: "/my-inventory", tabPages: ["/inventory"], label: "Inventory" },
    { to: "/$", path: "/inventory", label: "Catalogue" },
  ];

  expect(activeIndexOf(items, "/inventory")).toBe(1);
});
