import type { RecordListProps } from "@getbroccoli/web-sdk/pages";
import type { FilterChip, FilterField } from "@getbroccoli/web-sdk/ui";

import { type ListField } from "../listField";
import type { ListSearch } from "./listQueryOf";
import { withUnshownChips } from "./unsavedListView";
import { useListViewActions } from "./useListViewActions";
import { useListViewForm } from "./useListViewForm";
import { useListViewNavigation } from "./useListViewNavigation";
import { useListViewQueue } from "./useListViewQueue";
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
  labelsRead: boolean;
  search: ListSearch;
  changeSearch: (patch: ListSearch) => unknown;
  listId: string;
};

/** The account and browser state of a list's personal saved views. */
export function usePersonalListViews({
  props,
  fields,
  chipFields,
  labelsRead,
  search,
  changeSearch: navigate,
  listId,
}: Input) {
  const state = useListViewState({ props, fields, chipFields, labelsRead, search, listId });
  const queue = useListViewQueue();
  const navigation = useListViewNavigation({ ...state, search, navigate });
  const takenNames = [...state.declared, ...state.tabs].map(({ name }) => name);
  const actions = useListViewActions({ ...state, search, navigate, chipFields, queue });
  const { createView, renameView, duplicateView } = useListViewSave({
    ...state,
    takenNames,
    navigate,
    queue,
    resetView: actions.resetView,
  });
  const form = useListViewForm({ openTab: state.openTab, takenNames, createView, renameView });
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
    setChips: (chips: FilterChip[]) =>
      navigation.changeSearch({ chips: withUnshownChips(chips, state.openTab, state.shownSearch) }),
    /** Ungroups a list with too many groups; a module's own view, and one a link changed, keep theirs. */
    clearGroup: () => {
      const picked = state.draftQuery.group?.name !== state.savedQuery.group?.name;
      const linked = search.group !== undefined || (!picked && search.chips !== undefined);
      const saves = !linked && (picked || state.openTab?.row);
      const change = saves ? navigation.changeSearch : navigation.showSearch;
      change({ group: state.enabled ? "" : undefined, folded: undefined });
    },
    ...navigation,
    duplicateView,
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
