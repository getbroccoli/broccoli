import { expect, it } from "vitest";

import {
  agentActivityShowsSection,
  filterRecentAgentActivityCalls,
  isRecentAgentActivityCall,
  mergeAgentActivityPage,
} from "./agentActivityPage";
import type { AgentActivityCall } from "./agentActivityRows";

const DAY_MS = 24 * 60 * 60 * 1000;

const call = (
  overrides: Partial<AgentActivityCall> & Pick<AgentActivityCall, "id">,
): AgentActivityCall => ({
  clientName: "Claude Code",
  tokenName: null,
  tool: "who_am_i",
  outcome: "ANSWERED_BY_BROCCOLI",
  resultCount: null,
  readOnly: false,
  calledAt: "2026-12-15T17:00:00.000Z",
  ...overrides,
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

it("resets retained history when the overlapping merge exceeds the limit", () => {
  const a3 = call({ id: "a3" });
  const a2 = call({ id: "a2" });
  const a1 = call({ id: "a1" });

  expect(mergeAgentActivityPage([a3, a2], [a2, a1], 2)).toEqual({
    calls: [a3, a2],
    overlaps: false,
  });
});

it("keeps retained history when the overlapping merge fits the limit", () => {
  const a3 = call({ id: "a3" });
  const a2 = call({ id: "a2" });
  const a1 = call({ id: "a1" });

  expect(mergeAgentActivityPage([a3, a2], [a2, a1], 3)).toEqual({
    calls: [a3, a2, a1],
    overlaps: true,
  });
});

it("reports a call 29 days old as recent", () => {
  const now = new Date("2026-12-15T17:00:00.000Z");
  const calledAt = new Date(now.getTime() - 29 * DAY_MS).toISOString();

  expect(isRecentAgentActivityCall(calledAt, now)).toBe(true);
});

it("reports a call exactly 30 days old as recent", () => {
  const now = new Date("2026-12-15T17:00:00.000Z");
  const calledAt = new Date(now.getTime() - 30 * DAY_MS).toISOString();

  expect(isRecentAgentActivityCall(calledAt, now)).toBe(true);
});

it("reports a call 30 days and 1 ms old as not recent", () => {
  const now = new Date("2026-12-15T17:00:00.000Z");
  const calledAt = new Date(now.getTime() - 30 * DAY_MS - 1).toISOString();

  expect(isRecentAgentActivityCall(calledAt, now)).toBe(false);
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

it("shows the section for a connected agent with no tokens and no calls", () => {
  expect(agentActivityShowsSection({ tokenOnly: false, hasTokens: false, calls: [] })).toBe(true);
});

it("shows the section on a tokens-only page with a token and no calls", () => {
  expect(agentActivityShowsSection({ tokenOnly: true, hasTokens: true, calls: [] })).toBe(true);
});

it("shows the section on a tokens-only page when a call carries a token name", () => {
  const tokened = call({ id: "tokened", tokenName: "Claude Code" });

  expect(agentActivityShowsSection({ tokenOnly: true, hasTokens: false, calls: [tokened] })).toBe(
    true,
  );
});

it("hides the section on a tokens-only page with no tokens and only non-token calls", () => {
  const nonToken = call({ id: "non-token", tokenName: null });

  expect(agentActivityShowsSection({ tokenOnly: true, hasTokens: false, calls: [nonToken] })).toBe(
    false,
  );
});
