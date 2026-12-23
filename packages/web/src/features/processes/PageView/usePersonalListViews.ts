import type { RecordListProps } from "@getbroccoli/web-sdk/pages";
import type { FilterChip, FilterField } from "@getbroccoli/web-sdk/ui";

import { type ListField } from "./listField";
import type { ListSearch } from "./listQueryOf";
import { withUnshownChips } from "./unsavedListView";
import { useListViewActions } from "./useListViewActions";
import { useListViewForm } from "./useListViewForm";
import { useListViewNavigation } from "./useListViewNavigation";
import { useListViewSave } from "./useListViewSave";
import { useListViewState } from "./useListViewState";
import {
  canDeleteListView,
  canRestoreBuiltInListViews,
  listViewMoveState,
} from "./personalListViews";

export type { ListViewFormState } from "./useListViewForm";

type Input = {
  props: RecordListProps;
  fields: readonly ListField[];
  chipFields: readonly FilterField[];
  search: ListSearch;
  changeSearch: (patch: ListSearch) => unknown;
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
  const { showSaved, reset, ...navigation } = useListViewNavigation({
    ...state,
    search,
    navigate,
  });
  const takenNames = [...state.declared, ...state.tabs].map(({ name }) => name);
  const { createView, renameView, ...save } = useListViewSave({
    ...state,
    takenNames,
    navigate,
    showSaved,
  });
  const form = useListViewForm({ openTab: state.openTab, takenNames, createView, renameView });
  const actions = useListViewActions({ ...state, navigate, chipFields });
  return {
    enabled: state.enabled,
    tabs: state.tabs,
    openTab: state.openTab,
    canDelete: canDeleteListView(state.tabs),
    canRestore: canRestoreBuiltInListViews(state.rows),
    ...reorderFieldsOf(state),
    query: state.query,
    viewsPending: state.viewsPending,
    viewsFailed: state.viewsFailed,
    refetchViews: state.refetchViews,
    browserRevision: state.browser.revision,
    changed: state.changed,
    setChips: (chips: FilterChip[]) =>
      navigation.changeSearch({ chips: withUnshownChips(chips, state.openTab, state.shownSearch) }),
    resetView: reset,
    ...navigation,
    ...save,
    ...form,
    ...actions,
  };
}

function reorderFieldsOf(state: ReturnType<typeof useListViewState>) {
  return {
    moveState: listViewMoveState(state.tabs, state.openSlug),
    moveOwnView: state.moveOwnView,
    beginDrag: state.beginDrag,
    cancelDrag: state.cancelDrag,
    commitDrag: state.commitDrag,
    reorderStatus: state.reorderStatus,
  };
}
