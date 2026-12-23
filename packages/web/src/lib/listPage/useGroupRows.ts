import { useEffect, useState } from "react";

/** How many rows a group shows at first, and how many more each "Show more" adds. */
export const GROUP_PAGE_SIZE = 20;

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

/** The open groups with no rows yet, or only out-of-date ones. */
export function groupsToRead(
  { byGroup, epoch }: LoadedGroups<unknown>,
  groupIds: readonly string[],
  folded: readonly string[],
): string[] {
  return groupIds.filter((id) => byGroup.get(id)?.epoch !== epoch && !folded.includes(id));
}

/** Reads a group from its first page until it holds `count` rows again, so "Show more" stays applied. */
export async function readFirstRows<Row>(
  readPage: (after: string | null) => Promise<GroupPage<Row>>,
  count: number,
): Promise<GroupPage<Row>> {
  let page = await readPage(null);
  while (page.rows.length < count && page.hasNextPage) {
    const next = await readPage(page.endCursor);
    page = { ...next, rows: [...page.rows, ...next.rows] };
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

/**
 * The rows of a grouped list's open groups, each read a page of GROUP_PAGE_SIZE at a time; a
 * folded group reads nothing. Every group reads again when `queryKey` changes or the counts are read
 * again, which keeps the rows on screen until the new ones arrive.
 */
export function useGroupRows<Row>({
  queryKey,
  groupIds,
  folded,
  refetching,
  readPage,
}: {
  queryKey: string;
  /** The groups the list shows, in order; undefined while they load. */
  groupIds: readonly string[] | undefined;
  folded: readonly string[];
  /** Whether the counts are being read again, which reads every open group's rows again too. */
  refetching: boolean;
  readPage: (groupId: string, after: string | null) => Promise<GroupPage<Row>>;
}) {
  const [shown, setLoaded] = useLoadedGroups<Row>(queryKey, refetching);
  const { byGroup } = shown;

  const load = (groupId: string, after: string | null) => {
    const previous = byGroup.get(groupId);
    const readFor = { queryKey, epoch: shown.epoch };
    const update = (rows: GroupRows<Row>) =>
      setLoaded((current) => withGroupRows(current, readFor, groupId, rows));
    const kept = previous ?? { rows: [], endCursor: null, hasNextPage: false };
    update({ ...kept, loading: true, failed: false });
    const read = after
      ? readPage(groupId, after)
      : readFirstRows((cursor) => readPage(groupId, cursor), kept.rows.length);
    read
      .then((page) =>
        update({
          ...page,
          rows: after ? [...kept.rows, ...page.rows] : page.rows,
          loading: false,
          failed: false,
        }),
      )
      // A retry starts where this read did, so out-of-date rows read again from the first page.
      .catch(() => update({ ...kept, endCursor: after, loading: false, failed: true }));
  };

  const toLoad = groupsToRead(shown, groupIds ?? [], folded);
  const toLoadKey = toLoad.join("\n");
  useEffect(() => {
    for (const id of toLoad) load(id, null);
    // Keyed by the groups to load, so a render that needs the same ones starts nothing new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toLoadKey, shown.epoch]);

  return {
    rowsOf: (groupId: string) => byGroup.get(groupId),
    /** Reads the group's next page, or its first again after a failure. */
    showMore: (groupId: string) => load(groupId, byGroup.get(groupId)?.endCursor ?? null),
  };
}

/** The loaded groups, out of date once the query changes or the counts start to read again. */
function useLoadedGroups<Row>(queryKey: string, refetching: boolean) {
  const [loaded, setLoaded] = useState<LoadedGroups<Row>>({
    queryKey,
    epoch: 0,
    byGroup: new Map(),
  });
  const [wasRefetching, setWasRefetching] = useState(refetching);
  if (refetching !== wasRefetching) setWasRefetching(refetching);
  const isOutdated = loaded.queryKey !== queryKey || (refetching && !wasRefetching);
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
