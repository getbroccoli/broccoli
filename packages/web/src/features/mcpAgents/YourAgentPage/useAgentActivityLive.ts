import { useReactiveVar } from "@apollo/client/react";
import { useEffect, useReducer, useRef, useState } from "react";

import { agentActivityRevision } from "@/apollo";
import type { YourAgentActivityQuery } from "@/__generated__/graphql";

import { agentActivityAnnouncement } from "../agentActivityLabel";
import type { ActivityArrival } from "./AgentActivityList";
import { agentActivityNextTimeChange } from "./agentActivityTime";

/** How long a new answered row keeps its tint. */
const TINT_MS = 1_200;

type Announcement = { id: number; text: string };

type FreshBatch = { id: number; callIds: string[]; expiresAt: number };

/** Coalesces calls arriving during a card or list read, including the first load. */
export function useAgentActivityRefresh(loading: boolean, refetch: () => Promise<unknown>) {
  const revision = useReactiveVar(agentActivityRevision);
  const revisionSeen = useRef(revision);
  useEffect(() => {
    if (loading || revision === revisionSeen.current) return;
    revisionSeen.current = revision;
    void refetch().catch(() => undefined);
  }, [loading, refetch, revision]);
}

/** What a live activity refresh announced, tinted and counted for the scrolled-down pill. */
export interface LiveActivity {
  /** New answered call ids mapped to the arrival batch that brought them. */
  freshCalls: ReadonlyMap<string, number>;
  arrival: ActivityArrival | null;
  announcement: Announcement | null;
}

/** Tracks calls added by live activity refetches, one goodie batch per refresh. */
export function useAgentActivityLive(data: YourAgentActivityQuery | undefined): LiveActivity {
  const [freshBatches, setFreshBatches] = useState<readonly FreshBatch[]>([]);
  const [arrival, setArrival] = useState<ActivityArrival | null>(null);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const seenIds = useRef<Set<string> | null>(null);
  const batchId = useRef(0);

  useEffect(() => {
    if (!data) return;
    const latest = data.myAgentActivity.edges.map(({ node }) => node);
    const seen = seenIds.current;
    if (!seen) {
      seenIds.current = new Set(latest.map(({ id }) => id));
      return;
    }
    const added = latest.filter(({ id }) => !seen.has(id));
    if (added.length === 0) return;
    for (const { id } of added) seen.add(id);
    batchId.current += 1;
    const currentBatch = batchId.current;
    const answeredIds = added
      .filter(({ outcome }) => outcome === "ANSWERED_BY_BROCCOLI")
      .map(({ id }) => id);
    if (answeredIds.length > 0) {
      const now = Date.now();
      setFreshBatches((current) => [
        ...current.filter((batch) => batch.expiresAt > now),
        { id: currentBatch, callIds: answeredIds, expiresAt: now + TINT_MS },
      ]);
    }
    setAnnouncement({ id: currentBatch, text: agentActivityAnnouncement(added.length) });
    setArrival({ id: currentBatch, callIds: added.map(({ id }) => id) });
  }, [data]);

  useEffect(() => {
    const oldest = freshBatches[0];
    if (!oldest) return;
    const timer = window.setTimeout(
      () => setFreshBatches((current) => current.filter((batch) => batch.id !== oldest.id)),
      Math.max(0, oldest.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [freshBatches]);

  const freshCalls = new Map<string, number>();
  for (const batch of freshBatches) {
    for (const id of batch.callIds) freshCalls.set(id, batch.id);
  }

  return { freshCalls, arrival, announcement };
}

/** Refreshes activity times and the card when a call leaves the 30-day window. */
export function useAgentActivityClock(calls: readonly { calledAt: string }[], now: Date) {
  const [, refreshClock] = useReducer((count: number) => count + 1, 0);
  const nextTimeChange = agentActivityNextTimeChange(calls, now);

  useEffect(() => {
    if (nextTimeChange === null) return;
    const timer = window.setTimeout(refreshClock, Math.max(50, nextTimeChange + 50));
    return () => window.clearTimeout(timer);
  }, [nextTimeChange]);
}
