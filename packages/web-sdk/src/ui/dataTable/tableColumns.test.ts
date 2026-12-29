import { expect, it } from "vitest";

import {
  arrangeColumns,
  clampWidth,
  columnsStorageKey,
  movedColumns,
  parseColumnsState,
  parseWidths,
  widthsFromStorage,
  widthsStorageKey,
  withWidth,
  withoutWidth,
} from "./tableColumns";

it("shows all columns in their given order without saved state", () => {
  const columns = arrangeColumns(["name", "email", "department"], undefined);

  expect(columns).toEqual([
    { id: "name", visible: true },
    { id: "email", visible: true },
    { id: "department", visible: true },
  ]);
});

it("moves the first column like any other", () => {
  const columns = arrangeColumns(["name", "email"], {
    order: ["email", "name"],
    hidden: [],
  });

  expect(columns.map(({ id }) => id)).toEqual(["email", "name"]);
});

it("keeps a save from before every column could move with its first column first", () => {
  const columns = arrangeColumns(["name", "email"], {
    order: ["email"],
    hidden: [],
  });

  expect(columns.map(({ id }) => id)).toEqual(["name", "email"]);
});

it("keeps the pinned column visible", () => {
  const columns = arrangeColumns(["name", "email"], {
    order: ["name", "email"],
    hidden: ["name"],
  });

  expect(columns[0]).toEqual({ id: "name", visible: true });
});

it("uses the saved column order", () => {
  const columns = arrangeColumns(["name", "email", "department"], {
    order: ["name", "department", "email"],
    hidden: [],
  });

  expect(columns.map(({ id }) => id)).toEqual(["name", "department", "email"]);
});

it("hides columns marked hidden in the saved state", () => {
  const columns = arrangeColumns(["name", "email", "department"], {
    order: ["name", "email", "department"],
    hidden: ["email"],
  });

  expect(columns).toEqual([
    { id: "name", visible: true },
    { id: "email", visible: false },
    { id: "department", visible: true },
  ]);
});

it("appends columns missing from the saved order as visible", () => {
  const columns = arrangeColumns(["name", "department", "email", "location"], {
    order: ["name", "email"],
    hidden: ["department"],
  });

  expect(columns).toEqual([
    { id: "name", visible: true },
    { id: "email", visible: true },
    { id: "department", visible: true },
    { id: "location", visible: true },
  ]);
});

it("drops saved ids for columns that are gone", () => {
  const columns = arrangeColumns(["name", "email"], {
    order: ["name", "department", "email"],
    hidden: ["department"],
  });

  expect(columns).toEqual([
    { id: "name", visible: true },
    { id: "email", visible: true },
  ]);
});

it("keeps the first column visible when every other one is hidden", () => {
  const columns = arrangeColumns(["name", "email", "department"], {
    order: ["name", "department", "email"],
    hidden: ["email", "department"],
  });

  expect(columns).toEqual([
    { id: "name", visible: true },
    { id: "department", visible: false },
    { id: "email", visible: false },
  ]);
});

it("reads valid saved column state", () => {
  const state = parseColumnsState('{"order":["name","email"],"hidden":["email"]}');

  expect(state).toEqual({ order: ["name", "email"], hidden: ["email"] });
});

it("returns undefined when there is no saved column state", () => {
  expect(parseColumnsState(null)).toBeUndefined();
});

it("returns undefined for malformed column state JSON", () => {
  expect(parseColumnsState("{")).toBeUndefined();
});

it.each([
  "null",
  '{"order":[]}',
  '{"hidden":[]}',
  '{"order":"name","hidden":[]}',
  '{"order":[],"hidden":"email"}',
  '{"order":[1],"hidden":[]}',
  '{"order":[],"hidden":[1]}',
])("returns undefined for column state with the wrong shape %s", (raw) => {
  expect(parseColumnsState(raw)).toBeUndefined();
});

it("keys saved columns by user and table", () => {
  const key = columnsStorageKey("user-1", "people");

  expect(key).toBe("broccoli:table:user-1:people:columns");
});

it("reads saved widths for a list without a table id", () => {
  expect(parseWidths('{"name":200,"email":"wide"}')).toEqual({ name: 200 });
});

it("reads no saved widths from a malformed save", () => {
  expect(parseWidths("{")).toEqual({});
});

it("moves a dragged column onto the place it is dropped", () => {
  expect(movedColumns(["name", "email", "department"], "department", "name")).toEqual([
    "department",
    "name",
    "email",
  ]);
});

it("keeps the order when a column is dropped on itself or nowhere", () => {
  expect(movedColumns(["name", "email"], "name", "name")).toEqual(["name", "email"]);
  expect(movedColumns(["name", "email"], "name", "gone")).toEqual(["name", "email"]);
});

it.each([
  [40, false, 80],
  [120, false, 120],
  [100.4, false, 100],
  [40, true, 160],
  [230, true, 230],
])("clamps %s pixels for a column that is%s first to %s", (width, isFirst, least) => {
  expect(clampWidth(width, isFirst)).toBe(least);
});

it("sets one column's width and keeps the others", () => {
  expect(withWidth({ email: 200 }, "name", 40, true)).toEqual({ email: 200, name: 160 });
});

it("takes a column's width away to make it automatic again", () => {
  expect(withoutWidth({ name: 200, email: 240 }, "name")).toEqual({ email: 240 });
});

it("keys saved widths by user and list", () => {
  expect(widthsStorageKey("user-1", "page:acme.example:/items/:item/acme.example.Item")).toBe(
    "broccoli:table:user-1:page:acme.example:/items/:item/acme.example.Item:widths",
  );
});

it("uses own widths when own storage has positive widths", () => {
  expect(widthsFromStorage('{"name":200,"email":"wide"}', '{"name":300}')).toEqual({
    name: 200,
  });
});

it("uses fallback widths when own storage is null", () => {
  expect(widthsFromStorage(null, '{"name":300}')).toEqual({ name: 300 });
});

it("keeps explicit empty own widths over fallback widths", () => {
  expect(widthsFromStorage("{}", '{"name":300}')).toEqual({});
});

it("returns no widths when neither storage has widths", () => {
  expect(widthsFromStorage(null, null)).toEqual({});
});
