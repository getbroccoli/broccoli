import { useRef, useState } from "react";
import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  companyToday,
  DAY_FIELDS,
  shortDate,
  type WeekDraft,
  weekDraftOf,
  weekErrors,
  weekOfDraft,
  type WeekVersion,
} from "@getbroccoli/web-sdk/terms";

import {
  type BankHolidayCalendar,
  SetOwnWorkingWeekDocument,
  UseTermsWorkingWeekDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetTermsChange } from "../../cache";
import {
  ownWeekSavedToast,
  ownWeekSaveLine,
  termsWeekSavedToast,
  termsWeekSaveLine,
} from "./ownWeekText";
import { useModuleSaveNotes } from "../moduleParts";

/** What the week row edits: the person's own week, or a return to their terms' week. */
export type OwnWeekMode = "own" | "terms";

/** The week form with the date it applies from. */
export type OwnWeekDraft = WeekDraft & { startDate: string };

/** One person's open week edit on the Employment terms tab, as the row and the panel footer use it. */
export interface OwnWeekEdit {
  mode: OwnWeekMode | null;
  draft: OwnWeekDraft;
  /** The week the editor started from, for its "Was …" hint. */
  current: WeekVersion | null;
  earliest: string;
  /** What saving does; null while the form can't be saved. */
  line: string | null;
  error: string | null;
  changed: boolean;
  saving: boolean;
  open: (start: {
    mode: OwnWeekMode;
    current: WeekVersion;
    earliest: string;
    alreadyOwn: boolean;
    /** The terms the person is on on a date. */
    termsNameOn: (date: string) => string;
  }) => void;
  edit: (draft: OwnWeekDraft) => void;
  close: () => void;
  save: () => Promise<void>;
}

/** A person's week edit: closed until `open`, then the week or date picked and its save. */
export function useOwnWeekEdit(person: { employeeId: string; firstName: string }): OwnWeekEdit {
  const { employeeId, firstName } = person;
  const [opened, setOpened] = useState<Parameters<OwnWeekEdit["open"]>[0] | null>(null);
  const [draft, setDraft] = useState<OwnWeekDraft | null>(null);
  const [failed, setFailed] = useState(false);
  // A pending save belongs to the opening that submitted it, not a later draft.
  const opening = useRef(0);
  const [setOwn, setting] = usePayloadMutation(SetOwnWorkingWeekDocument, {
    update: (cache) => forgetTermsChange(cache, employeeId),
  });
  const [returnToTerms, returning] = usePayloadMutation(UseTermsWorkingWeekDocument, {
    update: (cache) => forgetTermsChange(cache, employeeId),
  });
  const today = companyToday();
  const shown = draft ?? { hours: [], calendar: "ENGLAND_AND_WALES" as const, startDate: today };
  const valid = opened !== null && hasNoErrors(opened.mode, shown, opened.earliest);
  const termsName = opened?.termsNameOn(shown.startDate) ?? "";
  const close = () => {
    opening.current++;
    setOpened(null);
    setDraft(null);
    setFailed(false);
  };
  const saveNotes = useModuleSaveNotes();
  const lineOf = (mode: OwnWeekMode) => {
    const values = { firstName, startDate: shown.startDate };
    const notes = saveNotes({ ...values, today });
    return mode === "own"
      ? ownWeekSaveLine({ ...values, alreadyOwn: opened?.alreadyOwn ?? false, notes })
      : termsWeekSaveLine({ ...values, termsName, notes });
  };

  return {
    mode: opened?.mode ?? null,
    draft: shown,
    current: opened?.current ?? null,
    earliest: opened?.earliest ?? today,
    line: opened && valid ? lineOf(opened.mode) : null,
    error: failed ? t("ownWeek.failed") : null,
    changed:
      opened !== null &&
      draft !== null &&
      changedFrom(opened.current, draft, laterOf(opened.earliest, today)),
    saving: setting.loading || returning.loading,
    open: (start) => {
      opening.current++;
      setOpened(start);
      setDraft({ ...weekDraftOf(start.current), startDate: laterOf(start.earliest, today) });
    },
    edit: setDraft,
    close,
    save: async () => {
      if (!opened || !valid) return;
      const submittedOpening = opening.current;
      setFailed(false);
      const input = { employeeId, startDate: shown.startDate };
      try {
        await (opened.mode === "own"
          ? setOwn({ variables: { input: { ...input, ...weekInput(shown) } } })
          : returnToTerms({ variables: { input } }));
        if (submittedOpening !== opening.current) return;
        toast(
          opened.mode === "own"
            ? ownWeekSavedToast(firstName)
            : termsWeekSavedToast({ firstName, termsName, ...input }),
        );
        close();
      } catch {
        if (submittedOpening === opening.current) setFailed(true);
      }
    },
  };
}

/** The week form as the mutation takes it: minutes each day and the bank holidays. */
function weekInput(draft: OwnWeekDraft) {
  const week = weekOfDraft(draft);
  return {
    ...Object.fromEntries(DAY_FIELDS.map((day) => [day, week[day]])),
    bankHolidayCalendar: draft.calendar,
  } as Record<(typeof DAY_FIELDS)[number], number> & { bankHolidayCalendar: BankHolidayCalendar };
}

function hasNoErrors(mode: OwnWeekMode, draft: OwnWeekDraft, earliest: string): boolean {
  return !startDateError(draft, earliest) && (mode === "terms" || !weekErrors(draft).hours);
}

/** Why the date can't be saved: missing, or before the earliest change; null when it can. */
export function startDateError(draft: OwnWeekDraft, earliest: string): string | null {
  return !draft.startDate || draft.startDate < earliest
    ? t("terms.edit.tooEarly", { date: shortDate(earliest) })
    : null;
}

/** Something differs from what the form opened with, so leaving asks first. */
function changedFrom(current: WeekVersion, draft: OwnWeekDraft, startDate: string): boolean {
  const start = weekDraftOf(current);
  return (
    draft.calendar !== start.calendar ||
    draft.hours.some((hours, index) => hours !== start.hours[index]) ||
    draft.startDate !== startDate
  );
}

function laterOf(date: string, other: string): string {
  return date > other ? date : other;
}
