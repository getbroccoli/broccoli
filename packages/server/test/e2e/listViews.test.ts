import {
  type Browser,
  exampleTest as test,
  expect,
  signInEmployee,
  TEST_OWNER,
} from "#test/support";

const LIST_ID = "list";

const LIST_VIEW_FIELDS = "id listId builtIn name hidden chips layout { sort group columns }";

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

const RESTORE_BUILT_IN_LIST_VIEWS = `mutation RestoreBuiltInListViews($listId: String!) {
  restoreBuiltInListViews(listId: $listId) {
    deletedListViewIds
    error { __typename ... on InvalidInputError { message fields { field code message } } }
  }
}`;

test("creates an own list view with chips and lists it only for its person", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const sam = await signInEmployee(env, "Sam");
  const chips = [{ field: "status", operator: "isAnyOf", value: ["planned"] }];

  const saved = await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips });

  expect(saved).toMatchObject({
    listView: { listId: LIST_ID, builtIn: null, name: "Mine", hidden: false, chips },
    error: null,
  });
  expect(saved.listView?.id).toBeTypeOf("string");
  expect(await listViews(ada.browser, LIST_ID)).toEqual([saved.listView]);
  expect(await listViews(sam.browser, LIST_ID)).toEqual([]);
});

test("gives a person their saved sort, group and columns in another session", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const layout = { sort: "-date", group: "status", columns: ["reference", "status"] };
  await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [], layout });

  const { browser } = await env.signIn({ ...TEST_OWNER, email: "ada@example.com" });

  expect(await listViews(browser, LIST_ID)).toMatchObject([{ name: "Mine", layout }]);
});

test("refuses deleting another person's view with NotFound", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const sam = await signInEmployee(env, "Sam");
  const view = (await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [] }))
    .listView!;

  const deleted = await deleteView(sam.browser, { listId: LIST_ID, id: view.id });

  expect(deleted).toMatchObject({
    listView: null,
    deletedListViewId: null,
    error: { __typename: "NotFoundError" },
  });
  expect(await listViews(ada.browser, LIST_ID)).toEqual([view]);
});

test("lets another person use the same view name", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const sam = await signInEmployee(env, "Sam");
  const adaView = (await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [] }))
    .listView!;

  const samSaved = await saveView(sam.browser, { listId: LIST_ID, name: "Mine", chips: [] });

  expect(samSaved).toMatchObject({
    listView: { listId: LIST_ID, builtIn: null, name: "Mine", hidden: false },
    error: null,
  });
  expect(samSaved.listView?.id).not.toBe(adaView.id);
  expect(await listViews(ada.browser, LIST_ID)).toEqual([adaView]);
  expect(await listViews(sam.browser, LIST_ID)).toEqual([samSaved.listView]);
});

test("updates an own view by id over GraphQL", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const first = (
    await saveView(ada.browser, {
      listId: LIST_ID,
      name: "Mine",
      chips: [{ field: "status", operator: "isAnyOf", value: ["planned"] }],
    })
  ).listView!;
  const chips = [{ field: "status", operator: "notAnyOf", value: ["completed"] }];

  const updated = await saveView(ada.browser, {
    listId: LIST_ID,
    id: first.id,
    name: "Renamed",
    chips,
  });

  expect(updated).toMatchObject({
    listView: {
      id: first.id,
      listId: LIST_ID,
      builtIn: null,
      name: "Renamed",
      hidden: false,
      chips,
    },
    error: null,
  });
});

test("deletes an own view over GraphQL", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const view = (await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [] }))
    .listView!;

  const deleted = await deleteView(ada.browser, { listId: LIST_ID, id: view.id });

  expect(deleted).toEqual({ listView: null, deletedListViewId: view.id, error: null });
  expect(await listViews(ada.browser, LIST_ID)).toEqual([]);
});

test("hides a built-in view as a hidden row with no chips", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");

  const hidden = await deleteView(ada.browser, { listId: LIST_ID, builtIn: "module-view" });

  expect(hidden).toMatchObject({
    listView: {
      listId: LIST_ID,
      builtIn: "module-view",
      name: null,
      hidden: true,
      chips: null,
    },
    deletedListViewId: null,
    error: null,
  });
  expect(hidden.listView?.id).toBeTypeOf("string");
  expect(await listViews(ada.browser, LIST_ID)).toEqual([hidden.listView]);
});

test("restores built-in views returning their deleted ids and keeping own views", async ({
  env,
}) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const own = (await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [] })).listView!;
  const edited = (
    await saveView(ada.browser, {
      listId: LIST_ID,
      builtIn: "module-view",
      name: "Edited",
      chips: [],
    })
  ).listView!;
  const hidden = (await deleteView(ada.browser, { listId: LIST_ID, builtIn: "archived-view" }))
    .listView!;

  const restored = await restoreBuiltIns(ada.browser, LIST_ID);

  expect(restored.error).toBeNull();
  expect(restored.deletedListViewIds).toHaveLength(2);
  expect(restored.deletedListViewIds).toEqual(expect.arrayContaining([edited.id, hidden.id]));
  expect(await listViews(ada.browser, LIST_ID)).toEqual([own]);
});

test("refuses a taken view name with a typed field error payload", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [] });

  const refused = await saveView(ada.browser, {
    listId: LIST_ID,
    name: "  MINE  ",
    chips: [],
  });

  expect(refused).toMatchObject({
    listView: null,
    error: {
      __typename: "InvalidInputError",
      fields: [
        { field: "name", code: "taken", message: "You already have a view with this name." },
      ],
    },
  });
});

test("refuses a range chip with a NUL bound as an invalid chips field", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");

  const refused = await saveView(ada.browser, {
    listId: LIST_ID,
    name: "Mine",
    chips: [{ field: "date", operator: "between", value: ["2026-01-01\u0000", "2026-01-02"] }],
  });

  expect(refused).toMatchObject({
    listView: null,
    error: {
      __typename: "InvalidInputError",
      fields: [{ field: "chips", code: "invalid" }],
    },
  });
});

test("refuses selecting a view by both id and builtIn", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const view = (await saveView(ada.browser, { listId: LIST_ID, name: "Mine", chips: [] }))
    .listView!;

  const saveRefused = await saveView(ada.browser, {
    listId: LIST_ID,
    id: view.id,
    builtIn: "module-view",
    name: "Mine",
    chips: [],
  });
  const deleteRefused = await deleteView(ada.browser, {
    listId: LIST_ID,
    id: view.id,
    builtIn: "module-view",
  });

  expect(saveRefused).toMatchObject({
    listView: null,
    error: {
      __typename: "InvalidInputError",
      fields: [{ field: "id", code: "invalid" }],
    },
  });
  expect(deleteRefused).toMatchObject({
    listView: null,
    deletedListViewId: null,
    error: {
      __typename: "InvalidInputError",
      fields: [{ field: "id", code: "invalid" }],
    },
  });
});

test("refuses listViews without a session", async ({ env }) => {
  const response = await env.browser().graphql('{ listViews(listId: "list") { id } }');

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
  layout: unknown;
};
type SavePayload = { listView: ListViewPayload | null; error: ErrorPayload | null };
type DeletePayload = {
  listView: ListViewPayload | null;
  deletedListViewId: string | null;
  error: ErrorPayload | null;
};
type RestorePayload = { deletedListViewIds: string[]; error: ErrorPayload | null };
type SaveInput = {
  listId: string;
  id?: string;
  builtIn?: string;
  name: string;
  chips: unknown;
  layout?: { sort: string; group: string; columns: string[] };
};
type DeleteInput = { listId: string; id?: string; builtIn?: string };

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

async function restoreBuiltIns(browser: Browser, listId: string): Promise<RestorePayload> {
  const response = await browser.graphql(RESTORE_BUILT_IN_LIST_VIEWS, { listId });
  const body = (await response.json()) as {
    data: { restoreBuiltInListViews: RestorePayload };
  };
  return body.data.restoreBuiltInListViews;
}
