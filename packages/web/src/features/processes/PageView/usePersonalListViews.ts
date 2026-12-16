import { useEffect } from "react";
import type { RecordListProps } from "@getbroccoli/web-sdk/pages";
import type { FilterChip, FilterField } from "@getbroccoli/web-sdk/ui";

import { type ListField } from "./listField";
import type { ListSearch } from "./listQueryOf";
import { useListViewActions } from "./useListViewActions";
import { useListViewChipAutosave } from "./useListViewChipAutosave";
import { useListViewForm } from "./useListViewForm";
import { useListViewNavigation } from "./useListViewNavigation";
import { useListViewState } from "./useListViewState";
import {
  canDeleteListView,
  canRestoreBuiltInListViews,
  splitListViewTabs,
} from "./personalListViews";

export type { FormAnchor, ListViewFormState } from "./useListViewForm";

type Input = {
  props: RecordListProps;
  fields: readonly ListField[];
  chipFields: readonly FilterField[];
  search: ListSearch;
  changeSearch: (patch: ListSearch) => void;
  listId: string;
};

/** The account and browser state of a list's personal saved views. */
export function usePersonalListViews({
  props,
  fields,
  chipFields,
  search,
  changeSearch: navigate,
  listId,
}: Input) {
  const state = useListViewState({ props, fields, chipFields, search, listId });
  const chips = useListViewChipAutosave(
    state.enabled,
    state.listId,
    state.openTab,
    state.cache,
    state.refetchViews,
  );
  const { flush, schedule, cancelAndSettle: beforeWrite, pause: pauseAutosave } = chips;
  const navigation = useListViewNavigation({ ...state, navigate });
  const form = useListViewForm({
    ...state,
    declaredNames: state.declared.map(({ name }) => name),
    navigate,
    beforeWrite,
    pauseAutosave,
  });
  const actions = useListViewActions({
    ...state,
    chipFields,
    navigate,
    beforeWrite,
    pauseAutosave,
  });
  useEffect(() => () => flush(), [state.identity, flush]);
  const split = splitListViewTabs(state.tabs);
  return {
    enabled: state.enabled,
    tabs: state.tabs,
    openTab: state.openTab,
    shownTabs: split.shown,
    moreTabs: split.more,
    canDelete: canDeleteListView(state.tabs),
    canRestore: canRestoreBuiltInListViews(state.rows),
    query: state.query,
    viewsPending: state.viewsPending,
    browserRevision: state.browser.revision,
    setChips: (next: FilterChip[]) => {
      navigate({ chips: next });
      schedule(next);
    },
    ...navigation,
    ...form,
    ...actions,
  };
}
