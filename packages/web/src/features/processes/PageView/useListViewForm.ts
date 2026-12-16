import { type ApolloCache, PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import type { FilterChip } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import {
  SaveListViewDocument,
  type ListViewSaveInput,
  type SaveListViewMutation,
  type SaveListViewMutationVariables,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { putSavedListView } from "../cache";
import { clearedListSearch, copyCreatedListView, listViewTargetInput } from "./listViewBrowser";
import type { ListSearch } from "./listQueryOf";
import { listViewNameProblem, type ResolvedListView, savedListViewSlug } from "./personalListViews";

type SaveViewRun = ReturnType<
  typeof usePayloadMutation<SaveListViewMutation, SaveListViewMutationVariables>
>[0];

export type FormAnchor = "desktop" | "phone";

export type ListViewFormState = {
  mode: "new" | "rename";
  anchor: FormAnchor;
  name: string;
  error: string | null;
  busy: boolean;
  takenNames: readonly string[];
};

type Input = {
  openTab: ResolvedListView | undefined;
  tabs: readonly ResolvedListView[];
  query: {
    chips: readonly FilterChip[];
    order?: { field: string; direction: "ASC" | "DESC" };
    columns: readonly string[];
    group?: { name: string };
    folded: readonly string[];
  };
  listId: string;
  userId: string | undefined;
  navigate: (patch: ListSearch) => void;
  cache: ApolloCache;
};

/** The New view and Rename view popover state and save. */
export function useListViewForm({ openTab, tabs, query, listId, userId, navigate, cache }: Input) {
  const [saveView] = usePayloadMutation(SaveListViewDocument);
  const [form, setForm] = useState<ListViewFormState | null>(null);
  const openNewView = (anchor: FormAnchor) => {
    if (openTab) setForm(newViewForm(openTab, tabs, anchor));
  };
  const openRenameView = () => {
    if (openTab) setForm(renameViewForm(openTab, tabs));
  };
  const submit = async () => {
    if (!form || !openTab || form.busy) return false;
    const problem = listViewNameProblem(form.name, form.takenNames);
    if (problem === "empty" || problem === "too_long") return false;
    if (problem === "taken") {
      setForm({ ...form, error: t("processes.list.viewNameTaken") });
      return false;
    }
    setForm({ ...form, busy: true, error: null });
    const result = await saveFormView({ form, openTab, chips: query.chips, listId, saveView });
    if (!result.ok) {
      setForm((previous) =>
        previous ? { ...previous, busy: false, error: result.error } : previous,
      );
      return false;
    }
    putSavedListView(cache, listId, result.listView);
    setForm(null);
    if (form.mode === "new") {
      const savedSlug = savedListViewSlug(result.listView.id);
      if (userId) copyCreatedListView(userId, listId, openTab.slug, savedSlug, query);
      navigate({ view: savedSlug, ...clearedListSearch() });
    }
    return true;
  };
  return {
    form,
    openNewView,
    openRenameView,
    setFormName: (name: string) =>
      setForm((previous) => (previous ? { ...previous, name, error: null } : previous)),
    closeForm: () => setForm(null),
    submitForm: submit,
  };
}

function newViewForm(
  openTab: ResolvedListView,
  tabs: readonly ResolvedListView[],
  anchor: FormAnchor,
): ListViewFormState {
  return {
    mode: "new",
    anchor,
    name: `${openTab.name} copy`,
    error: null,
    busy: false,
    takenNames: tabs.map(({ name }) => name),
  };
}

function renameViewForm(
  openTab: ResolvedListView,
  tabs: readonly ResolvedListView[],
): ListViewFormState {
  return {
    mode: "rename",
    anchor: isPhoneLayout() ? "phone" : "desktop",
    name: openTab.name,
    error: null,
    busy: false,
    takenNames: tabs.filter(({ slug }) => slug !== openTab.slug).map(({ name }) => name),
  };
}

async function saveFormView({
  form,
  openTab,
  chips,
  listId,
  saveView,
}: {
  form: ListViewFormState;
  openTab: ResolvedListView;
  chips: readonly FilterChip[];
  listId: string;
  saveView: SaveViewRun;
}): Promise<
  | { ok: true; listView: NonNullable<SaveListViewMutation["saveListView"]["listView"]> }
  | { ok: false; error: string }
> {
  const name = form.name.trim();
  const input: ListViewSaveInput =
    form.mode === "new"
      ? { listId, name, chips: [...chips] }
      : { listId, ...listViewTargetInput(openTab.target), name, chips: [...chips] };
  try {
    const result = await saveView({ variables: { input } });
    if (result.listView) return { ok: true, listView: result.listView };
    return { ok: false, error: t("processes.list.saveViewFailed") };
  } catch (error) {
    const message =
      error instanceof PayloadFailure
        ? ((error.payloadError as { message?: string }).message ??
          t("processes.list.saveViewFailed"))
        : t("processes.list.saveViewFailed");
    return { ok: false, error: message };
  }
}

function isPhoneLayout(): boolean {
  return typeof window !== "undefined" && !window.matchMedia("(min-width: 48rem)").matches;
}
