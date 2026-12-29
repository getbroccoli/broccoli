import { randomUUID } from "node:crypto";

import { type Browser, exampleTest as test, expect, signInEmployee } from "#test/support";

const LIST_ID = "list";

const LIST_VIEW_FIELDS = "id listId builtIn name hidden chips position";

const LIST_VIEWS = `query ListViews($listId: String!) {
  listViews(listId: $listId) { ${LIST_VIEW_FIELDS} }
}`;

const SAVE_LIST_VIEW = `mutation SaveListView($input: ListViewSaveInput!) {
  saveListView(input: $input) {
    listView { ${LIST_VIEW_FIELDS} }
    error {
      __typename
      ... on InvalidInputError { message fields { field code message } }
      ... on NotFoundError { message }
    }
  }
}`;

const DELETE_LIST_VIEW = `mutation DeleteListView($input: ListViewDeleteInput!) {
  deleteListView(input: $input) {
    listView { ${LIST_VIEW_FIELDS} }
    deletedListViewId
    error {
      __typename
      ... on InvalidInputError { message fields { field code message } }
      ... on NotFoundError { message }
    }
  }
}`;

const REORDER_LIST_VIEWS = `mutation ReorderListViews($input: ReorderListViewsInput!) {
  reorderListViews(input: $input) {
    listViews { ${LIST_VIEW_FIELDS} }
    error {
      __typename
      ... on InvalidInputError { message fields { field code message } }
    }
  }
}`;

test("reorders visible saved views and lists them in the new order", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const first = (await saveView(ada.browser, { listId: LIST_ID, name: "First", chips: [] }))
    .listView!;
  const second = (await saveView(ada.browser, { listId: LIST_ID, name: "Second", chips: [] }))
    .listView!;
  const third = (await saveView(ada.browser, { listId: LIST_ID, name: "Third", chips: [] }))
    .listView!;
  const edited = (
    await saveView(ada.browser, {
      listId: LIST_ID,
      builtIn: "module-view",
      name: "Edited",
      chips: [],
    })
  ).listView!;
  const ids = [edited.id, third.id, first.id, second.id];

  const reordered = await reorderListViews(ada.browser, { listId: LIST_ID, ids });

  expect(reordered.error).toBeNull();
  expect(reordered.listViews?.map(({ id }) => id)).toEqual(ids);
  expect(reordered.listViews?.map(({ position }) => position)).toEqual([1, 2, 3, 4]);
  expect(reordered.listViews?.[0]).toMatchObject({ name: "Edited", builtIn: "module-view" });
  expect(await listViews(ada.browser, LIST_ID)).toEqual(reordered.listViews);
});

test("keeps another person's saved view order isolated from a reorder", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const sam = await signInEmployee(env, "Sam");
  const adaFirst = (await saveView(ada.browser, { listId: LIST_ID, name: "Ada first", chips: [] }))
    .listView!;
  const adaSecond = (
    await saveView(ada.browser, { listId: LIST_ID, name: "Ada second", chips: [] })
  ).listView!;
  const samFirst = (await saveView(sam.browser, { listId: LIST_ID, name: "Sam first", chips: [] }))
    .listView!;
  const samSecond = (
    await saveView(sam.browser, { listId: LIST_ID, name: "Sam second", chips: [] })
  ).listView!;

  const reordered = await reorderListViews(ada.browser, {
    listId: LIST_ID,
    ids: [adaSecond.id, adaFirst.id],
  });

  expect(reordered.listViews?.map(({ id }) => id)).toEqual([adaSecond.id, adaFirst.id]);
  expect(await listViews(sam.browser, LIST_ID)).toEqual([samFirst, samSecond]);
});

test("refuses a duplicate id over GraphQL with a typed invalid error", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const view = (await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [] }))
    .listView!;

  await expectInvalidReorder(ada.browser, [view.id, view.id]);
});

test("refuses a missing visible row over GraphQL with a typed invalid error", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const first = (await saveView(ada.browser, { listId: LIST_ID, name: "First", chips: [] }))
    .listView!;
  await saveView(ada.browser, { listId: LIST_ID, name: "Second", chips: [] });

  await expectInvalidReorder(ada.browser, [first.id]);
});

test("refuses a hidden row id over GraphQL with a typed invalid error", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const own = (await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [] })).listView!;
  const hidden = (await deleteView(ada.browser, { listId: LIST_ID, builtIn: "module-view" }))
    .listView!;

  await expectInvalidReorder(ada.browser, [own.id, hidden.id]);
});

test("refuses another person's view id over GraphQL with a typed invalid error", async ({
  env,
}) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const sam = await signInEmployee(env, "Sam");
  const adaView = (await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [] }))
    .listView!;

  await expectInvalidReorder(sam.browser, [adaView.id]);
  expect(await listViews(ada.browser, LIST_ID)).toEqual([adaView]);
});

test("refuses a view id from another list of the same person over GraphQL with a typed invalid error", async ({
  env,
}) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const view = (await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [] }))
    .listView!;
  const other = (await saveView(ada.browser, { listId: "other-list", name: "Other", chips: [] }))
    .listView!;

  await expectInvalidReorder(ada.browser, [other.id]);
  expect(await listViews(ada.browser, LIST_ID)).toEqual([view]);
  expect(await listViews(ada.browser, "other-list")).toEqual([other]);
});

test("refuses a malformed id over GraphQL with a typed invalid error", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [] });

  await expectInvalidReorder(ada.browser, ["not-a-uuid"]);
});

test("refuses more ids than the maximum number of saved views over GraphQL with a typed invalid error", async ({
  env,
}) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const ids = Array.from({ length: 101 }, () => randomUUID());

  await expectInvalidReorder(ada.browser, ids);
});

test("refuses empty ids when visible rows exist over GraphQL", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [] });

  await expectInvalidReorder(ada.browser, []);
});

test("accepts empty ids over GraphQL when there are no visible rows", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const hidden = (await deleteView(ada.browser, { listId: LIST_ID, builtIn: "module-view" }))
    .listView!;

  const reordered = await reorderListViews(ada.browser, { listId: LIST_ID, ids: [] });

  expect(reordered.error).toBeNull();
  expect(reordered.listViews).toHaveLength(1);
  expect(reordered.listViews?.[0]).toMatchObject({
    id: hidden.id,
    hidden: true,
    position: hidden.position,
  });
});

test("refuses an invalid listId over GraphQL with a typed listId error", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const response = await ada.browser.graphql(REORDER_LIST_VIEWS, {
    input: { listId: "", ids: [] },
  });
  const body = (await response.json()) as {
    data?: { reorderListViews: ReorderPayload } | null;
    errors?: unknown;
  };

  expect(response.status).toBe(200);
  expect(body).not.toHaveProperty("errors");
  expect(body.data?.reorderListViews).toMatchObject({
    listViews: null,
    error: {
      __typename: "InvalidInputError",
      fields: [{ field: "listId", code: "invalid" }],
    },
  });
});

test("refuses reordering list views without a session", async ({ env }) => {
  const response = await env.browser().graphql(REORDER_LIST_VIEWS, {
    input: { listId: LIST_ID, ids: [] },
  });

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [{ extensions: { code: "UNAUTHENTICATED" } }],
  });
});

type FieldErrorPayload = { field: string; code: string; message?: string | null };
type ErrorPayload = { __typename: string; message?: string; fields?: FieldErrorPayload[] };
type ListViewPayload = {
  id: string;
  listId: string;
  builtIn: string | null;
  name: string | null;
  hidden: boolean;
  chips: unknown;
  position: number;
};
type SavePayload = { listView: ListViewPayload | null; error: ErrorPayload | null };
type DeletePayload = {
  listView: ListViewPayload | null;
  deletedListViewId: string | null;
  error: ErrorPayload | null;
};
type ReorderPayload = { listViews: ListViewPayload[] | null; error: ErrorPayload | null };
type SaveInput = {
  listId: string;
  id?: string;
  builtIn?: string;
  name: string;
  chips: unknown;
};
type DeleteInput = { listId: string; id?: string; builtIn?: string };
type ReorderInput = { listId: string; ids: string[] };

async function listViews(browser: Browser, listId: string): Promise<ListViewPayload[]> {
  const response = await browser.graphql(LIST_VIEWS, { listId });
  const body = (await response.json()) as { data: { listViews: ListViewPayload[] } };
  return body.data.listViews;
}

async function saveView(browser: Browser, input: SaveInput): Promise<SavePayload> {
  const response = await browser.graphql(SAVE_LIST_VIEW, { input });
  const body = (await response.json()) as { data: { saveListView: SavePayload } };
  return body.data.saveListView;
}

async function deleteView(browser: Browser, input: DeleteInput): Promise<DeletePayload> {
  const response = await browser.graphql(DELETE_LIST_VIEW, { input });
  const body = (await response.json()) as { data: { deleteListView: DeletePayload } };
  return body.data.deleteListView;
}

async function reorderListViews(browser: Browser, input: ReorderInput): Promise<ReorderPayload> {
  const response = await browser.graphql(REORDER_LIST_VIEWS, { input });
  const body = (await response.json()) as { data: { reorderListViews: ReorderPayload } };
  return body.data.reorderListViews;
}

async function expectInvalidReorder(browser: Browser, ids: string[]): Promise<void> {
  const response = await browser.graphql(REORDER_LIST_VIEWS, {
    input: { listId: LIST_ID, ids },
  });
  const body = (await response.json()) as {
    data?: { reorderListViews: ReorderPayload } | null;
    errors?: unknown;
  };

  expect(response.status).toBe(200);
  expect(body).not.toHaveProperty("errors");
  expect(body.data?.reorderListViews).toMatchObject({
    listViews: null,
    error: {
      __typename: "InvalidInputError",
      fields: [{ field: "ids", code: "invalid" }],
    },
  });
}
