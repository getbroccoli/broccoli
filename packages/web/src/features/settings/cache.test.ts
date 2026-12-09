import { gql, InMemoryCache } from "@apollo/client";
import { expect, it } from "vitest";

import { forgetCustomFields, isCustomProfile } from "./cache";

it("classifies a profile in the custom.fleet module as a module profile", () => {
  expect(isCustomProfile({ key: "custom.fleet.DISPATCHER" })).toBe(false);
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
