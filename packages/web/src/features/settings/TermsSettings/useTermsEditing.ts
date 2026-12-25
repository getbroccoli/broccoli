import { useState } from "react";
import {
  companyToday,
  DEFAULT_WEEK,
  splitVersions,
  type TermsSectionEdit,
  type WeekDraft,
  weekDraftOf,
  weekErrors,
} from "@getbroccoli/web-sdk/terms";

import type { Terms } from "./termsQueries";
import { useSaveSection } from "./useSaveSection";

/**
 * Editing one set of terms in place: the working week here and each module's section, such as time
 * off's rules, one open at a time; opening another asks to discard unsaved changes, and saving keeps
 * the open section's changes unpublished.
 */
export function useTermsEditing(terms: Terms, partEdits: readonly TermsSectionEdit[]) {
  const [weekDraft, setWeekDraft] = useState<WeekDraft | null>(null);
  const [opened, setOpened] = useState<WeekDraft | null>(null);
  // What opens once "discard your changes?" is answered.
  const [waiting, setWaiting] = useState<{ open: () => void } | null>(null);
  const { save, saving } = useSaveSection(terms);
  const week = splitVersions(terms.workingWeek, companyToday()).current;
  const valid = weekDraft !== null && Object.keys(weekErrors(weekDraft)).length === 0;
  // Changed from what it opened with, so typing a value back is no change.
  const dirty = weekDraft !== null && JSON.stringify(weekDraft) !== JSON.stringify(opened);
  const unsaved = dirty || partEdits.some((edit) => edit.open && edit.dirty);
  // A first week on terms without one saves as it opened too: taking the defaults is the point.
  const firstWeek = weekDraft !== null && !week && !terms.unpublishedWorkingWeek;
  const openPart = partEdits.find(({ open }) => open);
  const showWeek = (draft: WeekDraft | null) => {
    setWeekDraft(draft);
    setOpened(draft);
  };
  const closeAll = () => {
    showWeek(null);
    for (const edit of partEdits) edit.close();
    setWaiting(null);
  };
  /** Opens a section once nothing open holds changes, else after asking to discard them. */
  const requestOpen = (open: () => void) => {
    if (unsaved) {
      setWaiting({ open });
      return;
    }
    closeAll();
    open();
  };
  // Terms without a week, such as new terms whose draft was discarded, start from Mon–Fri.
  const weekShown = terms.unpublishedWorkingWeek ?? week ?? DEFAULT_WEEK;

  return {
    /** The week's form while it is open; null otherwise. */
    weekDraft,
    /** A section is open, the week's or a module's, so the footer is theirs. */
    open: weekDraft !== null || openPart !== undefined,
    /** An open section holds changes. */
    unsaved,
    /** "Discard your changes?" is being asked before another section opens. */
    asking: waiting !== null,
    saving: saving || partEdits.some((edit) => edit.saving),
    /** The week the terms work today; null while they work none. */
    week,
    canSave: weekDraft ? valid && (dirty || firstWeek) : (openPart?.canSave ?? false),
    editWeek: () => requestOpen(() => showWeek(weekDraftOf(weekShown))),
    changeWeek: setWeekDraft,
    requestOpen,
    close: closeAll,
    discard: () => {
      const next = waiting;
      closeAll();
      next?.open();
    },
    keepEditing: () => setWaiting(null),
    save: async () => {
      if (weekDraft) {
        if (valid && (await save(weekDraft))) showWeek(null);
        return;
      }
      await openPart?.save();
    },
  };
}
