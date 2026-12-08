import { useEffect, useState } from "react";

import { readReview, requiresReviewReopen, type SandboxPeoplePage } from "./reviewApi";

export function useReviewPeople(endpoint: string) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState<SandboxPeoplePage>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"REOPEN" | "RETRY" | null>(null);
  const [cursor, setCursor] = useState<{ after: string; revision?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    const params = new URLSearchParams(cursor ? { search, after: cursor.after } : { search });
    const timer = window.setTimeout(
      () => {
        void readReview<SandboxPeoplePage>(
          `${endpoint}?${params}`,
          AbortSignal.any([request.signal, AbortSignal.timeout(22_000)]),
        ).then(
          (result) => {
            if (request.signal.aborted) return;
            if (cursor && cursor.revision !== result.revision) {
              setPage(undefined);
              setCursor(null);
              return;
            }
            setPage((previous) => ({
              ...result,
              people: cursor && previous ? [...previous.people, ...result.people] : result.people,
              nextAfter: result.nextAfter === cursor?.after ? null : result.nextAfter,
            }));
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
  }, [endpoint, search, cursor, attempt]);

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
