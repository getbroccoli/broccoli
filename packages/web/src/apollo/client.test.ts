import { gql } from "@apollo/client";
import type { WebModuleCache } from "@getbroccoli/web-sdk/module";
import { expect, it, vi } from "vitest";

import { createApolloClient } from "@/apollo";

it.each([
  ["module", "LeaveClash"],
  ["core", "ConflictError"],
])(
  "reads a %s error's message through the Error interface with a module installed",
  (_, __typename) => {
    const cache = leaveCache();
    const query = gql`
      query {
        error {
          __typename
          ... on Error {
            message
          }
        }
      }
    `;
    const error = { __typename, message: "Dates overlap" };
    cache.writeQuery({ query, data: { error } });

    expect(cache.readQuery({ query })).toEqual({ error });
  },
);

it("keeps fields written by separate queries under a module namespace", () => {
  const cache = leaveCache();
  const countQuery = gql`
    {
      leave {
        count
      }
    }
  `;
  const balanceQuery = gql`
    {
      leave {
        balance
      }
    }
  `;
  cache.writeQuery({ query: countQuery, data: { leave: { __typename: "LeaveQuery", count: 2 } } });

  cache.writeQuery({
    query: balanceQuery,
    data: { leave: { __typename: "LeaveQuery", balance: 8 } },
  });

  expect(cache.readQuery({ query: countQuery })).toMatchObject({ leave: { count: 2 } });
  expect(cache.readQuery({ query: balanceQuery })).toMatchObject({ leave: { balance: 8 } });
});

it("leaves an evicted node's edge out of a module connection", () => {
  const cache = leaveCache();
  const query = gql`
    {
      leaves {
        edges {
          node {
            id
          }
        }
      }
    }
  `;
  const edges = ["a", "b"].map((id) => ({
    __typename: "LeaveEdge",
    node: { __typename: "Leave", id },
  }));
  cache.writeQuery({ query, data: { leaves: { __typename: "LeaveConnection", edges } } });

  cache.evict({ id: cache.identify({ __typename: "Leave", id: "a" }) });

  expect(cache.readQuery({ query })).toEqual({
    leaves: { __typename: "LeaveConnection", edges: [edges[1]] },
  });
});

it("keeps records of two types with the same id apart", () => {
  const cache = leaveCache();
  const query = gql`
    query LinkedTitles($recordType: ID!) {
      recordsByIds(recordType: $recordType, ids: ["1"]) {
        __typename
        id
        recordType
        title
      }
    }
  `;
  const truck = {
    __typename: "RecordRow",
    id: "1",
    recordType: "acme.fleet.Truck",
    title: "ACME 1",
  };
  const van = { __typename: "RecordRow", id: "1", recordType: "acme.garage.Van", title: "Van 7" };
  const truckQuery = { query, variables: { recordType: truck.recordType } };
  const vanQuery = { query, variables: { recordType: van.recordType } };

  cache.writeQuery({ ...truckQuery, data: { recordsByIds: [truck] } });
  cache.writeQuery({ ...vanQuery, data: { recordsByIds: [van] } });

  expect(cache.readQuery(truckQuery)).toEqual({ recordsByIds: [truck] });
  expect(cache.readQuery(vanQuery)).toEqual({ recordsByIds: [van] });
});

it("replaces a saved profile's shorter grant lists without an Apollo cache-loss warning", () => {
  const cache = createApolloClient({ onUnauthenticated: () => {}, moduleCaches: [] }).cache;
  const query = gql`
    query ProfileGrantLists {
      permissionProfiles {
        profiles {
          id
          key
          grants {
            key
          }
          codeGrants {
            key
          }
          coreGrants {
            key
          }
        }
      }
    }
  `;
  const profile = (grants: string[], codeGrants: string[], coreGrants: string[]) => ({
    __typename: "PermissionProfile",
    id: "custom.1",
    key: "custom.1",
    grants: grants.map((key) => ({ __typename: "PermissionGrant", key })),
    codeGrants: codeGrants.map((key) => ({ __typename: "PermissionGrant", key })),
    coreGrants: coreGrants.map((key) => ({ __typename: "PermissionGrant", key })),
  });
  const initial = profile(["a", "b"], ["code"], ["core"]);
  const saved = profile(["a"], [], []);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  try {
    cache.writeQuery({
      query,
      data: { permissionProfiles: { __typename: "PermissionProfilesView", profiles: [initial] } },
    });
    cache.writeQuery({
      query,
      data: { permissionProfiles: { __typename: "PermissionProfilesView", profiles: [saved] } },
    });

    expect(warn).not.toHaveBeenCalled();
    expect(cache.readQuery({ query })).toMatchObject({
      permissionProfiles: { profiles: [saved] },
    });
  } finally {
    warn.mockRestore();
  }
});

function leaveCache() {
  const moduleCache: WebModuleCache = {
    possibleTypes: { Error: ["LeaveClash"] },
    typePolicies: { LeaveQuery: { merge: true } },
    connectionTypes: ["LeaveConnection"],
  };
  return createApolloClient({ onUnauthenticated: () => {}, moduleCaches: [moduleCache] }).cache;
}
