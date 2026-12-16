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
  listViewMoveState,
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
  const { flush, schedule, cancelAndSettle, pause: pauseAutosave } = chips;
  const writeInput = { ...state, navigate, beforeWrite: cancelAndSettle, pauseAutosave };
  const navigation = useListViewNavigation({
    ...state,
    search,
    navigate,
    cancelPendingSaves: () => cancelAndSettle(),
  });
  const form = useListViewForm({
    ...writeInput,
    declaredNames: state.declared.map(({ name }) => name),
  });
  const actions = useListViewActions({ ...writeInput, chipFields });
  useEffect(() => () => flush(), [state.identity, flush]);
  const split = splitListViewTabs(state.tabs);
  return {
    enabled: state.enabled,
    tabs: state.tabs,
    moreTabs: split.more,
    shownTabs: split.shown,
    openTab: state.openTab,
    canDelete: canDeleteListView(state.tabs),
    canRestore: canRestoreBuiltInListViews(state.rows),
    ...reorderFieldsOf(state),
    query: state.query,
    viewsPending: state.viewsPending,
    viewsFailed: state.viewsFailed,
    refetchViews: state.refetchViews,
    browserRevision: state.browser.revision,
    setChips: (next: FilterChip[]) => {
      navigation.changeSearch({ chips: next });
      schedule(next);
    },
    ...navigation,
    ...form,
    ...actions,
  };
}

function reorderFieldsOf(state: ReturnType<typeof useListViewState>) {
  return {
    moveState: listViewMoveState(state.tabs, state.openSlug),
    moveOwnView: state.moveOwnView,
    beginDrag: state.beginDrag,
    previewDragOwnOrder: state.previewDragOwnOrder,
    cancelDrag: state.cancelDrag,
    commitDrag: state.commitDrag,
    reorderStatus: state.reorderStatus,
  };
}
