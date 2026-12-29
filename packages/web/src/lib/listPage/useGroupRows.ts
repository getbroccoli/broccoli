import { NetworkStatus } from "@apollo/client";
import { useEffect, useEffectEvent, useRef, useState } from "react";

/** How many rows a group shows at first, and how many more each "Show more" adds. */
const GROUP_PAGE_SIZE = 20;

/** The context of a grouped list's reads: a change during one needs a new one, not the answer already on its way. */
export const FRESH_READ = { queryDeduplication: false };

/** One page of a group's rows. */
export type GroupPage<Row> = { rows: Row[]; endCursor: string | null; hasNextPage: boolean };

/** A group's loaded rows, and whether more of them are loading or failed to load. */
export type GroupRows<Row> = GroupPage<Row> & { loading: boolean; failed: boolean };

/** The rows read for the shown query; `epoch` counts how often they became out of date. */
export type LoadedGroups<Row> = {
  queryKey: string;
  epoch: number;
  /** Each group's rows with the epoch they were read in; older ones show until their next read. */
  byGroup: Map<string, GroupRows<Row> & { epoch: number }>;
};

/** A grouped list, whose counts and rows `useGroupRows` keeps in step. */
type GroupedList<Row> = {
  rowId: (row: Row) => string;
  queryKey: string;
  /** The query that counts the groups; null while the list does not read them. */
  counts: { networkStatus: NetworkStatus; refetch: () => unknown } | null;
  /** The groups the list shows, in order; undefined while they load. */
  groupIds: readonly string[] | undefined;
  folded: readonly string[];
  /** Grows with every change that may have moved a row to another group. */
  revision: number;
  /** Reads one page of a group from the server; give its query FRESH_READ as context. */
  readPage: (
    groupId: string,
    page: { first: number; after: string | null },
  ) => Promise<{
    rows: Row[];
    pageInfo: { endCursor?: string | null; hasNextPage: boolean };
  }>;
};

/** Makes every group read again: the same query's rows stay on screen meanwhile, another's go. */
export function outdated<Row>(current: LoadedGroups<Row>, queryKey: string): LoadedGroups<Row> {
  return {
    queryKey,
    epoch: current.epoch + 1,
    byGroup:
      current.queryKey === queryKey
        ? current.byGroup
        : new Map<string, GroupRows<Row> & { epoch: number }>(),
  };
}

/** What the counts were read for: the revision of the rows, and whether a read is underway. */
export type CountsRead = { refetching: boolean; revision: number };

/** Whether the counts started to read again, or a change arrived while they were. */
export function countsReadAgain(previous: CountsRead, next: CountsRead): boolean {
  return next.refetching && (!previous.refetching || previous.revision !== next.revision);
}

/** The open groups with no rows yet, or only out-of-date ones. */
export function groupsToRead(
  { byGroup, epoch }: LoadedGroups<unknown>,
  groupIds: readonly string[],
  folded: readonly string[],
): string[] {
  return groupIds.filter((id) => byGroup.get(id)?.epoch !== epoch && !folded.includes(id));
}

/** Appends overlapping group pages once and stops at a stalled cursor. */
export function appendGroupRows<Row>(
  previous: GroupPage<Row>,
  next: GroupPage<Row>,
  rowId: (row: Row) => string,
): GroupPage<Row> {
  const rows = new Map(previous.rows.map((row) => [rowId(row), row]));
  for (const row of next.rows) rows.set(rowId(row), row);
  const advanced = rows.size > previous.rows.length && next.endCursor !== previous.endCursor;
  return {
    ...next,
    rows: [...rows.values()],
    hasNextPage: advanced && next.hasNextPage && !!next.endCursor,
  };
}

/** Reads a group from its first page until it holds `count` rows again, so "Show more" stays applied. */
export async function readFirstRows<Row>(
  readPage: (after: string | null) => Promise<GroupPage<Row>>,
  count: number,
  rowId: (row: Row) => string,
): Promise<GroupPage<Row>> {
  let page = await readPage(null);
  while (page.rows.length < count && page.hasNextPage) {
    const next = await readPage(page.endCursor);
    page = appendGroupRows(page, next, rowId);
  }
  return page;
}

/**
 * The loaded groups with one group's rows set, unless they became out of date meanwhile: a late
 * answer never replaces newer rows.
 */
export function withGroupRows<Row>(
  current: LoadedGroups<Row>,
  readFor: Pick<LoadedGroups<Row>, "queryKey" | "epoch">,
  groupId: string,
  rows: GroupRows<Row>,
): LoadedGroups<Row> {
  if (readFor.queryKey !== current.queryKey || readFor.epoch !== current.epoch) return current;
  return {
    ...current,
    byGroup: new Map(current.byGroup).set(groupId, { ...rows, epoch: current.epoch }),
  };
}

async function readGroupPage<Row>(
  readPage: GroupedList<Row>["readPage"],
  groupId: string,
  after: string | null,
): Promise<GroupPage<Row>> {
  const { rows, pageInfo } = await readPage(groupId, { first: GROUP_PAGE_SIZE, after });
  return {
    rows,
    endCursor: pageInfo.endCursor ?? null,
    hasNextPage: !!pageInfo.endCursor && rows.length > 0 && pageInfo.hasNextPage,
  };
}

/**
 * The rows of a grouped list's open groups, each read a page at a time; a folded group reads
 * nothing. A new `revision` reads the counts again, and every group reads again with the counts or
 * a changed `queryKey`; a query's rows stay on screen until its new ones arrive.
 */
export function useGroupRows<Row>({
  queryKey,
  rowId,
  counts,
  groupIds,
  folded,
  revision,
  readPage,
}: GroupedList<Row>) {
  useCountsRefetch(revision, () => void counts?.refetch());
  const refetching = counts?.networkStatus === NetworkStatus.refetch;
  const [shown, setLoaded] = useLoadedGroups<Row>(queryKey, { refetching, revision });
  const { byGroup } = shown;

  const load = (groupId: string, after: string | null) => {
    const previous = byGroup.get(groupId);
    const readFor = { queryKey, epoch: shown.epoch };
    const update = (rows: GroupRows<Row>) =>
      setLoaded((current) => withGroupRows(current, readFor, groupId, rows));
    const kept = previous ?? { rows: [], endCursor: null, hasNextPage: false };
    update({ ...kept, loading: true, failed: false });
    const read = (cursor: string | null) => readGroupPage(readPage, groupId, cursor);
    const reading = after ? read(after) : readFirstRows(read, kept.rows.length, rowId);
    reading
      .then((page) => {
        if (previous?.failed) console.info("Group page retry succeeded");
        update({
          ...(after ? appendGroupRows(kept, page, rowId) : page),
          loading: false,
          failed: false,
        });
      })
      // A retry starts where this read did, so out-of-date rows read again from the first page.
      .catch((error: unknown) => {
        console.error("Group page failed", error instanceof Error ? error.name : "Unknown");
        update({ ...kept, endCursor: after, loading: false, failed: true });
      });
  };

  const toLoad = groupsToRead(shown, groupIds ?? [], folded);
  const toLoadKey = toLoad.join("\n");
  const loadFirstRows = useEffectEvent(() => {
    for (const id of toLoad) load(id, null);
  });
  // Keyed by the groups to load, so a render that needs the same ones starts nothing new.
  useEffect(() => loadFirstRows(), [toLoadKey, shown.epoch]);

  return {
    rowsOf: (groupId: string) => byGroup.get(groupId),
    /** Reads the group's next page, or its first again after a failure. */
    showMore: (groupId: string) => load(groupId, byGroup.get(groupId)?.endCursor ?? null),
  };
}

/** Reads a grouped list's counts again when a change gives its rows a new revision. */
function useCountsRefetch(revision: number, refetch: () => void) {
  const countedAt = useRef(revision);
  const readAgain = useEffectEvent(refetch);
  useEffect(() => {
    if (countedAt.current === revision) return;
    countedAt.current = revision;
    readAgain();
  }, [revision]);
}

/** The loaded groups, out of date once the query changes or the counts start to read again. */
function useLoadedGroups<Row>(queryKey: string, counts: CountsRead) {
  const [loaded, setLoaded] = useState<LoadedGroups<Row>>({
    queryKey,
    epoch: 0,
    byGroup: new Map(),
  });
  const [seen, setSeen] = useState(counts);
  if (seen.refetching !== counts.refetching || seen.revision !== counts.revision) setSeen(counts);
  const isOutdated = loaded.queryKey !== queryKey || countsReadAgain(seen, counts);
  const shown = isOutdated ? outdated(loaded, queryKey) : loaded;
  if (isOutdated) setLoaded(shown);
  return [shown, setLoaded] as const;
}

/** A group's "Show more" under its rows: a retry after a failed read, none once all are loaded. */
export function groupMoreOf<Row>(
  count: number,
  rows: GroupRows<Row> | undefined,
  onShowMore: () => void,
) {
  if (!rows || (!rows.failed && !rows.hasNextPage)) return undefined;
  return {
    count: Math.min(GROUP_PAGE_SIZE, count - rows.rows.length),
    isLoading: rows.loading,
    failed: rows.failed,
    onShowMore,
  };
}
