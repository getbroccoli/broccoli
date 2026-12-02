import { useQuery } from "@apollo/client/react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import {
  ChangeTermsDocument,
  type ChangeTermsMutation,
  ChangeTermsFormTermsDocument,
  type EmploymentTermsTab_TermsFragment,
  TermsChangePreviewDocument,
} from "@/__generated__/graphql";
import { PayloadFailure, usePayloadMutation } from "@/apollo";
import { companyToday, shortDate, versionOn } from "@/features/termsDisplay";
import { t } from "@/i18n";
import { type MoveFacts, type TermsMove, useWebModules } from "@/lib/modules";

import { forgetTermsChange } from "../../cache";
import { NO_TERMS, savedToast, skipError } from "../../ChangeTermsForm";

/** The terms and date picked in Change terms; no terms until one is picked. */
export interface TermsChoice {
  termsId: string | null;
  startDate: string;
}

/** One person's Change terms edit, as the tab and the panel footer use it. */
export interface TermsChange {
  open: boolean;
  value: TermsChoice;
  earliest: string;
  /** Null: no terms. */
  termsName: string | null;
  /** The person's terms as they are and as they would be after the move, from its date; null until known. */
  before: EmploymentTermsTab_TermsFragment | null;
  after: EmploymentTermsTab_TermsFragment | null;
  /** The move as modules preview it; null until terms are picked. */
  move: TermsMove | null;
  /** What of their own the person keeps on that date, for the save line. */
  keepsOwn: string[];
  /** After the move they are offered time off on that date but have no working week. */
  noWorkingWeek: boolean;
  error: string | null;
  /** A move is picked that would reach the person. */
  ready: boolean;
  /** Something is picked, so leaving asks first. */
  changed: boolean;
  saving: boolean;
  /** Opens the edit; a move may apply from `earliestChange` on. */
  start: (earliestChange: string) => void;
  edit: (value: TermsChoice) => void;
  close: () => void;
  save: () => Promise<void>;
}

/** One person's Change terms edit: closed until `start`, then what the picked move would do. */
export function useTermsChange({
  employeeId,
  firstName,
}: {
  employeeId: string;
  firstName: string;
}): TermsChange {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<TermsChoice>({ termsId: null, startDate: companyToday() });
  const [earliest, setEarliest] = useState(companyToday());
  const [error, setError] = useState<string | null>(null);
  // A pending save must not close or report errors in a later opening of the form.
  const opening = useRef(0);
  const { input, termsName, moves, skipped, loading, failed } = usePreview(employeeId, value, open);
  const move = open && value.termsId ? input : null;
  const facts = useModuleMoveFacts(move);
  // The payload carries the person's new terms; History reads its new line when shown.
  const [changeTerms, mutation] = usePayloadMutation(ChangeTermsDocument, {
    update: (cache) => forgetTermsChange(cache, employeeId),
    // A reopened draft may have previewed the person's terms before this save finished.
    refetch: [TermsChangePreviewDocument],
  });
  const texts = { firstName, termsName, startDate: value.startDate };
  const close = () => {
    opening.current++;
    setOpen(false);
    setError(null);
    mutation.reset();
  };
  return {
    open,
    value,
    earliest,
    termsName,
    before: moves[0]?.currentTerms ?? null,
    after: moves[0]?.employmentTerms ?? null,
    move,
    ...saveFacts(moves[0]?.employmentTerms, value.startDate, facts),
    error:
      error ??
      (failed || facts.some((fact) => fact.failed) ? t("changeTerms.previewFailed") : null) ??
      (skipped[0] && value.termsId ? skipError({ ...texts, ...skipped[0] }) : null),
    // Modules' parts of the save line too, so nothing it should say is missing.
    ready: moves.length > 0 && !loading && !facts.some(({ pending, failed: f }) => pending || f),
    changed: open && value.termsId !== null,
    saving: mutation.loading,
    start: (earliestChange) => {
      opening.current++;
      const today = companyToday();
      setEarliest(earliestChange);
      setValue({ termsId: null, startDate: earliestChange > today ? earliestChange : today });
      setOpen(true);
    },
    edit: (next) => {
      setError(null);
      setValue(next);
    },
    close,
    save: async () => {
      if (!value.termsId || mutation.loading) return;
      const submittedOpening = opening.current;
      await changeTerms({ variables: { input } }).then(
        (payload) => {
          if (submittedOpening !== opening.current) return;
          const moved = payload.moved?.[0];
          const reason = payload.skipped?.[0]?.reason;
          if (moved) {
            toast(savedToast({ ...texts, startDate: moved.startDate, today: companyToday() }));
            close();
          } else if (reason) {
            setError(skipError({ ...texts, reason }));
          }
        },
        (failed: unknown) => {
          if (submittedOpening === opening.current) setError(failureMessage(failed, earliest));
        },
      );
    },
  };
}

/** The picked terms' name and what moving to them would do, read once terms are picked. */
function usePreview(employeeId: string, value: TermsChoice, open: boolean) {
  const input = {
    employeeIds: [employeeId],
    termsId: value.termsId === NO_TERMS ? null : (value.termsId ?? ""),
    startDate: value.startDate,
  };
  const { data: terms } = useQuery(ChangeTermsFormTermsDocument, { skip: !open });
  // Read afresh each time: a save or cancel since may have changed the answer.
  const preview = useQuery(TermsChangePreviewDocument, {
    variables: { input },
    fetchPolicy: "network-only",
    skip: !open || !value.termsId,
  });
  return {
    input,
    termsName:
      value.termsId === NO_TERMS
        ? null
        : (terms?.allTerms.find(({ id }) => id === input.termsId)?.name ?? ""),
    // A skipped query keeps its last answer, which a closed edit must not show.
    ...((open && preview.data?.termsChangePreview) || { moves: [], skipped: [] }),
    loading: preview.loading,
    failed: Boolean(preview.error),
  };
}

/**
 * For the save line: what of their own the person keeps on `date`, their week and each module's,
 * and whether a module applies to them then while no working week does.
 */
function saveFacts(
  after: EmploymentTermsTab_TermsFragment | undefined,
  date: string,
  facts: readonly MoveFacts[],
): { keepsOwn: string[]; noWorkingWeek: boolean } {
  if (!after) return { keepsOwn: [], noWorkingWeek: false };
  return {
    keepsOwn: [...ownWeekOn(after, date), ...facts.flatMap(({ keepsOwn }) => keepsOwn)],
    noWorkingWeek: !versionOn(after.workingWeek, date) && facts.some(({ applies }) => applies),
  };
}

/** The working week, by name, when the person has their own on `date`. */
function ownWeekOn({ workingWeek }: EmploymentTermsTab_TermsFragment, date: string): string[] {
  return versionOn(workingWeek, date)?.source === "THEIR_OWN" ? [t("changeTerms.workingWeek")] : [];
}

/** What the move does to each enabled module's settings, for the save line. */
function useModuleMoveFacts(move: TermsMove | null) {
  const parts = useWebModules().flatMap(({ employmentTerms }) =>
    employmentTerms ? [employmentTerms.useMoveFacts] : [],
  );
  // The modules are fixed for the page's life, so each render calls the same hooks in order.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- see above
  return parts.map((useMoveFacts) => useMoveFacts(move));
}

type ChangeTermsError = ChangeTermsMutation["employees"]["changeTerms"]["error"];

/** The form's message for a refused or failed save. */
function failureMessage(failed: unknown, earliest: string): string {
  const refused =
    failed instanceof PayloadFailure ? (failed.payloadError as ChangeTermsError) : null;
  // The server names whose booked time off would lose its rules.
  if (refused?.__typename === "ConflictError") return refused.message;
  const tooEarly =
    refused?.__typename === "InvalidInputError" &&
    refused.fields.some(({ field }) => field === "startDate");
  return tooEarly
    ? t("changeTerms.tooEarly", { date: shortDate(earliest) })
    : t("changeTerms.failed");
}
