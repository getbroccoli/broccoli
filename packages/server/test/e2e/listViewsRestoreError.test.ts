import { exampleTest as test, expect } from "#test/support";

const RESTORE_BUILT_IN_LIST_VIEWS = `mutation RestoreBuiltInListViews($listId: String!) {
  restoreBuiltInListViews(listId: $listId) {
    deletedListViewIds
    error {
      __typename
      ... on InvalidInputError { message fields { field code } }
    }
  }
}`;

type RestoreResponse = {
  data?: {
    restoreBuiltInListViews?: {
      deletedListViewIds: string[] | null;
      error: {
        __typename: string;
        message: string;
        fields: { field: string; code: string }[];
      } | null;
    } | null;
  } | null;
  errors?: unknown[];
};

test("returns a refused restore as a payload error with null ids", async ({ env }) => {
  const { browser } = await env.signInAsOwner();

  const response = await browser.graphql(RESTORE_BUILT_IN_LIST_VIEWS, { listId: "" });
  const body = (await response.json()) as RestoreResponse;

  expect(response.status).toBe(200);
  expect(body).not.toHaveProperty("errors");
  const payload = body.data?.restoreBuiltInListViews;
  expect(payload).toBeDefined();
  expect(payload).not.toBeNull();
  expect(payload).toMatchObject({
    deletedListViewIds: null,
    error: {
      __typename: "InvalidInputError",
      fields: [{ field: "listId", code: "invalid" }],
    },
  });
  expect(payload?.error?.message).toBeTypeOf("string");
});
