import { expect, it } from "vitest";

import { parseAppSearch } from "./parseAppSearch";

it.each(["2025", "true", "null", "1e3"])("keeps the literal view slug in ?view=%s", (slug) => {
  expect(parseAppSearch(`?view=${slug}`).view).toBe(slug);
});

it("reads a router-quoted view slug", () => {
  expect(parseAppSearch("?view=%221e3%22").view).toBe("1e3");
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
