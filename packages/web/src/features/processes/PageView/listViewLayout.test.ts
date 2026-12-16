import { expect, it } from "vitest";

import type { ListSearch } from "./listQueryOf";
import {
  clearLastSelectedListView,
  clearListViewLayout,
  copyListViewBrowserState,
  listViewLastSelectedKey,
  listViewFoldedKey,
  listViewLayoutKey,
  listViewWidthsFallbackKey,
  listViewWidthsId,
  listViewWidthsKey,
  type ListViewLayout,
  type ListViewStorage,
  mergeListViewSearch,
  parseLastSelectedListView,
  parseListViewFolded,
  parseListViewLayout,
  readLastSelectedListView,
  rememberListViewFallback,
  removeListViewBrowserState,
  removeListViewBrowserStates,
  writeLastSelectedListView,
} from "./listViewLayout";

const USER_ID = "user-1";
const LIST_ID = "list-1";
const FROM_SLUG = "all-jobs";
const TO_SLUG = "planned-jobs";

it("keys layout and folded state by user, list and view", () => {
  expect(listViewLayoutKey("user-1", "list-1", "planned-jobs")).toBe(
    "broccoli:list:user-1:list-1:planned-jobs:layout",
  );
  expect(listViewFoldedKey("user-1", "list-1", "planned-jobs")).toBe(
    "broccoli:list:user-1:list-1:planned-jobs:folded",
  );
});

it("keys a view's widths id as its list id and slug", () => {
  expect(listViewWidthsId("list-1", "planned-jobs")).toBe("list-1:planned-jobs");
});

it("keys a view's widths and its list's fallback widths", () => {
  expect(listViewWidthsKey("user-1", "list-1", "planned-jobs")).toBe(
    "broccoli:table:user-1:list-1:planned-jobs:widths",
  );
  expect(listViewWidthsFallbackKey("user-1", "list-1")).toBe("broccoli:table:user-1:list-1:widths");
});

it("keys the last selected view by user and list", () => {
  expect(listViewLastSelectedKey("user-1", "list-1")).toBe("broccoli:list:user-1:list-1:last-view");
});

it("parses a stored last selected view slug", () => {
  expect(parseLastSelectedListView(JSON.stringify("saved-view-1"))).toBe("saved-view-1");
});

it.for([null, "", "{", "saved-view-1", "5", "true", "null", "[]", "{}", JSON.stringify("")])(
  "returns undefined for last selected view storage %s",
  (raw) => {
    expect(parseLastSelectedListView(raw)).toBeUndefined();
  },
);

it("reads the remembered last view from storage", () => {
  const storage = memoryStorage({
    [listViewLastSelectedKey(USER_ID, LIST_ID)]: JSON.stringify("saved-view-1"),
  });

  expect(readLastSelectedListView(storage, USER_ID, LIST_ID)).toBe("saved-view-1");
});

it("returns undefined when no last view is remembered", () => {
  expect(readLastSelectedListView(memoryStorage(), USER_ID, LIST_ID)).toBeUndefined();
});

it("treats corrupt remembered view storage as no remembered view", () => {
  const storage = memoryStorage({ [listViewLastSelectedKey(USER_ID, LIST_ID)]: "{" });

  expect(readLastSelectedListView(storage, USER_ID, LIST_ID)).toBeUndefined();
});

it("treats a throwing last view read as no remembered view", () => {
  const storage: ListViewStorage = {
    getItem: () => {
      throw new Error("refused");
    },
    setItem: () => {},
    removeItem: () => {},
  };

  expect(readLastSelectedListView(storage, USER_ID, LIST_ID)).toBeUndefined();
});

it("writes the remembered last view as a JSON string", () => {
  const storage = memoryStorage();

  writeLastSelectedListView(storage, USER_ID, LIST_ID, "saved-view-1");

  expect(storage.getItem(listViewLastSelectedKey(USER_ID, LIST_ID))).toBe(
    JSON.stringify("saved-view-1"),
  );
  expect(readLastSelectedListView(storage, USER_ID, LIST_ID)).toBe("saved-view-1");
});

it("ignores a throwing last view write", () => {
  const storage: ListViewStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error("refused");
    },
    removeItem: () => {},
  };

  expect(() => writeLastSelectedListView(storage, USER_ID, LIST_ID, "saved-view-1")).not.toThrow();
});

it("clears the remembered last view", () => {
  const key = listViewLastSelectedKey(USER_ID, LIST_ID);
  const storage = memoryStorage({ [key]: JSON.stringify("saved-view-1") });

  clearLastSelectedListView(storage, USER_ID, LIST_ID);

  expect(storage.getItem(key)).toBeNull();
});

it("ignores a throwing last view clear", () => {
  const storage: ListViewStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {
      throw new Error("refused");
    },
  };

  expect(() => clearLastSelectedListView(storage, USER_ID, LIST_ID)).not.toThrow();
});

it("replaces stale last view memory with a fallback view slug", () => {
  const key = listViewLastSelectedKey(USER_ID, LIST_ID);
  const storage = memoryStorage({ [key]: JSON.stringify("saved-deleted") });

  rememberListViewFallback(storage, USER_ID, LIST_ID, "all-items");

  expect(storage.getItem(key)).toBe(JSON.stringify("all-items"));
});

it("clears last view memory when there is no fallback view", () => {
  const key = listViewLastSelectedKey(USER_ID, LIST_ID);
  const storage = memoryStorage({ [key]: JSON.stringify("saved-deleted") });

  rememberListViewFallback(storage, USER_ID, LIST_ID, null);

  expect(storage.getItem(key)).toBeNull();
});

it("leaves last view memory untouched when the fallback is undefined", () => {
  const key = listViewLastSelectedKey(USER_ID, LIST_ID);
  const storage = memoryStorage({ [key]: JSON.stringify("saved-view-1") });

  rememberListViewFallback(storage, USER_ID, LIST_ID, undefined);

  expect(storage.getItem(key)).toBe(JSON.stringify("saved-view-1"));
});

it("parses a saved layout", () => {
  expect(
    parseListViewLayout('{"sort":"-date","columns":["reference","status"],"group":"status"}'),
  ).toEqual({
    sort: "-date",
    columns: ["reference", "status"],
    group: "status",
  });
});

it.for([null, "{", "null", "[]", '"text"'])("returns undefined for layout storage %s", (raw) => {
  expect(parseListViewLayout(raw)).toBeUndefined();
});

it("defaults missing or wrong-typed layout fields to null", () => {
  expect(parseListViewLayout("{}")).toEqual({ sort: null, columns: null, group: null });
  expect(parseListViewLayout('{"sort":5,"columns":"status","group":{}}')).toEqual({
    sort: null,
    columns: null,
    group: null,
  });
});

it("parses folded group ids", () => {
  expect(parseListViewFolded('["a","b"]')).toEqual(["a", "b"]);
});

it("keeps only string folded group ids", () => {
  expect(parseListViewFolded('["a",1,null,"b"]')).toEqual(["a", "b"]);
});

it.for([null, "{", "{}", '"a"', "1"])("returns undefined for folded storage %s", (raw) => {
  expect(parseListViewFolded(raw)).toBeUndefined();
});

const search: ListSearch = {
  view: "planned-jobs",
  filter: [{ field: "status", equals: "planned" }],
  chips: [{ field: "status", operator: "isAnyOf", value: ["planned"] }],
};
const layout: ListViewLayout = { sort: "-date", columns: ["reference", "date"], group: "status" };

it("keeps the address's sort, columns, group and folded over the browser's", () => {
  const address: ListSearch = {
    ...search,
    sort: "date",
    columns: ["reference"],
    group: "owner",
    folded: ["address-folded"],
  };

  expect(mergeListViewSearch(address, layout, ["browser-folded"])).toEqual(address);
});

it("uses the browser's layout and folded groups when the address has none", () => {
  expect(mergeListViewSearch(search, layout, ["browser-folded"])).toEqual({
    ...search,
    sort: "-date",
    columns: ["reference", "date"],
    group: "status",
    folded: ["browser-folded"],
  });
});

it("copies layout, folded groups and own widths to another view", () => {
  const storage = memoryStorage({
    [listViewWidthsKey(USER_ID, LIST_ID, FROM_SLUG)]: '{"name":200}',
    [listViewWidthsFallbackKey(USER_ID, LIST_ID)]: '{"name":300}',
  });
  const folded = ["status:planned"];

  copyListViewBrowserState(storage, USER_ID, LIST_ID, FROM_SLUG, TO_SLUG, layout, folded);

  expect(JSON.parse(storage.getItem(listViewLayoutKey(USER_ID, LIST_ID, TO_SLUG))!)).toEqual(
    layout,
  );
  expect(JSON.parse(storage.getItem(listViewFoldedKey(USER_ID, LIST_ID, TO_SLUG))!)).toEqual(
    folded,
  );
  expect(storage.getItem(listViewWidthsKey(USER_ID, LIST_ID, TO_SLUG))).toBe('{"name":200}');
});

it("copies the list's fallback widths when the source view has none", () => {
  const storage = memoryStorage({
    [listViewWidthsFallbackKey(USER_ID, LIST_ID)]: '{"name":300}',
  });

  copyListViewBrowserState(storage, USER_ID, LIST_ID, FROM_SLUG, TO_SLUG, layout, ["group:1"]);

  expect(storage.getItem(listViewWidthsKey(USER_ID, LIST_ID, TO_SLUG))).toBe('{"name":300}');
});

it("copies no widths when neither the view nor its list has saved widths", () => {
  const storage = memoryStorage();

  copyListViewBrowserState(storage, USER_ID, LIST_ID, FROM_SLUG, TO_SLUG, layout, ["group:1"]);

  expect(storage.getItem(listViewWidthsKey(USER_ID, LIST_ID, TO_SLUG))).toBeNull();
  expect(JSON.parse(storage.getItem(listViewLayoutKey(USER_ID, LIST_ID, TO_SLUG))!)).toEqual(
    layout,
  );
  expect(JSON.parse(storage.getItem(listViewFoldedKey(USER_ID, LIST_ID, TO_SLUG))!)).toEqual([
    "group:1",
  ]);
});

it("clears a view's layout and folded state but keeps its widths", () => {
  const storage = memoryStorage({
    [listViewLayoutKey(USER_ID, LIST_ID, TO_SLUG)]: '{"sort":"date"}',
    [listViewFoldedKey(USER_ID, LIST_ID, TO_SLUG)]: '["group:1"]',
    [listViewWidthsKey(USER_ID, LIST_ID, TO_SLUG)]: '{"name":200}',
    [listViewWidthsFallbackKey(USER_ID, LIST_ID)]: '{"name":300}',
  });

  clearListViewLayout(storage, USER_ID, LIST_ID, TO_SLUG);

  expect(storage.getItem(listViewLayoutKey(USER_ID, LIST_ID, TO_SLUG))).toBeNull();
  expect(storage.getItem(listViewFoldedKey(USER_ID, LIST_ID, TO_SLUG))).toBeNull();
  expect(storage.getItem(listViewWidthsKey(USER_ID, LIST_ID, TO_SLUG))).toBe('{"name":200}');
  expect(storage.getItem(listViewWidthsFallbackKey(USER_ID, LIST_ID))).toBe('{"name":300}');
});

it("removes a view's browser state and own widths but keeps fallback widths", () => {
  const storage = memoryStorage({
    [listViewLayoutKey(USER_ID, LIST_ID, TO_SLUG)]: '{"sort":"date"}',
    [listViewFoldedKey(USER_ID, LIST_ID, TO_SLUG)]: '["group:1"]',
    [listViewWidthsKey(USER_ID, LIST_ID, TO_SLUG)]: '{"name":200}',
    [listViewWidthsFallbackKey(USER_ID, LIST_ID)]: '{"name":300}',
  });

  removeListViewBrowserState(storage, USER_ID, LIST_ID, TO_SLUG);

  expect(storage.getItem(listViewLayoutKey(USER_ID, LIST_ID, TO_SLUG))).toBeNull();
  expect(storage.getItem(listViewFoldedKey(USER_ID, LIST_ID, TO_SLUG))).toBeNull();
  expect(storage.getItem(listViewWidthsKey(USER_ID, LIST_ID, TO_SLUG))).toBeNull();
  expect(storage.getItem(listViewWidthsFallbackKey(USER_ID, LIST_ID))).toBe('{"name":300}');
});

it("removes browser state for several views", () => {
  const slugs = [FROM_SLUG, TO_SLUG];
  const initial: Record<string, string> = {
    [listViewWidthsFallbackKey(USER_ID, LIST_ID)]: '{"name":400}',
  };
  for (const slug of slugs) {
    initial[listViewLayoutKey(USER_ID, LIST_ID, slug)] = '{"sort":"date"}';
    initial[listViewFoldedKey(USER_ID, LIST_ID, slug)] = '["group:1"]';
    initial[listViewWidthsKey(USER_ID, LIST_ID, slug)] = '{"name":200}';
  }
  const storage = memoryStorage(initial);

  removeListViewBrowserStates(storage, USER_ID, LIST_ID, slugs);

  for (const slug of slugs) {
    expect(storage.getItem(listViewLayoutKey(USER_ID, LIST_ID, slug))).toBeNull();
    expect(storage.getItem(listViewFoldedKey(USER_ID, LIST_ID, slug))).toBeNull();
    expect(storage.getItem(listViewWidthsKey(USER_ID, LIST_ID, slug))).toBeNull();
  }
  expect(storage.getItem(listViewWidthsFallbackKey(USER_ID, LIST_ID))).toBe('{"name":400}');
});

function memoryStorage(initial: Record<string, string> = {}): ListViewStorage {
  const entries = new Map(Object.entries(initial));
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
    removeItem: (key) => {
      entries.delete(key);
    },
  };
}
