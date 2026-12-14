import { useEffect, useState } from "react";

/** How many rows a group shows at first, and how many more each "Show more" adds. */
export const GROUP_PAGE_SIZE = 20;

/** One page of a group's rows. */
export type GroupPage<Row> = { rows: Row[]; endCursor: string | null; hasNextPage: boolean };

/** A group's loaded rows, and whether more of them are loading or failed to load. */
export type GroupRows<Row> = GroupPage<Row> & { loading: boolean; failed: boolean };

/** The rows read for the shown query since the counts were last read; `epoch` counts the resets. */
export type LoadedGroups<Row> = {
  queryKey: string;
  epoch: number;
  byGroup: Map<string, GroupRows<Row>>;
};

/**
 * The loaded groups with one group's rows set, unless they were read before the last reset: a
 * late answer never replaces newer rows.
 */
export function withGroupRows<Row>(
  current: LoadedGroups<Row>,
  readFor: Pick<LoadedGroups<Row>, "queryKey" | "epoch">,
  groupId: string,
  rows: GroupRows<Row>,
): LoadedGroups<Row> {
  if (readFor.queryKey !== current.queryKey || readFor.epoch !== current.epoch) return current;
  return { ...current, byGroup: new Map(current.byGroup).set(groupId, rows) };
}

/**
 * The rows of a grouped list's open groups, each read a page of GROUP_PAGE_SIZE at a time; a
 * folded group reads nothing. Every group reads again when `queryKey` changes or the counts are read again.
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
  const [loaded, setLoaded] = useState<LoadedGroups<Row>>({
    queryKey,
    epoch: 0,
    byGroup: new Map(),
  });
  const [wasRefetching, setWasRefetching] = useState(refetching);
  if (refetching !== wasRefetching) setWasRefetching(refetching);
  if (loaded.queryKey !== queryKey || (refetching && !wasRefetching)) {
    setLoaded({ queryKey, epoch: loaded.epoch + 1, byGroup: new Map() });
  }
  const byGroup = loaded.queryKey === queryKey ? loaded.byGroup : new Map<string, GroupRows<Row>>();

  const load = (groupId: string, after: string | null) => {
    const previous = byGroup.get(groupId);
    const readFor = { queryKey, epoch: loaded.epoch };
    const update = (rows: GroupRows<Row>) =>
      setLoaded((current) => withGroupRows(current, readFor, groupId, rows));
    const kept = previous ?? { rows: [], endCursor: null, hasNextPage: false };
    update({ ...kept, loading: true, failed: false });
    readPage(groupId, after)
      .then((page) =>
        update({
          ...page,
          rows: after ? [...kept.rows, ...page.rows] : page.rows,
          loading: false,
          failed: false,
        }),
      )
      .catch(() => update({ ...kept, loading: false, failed: true }));
  };

  const toLoad = (groupIds ?? []).filter((id) => !byGroup.has(id) && !folded.includes(id));
  const toLoadKey = toLoad.join("\n");
  useEffect(() => {
    for (const id of toLoad) load(id, null);
    // Keyed by the groups to load, so a render that needs the same ones starts nothing new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toLoadKey, loaded.epoch]);

  return {
    rowsOf: (groupId: string) => byGroup.get(groupId),
    /** Reads the group's next page, or its first again after a failure. */
    showMore: (groupId: string) => load(groupId, byGroup.get(groupId)?.endCursor ?? null),
  };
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
