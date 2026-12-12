import { useEffect, useState } from "react";

import { readReview, requiresReviewReopen, type SandboxPeoplePage } from "./reviewApi";

type Cursor = { after: string; revision?: string };

export function useReviewPeople(endpoint: string, profileKey?: string) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState<SandboxPeoplePage>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"REOPEN" | "RETRY" | null>(null);
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [lastProfileKey, setLastProfileKey] = useState(profileKey);

  if (lastProfileKey !== profileKey) {
    setLastProfileKey(profileKey);
    setCursor(null);
    setPage(undefined);
    setLoading(true);
    setError(null);
  }

  useEffect(() => {
    const request = new AbortController();
    const timer = window.setTimeout(
      () => {
        void readPeople(endpoint, search, cursor, request.signal).then(
          (result) => {
            if (request.signal.aborted) return;
            if (cursor && cursor.revision !== result.revision) {
              setPage(undefined);
              setCursor(null);
              return;
            }
            setPage((previous) => acceptPage(result, cursor, previous));
            setLoading(false);
          },
          (failure: unknown) => {
            if (request.signal.aborted) return;
            setError(requiresReviewReopen(failure) ? "REOPEN" : "RETRY");
            setLoading(false);
          },
        );
      },
      search && !cursor ? 150 : 0,
    );
    request.signal.addEventListener("abort", () => window.clearTimeout(timer), { once: true });
    return () => request.abort();
  }, [endpoint, search, cursor, attempt, profileKey]);

  return {
    search,
    page,
    loading,
    error,
    query: (value: string) => {
      if (value === search) return;
      setLoading(true);
      setError(null);
      setCursor(null);
      setSearch(value);
    },
    next: () => {
      if (!page?.nextAfter) return;
      setLoading(true);
      setError(null);
      setCursor({ after: page.nextAfter, revision: page.revision });
    },
    retry: () => {
      setLoading(true);
      setError(null);
      setAttempt(attempt + 1);
    },
  };
}

function readPeople(endpoint: string, search: string, cursor: Cursor | null, signal: AbortSignal) {
  const params = new URLSearchParams(cursor ? { search, after: cursor.after } : { search });
  return readReview<SandboxPeoplePage>(
    `${endpoint}?${params}`,
    AbortSignal.any([signal, AbortSignal.timeout(22_000)]),
  );
}

function acceptPage(
  result: SandboxPeoplePage,
  cursor: Cursor | null,
  previous?: SandboxPeoplePage,
) {
  return {
    ...result,
    people: cursor && previous ? [...previous.people, ...result.people] : result.people,
    nextAfter: result.nextAfter === cursor?.after ? null : result.nextAfter,
  };
}
