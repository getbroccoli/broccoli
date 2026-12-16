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
import {
  listViewNameProblem,
  type ListViewTarget,
  type ResolvedListView,
  savedListViewSlug,
} from "./personalListViews";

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
  viewSlug: string;
  target: ListViewTarget;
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
  filterBar: boolean;
  declaredNames: readonly string[];
  listId: string;
  userId: string | undefined;
  navigate: (patch: ListSearch) => void;
  cache: ApolloCache;
  beforeWrite: (flushPending?: boolean) => Promise<void>;
  refetchViews: () => void;
};

type SubmitInput = {
  form: ListViewFormState;
  openTab: ResolvedListView;
  chips: readonly FilterChip[];
  listId: string;
  userId: string | undefined;
  navigate: (patch: ListSearch) => void;
  cache: ApolloCache;
  saveView: SaveViewRun;
  beforeWrite: (flushPending?: boolean) => Promise<void>;
  query: Input["query"];
  refetchViews: () => void;
};

/** The New view and Rename view popover state and save. */
export function useListViewForm(input: Input) {
  const { openTab, tabs, query, filterBar, declaredNames } = input;
  const [saveView] = usePayloadMutation(SaveListViewDocument);
  const [form, setForm] = useState<ListViewFormState | null>(null);
  const openNewView = (anchor: FormAnchor) => {
    if (openTab) setForm(newViewForm(openTab, tabs, anchor, declaredNames));
  };
  const openRenameView = () => {
    if (openTab) setForm(renameViewForm(openTab, tabs, declaredNames));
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
    const chips = filterBar ? query.chips : openTab.chips;
    const result = await submitFormValues({ ...input, openTab, form, chips, saveView });
    if (result.ok) {
      setForm(null);
      return true;
    }
    if (result.close) setForm(null);
    else {
      setForm((previous) =>
        previous ? { ...previous, busy: false, error: result.error ?? null } : previous,
      );
    }
    return false;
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

async function submitFormValues(
  input: SubmitInput,
): Promise<{ ok: true } | { ok: false; close?: true; error?: string }> {
  await input.beforeWrite(input.form.mode === "new");
  if (!openTabStillActive(input.openTab, input.form)) return { ok: false, close: true };
  const result = await saveFormView({
    form: input.form,
    chips: input.chips,
    listId: input.listId,
    saveView: input.saveView,
  });
  if (!result.ok) return result;
  if (!putSavedListView(input.cache, input.listId, result.listView)) input.refetchViews();
  if (input.form.mode === "new") {
    const savedSlug = savedListViewSlug(result.listView.id);
    if (input.userId) {
      copyCreatedListView(input.userId, input.listId, input.form.viewSlug, savedSlug, input.query);
    }
    input.navigate({ view: savedSlug, ...clearedListSearch() });
  }
  return { ok: true };
}

function openTabStillActive(openTab: ResolvedListView, form: ListViewFormState): boolean {
  return openTab.slug === form.viewSlug;
}

function newViewForm(
  openTab: ResolvedListView,
  tabs: readonly ResolvedListView[],
  anchor: FormAnchor,
  declaredNames: readonly string[],
): ListViewFormState {
  return {
    mode: "new",
    anchor,
    name: `${openTab.name} copy`,
    error: null,
    busy: false,
    takenNames: uniqueNames([...declaredNames, ...tabs.map(({ name }) => name)]),
    viewSlug: openTab.slug,
    target: openTab.target,
  };
}

function renameViewForm(
  openTab: ResolvedListView,
  tabs: readonly ResolvedListView[],
  declaredNames: readonly string[],
): ListViewFormState {
  const reserved = declaredNames.filter((name) => name !== openTab.declared?.name);
  return {
    mode: "rename",
    anchor: isPhoneLayout() ? "phone" : "desktop",
    name: openTab.name,
    error: null,
    busy: false,
    takenNames: uniqueNames([
      ...reserved,
      ...tabs.filter(({ slug }) => slug !== openTab.slug).map(({ name }) => name),
    ]),
    viewSlug: openTab.slug,
    target: openTab.target,
  };
}

function uniqueNames(names: readonly string[]): string[] {
  return [...new Set(names)];
}

async function saveFormView({
  form,
  chips,
  listId,
  saveView,
}: {
  form: ListViewFormState;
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
      : { listId, ...listViewTargetInput(form.target), name, chips: [...chips] };
  try {
    const result = await saveView({ variables: { input } });
    if (result.listView) return { ok: true, listView: result.listView };
    return { ok: false, error: t("processes.list.saveFormFailed") };
  } catch (error) {
    const message =
      error instanceof PayloadFailure
        ? ((error.payloadError as { message?: string }).message ??
          t("processes.list.saveFormFailed"))
        : t("processes.list.saveFormFailed");
    return { ok: false, error: message };
  }
}

function isPhoneLayout(): boolean {
  return typeof window !== "undefined" && !window.matchMedia("(min-width: 48rem)").matches;
}
