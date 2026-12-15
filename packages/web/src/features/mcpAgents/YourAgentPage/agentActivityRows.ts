import type { AgentActivityOutcome } from "@/__generated__/graphql";

import { agentActivityCaller, agentActivityLabel } from "../agentActivityLabel";

/** One recorded call of a person's agent, as the activity queries return it. */
export type AgentActivityCall = {
  id: string;
  clientName: string | null;
  tokenName: string | null;
  tool: string;
  outcome: AgentActivityOutcome;
  resultCount: number | null;
  calledAt: string;
};

/** One row of the list: a single call, or a run of identical answered calls from one caller. */
export type AgentActivityRow = {
  id: string;
  calls: AgentActivityCall[];
  outcome: AgentActivityOutcome;
  title: string;
  caller: { key: string; label: string };
};

/** A row with the stable render key the list uses across live and older-page updates. */
export type KeyedAgentActivityRow = AgentActivityRow & { key: string };

/** Activity is kept for 30 days, matching the API's retention. */
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Builds the visible rows newest first. Only consecutive answered calls from the same caller for
 * the same tool and result count group together; refused and failed calls always stay single.
 */
export function groupAgentActivity(
  calls: readonly AgentActivityCall[],
  personName: string,
): AgentActivityRow[] {
  const rows: AgentActivityRow[] = [];
  for (const call of calls) {
    const previous = rows.at(-1);
    const caller = agentActivityCaller(call, personName);
    if (previous && groupsWith(previous, call, caller.key)) {
      previous.calls.push(call);
      continue;
    }
    rows.push({
      id: call.id,
      calls: [call],
      outcome: call.outcome,
      title: agentActivityLabel(call),
      caller,
    });
  }
  return rows;
}

/** Joins loaded call lists in order, dropping repeated ids and keeping the first occurrence. */
export function mergeAgentActivityCalls(
  ...lists: readonly (readonly AgentActivityCall[])[]
): AgentActivityCall[] {
  const seen = new Set<string>();
  const merged: AgentActivityCall[] = [];
  for (const list of lists) {
    for (const call of list) {
      if (seen.has(call.id)) continue;
      seen.add(call.id);
      merged.push(call);
    }
  }
  return merged;
}

/**
 * Joins a refreshed newest page to retained calls. When the page no longer overlaps what was
 * retained, the two segments cannot be joined safely; keep the new page alone and report it.
 */
export function mergeAgentActivityPage(
  page: readonly AgentActivityCall[],
  retained: readonly AgentActivityCall[],
): { calls: AgentActivityCall[]; overlaps: boolean } {
  if (retained.length === 0) return { calls: [...page], overlaps: true };
  if (page.length === 0) return { calls: [], overlaps: false };
  const retainedIds = new Set(retained.map(({ id }) => id));
  const overlaps = page.some(({ id }) => retainedIds.has(id));
  return {
    calls: overlaps ? mergeAgentActivityCalls(page, retained) : [...page],
    overlaps,
  };
}

/** Calls within the last 30 days of `now`, in their existing order. */
export function filterRecentAgentActivityCalls(
  calls: readonly AgentActivityCall[],
  now: Date,
): AgentActivityCall[] {
  const cutoff = now.getTime() - RETENTION_MS;
  return calls.filter(({ calledAt }) => new Date(calledAt).getTime() >= cutoff);
}

/**
 * Keeps a row's render identity when it gains matching calls at either end or splits at a new
 * intervening row; keys otherwise start as the row's newest call id.
 */
export function keyAgentActivityRows(
  rows: readonly AgentActivityRow[],
  previous: readonly KeyedAgentActivityRow[],
): KeyedAgentActivityRow[] {
  const keyByCallId = new Map<string, string>();
  for (const row of previous) {
    for (const call of row.calls) keyByCallId.set(call.id, row.key);
  }
  const used = new Set<string>();
  return rows.map((row) => {
    const previousKey = row.calls
      .map(({ id }) => keyByCallId.get(id))
      .find((key) => key !== undefined && !used.has(key));
    const key = previousKey ?? row.id;
    used.add(key);
    return { ...row, key };
  });
}

function groupsWith(row: AgentActivityRow, call: AgentActivityCall, callerKey: string): boolean {
  const first = row.calls[0];
  if (!first || row.outcome !== "ANSWERED_BY_BROCCOLI" || call.outcome !== "ANSWERED_BY_BROCCOLI") {
    return false;
  }
  return (
    row.caller.key === callerKey &&
    first.tool === call.tool &&
    first.resultCount === call.resultCount
  );
}
