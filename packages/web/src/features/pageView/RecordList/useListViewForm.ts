import { useState } from "react";

import { t } from "@/i18n";

import { listViewNameProblem, type ResolvedListView } from "./personalListViews";
import { copiedListViewName } from "./unsavedListView";
import type { ListViewSaveResult } from "./useListViewSave";

export type ListViewFormState = {
  mode: "new" | "rename";
  name: string;
  error: string | null;
  busy: boolean;
  /** Whether it was closed; it keeps what it showed while the popover fades out. */
  closed: boolean;
  /** The view the form was opened from; opening another closes the form. */
  viewSlug: string;
};

type Input = {
  openTab: ResolvedListView | undefined;
  /** Names no new view may take. */
  takenNames: readonly string[];
  createView: (name: string) => Promise<ListViewSaveResult>;
  renameView: (view: ResolvedListView, name: string) => Promise<ListViewSaveResult>;
};

/** The New view and Rename view popover state and save. */
export function useListViewForm({ openTab, takenNames, createView, renameView }: Input) {
  const [form, setForm] = useState<ListViewFormState | null>(null);
  const formOpen = form !== null && !form.closed && form.viewSlug === openTab?.slug;
  const openForm = (mode: ListViewFormState["mode"], view: ResolvedListView) => {
    // The answer of a form still saving would land in the new one.
    if (form?.busy) return;
    setForm({
      mode,
      name: mode === "new" ? copiedListViewName(view.name, takenNames) : view.name,
      error: null,
      busy: false,
      closed: false,
      viewSlug: view.slug,
    });
  };
  const change = (changes: Partial<ListViewFormState>) =>
    setForm((previous) => previous && { ...previous, ...changes });
  const submitForm = async () => {
    if (!formOpen || form.busy) return;
    const name = form.name.trim();
    const taken = form.mode === "new" ? takenNames : namesTakenFromOthers(openTab, takenNames);
    const problem = listViewNameProblem(name, taken);
    if (problem === "taken") change({ error: t("processes.list.viewNameTaken") });
    if (problem) return;
    change({ busy: true, error: null });
    const saved = await (form.mode === "new" ? createView(name) : renameView(openTab, name));
    change({ busy: false, ...(saved.ok ? { closed: true } : { error: saved.error }) });
  };
  return {
    form,
    formOpen,
    openNewView: () => openTab && openForm("new", openTab),
    openRenameView: () => openTab && openForm("rename", openTab),
    setFormName: (name: string) => change({ name, error: null }),
    /** A form that is saving stays open, to show how that ends. */
    closeForm: () => {
      if (!form?.busy) change({ closed: true });
    },
    submitForm,
  };
}

/** The taken names without the view's own: its name now and the one its module gave it. */
function namesTakenFromOthers(
  { name, declared }: ResolvedListView,
  takenNames: readonly string[],
): string[] {
  return takenNames.filter((taken) => taken !== name && taken !== declared?.name);
}
