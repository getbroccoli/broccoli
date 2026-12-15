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
