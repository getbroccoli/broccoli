import { gql, InMemoryCache } from "@apollo/client";
import { expect, it } from "vitest";

import { forgetCustomFields, isCustomProfile, isModuleProfile } from "./cache";

it("classifies a profile in the custom.fleet module as a module profile", () => {
  expect(isCustomProfile({ key: "custom.fleet.DISPATCHER" })).toBe(false);
});

it("classifies a module profile key as a module profile", () => {
  expect(isModuleProfile({ key: "acme.example.FINANCE", builtIn: false })).toBe(true);
});

it("does not classify a custom profile as a module profile", () => {
  expect(
    isModuleProfile({
      key: "custom.00000000-0000-4000-8000-000000000001",
      builtIn: false,
    }),
  ).toBe(false);
});

it("does not classify a built-in profile as a module profile", () => {
  expect(isModuleProfile({ key: "EMPLOYEE", builtIn: true })).toBe(false);
});

it("forgets the cached record types when a custom field changes, so page parts see its fields", () => {
  const cache = new InMemoryCache();
  // eslint-disable-next-line no-restricted-properties -- Seed the cache as if the record types query had returned.
  cache.writeQuery({
    query: gql`
      query RecordTypes {
        recordTypes {
          recordType
        }
      }
    `,
    data: {
      recordTypes: [{ __typename: "RecordTypeDescription", recordType: "acme.example.Asset" }],
    },
  });

  forgetCustomFields(cache);

  expect(cache.extract().ROOT_QUERY).not.toHaveProperty("recordTypes");
});
