import { useQuery } from "@apollo/client/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { OrgChartPeopleDocument, type OrgChartPeopleQuery } from "@/__generated__/graphql";

/** A person as the chart reads them, from its own unfiltered query. */
export type OrgChartPerson = OrgChartPeopleQuery["employees"]["edges"][number]["node"];

/** The chart's read: every readable person, once every page of the current run succeeded. */
export type OrgChartPeopleLoad = {
  people: OrgChartPerson[];
  status: "loading" | "ready" | "failed";
  /** Starts again from the first page, ignoring any page still in flight. */
  retry: () => void;
};

/** The largest page the employees connection takes, so a large company pages rather than stalls. */
const CHART_PAGE_SIZE = 10000;

/** Keeps each chart run separate, so a new open or Retry never joins an earlier request. */
const CHART_QUERY_CONTEXT = { queryDeduplication: false };

type LoadStatus = OrgChartPeopleLoad["status"];

/** A run number in a ref, moved on by a retry or a close so an earlier run's page changes nothing. */
type LoadRun = { current: number };

type FetchPage = (after: string, run: number) => Promise<OrgChartPeopleQuery["employees"] | null>;

/**
 * Reads everyone the caller may see for the chart, page after page, and says ready only once the
 * terminal page succeeds. Records stay in Apollo; only the current run's progress is state.
 */
export function useOrgChartPeople(): OrgChartPeopleLoad {
  const [runStatus, setRunStatus] = useState<LoadStatus>("loading");
  const { data, error, fetchMore, refetch } = useQuery(OrgChartPeopleDocument, {
    variables: { first: CHART_PAGE_SIZE },
    fetchPolicy: "network-only",
    context: CHART_QUERY_CONTEXT,
  });
  const generationRef = useRef(0);
  const started = useRef(false);

  const fetchPage = useCallback<FetchPage>(
    (after, run) =>
      fetchMore({
        variables: { after },
        context: CHART_QUERY_CONTEXT,
        updateQuery: (current, { fetchMoreResult }) =>
          run === generationRef.current && fetchMoreResult
            ? appendPage(current, fetchMoreResult)
            : current,
      }).then((result) => result.data?.employees ?? null),
    [fetchMore],
  );
  const retry = useRetry(refetch, fetchPage, generationRef, setRunStatus);

  useEffect(() => {
    if (!data || started.current) return;
    started.current = true;
    void readPages(data.employees, ++generationRef.current, fetchPage, generationRef, setRunStatus);
  }, [data, fetchPage]);

  // Leaving the chart ends its run, so nothing still in flight can complete another open.
  useEffect(
    () => () => {
      generationRef.current += 1;
    },
    [],
  );

  const people = useMemo(() => peopleOf(data), [data]);
  // A refused or dropped first page is the load's failure, whichever request reported it.
  const status: LoadStatus = error ? "failed" : runStatus;
  return { people, status, retry };
}

/** Reads the terminal page before saying ready, and fails the run on any page it cannot read. */
async function readPages(
  firstPage: OrgChartPeopleQuery["employees"],
  run: number,
  fetchPage: FetchPage,
  generationRef: LoadRun,
  setStatus: (status: LoadStatus) => void,
): Promise<void> {
  const cursors = new Set<string>();
  let page = firstPage;
  try {
    while (page.pageInfo.hasNextPage) {
      const after = page.pageInfo.endCursor;
      // A stale or repeated cursor would page forever, so the run fails instead.
      if (!after || cursors.has(after)) throw new Error("The org chart paged nowhere.");
      cursors.add(after);
      const nextPage = await fetchPage(after, run);
      if (run !== generationRef.current) return;
      if (!nextPage) throw new Error("The org chart lost its page.");
      page = nextPage;
    }
    if (run === generationRef.current) setStatus("ready");
  } catch {
    if (run === generationRef.current) setStatus("failed");
  }
}

/** A Retry that starts from the first page and leaves any earlier run's page to be dropped. */
function useRetry(
  refetch: () => Promise<{ data?: OrgChartPeopleQuery }>,
  fetchPage: FetchPage,
  generationRef: LoadRun,
  setStatus: (status: LoadStatus) => void,
): () => void {
  return useCallback(() => {
    const run = ++generationRef.current;
    setStatus("loading");
    refetch().then(
      (result) => {
        if (run !== generationRef.current) return;
        if (!result.data) {
          setStatus("failed");
          return;
        }
        void readPages(result.data.employees, run, fetchPage, generationRef, setStatus);
      },
      () => {
        if (run === generationRef.current) setStatus("failed");
      },
    );
  }, [fetchPage, generationRef, refetch, setStatus]);
}

/** Keeps the first record for each id, so a repeated page never counts a person twice. */
function peopleOf(data: OrgChartPeopleQuery | undefined): OrgChartPerson[] {
  const people = new Map<string, OrgChartPerson>();
  for (const { node } of data?.employees.edges ?? []) {
    if (!people.has(node.id)) people.set(node.id, node);
  }
  return [...people.values()];
}

function appendPage(current: OrgChartPeopleQuery, next: OrgChartPeopleQuery): OrgChartPeopleQuery {
  return {
    ...next,
    employees: {
      ...next.employees,
      edges: [...current.employees.edges, ...next.employees.edges],
    },
  };
}
