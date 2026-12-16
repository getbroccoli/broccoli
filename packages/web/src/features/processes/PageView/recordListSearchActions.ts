import type { ListSearch } from "./listQueryOf";

type SearchQuery = {
  view: string | null;
  columns: string[];
  sort?: { key: string; direction: "asc" | "desc" };
  group?: { name: string };
  filterFreeView?: string;
};

type Input = {
  setAfter: (next: string | null) => void;
  changeSearch: (patch: ListSearch) => void;
};

/** Clears the word search, or keeps it and removes the view's filters through a filter-free view. */
export function recordListSearchActions(query: SearchQuery, { setAfter, changeSearch }: Input) {
  const clear = () => {
    setAfter(null);
    changeSearch({ q: undefined });
  };
  const showAll = () => {
    setAfter(null);
    const freeView = query.filterFreeView;
    if (freeView === undefined) {
      changeSearch({ chips: [], filter: undefined });
      return;
    }
    const keepLayout =
      freeView === query.view
        ? {}
        : {
            sort: query.sort
              ? `${query.sort.direction === "desc" ? "-" : ""}${query.sort.key}`
              : undefined,
            columns: query.columns,
            group: query.group?.name,
          };
    changeSearch({ view: freeView, chips: undefined, filter: undefined, ...keepLayout });
  };
  return { clear, showAll };
}
