export type TablePage<Row> = {
  edges: { node: Row }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

export function nextCursor(page: TablePage<unknown>, used: readonly string[]) {
  const { hasNextPage, endCursor } = page.pageInfo;
  return page.edges.length && hasNextPage && endCursor && !used.includes(endCursor)
    ? endCursor
    : undefined;
}

export function appendPage<Row>(
  previous: TablePage<Row>,
  next: TablePage<Row>,
  rowId: (row: Row) => string,
): TablePage<Row> {
  const seen = new Set(previous.edges.map(({ node }) => rowId(node)));
  const added = next.edges.filter(({ node }) => {
    const id = rowId(node);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return { edges: [...previous.edges, ...added], pageInfo: next.pageInfo };
}

/** Keep the previous rows on screen while the same list refreshes its loaded range. */
export function heldPage<Row>(
  previous: TablePage<Row> | undefined,
  refreshed: TablePage<Row> | undefined,
) {
  return previous &&
    refreshed &&
    nextCursor(refreshed, []) &&
    refreshed.edges.length < previous.edges.length
    ? previous
    : undefined;
}
