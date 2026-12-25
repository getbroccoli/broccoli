import { InMemoryCache } from "@apollo/client";
import { expect, it } from "vitest";

import { ListViewsDocument, type ListViewsQuery } from "@/__generated__/graphql";

import {
  putSavedListView,
  rememberReorderedListViews,
  removeDeletedListView,
  removeRestoredListViews,
} from "./cache";

type CachedListView = ListViewsQuery["listViews"][number];

const LIST_ID = "jobs";
const CHIP_A = { field: "status", operator: "isAnyOf", value: ["planned"] };
const CHIP_B = { field: "status", operator: "notAnyOf", value: ["completed"] };

it("returns false when saving into a cache without list views", () => {
  const cache = new InMemoryCache();

  expect(putSavedListView(cache, LIST_ID, cachedView({ id: "a", position: 1 }))).toBe(false);
});

const LAYOUT = { sort: "-date", group: "", columns: ["reference"] };

it("updates only name, chips, hidden and layout for an existing cached view", () => {
  const first = cachedView({ id: "a", name: "First", position: 1 });
  const second = cachedView({
    id: "b",
    builtIn: "planned-jobs",
    name: "Old",
    hidden: true,
    chips: null,
    position: 2,
  });
  const cache = seededCache([first, second]);
  const saved = cachedView({
    id: "b",
    listId: "other-list",
    builtIn: null,
    name: "Renamed",
    hidden: false,
    chips: [CHIP_A],
    position: 99,
    layout: LAYOUT,
  });

  expect(putSavedListView(cache, LIST_ID, saved)).toBe(true);
  expect(cachedRows(cache)).toEqual([
    first,
    {
      id: "b",
      listId: LIST_ID,
      builtIn: "planned-jobs",
      basedOn: null,
      name: "Renamed",
      hidden: false,
      chips: [CHIP_A],
      position: 2,
      layout: LAYOUT,
    },
  ]);
});

it("appends a new saved view at the end of the cached array", () => {
  const first = cachedView({ id: "a", name: "First", position: 1 });
  const cache = seededCache([first]);
  const created = cachedView({ id: "c", name: "Created", chips: [CHIP_B], position: 2 });

  expect(putSavedListView(cache, LIST_ID, created)).toBe(true);
  expect(cachedRows(cache)).toEqual([first, created]);
});

it("inserts a new saved view in saved position order", () => {
  const existing = cachedView({ id: "existing", name: "Existing", position: 1 });
  const cache = seededCache([existing]);
  const later = cachedView({ id: "b", name: "Later", position: 3 });
  const earlier = cachedView({ id: "a", name: "Earlier", position: 2 });

  expect(putSavedListView(cache, LIST_ID, later)).toBe(true);
  expect(putSavedListView(cache, LIST_ID, earlier)).toBe(true);
  expect(cachedRows(cache)).toEqual([existing, earlier, later]);
});

it("removes a deleted own view and preserves the remaining order", () => {
  const first = cachedView({ id: "a", name: "First", position: 1 });
  const middle = cachedView({ id: "b", name: "Middle", position: 2 });
  const last = cachedView({ id: "c", name: "Last", position: 3 });
  const cache = seededCache([first, middle, last]);

  expect(removeDeletedListView(cache, LIST_ID, middle.id, null)).toBe(true);
  expect(cachedRows(cache)).toEqual([first, last]);
});

it("hides an existing built-in view preserving its order and position", () => {
  const first = cachedView({ id: "a", name: "First", position: 1 });
  const builtIn = cachedView({
    id: "b",
    builtIn: "planned-jobs",
    name: "My planned",
    chips: [CHIP_A],
    position: 2,
  });
  const last = cachedView({ id: "c", name: "Last", position: 3 });
  const cache = seededCache([first, builtIn, last]);
  const hidden = { ...builtIn, hidden: true, chips: null, position: 99 };

  expect(removeDeletedListView(cache, LIST_ID, null, hidden)).toBe(true);
  expect(cachedRows(cache)).toEqual([
    first,
    { ...builtIn, hidden: true, chips: null, position: 2 },
    last,
  ]);
});

it("returns false when deleting from a cache without list views", () => {
  const cache = new InMemoryCache();

  expect(removeDeletedListView(cache, LIST_ID, "a", null)).toBe(false);
});

it("returns false when a delete returns no row or id", () => {
  const cache = seededCache([cachedView({ id: "a", position: 1 })]);

  expect(removeDeletedListView(cache, LIST_ID, null, null)).toBe(false);
});

it("removes restored built-in rows and preserves own rows order and positions", () => {
  const ownFirst = cachedView({ id: "a", name: "Own first", position: 1 });
  const edited = cachedView({
    id: "b",
    builtIn: "planned-jobs",
    name: "Edited",
    position: 2,
  });
  const ownSecond = cachedView({ id: "c", name: "Own second", position: 3 });
  const hidden = cachedView({
    id: "d",
    builtIn: "archived-view",
    name: null,
    hidden: true,
    chips: null,
    position: 4,
  });
  const cache = seededCache([ownFirst, edited, ownSecond, hidden]);

  expect(removeRestoredListViews(cache, LIST_ID, [edited.id, hidden.id])).toBe(true);
  expect(cachedRows(cache)).toEqual([ownFirst, ownSecond]);
});

it("returns false when restoring into a cache without list views", () => {
  const cache = new InMemoryCache();

  expect(removeRestoredListViews(cache, LIST_ID, [])).toBe(false);
});

it("returns false when reordering a cache without list views", () => {
  const cache = new InMemoryCache();

  expect(rememberReorderedListViews(cache, LIST_ID, [{ id: "a", position: 1 }])).toBe(false);
});

it("returns false and leaves cached views unchanged when a returned row is missing", () => {
  const first = cachedView({ id: "a", name: "First", position: 1 });
  const second = cachedView({ id: "b", name: "Second", position: 2 });
  const cache = seededCache([first, second]);

  expect(rememberReorderedListViews(cache, LIST_ID, [{ id: "b", position: 1 }])).toBe(false);
  expect(cachedRows(cache)).toEqual([first, second]);
});

it("returns false and leaves cached views unchanged when returned rows include an extra row", () => {
  const first = cachedView({ id: "a", name: "First", position: 1 });
  const cache = seededCache([first]);

  expect(
    rememberReorderedListViews(cache, LIST_ID, [
      { id: "a", position: 1 },
      { id: "extra", position: 2 },
    ]),
  ).toBe(false);
  expect(cachedRows(cache)).toEqual([first]);
});

it("rewrites cached views in the returned order with their returned positions", () => {
  const first = cachedView({ id: "a", name: "First", chips: [CHIP_A], position: 1 });
  const hidden = cachedView({
    id: "b",
    builtIn: "planned-jobs",
    name: null,
    hidden: true,
    chips: null,
    position: 2,
  });
  const third = cachedView({ id: "c", name: "Third", chips: [], position: 3 });
  const cache = seededCache([first, hidden, third]);

  expect(
    rememberReorderedListViews(cache, LIST_ID, [
      { id: "c", position: 1 },
      { id: "b", position: 2 },
      { id: "a", position: 3 },
    ]),
  ).toBe(true);
  expect(cachedRows(cache)).toEqual([
    { ...third, position: 1 },
    { ...hidden, position: 2 },
    { ...first, position: 3 },
  ]);
});

function seededCache(rows: CachedListView[]): InMemoryCache {
  const cache = new InMemoryCache();
  // eslint-disable-next-line no-restricted-properties -- Seed the cache as if the listViews query had returned.
  cache.writeQuery({
    query: ListViewsDocument,
    variables: { listId: LIST_ID },
    data: { listViews: rows },
  });
  return cache;
}

function cachedRows(cache: InMemoryCache): CachedListView[] {
  return (
    cache.readQuery({ query: ListViewsDocument, variables: { listId: LIST_ID } })?.listViews ?? []
  );
}

function cachedView({
  id,
  position,
  ...rest
}: Partial<CachedListView> & Pick<CachedListView, "id" | "position">): CachedListView {
  return {
    id,
    listId: rest.listId ?? LIST_ID,
    builtIn: rest.builtIn === undefined ? null : rest.builtIn,
    basedOn: rest.basedOn ?? null,
    name: rest.name === undefined ? "Mine" : rest.name,
    hidden: rest.hidden ?? false,
    chips: rest.chips === undefined ? [] : rest.chips,
    position,
    layout: rest.layout ?? null,
  };
}
