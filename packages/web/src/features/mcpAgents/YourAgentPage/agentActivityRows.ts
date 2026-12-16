import type { AgentActivityOutcome } from "@/__generated__/graphql";

import { agentActivityCaller, agentActivityLabel } from "../agentActivityLabel";

/** One recorded call of a person's agent, as the activity queries return it. */
export type AgentActivityCall = {
  id: string;
  clientName: string | null;
  tokenName: string | null;
  tool: string;
  outcome: AgentActivityOutcome;
  readOnly: boolean;
  resultCount: number | null;
  calledAt: string;
};

/** One row of the list: a single call, or a run of identical answered calls from one caller. */
export type AgentActivityRow = {
  id: string;
  calls: AgentActivityCall[];
  outcome: AgentActivityOutcome;
  readOnly: boolean;
  title: string;
  caller: { key: string; label: string };
};

/** A row with the stable render key the list uses across live and older-page updates. */
export type KeyedAgentActivityRow = AgentActivityRow & { key: string };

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
      readOnly: call.readOnly,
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
  const candidates = rows.map((row) => {
    const keys = row.calls
      .map(({ id }) => keyByCallId.get(id))
      .filter((key): key is string => key !== undefined);
    return keys.includes(row.id) ? row.id : keys[0];
  });
  const owners = new Map<string, number>();
  candidates.forEach((key, index) => {
    if (!key) return;
    const owner = owners.get(key);
    if (owner === undefined || rows[index]?.id === key) owners.set(key, index);
  });
  const used = new Set<string>();
  const assigned = rows.map((row, index) => {
    const key = candidates[index];
    if (key === undefined || owners.get(key) !== index || used.has(key)) return undefined;
    used.add(key);
    return key;
  });
  return rows.map((row, index) => {
    let key = assigned[index];
    if (key === undefined) {
      key = row.id;
      if (used.has(key)) key = row.calls.map(({ id }) => id).find((id) => !used.has(id));
      if (key === undefined || used.has(key)) key = `${row.id}#${index}`;
      while (used.has(key)) key = `${key}#${index}`;
      used.add(key);
    }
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
    first.resultCount === call.resultCount &&
    first.readOnly === call.readOnly
  );
}
