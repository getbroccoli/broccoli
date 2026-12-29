import { expect, it } from "vitest";

import { parseAppSearch } from "./parseAppSearch";

it.each(["2025", "true", "null", "1e3"])("keeps the literal view slug in ?view=%s", (slug) => {
  expect(parseAppSearch(`?view=${slug}`).view).toBe(slug);
});

it("reads a router-quoted view slug", () => {
  expect(parseAppSearch("?view=%221e3%22").view).toBe("1e3");
});

it.each([
  { raw: "2", text: "2" },
  { raw: "01", text: "01" },
  { raw: "1e3", text: "1e3" },
  { raw: "true", text: "true" },
  { raw: "false", text: "false" },
  { raw: "null", text: "null" },
])("keeps the literal q text in ?q=$raw", ({ raw, text }) => {
  expect(parseAppSearch(`?q=${raw}`).q).toBe(text);
});

it.each([
  { encoded: "%222%22", text: "2" },
  { encoded: "%221e3%22", text: "1e3" },
])("reads the router-quoted q in ?q=$encoded", ({ encoded, text }) => {
  expect(parseAppSearch(`?q=${encoded}`).q).toBe(text);
});

it("reads structured filters and columns from the address", () => {
  const filter = [{ field: "reference", contains: "urgent" }];
  const columns = ["reference", "date"];
  const search = new URLSearchParams({
    filter: JSON.stringify(filter),
    columns: JSON.stringify(columns),
  });

  expect(parseAppSearch(`?${search}`)).toEqual({ filter, columns });
});
