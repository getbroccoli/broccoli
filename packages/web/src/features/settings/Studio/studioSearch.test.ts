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

it("keeps the run id to publish", () => {
  const search = studioSearch.parse({ publish: "run-1" });

  expect(search.publish).toBe("run-1");
});

it("drops a non-string publish value", () => {
  const search = studioSearch.parse({ publish: true });

  expect(search.publish).toBeUndefined();
});
