import { type ApolloCache, PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import type { FilterChip } from "@getbroccoli/web-sdk/ui";
import { useEffect, useRef, useState } from "react";

import {
  SaveListViewDocument,
  type ListViewSaveInput,
  type SaveListViewMutation,
  type SaveListViewMutationVariables,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { putSavedListView } from "../cache";
import {
  browserStorage,
  clearedListSearch,
  copyCreatedListView,
  listViewMemoryAllowed,
  listViewTargetInput,
} from "./listViewBrowser";
import { setLastSelectedListView } from "./listViewLayout";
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
  draft: number;
};

type Input = {
  enabled: boolean;
  viewsPending: boolean;
  viewsFailed: boolean;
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
  navigate: (patch: ListSearch) => unknown;
  cache: ApolloCache;
  beforeWrite: (flushPending?: boolean) => Promise<void>;
  pauseAutosave: (target: ListViewTarget) => () => void;
  refetchViews: () => void;
};

type SubmitInput = {
  enabled: boolean;
  viewsPending: boolean;
  viewsFailed: boolean;
  form: ListViewFormState;
  openTab: ResolvedListView;
  chips: readonly FilterChip[];
  listId: string;
  userId: string | undefined;
  navigate: (patch: ListSearch) => unknown;
  cache: ApolloCache;
  saveView: SaveViewRun;
  beforeWrite: (flushPending?: boolean) => Promise<void>;
  pauseAutosave: (target: ListViewTarget) => () => void;
  query: Input["query"];
  refetchViews: () => void;
  isCurrentDraft: () => boolean;
};

/** The New view and Rename view popover state and save. */
export function useListViewForm(input: Input) {
  const { openTab, tabs, query, filterBar, declaredNames } = input;
  // The saved-view cache helpers merge this response, so Apollo must not normalize it.
  const [saveView] = usePayloadMutation(SaveListViewDocument, { fetchPolicy: "no-cache" });
  const [form, setForm] = useState<ListViewFormState | null>(null);
  const nextDraft = useRef(0);
  const formRef = useRef<ListViewFormState | null>(null);
  useEffect(() => {
    formRef.current = form;
  });
  const openNewView = (anchor: FormAnchor) => {
    if (openTab) setForm(newViewForm(openTab, tabs, anchor, declaredNames, ++nextDraft.current));
  };
  const openRenameView = () => {
    if (openTab) setForm(renameViewForm(openTab, tabs, declaredNames, ++nextDraft.current));
  };
  const submit = async () => {
    if (!form || !openTab || form.busy) return false;
    if (!draftNameOk(form, setForm)) return false;
    setForm({ ...form, busy: true, error: null });
    const chips = filterBar ? query.chips : openTab.chips;
    const result = await submitFormValues({
      ...input,
      openTab,
      form,
      chips,
      saveView,
      isCurrentDraft: () => formRef.current?.draft === form.draft,
    });
    return finishDraft(setForm, form.draft, result);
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

function draftNameOk(form: ListViewFormState, setForm: (next: ListViewFormState) => void): boolean {
  const problem = listViewNameProblem(form.name, form.takenNames);
  if (problem === "empty" || problem === "too_long") return false;
  if (problem === "taken") {
    setForm({ ...form, error: t("processes.list.viewNameTaken") });
    return false;
  }
  return true;
}

function finishDraft(
  setForm: (next: (previous: ListViewFormState | null) => ListViewFormState | null) => void,
  draft: number,
  result: Awaited<ReturnType<typeof submitFormValues>>,
): boolean {
  if (result.ok) {
    setForm((previous) => (previous?.draft === draft ? null : previous));
    return true;
  }
  if (result.outcome === "close") {
    setForm((previous) => (previous?.draft === draft ? null : previous));
  } else if (result.outcome === "error") {
    setForm((previous) =>
      previous?.draft === draft
        ? { ...previous, busy: false, error: result.error ?? null }
        : previous,
    );
  }
  return false;
}

async function submitFormValues(
  input: SubmitInput,
): Promise<
  | { ok: true }
  | { ok: false; outcome: "close" | "stale" }
  | { ok: false; outcome: "error"; error: string }
> {
  const release = input.form.mode === "rename" ? input.pauseAutosave(input.form.target) : undefined;
  try {
    await input.beforeWrite(input.form.mode === "new");
    if (!openTabStillActive(input.openTab, input.form)) {
      return { ok: false, outcome: "close" };
    }
    const result = await saveFormView({
      form: input.form,
      chips: input.chips,
      listId: input.listId,
      saveView: input.saveView,
    });
    if (!result.ok) return { ok: false, outcome: "error", error: result.error };
    if (!putSavedListView(input.cache, input.listId, result.listView)) input.refetchViews();
    if (!input.isCurrentDraft()) return { ok: false, outcome: "stale" };
    if (input.form.mode === "new") {
      const savedSlug = savedListViewSlug(result.listView.id);
      if (input.userId) {
        copyCreatedListView(
          input.userId,
          input.listId,
          input.form.viewSlug,
          savedSlug,
          input.query,
        );
      }
      await input.navigate({ view: savedSlug, ...clearedListSearch() });
      if (
        input.userId &&
        listViewMemoryAllowed(input.enabled, input.userId, input.viewsPending, input.viewsFailed)
      ) {
        setLastSelectedListView(browserStorage(), input.userId, input.listId, savedSlug);
      }
    }
    return { ok: true };
  } finally {
    release?.();
  }
}

function openTabStillActive(openTab: ResolvedListView, form: ListViewFormState): boolean {
  return openTab.slug === form.viewSlug;
}

function newViewForm(
  openTab: ResolvedListView,
  tabs: readonly ResolvedListView[],
  anchor: FormAnchor,
  declaredNames: readonly string[],
  draft: number,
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
    draft,
  };
}

function renameViewForm(
  openTab: ResolvedListView,
  tabs: readonly ResolvedListView[],
  declaredNames: readonly string[],
  draft: number,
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
    draft,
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
