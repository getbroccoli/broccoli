import { useEffect, useRef, useState } from "react";

import type { YourAgentActivityQuery } from "@/__generated__/graphql";

import { agentActivityAnnouncement } from "../agentActivityLabel";
import type { ActivityArrival } from "./AgentActivityList";

/** How long a new answered row keeps its tint. */
const TINT_MS = 1_200;
const NO_FRESH: ReadonlyMap<string, number> = new Map();

type Announcement = { id: number; text: string };

/** What a live activity refresh announced, tinted and counted for the scrolled-down pill. */
export interface LiveActivity {
  /** New answered call ids mapped to the arrival batch that brought them. */
  freshCalls: ReadonlyMap<string, number>;
  arrival: ActivityArrival | null;
  announcement: Announcement | null;
}

/** Tracks calls added by live activity refetches, one goodie batch per refresh. */
export function useAgentActivityLive(data: YourAgentActivityQuery | undefined): LiveActivity {
  const [freshCalls, setFreshCalls] = useState<ReadonlyMap<string, number>>(NO_FRESH);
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
      setFreshCalls(
        (current) => new Map([...current, ...answeredIds.map((id) => [id, currentBatch] as const)]),
      );
    }
    setAnnouncement({ id: currentBatch, text: agentActivityAnnouncement(added.length) });
    setArrival({ id: currentBatch, callIds: added.map(({ id }) => id) });
  }, [data]);

  useEffect(() => {
    if (freshCalls.size === 0) return;
    const timer = window.setTimeout(() => setFreshCalls(NO_FRESH), TINT_MS);
    return () => window.clearTimeout(timer);
  }, [freshCalls]);

  return { freshCalls, arrival, announcement };
}
