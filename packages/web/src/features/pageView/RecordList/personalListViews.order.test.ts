import { expect, it } from "vitest";

import {
  applyListViewOrder,
  type DeclaredListView,
  listViewMoveState,
  type ListViewRow,
  movedListViewOrder,
  reorderListViewIdsForOwnOrder,
  reorderListViewIds,
  resolveListViewTabs,
  splitListViewTabs,
} from "./personalListViews";

const LIST_ID = "jobs";
const declared: DeclaredListView[] = [
  { name: "All jobs" },
  { name: "Planned jobs" },
  { name: "Closed jobs" },
];

it("orders named rows first and appends unnamed rows in their order", () => {
  const rows = [ownRow("a", "A", 1), ownRow("b", "B", 2), ownRow("c", "C", 3)];

  expect(applyListViewOrder(rows, ["c", "a"]).map(({ id }) => id)).toEqual(["c", "a", "b"]);
});

it("drops pending order ids whose rows no longer exist", () => {
  const rows = [ownRow("a", "A", 1), ownRow("c", "C", 3)];

  expect(applyListViewOrder(rows, ["b", "c", "a"]).map(({ id }) => id)).toEqual(["c", "a"]);
});

it("keeps rows in their original order without a pending order", () => {
  const rows = [ownRow("a", "A", 1), ownRow("b", "B", 2), ownRow("c", "C", 3)];

  expect(applyListViewOrder(rows, undefined).map(({ id }) => id)).toEqual(["a", "b", "c"]);
  expect(applyListViewOrder(rows, []).map(({ id }) => id)).toEqual(["a", "b", "c"]);
});

it("does not mutate the rows or order given", () => {
  const rows = [ownRow("a", "A", 1), ownRow("b", "B", 2), ownRow("c", "C", 3)];
  const order = ["c", "a"];

  applyListViewOrder(rows, order);

  expect(rows.map(({ id }) => id)).toEqual(["a", "b", "c"]);
  expect(order).toEqual(["c", "a"]);
});

it("moves an id one place left", () => {
  expect(movedListViewOrder(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
});

it("moves an id one place right", () => {
  expect(movedListViewOrder(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
});

it.for([
  { name: "the first id moved left", id: "a", delta: -1 as const },
  { name: "the last id moved right", id: "b", delta: 1 as const },
  { name: "a missing id moved left", id: "z", delta: -1 as const },
  { name: "a missing id moved right", id: "z", delta: 1 as const },
])("leaves the order unchanged for $name", ({ id, delta }) => {
  const order = ["a", "b"];

  expect(movedListViewOrder(order, id, delta)).toEqual(order);
  expect(order).toEqual(["a", "b"]);
});

it("keeps module tabs in declared order even when their rows were created in another order", () => {
  const rows = [
    builtInRow("closed-row", "closed-jobs", "My closed", 1),
    builtInRow("planned-row", "planned-jobs", "My planned", 2),
    ownRow("own-1", "Mine", 3),
  ];

  const tabs = resolveListViewTabs(declared, rows, [], false);

  expect(tabs.map(({ slug }) => slug)).toEqual([
    "all-jobs",
    "planned-jobs",
    "closed-jobs",
    "saved-own-1",
  ]);
});

it("lists edited built-in row ids then own and orphan row ids and omits untouched and hidden rows", () => {
  const rows = [
    builtInRow("closed-row", "closed-jobs", "My closed", 1),
    builtInRow("planned-row", "planned-jobs", "My planned", 2),
    builtInRow("hidden-row", "archived-view", null, 3, true),
    ownRow("own-1", "Mine", 4),
    builtInRow("orphan-1", "removed-view", "Old", 5),
    ownRow("hidden-own", "Hidden", 6, true),
  ];
  const tabs = resolveListViewTabs(declared, rows, [], false);

  expect(reorderListViewIds(tabs)).toEqual(["planned-row", "closed-row", "own-1", "orphan-1"]);
});

it("keeps edited built-in row ids first in module order when ordering own rows", () => {
  const rows = [
    builtInRow("closed-row", "closed-jobs", "My closed", 1),
    builtInRow("planned-row", "planned-jobs", "My planned", 2),
    ownRow("a", "A", 3),
  ];
  const tabs = resolveListViewTabs(declared, rows, [], false);

  expect(reorderListViewIdsForOwnOrder(tabs, ["a"])).toEqual(["planned-row", "closed-row", "a"]);
});

it("drops a deleted id from a queued own order", () => {
  const tabs = resolveListViewTabs(declared, [ownRow("a", "A", 1), ownRow("b", "B", 2)], [], false);

  expect(reorderListViewIdsForOwnOrder(tabs, ["gone", "b", "a"])).toEqual(["b", "a"]);
});

it("appends a newly created own row after a queued own order", () => {
  const rows = [ownRow("a", "A", 1), ownRow("b", "B", 2), ownRow("new", "New", 3)];
  const tabs = resolveListViewTabs(declared, rows, [], false);

  expect(reorderListViewIdsForOwnOrder(tabs, ["b", "a"])).toEqual(["b", "a", "new"]);
});

it("ignores duplicate ids in a queued own order", () => {
  const tabs = resolveListViewTabs(declared, [ownRow("a", "A", 1), ownRow("b", "B", 2)], [], false);

  expect(reorderListViewIdsForOwnOrder(tabs, ["b", "b", "a"])).toEqual(["b", "a"]);
});

it("reorders own tabs after module tabs with a pending order", () => {
  const rows = [
    builtInRow("edited", "planned-jobs", "My planned", 1),
    ownRow("a", "A", 2),
    ownRow("b", "B", 3),
    ownRow("c", "C", 4),
  ];
  const tabs = resolveListViewTabs(
    [{ name: "All jobs" }, { name: "Planned jobs" }],
    applyListViewOrder(rows, ["c", "a", "b"]),
    [],
    false,
  );

  expect(tabs.map(({ slug }) => slug)).toEqual([
    "all-jobs",
    "planned-jobs",
    "saved-c",
    "saved-a",
    "saved-b",
  ]);
});

it("shows the first three own tabs in the pending order and the rest in More", () => {
  const rows = [ownRow("a", "A", 1), ownRow("b", "B", 2), ownRow("c", "C", 3), ownRow("d", "D", 4)];
  const tabs = resolveListViewTabs(
    [{ name: "All jobs" }],
    applyListViewOrder(rows, ["d", "c", "b", "a"]),
    [],
    false,
  );

  const { builtIn, own, more } = splitListViewTabs(tabs);

  expect([...builtIn, ...own].map(({ slug }) => slug)).toEqual([
    "all-jobs",
    "saved-d",
    "saved-c",
    "saved-b",
  ]);
  expect(more.map(({ slug }) => slug)).toEqual(["saved-a"]);
});

it("appends a new own view after a pending order", () => {
  const rows = [ownRow("a", "A", 1), ownRow("b", "B", 2), ownRow("new", "New", 3)];
  const tabs = resolveListViewTabs(
    [{ name: "All jobs" }],
    applyListViewOrder(rows, ["b", "a"]),
    [],
    false,
  );

  expect(tabs.map(({ slug }) => slug)).toEqual(["all-jobs", "saved-b", "saved-a", "saved-new"]);
});

it("drops a deleted view while keeping the rest of the pending order", () => {
  const rows = [ownRow("a", "A", 1), ownRow("c", "C", 3)];
  const tabs = resolveListViewTabs(
    [{ name: "All jobs" }],
    applyListViewOrder(rows, ["c", "b", "a"]),
    [],
    false,
  );

  expect(tabs.map(({ slug }) => slug)).toEqual(["all-jobs", "saved-c", "saved-a"]);
});

it("keeps own order when built-in views are restored", () => {
  const rows = [
    builtInRow("planned-row", "planned-jobs", "My planned", 1),
    ownRow("a", "A", 2),
    ownRow("b", "B", 3),
  ];
  const tabs = resolveListViewTabs(declared, rows, [], false);
  const pending = movedListViewOrder(reorderListViewIds(tabs), "b", -1);
  const restoredRows = rows.filter(({ builtIn }) => builtIn === null);
  const restoredTabs = resolveListViewTabs(
    declared,
    applyListViewOrder(restoredRows, pending),
    [],
    false,
  );

  expect(restoredTabs.filter(({ own }) => own).map(({ slug }) => slug)).toEqual([
    "saved-b",
    "saved-a",
  ]);
});

it.for([
  { openSlug: "saved-a", position: 1, canMoveLeft: false, canMoveRight: true },
  { openSlug: "saved-b", position: 2, canMoveLeft: true, canMoveRight: true },
  { openSlug: "saved-c", position: 3, canMoveLeft: true, canMoveRight: false },
  { openSlug: "all-jobs", position: 0, canMoveLeft: false, canMoveRight: false },
  { openSlug: null, position: 0, canMoveLeft: false, canMoveRight: false },
])("reports move state for $openSlug", ({ openSlug, ...state }) => {
  const tabs = resolveListViewTabs(
    [{ name: "All jobs" }],
    [ownRow("a", "A", 1), ownRow("b", "B", 2), ownRow("c", "C", 3)],
    [],
    false,
  );

  expect(listViewMoveState(tabs, openSlug)).toEqual({ ownCount: 3, ...state });
});

it("cannot move when there is only one own view", () => {
  const tabs = resolveListViewTabs([{ name: "All jobs" }], [ownRow("a", "A", 1)], [], false);

  expect(listViewMoveState(tabs, "saved-a")).toEqual({
    ownCount: 1,
    position: 1,
    canMoveLeft: false,
    canMoveRight: false,
  });
});

it("moves the open own view one place left with the keyboard", () => {
  const rows = [
    builtInRow("planned-row", "planned-jobs", "My planned", 1),
    ownRow("a", "A", 2),
    ownRow("b", "B", 3),
    ownRow("c", "C", 4),
  ];
  const tabs = resolveListViewTabs(declared, rows, [], false);
  const moved = movedListViewOrder(reorderListViewIds(tabs), "b", -1);
  const movedTabs = resolveListViewTabs(declared, applyListViewOrder(rows, moved), [], false);

  expect(movedTabs.filter(({ own }) => own).map(({ slug }) => slug)).toEqual([
    "saved-b",
    "saved-a",
    "saved-c",
  ]);
  expect(listViewMoveState(movedTabs, "saved-b")).toEqual({
    ownCount: 3,
    position: 1,
    canMoveLeft: false,
    canMoveRight: true,
  });
});

it("moves the open own view one place right with the keyboard", () => {
  const rows = [
    builtInRow("planned-row", "planned-jobs", "My planned", 1),
    ownRow("a", "A", 2),
    ownRow("b", "B", 3),
    ownRow("c", "C", 4),
  ];
  const tabs = resolveListViewTabs(declared, rows, [], false);
  const moved = movedListViewOrder(reorderListViewIds(tabs), "b", 1);
  const movedTabs = resolveListViewTabs(declared, applyListViewOrder(rows, moved), [], false);

  expect(movedTabs.filter(({ own }) => own).map(({ slug }) => slug)).toEqual([
    "saved-a",
    "saved-c",
    "saved-b",
  ]);
  expect(listViewMoveState(movedTabs, "saved-b")).toEqual({
    ownCount: 3,
    position: 3,
    canMoveLeft: true,
    canMoveRight: false,
  });
});

function ownRow(id: string, name: string, position: number, hidden = false): ListViewRow {
  return {
    id,
    listId: LIST_ID,
    builtIn: null,
    basedOn: null,
    name,
    hidden,
    chips: hidden ? null : [],
    position,
    layout: null,
  };
}

function builtInRow(
  id: string,
  builtIn: string,
  name: string | null,
  position: number,
  hidden = false,
): ListViewRow {
  return {
    id,
    listId: LIST_ID,
    builtIn,
    basedOn: null,
    name,
    hidden,
    chips: hidden ? null : [],
    position,
    layout: null,
  };
}
