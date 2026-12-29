import { useReactiveVar } from "@apollo/client/react";
import type { BulkSelectAll } from "@getbroccoli/web-sdk/ui";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { recordListsRevision } from "@/apollo";

/** The most rows one "Select all" takes: as many as one bulk change accepts. */
export const SELECT_ALL_MAX = 500;

type Props = {
  /** True while every row on screen is selected and the list matches more. */
  offered: boolean;
  /** Reads the ids of the first `limit` rows the list matches; a new one for each query, so one query's ids never select another's rows. */
  readIds: (limit: number) => Promise<string[]>;
  selectedIds: ReadonlySet<string>;
  select: (ids: ReadonlySet<string>) => void;
};

/**
 * "Select all N" for a list that matches more rows than it shows: once offered, reads the ids of
 * up to one more than SELECT_ALL_MAX matching rows, so N is known or the click takes the first 500.
 * A change to any record reads them again; the last ids stay offered until the new ones arrive, and
 * once all are selected, a row that leaves the list leaves the selection too.
 */
export function useSelectAll({
  offered,
  readIds,
  selectedIds,
  select,
}: Props): BulkSelectAll | undefined {
  const [read, setRead] = useState<{
    readIds: Props["readIds"];
    ids: string[];
    before: string[];
  }>();
  const current = read?.readIds === readIds ? read : undefined;
  const offer = current && selectAllOf(current.ids, offered, selectedIds, select);
  const reads = offered || Boolean(offer);
  const revision = useReactiveVar(recordListsRevision);
  // Each query reads its ids once a revision, even while the read is still under way.
  const asked = useRef<{ readIds: Props["readIds"]; revision: number }>(undefined);
  useEffect(() => {
    if (!reads) return;
    if (asked.current?.readIds === readIds && asked.current.revision === revision) return;
    const ask = { readIds, revision };
    asked.current = ask;
    readIds(SELECT_ALL_MAX + 1)
      // An older read that ends late never replaces the current one's.
      .then((ids) => {
        if (asked.current !== ask) return;
        setRead((last) => ({
          readIds,
          ids,
          before: last?.readIds === readIds ? last.ids : [],
        }));
      })
      // Without the ids the bar keeps to the rows on screen; the next query tries again.
      .catch(() => asked.current === ask && setRead(undefined));
  }, [reads, readIds, revision]);
  // Only new ids can show that a row left; ticking rows never does.
  const dropLeft = useEffectEvent(({ before, ids }: { before: string[]; ids: string[] }) => {
    const kept = withoutLeft(selectedIds, before, ids);
    if (kept) select(kept);
  });
  useEffect(() => {
    if (current) dropLeft(current);
  }, [current]);
  return offer;
}

/** The selection without the rows that left the list, when it was all of them; undefined when nothing changes. */
export function withoutLeft(
  selectedIds: ReadonlySet<string>,
  before: readonly string[],
  ids: readonly string[],
): ReadonlySet<string> | undefined {
  // A longer list is read only in part, so a row missing from it may still be listed.
  if (ids.length > SELECT_ALL_MAX) return undefined;
  if (!before.length || !isAllOf(before.slice(0, SELECT_ALL_MAX), selectedIds)) return undefined;
  const listed = new Set(ids);
  const kept = new Set([...selectedIds].filter((id) => listed.has(id)));
  return kept.size < selectedIds.size ? kept : undefined;
}

function isAllOf(ids: readonly string[], selectedIds: ReadonlySet<string>): boolean {
  return ids.length === selectedIds.size && ids.every((id) => selectedIds.has(id));
}

/** The bar's offer from the matching ids: shown while offered, and once they are the selection. */
export function selectAllOf(
  ids: readonly string[],
  offered: boolean,
  selectedIds: ReadonlySet<string>,
  select: (ids: ReadonlySet<string>) => void,
): BulkSelectAll | undefined {
  const picked = ids.slice(0, SELECT_ALL_MAX);
  const isSelected = isAllOf(picked, selectedIds);
  if (!offered && !isSelected) return undefined;
  return {
    count: picked.length,
    capped: ids.length > SELECT_ALL_MAX,
    isSelected,
    onSelect: () => select(new Set(picked)),
  };
}
