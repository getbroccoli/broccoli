import { expect, it } from "vitest";

import {
  type AgentActivityCall,
  filterRecentAgentActivityCalls,
  groupAgentActivity,
  keyAgentActivityRows,
  mergeAgentActivityCalls,
  mergeAgentActivityPage,
} from "./agentActivityRows";

const DAY_MS = 24 * 60 * 60 * 1000;

const call = (
  overrides: Partial<AgentActivityCall> & Pick<AgentActivityCall, "id">,
): AgentActivityCall => ({
  clientName: "Claude Code",
  tokenName: null,
  tool: "who_am_i",
  outcome: "ANSWERED_BY_BROCCOLI",
  resultCount: null,
  calledAt: "2026-12-15T17:00:00.000Z",
  ...overrides,
});

it("returns no rows without calls", () => {
  expect(groupAgentActivity([], "Sam")).toEqual([]);
});

it("groups consecutive answered calls with the same caller, tool and result count", () => {
  const newest = call({ id: "a2", calledAt: "2026-12-15T17:02:00.000Z" });
  const earlier = call({ id: "a1", calledAt: "2026-12-15T17:01:00.000Z" });

  const rows = groupAgentActivity([newest, earlier], "Sam");

  expect(rows).toEqual([
    {
      id: "a2",
      calls: [newest, earlier],
      outcome: "ANSWERED_BY_BROCCOLI",
      title: "Looked you up",
      caller: { key: "client:Claude Code", label: "Claude Code" },
    },
  ]);
});

it("keeps the plain action title and call count for a grouped row", () => {
  const newest = call({ id: "f2", tool: "find_people", resultCount: 3 });
  const earlier = call({ id: "f1", tool: "find_people", resultCount: 3 });

  const rows = groupAgentActivity([newest, earlier], "Sam");

  expect(rows).toHaveLength(1);
  expect(rows[0]?.title).toBe("Searched people · 3 found");
  expect(rows[0]?.calls).toHaveLength(2);
});

it("names a token caller from the first call", () => {
  const rows = groupAgentActivity(
    [call({ id: "t1", clientName: "Claude Code", tokenName: "Factory" })],
    "Sam",
  );

  expect(rows[0]?.caller).toEqual({ key: "token:Factory", label: "Sam via Factory" });
});

it("names an unnamed caller as your agent", () => {
  const rows = groupAgentActivity([call({ id: "u1", clientName: null, tokenName: null })], "Sam");

  expect(rows[0]?.caller).toEqual({ key: "client:", label: "Your agent" });
});

it("keeps consecutive refused calls as separate rows", () => {
  const newest = call({ id: "r2", outcome: "REFUSED_BY_BROCCOLI" });
  const earlier = call({ id: "r1", outcome: "REFUSED_BY_BROCCOLI" });

  const rows = groupAgentActivity([newest, earlier], "Sam");

  expect(rows.map((row) => row.id)).toEqual(["r2", "r1"]);
  expect(rows.map((row) => row.outcome)).toEqual(["REFUSED_BY_BROCCOLI", "REFUSED_BY_BROCCOLI"]);
  expect(rows.map((row) => row.calls.length)).toEqual([1, 1]);
});

it("keeps consecutive failed calls as separate rows", () => {
  const newest = call({ id: "f2", outcome: "FAILED_IN_BROCCOLI" });
  const earlier = call({ id: "f1", outcome: "FAILED_IN_BROCCOLI" });

  const rows = groupAgentActivity([newest, earlier], "Sam");

  expect(rows.map((row) => row.id)).toEqual(["f2", "f1"]);
  expect(rows.map((row) => row.outcome)).toEqual(["FAILED_IN_BROCCOLI", "FAILED_IN_BROCCOLI"]);
  expect(rows.map((row) => row.calls.length)).toEqual([1, 1]);
});

it("does not group an answered call with a refused call", () => {
  const answered = call({ id: "a1", outcome: "ANSWERED_BY_BROCCOLI" });
  const refused = call({ id: "r1", outcome: "REFUSED_BY_BROCCOLI" });

  const rows = groupAgentActivity([answered, refused], "Sam");

  expect(rows.map((row) => row.id)).toEqual(["a1", "r1"]);
});

it("does not group calls from different callers", () => {
  const connected = call({ id: "c2", clientName: "Claude Code", tokenName: null });
  const unnamed = call({ id: "u1", clientName: null, tokenName: null });

  const rows = groupAgentActivity([connected, unnamed], "Sam");

  expect(rows.map((row) => row.id)).toEqual(["c2", "u1"]);
});

it("does not group a token and a client with the same name", () => {
  const client = call({ id: "c1", clientName: "Factory", tokenName: null });
  const token = call({ id: "t1", clientName: null, tokenName: "Factory" });

  const rows = groupAgentActivity([client, token], "Sam");

  expect(rows.map((row) => row.id)).toEqual(["c1", "t1"]);
});

it("does not group calls of different tools", () => {
  const lookUp = call({ id: "w1", tool: "who_am_i" });
  const search = call({ id: "f1", tool: "find_people" });

  const rows = groupAgentActivity([lookUp, search], "Sam");

  expect(rows.map((row) => row.id)).toEqual(["w1", "f1"]);
  expect(rows.map((row) => row.title)).toEqual(["Looked you up", "Searched people"]);
});

it("does not group calls with different result counts", () => {
  const unknownCount = call({ id: "f2", tool: "find_people", resultCount: null });
  const threeFound = call({ id: "f1", tool: "find_people", resultCount: 3 });

  const rows = groupAgentActivity([unknownCount, threeFound], "Sam");

  expect(rows.map((row) => row.id)).toEqual(["f2", "f1"]);
});

it("keeps non-consecutive runs of the same call as separate rows", () => {
  const a2 = call({ id: "a2", calledAt: "2026-12-15T17:04:00.000Z" });
  const a1 = call({ id: "a1", calledAt: "2026-12-15T17:03:00.000Z" });
  const b = call({ id: "b1", tool: "find_people", calledAt: "2026-12-15T17:02:00.000Z" });
  const a0 = call({ id: "a0", calledAt: "2026-12-15T17:01:00.000Z" });

  const rows = groupAgentActivity([a2, a1, b, a0], "Sam");

  expect(rows.map((row) => row.id)).toEqual(["a2", "b1", "a0"]);
  expect(rows.map((row) => row.calls)).toEqual([[a2, a1], [b], [a0]]);
});

it("returns no calls without lists", () => {
  expect(mergeAgentActivityCalls()).toEqual([]);
});

it("concatenates call lists in the order given", () => {
  const first = call({ id: "a" });
  const second = call({ id: "b" });
  const third = call({ id: "c" });

  expect(mergeAgentActivityCalls([first, second], [third])).toEqual([first, second, third]);
});

it("keeps the first call when a later list repeats its id", () => {
  const first = call({ id: "a", calledAt: "2026-12-15T17:02:00.000Z" });
  const second = call({ id: "b", calledAt: "2026-12-15T17:01:00.000Z" });
  const repeated = call({ id: "a", calledAt: "2026-12-15T17:00:00.000Z" });
  const third = call({ id: "c", calledAt: "2026-12-15T16:59:00.000Z" });

  expect(mergeAgentActivityCalls([first, second], [repeated, third])).toEqual([
    first,
    second,
    third,
  ]);
});

it("keeps retained calls deduped and reports overlap when a page shares a call id", () => {
  const newest = call({ id: "a3", calledAt: "2026-12-15T17:03:00.000Z" });
  const repeated = call({ id: "a2", calledAt: "2026-12-15T17:02:00.000Z" });
  const retainedRepeated = call({ id: "a2", calledAt: "2026-12-15T17:01:00.000Z" });
  const older = call({ id: "a1", calledAt: "2026-12-15T17:00:00.000Z" });

  expect(mergeAgentActivityPage([newest, repeated], [retainedRepeated, older])).toEqual({
    calls: [newest, repeated, older],
    overlaps: true,
  });
});

it("returns only the new page without overlap when pages share no call id", () => {
  const newest = call({ id: "a3" });
  const older = call({ id: "a1" });

  expect(mergeAgentActivityPage([newest], [older])).toEqual({
    calls: [newest],
    overlaps: false,
  });
});

it("returns the page with overlap when there is no retained history", () => {
  const first = call({ id: "a2" });
  const second = call({ id: "a1" });

  expect(mergeAgentActivityPage([first, second], [])).toEqual({
    calls: [first, second],
    overlaps: true,
  });
});

it("drops retained history without overlap when the new page is empty", () => {
  const retained = call({ id: "a1" });

  expect(mergeAgentActivityPage([], [retained])).toEqual({ calls: [], overlaps: false });
});

it("keeps a call 29 days old", () => {
  const now = new Date("2026-12-15T17:00:00.000Z");
  const recent = call({
    id: "recent",
    calledAt: new Date(now.getTime() - 29 * DAY_MS).toISOString(),
  });

  expect(filterRecentAgentActivityCalls([recent], now)).toEqual([recent]);
});

it("keeps a call exactly 30 days old", () => {
  const now = new Date("2026-12-15T17:00:00.000Z");
  const boundary = call({
    id: "boundary",
    calledAt: new Date(now.getTime() - 30 * DAY_MS).toISOString(),
  });

  expect(filterRecentAgentActivityCalls([boundary], now)).toEqual([boundary]);
});

it("drops a call 30 days and 1 ms old", () => {
  const now = new Date("2026-12-15T17:00:00.000Z");
  const expired = call({
    id: "expired",
    calledAt: new Date(now.getTime() - 30 * DAY_MS - 1).toISOString(),
  });

  expect(filterRecentAgentActivityCalls([expired], now)).toEqual([]);
});

it("preserves the order of mixed old and new calls", () => {
  const now = new Date("2026-12-15T17:00:00.000Z");
  const newest = call({
    id: "newest",
    calledAt: new Date(now.getTime() - 2 * DAY_MS).toISOString(),
  });
  const expired = call({
    id: "expired",
    calledAt: new Date(now.getTime() - 31 * DAY_MS).toISOString(),
  });
  const older = call({
    id: "older",
    calledAt: new Date(now.getTime() - 10 * DAY_MS).toISOString(),
  });

  expect(filterRecentAgentActivityCalls([newest, expired, older], now)).toEqual([newest, older]);
});

it("keeps a group key when an identical answered call arrives at the newest end", () => {
  const newest = call({ id: "a2", calledAt: "2026-12-15T17:02:00.000Z" });
  const older = call({ id: "a1", calledAt: "2026-12-15T17:01:00.000Z" });
  const previous = groupAgentActivity([newest, older], "Sam").map((row) => ({
    ...row,
    key: "group-key",
  }));
  const arrived = call({ id: "a3", calledAt: "2026-12-15T17:03:00.000Z" });
  const rows = groupAgentActivity([arrived, newest, older], "Sam");

  const keyed = keyAgentActivityRows(rows, previous);

  expect(keyed).toHaveLength(1);
  expect(keyed[0]?.key).toBe("group-key");
});

it("keeps a group key when an identical answered call arrives at the older end", () => {
  const newest = call({ id: "a2", calledAt: "2026-12-15T17:02:00.000Z" });
  const older = call({ id: "a1", calledAt: "2026-12-15T17:01:00.000Z" });
  const previous = groupAgentActivity([newest, older], "Sam").map((row) => ({
    ...row,
    key: "group-key",
  }));
  const arrived = call({ id: "a0", calledAt: "2026-12-15T17:00:00.000Z" });
  const rows = groupAgentActivity([newest, older, arrived], "Sam");

  const keyed = keyAgentActivityRows(rows, previous);

  expect(keyed).toHaveLength(1);
  expect(keyed[0]?.key).toBe("group-key");
});

it("gives a row with no previous calls its own id as key", () => {
  const previous = groupAgentActivity([call({ id: "old" })], "Sam").map((row) => ({
    ...row,
    key: "old-key",
  }));
  const rows = groupAgentActivity([call({ id: "fresh" })], "Sam");

  const keyed = keyAgentActivityRows(rows, previous);

  expect(keyed).toEqual(rows.map((row) => ({ ...row, key: row.id })));
});

it("keeps keys unique when previous keys are reused", () => {
  const newest = call({ id: "a2", calledAt: "2026-12-15T17:02:00.000Z" });
  const older = call({ id: "a1", calledAt: "2026-12-15T17:01:00.000Z" });
  const previous = groupAgentActivity([newest, older], "Sam").map((row) => ({
    ...row,
    key: "group-key",
  }));
  const refusal = call({
    id: "r1",
    outcome: "REFUSED_BY_BROCCOLI",
    calledAt: "2026-12-15T17:01:30.000Z",
  });
  const rows = groupAgentActivity([newest, refusal, older], "Sam");

  const keyed = keyAgentActivityRows(rows, previous);
  const keys = keyed.map((row) => row.key);

  expect(keys).toContain("group-key");
  expect(new Set(keys).size).toBe(keys.length);
});

it("keeps the same keys for unchanged rows", () => {
  const answered = call({ id: "a2", calledAt: "2026-12-15T17:02:00.000Z" });
  const refused = call({
    id: "r1",
    outcome: "REFUSED_BY_BROCCOLI",
    calledAt: "2026-12-15T17:01:00.000Z",
  });
  const rows = groupAgentActivity([answered, refused], "Sam");
  const previous = rows.map((row, index) => ({ ...row, key: `key-${index}` }));

  const keyed = keyAgentActivityRows(rows, previous);

  expect(keyed).toEqual(previous);
});
