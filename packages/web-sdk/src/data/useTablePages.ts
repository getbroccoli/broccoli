import type { MaybeMasked, OperationVariables } from "@apollo/client";
import type { useQuery } from "@apollo/client/react";
import { createContext, use, useEffect, useEffectEvent, useRef, useState } from "react";

import { appendPage, heldPage, nextCursor, type TablePage } from "./tablePages";

/** The host advances this on live record changes and reconnects. */
export const TableRevisionProvider = createContext(0);

type Pages<Row> = {
  key: string;
  first: unknown;
  refreshing: boolean;
  revision?: number;
  held?: TablePage<Row>;
  shown: TablePage<Row> | undefined;
  used: string[];
  status: "idle" | "loading" | "failed";
};

type TableQuery<Data, Variables extends OperationVariables> = Pick<
  useQuery.Result<Data, Variables, "complete" | "empty">,
  "client" | "observable" | "variables" | "loading" | "data" | "error"
>;

function readPage<Data, Variables extends OperationVariables>(
  query: TableQuery<Data, Variables>,
  after: string,
) {
  return query.client.query<Data, Variables>({
    query: query.observable.query,
    context: { queryDeduplication: false },
    variables: { ...query.variables, after },
    // Match uncached record projections. Other lists need normalised rows for bulk actions.
    fetchPolicy: query.observable.options.fetchPolicy === "no-cache" ? "no-cache" : "network-only",
  });
}

function usePageState<Row>(
  key: string,
  data: unknown,
  first: TablePage<Row> | undefined,
  refreshing: boolean,
  revision?: number,
) {
  const initial: Pages<Row> = {
    key,
    first: data,
    refreshing,
    revision,
    shown: first,
    used: [],
    status: "idle",
  };
  const [pages, setPages] = useState(initial);
  if (pages.key !== key) setPages(initial);
  else if (pages.first !== data || pages.refreshing !== refreshing || pages.revision !== revision) {
    setPages({ ...initial, held: heldPage(pages.held ?? pages.shown, first) });
  }
  return [pages, setPages] as const;
}

/** Adds cursor pages to a query's first result. A scope change starts over. A new revision refreshes loaded rows. */
export function useTablePages<Data, Variables extends OperationVariables, Row>(
  query: TableQuery<Data, Variables>,
  pageOf: (data: MaybeMasked<Data>) => TablePage<Row> | null | undefined,
  rowId: (row: Row) => string,
  { scope, revision }: { scope?: string; revision?: number } = {},
) {
  const first = query.data ? (pageOf(query.data) ?? undefined) : undefined;
  const key = JSON.stringify([query.variables, scope]);
  const live = use(TableRevisionProvider);
  const [pages, setPages] = usePageState(key, query.data, first, query.loading, revision ?? live);
  const pending = useRef<Pages<Row> | null>(null);
  const { shown, used, status } = pages;
  const after = shown && nextCursor(shown, used);
  const load = async () => {
    if (!shown || !after || pending.current === pages || status === "loading") return;
    pending.current = pages;
    const reading = { ...pages, shown, after, status: "loading" as const };
    setPages(reading);
    try {
      const result = await readPage(query, after);
      const next = result.data && pageOf(result.data);
      if (!next) throw new Error("Missing table page");
      const loaded = appendRows(reading, next, rowId);
      setPages((current) => (current === reading ? loaded : current));
      if (status === "failed")
        console.info("Table page retry succeeded", query.observable.queryName);
    } catch (error) {
      console.error(
        "Table page failed",
        query.observable.queryName,
        error instanceof Error ? error.name : "Unknown",
      );
      setPages((current) => (current === reading ? { ...pages, status: "failed" } : current));
    }
  };
  const restore = useEffectEvent(load);
  useEffect(() => {
    if (pages.held && status === "idle" && !query.loading && !query.error) void restore();
  }, [pages, status, query.loading, query.error]);
  return {
    connection: pages.held ?? shown,
    more:
      after && !query.error
        ? {
            isLoading: query.loading || status === "loading" || (!!pages.held && status === "idle"),
            failed: status === "failed",
            onShowMore: () => void load(),
          }
        : undefined,
  };
}

function appendRows<Row>(
  reading: Pages<Row> & { shown: TablePage<Row>; after: string },
  next: TablePage<Row>,
  rowId: (row: Row) => string,
): Pages<Row> {
  const { shown, after, used } = reading;
  const merged = appendPage(shown, next, rowId);
  const cursors = [...used, after];
  if (merged.edges.length === shown.edges.length || !nextCursor(next, cursors)) {
    merged.pageInfo = { ...merged.pageInfo, hasNextPage: false };
  }
  return {
    ...reading,
    held: heldPage(reading.held, merged),
    shown: merged,
    used: cursors,
    status: "idle",
  };
}
