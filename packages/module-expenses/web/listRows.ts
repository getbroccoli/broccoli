import { useQuery } from "@getbroccoli/web-sdk/data";
import { useState } from "react";

import { ExpenseClaimsByIdsDocument, ExpensesByIdsDocument } from "./__generated__/graphql";
import { RECEIPT_POLL_MS } from "./expenseText";
import { loadFailedNotice } from "./tableNotes";

/**
 * What the expenses' own cells show beside the shared list's fields, such as warnings. Ticked rows
 * stay read after they leave the screen, as an action still covers them.
 */
export function useExpenseRows(ticked: readonly string[] = []) {
  const [shown, onRowsShown] = useState<string[]>([]);
  const [poll, setPoll] = useState(false);
  const ids = idsToRead(shown, ticked);
  const { data, previousData, error, refetch } = useQuery(ExpensesByIdsDocument, {
    variables: { ids },
    skip: ids.length === 0,
    // The server prices unclaimed journeys again on each read, and a rate edit sends no nudge.
    fetchPolicy: "cache-and-network",
    pollInterval: poll ? RECEIPT_POLL_MS : 0,
  });
  const read = (data ?? previousData)?.expensesByIds;
  const reading = read?.some((row) => row.readingReceipt) ?? false;
  if (reading !== poll) setPoll(reading);
  return {
    rows: new Map(read?.map((row) => [row.id, row])),
    onRowsShown,
    notice: loadFailedNotice(read ? undefined : error, refetch),
  };
}

/** The same for claims, such as who each waits for. */
export function useClaimRows(ticked: readonly string[] = []) {
  const [shown, onRowsShown] = useState<string[]>([]);
  const ids = idsToRead(shown, ticked);
  const { data, previousData, error, refetch } = useQuery(ExpenseClaimsByIdsDocument, {
    variables: { ids },
    skip: ids.length === 0,
  });
  const read = (data ?? previousData)?.expenseClaimsByIds;
  return {
    rows: new Map(read?.map((row) => [row.id, row])),
    onRowsShown,
    notice: loadFailedNotice(read ? undefined : error, refetch),
  };
}

/** The ticked rows an action can still take: one claimed, paid or gone since it was ticked is left out. */
export function stillPicked<Row>(
  ticked: readonly string[],
  rows: ReadonlyMap<string, Row>,
  canPick: (row: Row) => boolean,
): Row[] {
  return ticked.flatMap((id) => rows.get(id) ?? []).filter(canPick);
}

/**
 * The ticked rows and the ones shown last, as many as one read answers; rows further up then show the
 * list's plain fields. Sorted, so ticking a row on screen reads nothing again.
 */
export function idsToRead(shown: readonly string[], ticked: readonly string[]): string[] {
  return [...new Set([...ticked, ...[...shown].reverse()])].slice(0, MAX_READ).sort();
}

const MAX_READ = 1_000;
