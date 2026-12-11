import { expect, it } from "vitest";

import { DEFAULT_STUDIO_SEARCH, studioSearch } from "./studioSearch";

it("opens Studio for an empty search", () => {
  const search = studioSearch.parse({});

  expect(search).toEqual(DEFAULT_STUDIO_SEARCH);
});

it("keeps the Published tab", () => {
  const search = studioSearch.parse({ tab: "published" });

  expect(search).toEqual({ tab: "published" });
});

it("opens Studio for an unknown tab", () => {
  const search = studioSearch.parse({ tab: "unknown" });

  expect(search).toEqual({ tab: "studio" });
});

it("opens the publish dialog when publish is true", () => {
  const search = studioSearch.parse({ publish: true });

  expect(search.publish).toBe(true);
});

it("drops a non-boolean publish value", () => {
  const search = studioSearch.parse({ publish: "true" });

  expect(search.publish).toBeUndefined();
});
