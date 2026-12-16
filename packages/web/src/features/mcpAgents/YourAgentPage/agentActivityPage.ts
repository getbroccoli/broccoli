import { type AgentActivityCall, mergeAgentActivityCalls } from "./agentActivityRows";

/** Activity is kept for 30 days, matching the API's retention. */
export const ACTIVITY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** Live refreshes retain at most two pages of newest calls; older history stays behind Show older. */
export const ACTIVITY_MAX_RETAINED_CALLS = 100;

/**
 * Joins a refreshed newest page to retained calls. When the page no longer overlaps what was
 * retained, or retaining it would grow past `limit`, keep the new page alone and report it.
 */
export function mergeAgentActivityPage(
  page: readonly AgentActivityCall[],
  retained: readonly AgentActivityCall[],
  limit = Infinity,
): { calls: AgentActivityCall[]; overlaps: boolean } {
  if (retained.length === 0) return { calls: [...page], overlaps: true };
  if (page.length === 0) return { calls: [], overlaps: false };
  const retainedIds = new Set(retained.map(({ id }) => id));
  const overlaps = page.some(({ id }) => retainedIds.has(id));
  if (!overlaps) return { calls: [...page], overlaps: false };
  const calls = mergeAgentActivityCalls(page, retained);
  if (calls.length > limit) return { calls: [...page], overlaps: false };
  return { calls, overlaps: true };
}

/** Whether a call is within the last 30 days of `now`, matching the API's retention. */
export function isRecentAgentActivityCall(calledAt: string, now: Date): boolean {
  return new Date(calledAt).getTime() >= now.getTime() - ACTIVITY_RETENTION_MS;
}

/** Calls within the last 30 days of `now`, in their existing order. */
export function filterRecentAgentActivityCalls(
  calls: readonly AgentActivityCall[],
  now: Date,
): AgentActivityCall[] {
  return calls.filter(({ calledAt }) => isRecentAgentActivityCall(calledAt, now));
}

/** Whether the activity section shows; a tokens-only page hides it without tokens or token calls. */
export function agentActivityShowsSection({
  tokenOnly,
  hasTokens,
  calls,
}: {
  tokenOnly: boolean;
  hasTokens: boolean;
  calls: readonly AgentActivityCall[];
}): boolean {
  return !tokenOnly || hasTokens || calls.some(({ tokenName }) => tokenName !== null);
}
