import { expect, it } from "vitest";

import { DEFAULT_TEST_PERMISSIONS_SEARCH, testPermissionsSearch } from "./testPermissionsSearch";

it("opens Profiles with nobody picked for an empty search", () => {
  const search = testPermissionsSearch.parse({});

  expect(search).toEqual(DEFAULT_TEST_PERMISSIONS_SEARCH);
  expect(DEFAULT_TEST_PERMISSIONS_SEARCH).toEqual({ tab: "profiles", person: "" });
});

it("keeps Test permissions with the person picked", () => {
  const search = testPermissionsSearch.parse({ tab: "test", person: "ana-id" });

  expect(search).toEqual({ tab: "test", person: "ana-id" });
});

it("falls back to Profiles and nobody for an unknown tab and a broken person", () => {
  const search = testPermissionsSearch.parse({ tab: "unknown", person: 42 });

  expect(search).toEqual({ tab: "profiles", person: "" });
});
